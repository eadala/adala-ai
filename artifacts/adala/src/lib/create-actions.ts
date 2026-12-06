/**
 * Canonical create / quick-action destinations shared by command-bar and mobile FAB.
 * Hearing create is case-scoped — omit create-labeled hearing shortcuts.
 */
import type { ComponentType } from "react";
import {
  Bot,
  ClipboardList,
  FileSignature,
  FileText,
  MessageCircle,
  Receipt,
  Scale,
  UserCircle,
} from "lucide-react";

export interface CreateAction {
  id: string;
  label: string;
  href: string;
  color: string;
  hint?: string;
  feature?: string;
  permission?: string;
  icon: ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

export const CREATE_ACTIONS: CreateAction[] = [
  { id: "new-case", label: "قضية جديدة", icon: Scale, href: "/cases/new", color: "#6366F1", hint: "أضف ملف قضائي جديد" },
  { id: "new-client", label: "عميل جديد", icon: UserCircle, href: "/clients/new", color: "#0EA5E9", hint: "سجّل بيانات موكل" },
  { id: "new-contract", label: "عقد جديد", icon: FileSignature, href: "/contracts/new", color: "#8B5CF6" },
  { id: "new-task", label: "مهمة جديدة", icon: ClipboardList, href: "/tasks?new=1", color: "#10B981" },
  { id: "new-document", label: "مستند جديد", icon: FileText, href: "/documents/new", color: "#6B7280" },
  { id: "new-invoice", label: "فاتورة جديدة", icon: Receipt, href: "/invoices/new", color: "#EC4899", permission: "financial:view", hint: "إصدار فاتورة" },
  { id: "new-message", label: "مراسلة جديدة", icon: MessageCircle, href: "/messages?new=1", color: "#3B82F6" },
  { id: "ai-assistant", label: "المساعد القانوني", icon: Bot, href: "/ai-hub", color: "#7C3AED", feature: "ai" },
];

/** Compact create set for command palette primary group. */
export const COMMAND_CREATE_ACTIONS = CREATE_ACTIONS.filter((a) =>
  ["new-case", "new-client", "new-invoice"].includes(a.id),
);
