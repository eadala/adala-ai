/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars -- pre-existing lint debt; pagination touch-up */
/**
 * Legal calendar — schema owned by Migration 047.
 * Runtime CREATE removed; ensureTables() is read-only readiness.
 * MAEE-004: every event access path binds verified office_id (tenant).
 */
import { requireAuth, requireAuthWithTenant } from "../../middlewares/requireAuth";
import { Router, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { randomUUID } from "crypto";
import { getAuth } from "@clerk/express";

const router = Router();

async function dbRows(q: any): Promise<any[]> {
  try {
    const r = await db.execute(q) as any;
    return Array.isArray(r) ? r : (r?.rows ?? []);
  } catch { return []; }
}

/* ── readiness — schema owned by Migration 047 ── */
let calendarSchemaReady = false;
async function ensureTables() {
  if (calendarSchemaReady) return;
  try {
    const r = await db.execute(sql`
      SELECT
        to_regclass('public.events') IS NOT NULL AS events_present,
        to_regclass('public.event_reminders') IS NOT NULL AS reminders_present
    `).catch(() => ({ rows: [{}] }));
    const row = ((r as { rows?: Record<string, unknown>[] }).rows ?? [])[0] ?? {};
    if (!row.events_present || !row.reminders_present) {
      console.error("[calendar] Migration 047 schema not ready — events / event_reminders missing");
      return;
    }
    calendarSchemaReady = true;
  } catch { /* non-blocking */ }
}

function escapeIcal(s: string): string {
  return (s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function toIcalDate(dateStr: string, allDay = false): string {
  const d = new Date(dateStr);
  if (allDay) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}${m}${day}`;
  }
  return d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

function resolveUserId(req: Request): string | null {
  try {
    const fromClerk = getAuth(req as any)?.userId;
    if (fromClerk) return fromClerk;
  } catch { /* */ }
  return (req as any).userId ? String((req as any).userId) : null;
}

function resolveOfficeId(req: Request): string | null {
  const tid = (req as any).tenantId;
  if (tid === undefined || tid === null) return null;
  const s = String(tid).trim();
  return s.length ? s : null;
}

async function loadOwnedEvent(id: string, authUserId: string, officeId: string) {
  return dbRows(sql`
    SELECT * FROM events
    WHERE id = ${id}
      AND user_id = ${authUserId}
      AND office_id = ${officeId}
    LIMIT 1
  `);
}

// ─── GET /calendar/events ───────────────────────────────────────────────────
router.get("/calendar/events", requireAuthWithTenant, async (req: Request, res: Response) => {
  try {
    const authUserId = resolveUserId(req);
    const officeId = resolveOfficeId(req);
    if (!authUserId) return res.status(401).json({ error: "غير مصرح" });
    if (!officeId) return res.status(403).json({ error: "مكتب غير محدد" });
    await ensureTables();

    const { year, month } = req.query as Record<string, string>;
    const y = year  ? parseInt(year,  10) : null;
    const m = month ? parseInt(month, 10) : null;

    let rows: any[];
    if (y && m) {
      rows = await dbRows(sql`
        SELECT * FROM events
        WHERE user_id = ${authUserId}
          AND office_id = ${officeId}
          AND EXTRACT(YEAR  FROM start_at) = ${y}
          AND EXTRACT(MONTH FROM start_at) = ${m}
        ORDER BY start_at ASC
      `);
    } else {
      rows = await dbRows(sql`
        SELECT * FROM events
        WHERE user_id = ${authUserId}
          AND office_id = ${officeId}
        ORDER BY start_at ASC
        LIMIT 200
      `);
    }
    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── GET /calendar/events/export.ics ────────────────────────────────────────
router.get("/calendar/events/export.ics", requireAuthWithTenant, async (req: Request, res: Response) => {
  try {
    const authUserId = resolveUserId(req);
    const officeId = resolveOfficeId(req);
    if (!authUserId) return res.status(401).json({ error: "غير مصرح" });
    if (!officeId) return res.status(403).json({ error: "مكتب غير محدد" });
    await ensureTables();

    const rows = await dbRows(sql`
      SELECT * FROM events
      WHERE user_id = ${authUserId}
        AND office_id = ${officeId}
      ORDER BY start_at ASC
      LIMIT 500
    `);

    const lines: string[] = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Adala AI//Legal Calendar//AR",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:عدالة AI - التقويم القانوني",
      "X-WR-TIMEZONE:Asia/Riyadh",
    ];

    for (const ev of rows) {
      const uid = `${ev.id}@adala-ai.com`;
      const dtStamp = toIcalDate(ev.created_at ?? new Date().toISOString());
      const dtStart = ev.all_day
        ? `DTSTART;VALUE=DATE:${toIcalDate(ev.start_at, true)}`
        : `DTSTART:${toIcalDate(ev.start_at)}`;
      const dtEnd = ev.end_at
        ? ev.all_day
          ? `DTEND;VALUE=DATE:${toIcalDate(ev.end_at, true)}`
          : `DTEND:${toIcalDate(ev.end_at)}`
        : null;

      lines.push("BEGIN:VEVENT");
      lines.push(`UID:${uid}`);
      lines.push(`DTSTAMP:${dtStamp}`);
      lines.push(dtStart);
      if (dtEnd) lines.push(dtEnd);
      lines.push(`SUMMARY:${escapeIcal(ev.title)}`);
      if (ev.description) lines.push(`DESCRIPTION:${escapeIcal(ev.description)}`);
      if (ev.location)    lines.push(`LOCATION:${escapeIcal(ev.location)}`);
      lines.push(`CATEGORIES:${escapeIcal(ev.event_type ?? "other")}`);
      lines.push(`STATUS:${ev.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`);
      lines.push("END:VEVENT");
    }

    lines.push("END:VCALENDAR");

    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="adala-calendar.ics"');
    res.send(lines.join("\r\n"));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── GET /calendar/events/upcoming ─────────────────────────────────────────
router.get("/calendar/events/upcoming", requireAuthWithTenant, async (req: Request, res: Response) => {
  try {
    const authUserId = resolveUserId(req);
    const officeId = resolveOfficeId(req);
    if (!authUserId) return res.status(401).json({ error: "غير مصرح" });
    if (!officeId) return res.status(403).json({ error: "مكتب غير محدد" });
    await ensureTables();

    const rawDays = parseInt(String(req.query.days ?? "7"), 10);
    const days = isNaN(rawDays) || rawDays < 1 || rawDays > 365 ? 7 : rawDays;

    const rows = await dbRows(sql`
      SELECT * FROM events
      WHERE user_id = ${authUserId}
        AND office_id = ${officeId}
        AND start_at >= NOW()
        AND start_at <= NOW() + (${days} || ' days')::INTERVAL
      ORDER BY start_at ASC
      LIMIT 20
    `);
    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── POST /calendar/events ──────────────────────────────────────────────────
router.post("/calendar/events", requireAuthWithTenant, async (req: Request, res: Response) => {
  try {
    const authUserId = resolveUserId(req);
    const officeId = resolveOfficeId(req);
    if (!authUserId) return res.status(401).json({ error: "غير مصرح" });
    if (!officeId) return res.status(403).json({ error: "مكتب غير محدد" });
    await ensureTables();

    const {
      title, eventType = "other", startAt, endAt,
      allDay = false, caseId, clientId, location, description, reminders = [],
      clientVisible = false,
    } = req.body;

    if (!title || !startAt) {
      return res.status(400).json({ error: "title وstartAt مطلوبان" });
    }

    const id = randomUUID();
    await db.execute(sql`
      INSERT INTO events
        (id, user_id, office_id, title, event_type, start_at, end_at, all_day,
         case_id, client_id, location, description, status, client_visible, created_at, updated_at)
      VALUES
        (${id}, ${authUserId}, ${officeId}, ${title}, ${eventType},
         ${startAt}::timestamptz,
         ${endAt ? endAt : null}::timestamptz,
         ${allDay}, ${caseId ?? null}, ${clientId ?? null},
         ${location ?? null}, ${description ?? null},
         'upcoming', ${!!clientVisible}, NOW(), NOW())
    `);

    for (const rem of reminders as { minutesBefore: number; email?: string }[]) {
      const remId = randomUUID();
      await db.execute(sql`
        INSERT INTO event_reminders
          (id, event_id, notify_before_minutes, notification_type, sent, email, created_at)
        VALUES
          (${remId}, ${id}, ${rem.minutesBefore ?? 60}, 'email',
           false, ${rem.email ?? null}, NOW())
      `);
    }

    const rows = await dbRows(sql`
      SELECT * FROM events
      WHERE id = ${id} AND office_id = ${officeId} AND user_id = ${authUserId}
      LIMIT 1
    `);
    res.json(rows[0]);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── PUT /calendar/events/:id ───────────────────────────────────────────────
router.put("/calendar/events/:id", requireAuthWithTenant, async (req: Request, res: Response) => {
  try {
    const authUserId = resolveUserId(req);
    const officeId = resolveOfficeId(req);
    if (!authUserId) return res.status(401).json({ error: "غير مصرح" });
    if (!officeId) return res.status(403).json({ error: "مكتب غير محدد" });
    await ensureTables();

    const { id } = req.params as Record<string, string>;
    const existing = await loadOwnedEvent(id, authUserId, officeId);
    if (!existing.length) return res.status(404).json({ error: "الحدث غير موجود" });

    const {
      title, eventType, startAt, endAt, allDay,
      caseId, clientId, location, description, status, clientVisible,
    } = req.body;

    await db.execute(sql`
      UPDATE events SET
        title       = COALESCE(${title ?? null}, title),
        event_type  = COALESCE(${eventType ?? null}, event_type),
        start_at    = COALESCE(${startAt ? startAt : null}::timestamptz, start_at),
        end_at      = COALESCE(${endAt   ? endAt   : null}::timestamptz, end_at),
        all_day     = COALESCE(${allDay  ?? null}, all_day),
        case_id     = COALESCE(${caseId  ?? null}, case_id),
        client_id   = COALESCE(${clientId ?? null}, client_id),
        location    = COALESCE(${location ?? null}, location),
        description = COALESCE(${description ?? null}, description),
        status      = COALESCE(${status  ?? null}, status),
        client_visible = COALESCE(${clientVisible ?? null}, client_visible),
        updated_at  = NOW()
      WHERE id = ${id}
        AND user_id = ${authUserId}
        AND office_id = ${officeId}
    `);

    const updated = await loadOwnedEvent(id, authUserId, officeId);
    res.json(updated[0] ?? { error: "not found" });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── DELETE /calendar/events/:id ────────────────────────────────────────────
router.delete("/calendar/events/:id", requireAuthWithTenant, async (req: Request, res: Response) => {
  try {
    const authUserId = resolveUserId(req);
    const officeId = resolveOfficeId(req);
    if (!authUserId) return res.status(401).json({ error: "غير مصرح" });
    if (!officeId) return res.status(403).json({ error: "مكتب غير محدد" });
    await ensureTables();

    const { id } = req.params as Record<string, string>;
    const existing = await loadOwnedEvent(id, authUserId, officeId);
    if (!existing.length) return res.status(404).json({ error: "الحدث غير موجود" });

    await db.execute(sql`
      DELETE FROM event_reminders
      WHERE event_id = ${id}
        AND EXISTS (
          SELECT 1 FROM events e
          WHERE e.id = ${id}
            AND e.user_id = ${authUserId}
            AND e.office_id = ${officeId}
        )
    `);
    await db.execute(sql`
      DELETE FROM events
      WHERE id = ${id}
        AND user_id = ${authUserId}
        AND office_id = ${officeId}
    `);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── GET /calendar/reminders ─────────────────────────────────────────────────
router.get("/calendar/reminders", requireAuthWithTenant, async (req: Request, res: Response) => {
  try {
    const authUserId = resolveUserId(req);
    const officeId = resolveOfficeId(req);
    if (!authUserId) return res.status(401).json({ error: "غير مصرح" });
    if (!officeId) return res.status(403).json({ error: "مكتب غير محدد" });
    await ensureTables();

    const { eventId } = req.query as Record<string, string>;
    if (!eventId) return res.json([]);

    const evt = await loadOwnedEvent(eventId, authUserId, officeId);
    if (!evt.length) return res.status(403).json({ error: "غير مصرح" });

    const rows = await dbRows(sql`
      SELECT * FROM event_reminders
      WHERE event_id = ${eventId}
      ORDER BY notify_before_minutes ASC
    `);
    res.json(rows);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ─── /api/appointments aliases (task contract) ───────────────────────────────
router.get("/appointments",              async (req, res, next) => { (req as any).url = "/calendar/events";             return (router as any).handle(req, res, next); });
router.post("/appointments",             async (req, res, next) => { (req as any).url = "/calendar/events";             return (router as any).handle(req, res, next); });
router.put("/appointments/:id",          async (req, res, next) => { (req as any).url = `/calendar/events/${(req as any).params.id}`; return (router as any).handle(req, res, next); });
router.delete("/appointments/:id",       async (req, res, next) => { (req as any).url = `/calendar/events/${(req as any).params.id}`; return (router as any).handle(req, res, next); });

export default router;
