import { pgTable, serial, text, date, boolean, timestamp } from "drizzle-orm/pg-core";

/** Matches boot-created reminders and migration 062. cases.id is TEXT. */
export const remindersTable = pgTable("reminders", {
  id:        serial("id").primaryKey(),
  officeId:  text("office_id").notNull().default("default"),
  title:     text("title").notNull(),
  body:      text("body"),
  dueDate:   date("due_date"),
  dueTime:   text("due_time"),
  priority:  text("priority").notNull().default("medium"),
  category:  text("category").notNull().default("general"),
  caseId:    text("case_id"),
  done:      boolean("done").notNull().default(false),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
