/**
 * Shared entity-context navigation for workspace shell (desktop + mobile).
 * Links must resolve to existing App routes — no invented nested paths.
 * Case workspace is a single page; section targets use hash anchors.
 */
import type { ComponentType } from "react";
import {
  Activity,
  BookOpen,
  Clock,
  FileSignature,
  FileText,
  Gavel,
  LayoutDashboard,
  MessageCircle,
  Receipt,
  Scale,
  UserCircle,
  UserCog,
} from "lucide-react";

export type EntityType = "case" | "client" | "contract" | "document" | "invoice" | "employee";

export interface EntityLink {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

export interface EntityContext {
  type: EntityType;
  id: string;
  label: string;
  color: string;
  headerIcon: ComponentType<{ className?: string; style?: React.CSSProperties }>;
  links: EntityLink[];
}

const PLURAL: Record<EntityType, string> = {
  case: "cases",
  client: "clients",
  contract: "contracts",
  document: "documents",
  invoice: "invoices",
  employee: "employees",
};

function caseLinks(base: string): EntityLink[] {
  return [
    { href: base, label: "نظرة عامة", icon: LayoutDashboard },
    { href: `${base}#case-documents`, label: "المستندات", icon: BookOpen },
    { href: `${base}#case-hearings`, label: "الجلسات", icon: Gavel },
    { href: `${base}#case-timeline`, label: "السجل", icon: Activity },
    { href: `${base}#case-messages`, label: "المراسلات", icon: MessageCircle },
    { href: `${base}#case-tasks`, label: "المهام", icon: Clock },
  ];
}

/** Only overview for entities without nested App routes (avoid dead links). */
function overviewOnly(
  base: string,
  label: string,
  icon: EntityLink["icon"],
): EntityLink[] {
  return [{ href: base, label, icon }];
}

export function detectEntityContext(location: string): EntityContext | null {
  const path = location.split("?")[0].split("#")[0];
  const patterns: Array<{ regex: RegExp; type: EntityType; skip: string[] }> = [
    { regex: /^\/cases\/([^/]+)/, type: "case", skip: ["new", "import"] },
    { regex: /^\/clients\/([^/]+)/, type: "client", skip: ["new"] },
    { regex: /^\/contracts\/([^/]+)/, type: "contract", skip: ["new"] },
    { regex: /^\/documents\/([^/]+)/, type: "document", skip: ["new"] },
    { regex: /^\/invoices\/([^/]+)/, type: "invoice", skip: ["new"] },
    { regex: /^\/employees\/([^/]+)/, type: "employee", skip: ["new"] },
  ];

  for (const p of patterns) {
    const m = path.match(p.regex);
    if (!m) continue;
    const id = m[1];
    if (p.skip.includes(id)) continue;
    const base = `/${PLURAL[p.type]}/${id}`;

    const configs: Record<EntityType, Omit<EntityContext, "id">> = {
      case: {
        type: "case",
        label: "القضية النشطة",
        color: "#6366F1",
        headerIcon: Scale,
        links: caseLinks(base),
      },
      client: {
        type: "client",
        label: "العميل النشط",
        color: "#0EA5E9",
        headerIcon: UserCircle,
        links: [
          ...overviewOnly(base, "نظرة عامة", LayoutDashboard),
          { href: "/cases", label: "القضايا", icon: Scale },
          { href: "/contracts", label: "العقود", icon: FileSignature },
          { href: "/invoices", label: "الفواتير", icon: Receipt },
          { href: "/documents", label: "المستندات", icon: BookOpen },
          { href: "/messages", label: "المراسلات", icon: MessageCircle },
        ],
      },
      contract: {
        type: "contract",
        label: "العقد النشط",
        color: "#8B5CF6",
        headerIcon: FileSignature,
        links: overviewOnly(base, "نظرة عامة", LayoutDashboard),
      },
      document: {
        type: "document",
        label: "المستند النشط",
        color: "#6B7280",
        headerIcon: FileText,
        links: overviewOnly(base, "عرض المستند", BookOpen),
      },
      invoice: {
        type: "invoice",
        label: "الفاتورة النشطة",
        color: "#EC4899",
        headerIcon: Receipt,
        links: overviewOnly(base, "تفاصيل الفاتورة", Receipt),
      },
      employee: {
        type: "employee",
        label: "الموظف النشط",
        color: "#F59E0B",
        headerIcon: UserCog,
        links: overviewOnly(base, "نظرة عامة", LayoutDashboard),
      },
    };

    return { id, ...configs[p.type] };
  }
  return null;
}

/** Active match for entity links that may include a hash. */
export function isEntityLinkActive(location: string, href: string, hash?: string): boolean {
  const path = location.split("?")[0].split("#")[0];
  const [hrefPath, hrefHash] = href.split("#");
  if (path !== hrefPath) return false;
  const currentHash = (hash ?? (typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "")).replace(/^#/, "");
  if (!hrefHash) return !currentHash || currentHash.length === 0;
  return currentHash === hrefHash;
}
