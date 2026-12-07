/** Canonical workspace navigation contract — single source for shell consumers. */
import type { ComponentType } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  Award,
  BarChart2,
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  Bot,
  Brain,
  BrainCircuit,
  BrainCog,
  Briefcase,
  Building2,
  CalendarDays,
  ClipboardList,
  Clock,
  Cpu,
  CreditCard,
  Crown,
  Database,
  DollarSign,
  FileSignature,
  FileText,
  FlaskConical,
  FolderOpen,
  Gavel,
  GitBranch,
  Globe,
  Handshake,
  HardDrive,
  Landmark,
  LayoutDashboard,
  LayoutIcon,
  LifeBuoy,
  Lock,
  Mail,
  MessageCircle,
  MessageSquare,
  Network,
  Palette,
  PenTool,
  Plug,
  Receipt,
  Rocket,
  Scale,
  Send,
  Settings2,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  UserCircle,
  UserCog,
  Users,
  Wallet,
  Workflow,
  Zap,
} from "lucide-react";

const MailIcon = Mail;

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<any>;
  feature?: string;
  superAdminOnly?: boolean;
  permission?: string;
  badge?: "reminders" | "messages";
  tag?: "new" | "beta" | "pro";
}

export interface NavGroup {
  groupLabel: string;
  groupIcon?: React.ComponentType<any>;
  items: NavItem[];
}

export interface NavSection {
  id: string;
  label: string;
  icon: React.ComponentType<any>;
  color: string;
  items?: NavItem[];
  groups?: NavGroup[];
  superAdminOnly?: boolean;
  standalone?: boolean;
  lockFeature?: string;
}

/* ══════════════════════════════════════════════════════════════════════════
   NAVIGATION DATA
══════════════════════════════════════════════════════════════════════════ */
export const NAV_SECTIONS: NavSection[] = [

  /* ── 1. لوحة التحكم ────────────────────────────────────────────── */
  {
    id: "dashboard",
    label: "لوحة التحكم",
    icon: LayoutDashboard,
    color: "#2563EB",
    items: [
      { href: "/dashboard",           label: "الرئيسية",              icon: LayoutDashboard },
      { href: "/firm-admin",          label: "لوحة مدير المكتب",      icon: Crown },
      { href: "/executive-dashboard", label: "لوحة القيادة التنفيذية", icon: BarChart3, superAdminOnly: true },
    ],
  },

  /* ── 2. إدارة القضايا ───────────────────────────────────────────── */
  {
    id: "cases",
    label: "إدارة القضايا",
    icon: Scale,
    color: "#6366F1",
    items: [
      { href: "/cases",             label: "القضايا",         icon: Scale },
      { href: "/hearings-calendar", label: "الجلسات",         icon: Gavel },
      { href: "/calendar",          label: "التقويم",         icon: CalendarDays, feature: "calendar" },
      { href: "/tasks",             label: "المهام",          icon: ClipboardList },
      { href: "/reminders",         label: "التذكيرات",       icon: Bell, badge: "reminders" },
      { href: "/messages",          label: "المراسلات",       icon: MessageCircle },
      { href: "/document-center",   label: "الأرشيف القضائي", icon: FolderOpen },
    ],
  },

  /* ── 3. إدارة العملاء ───────────────────────────────────────────── */
  {
    id: "crm",
    label: "إدارة العملاء",
    icon: UserCircle,
    color: "#0EA5E9",
    items: [
      { href: "/clients",       label: "العملاء",         icon: UserCircle },
      { href: "/client-portal", label: "بوابة العميل",     icon: Globe,      feature: "clientPortal" },
      { href: "/mediators",     label: "الوسطاء والوكلاء", icon: Handshake },
      { href: "/marketplace",   label: "سوق الخدمات",      icon: ShoppingBag, feature: "serviceStore" },
    ],
  },

  /* ── 4. العقود والمستندات ──────────────────────────────────────── */
  {
    id: "docs",
    label: "العقود والمستندات",
    icon: FileSignature,
    color: "#8B5CF6",
    items: [
      { href: "/contracts",          label: "العقود",              icon: Handshake },
      { href: "/documents",          label: "المستندات",           icon: BookOpen },
      { href: "/document-templates", label: "النماذج والقوالب",    icon: FileSignature },
      { href: "/letters",            label: "المراسلات الرسمية",   icon: Mail },
      { href: "/storage-settings",   label: "إدارة التخزين الذكي", icon: HardDrive },
    ],
  },

  /* ── 5. العمليات المالية (مجموعات داخلية) ──────────────────────── */
  {
    id: "finance",
    label: "العمليات المالية",
    icon: DollarSign,
    color: "#10B981",
    groups: [
      {
        groupLabel: "الإيرادات",
        groupIcon: TrendingUp,
        items: [
          { href: "/invoices",      label: "الفواتير",          icon: Receipt },
          { href: "/payment-center",label: "المدفوعات",         icon: Landmark },
          { href: "/collections",   label: "التحصيل",           icon: TrendingUp },
          { href: "/revenues",      label: "الإيرادات",         icon: TrendingUp,   permission: "financial:view" },
        ],
      },
      {
        groupLabel: "المحاسبة",
        groupIcon: BarChart2,
        items: [
          { href: "/bank-accounts",    label: "الحسابات البنكية",  icon: Landmark,       permission: "financial:view" },
          { href: "/expenses",         label: "المصروفات",         icon: TrendingDown,   permission: "financial:view" },
          { href: "/advances",         label: "السُّلف",           icon: Wallet,         permission: "financial:view" },
          { href: "/tax-settings",     label: "الضرائب",           icon: Settings2,      permission: "financial:view" },
          { href: "/enterprise-finance",label: "المحاسبة ERP",     icon: Scale },
        ],
      },
      {
        groupLabel: "التقارير",
        groupIcon: BarChart3,
        items: [
          { href: "/financial-reports",    label: "التقارير المالية",  icon: BarChart2 },
          { href: "/financial-statements", label: "القوائم المالية",   icon: Scale },
          { href: "/cashflow",             label: "التدفقات النقدية",  icon: ArrowRightLeft, permission: "financial:view" },
          { href: "/financial-intelligence",label: "الذكاء المالي",    icon: BrainCircuit },
          { href: "/financial-core",       label: "المحرك المالي",     icon: BarChart3 },
          { href: "/finance",              label: "مركز المالية",      icon: DollarSign },
          { href: "/billing",              label: "الاشتراك والباقات", icon: CreditCard },
        ],
      },
    ],
  },

  /* ── 6. مركز الذكاء الاصطناعي (مجموعات داخلية) ────────────────── */
  {
    id: "ai",
    label: "مركز الذكاء الاصطناعي",
    icon: Sparkles,
    color: "#7C3AED",
    groups: [
      {
        groupLabel: "لوحة الذكاء",
        groupIcon: BrainCircuit,
        items: [
          { href: "/ai-hub",    label: "مركز الذكاء",           icon: BrainCircuit, feature: "ai" },
          { href: "/ai-coo",    label: "المدير التنفيذي الذكي", icon: Brain,         feature: "ai" },
          { href: "/ai-copilot",label: "المساعد القانوني",       icon: Bot,           feature: "ai", tag: "new" },
        ],
      },
      {
        groupLabel: "الوكلاء الذكيون",
        groupIcon: Workflow,
        items: [
          { href: "/legal-ai",            label: "كتابة المذكرات",       icon: PenTool,   feature: "ai" },
          { href: "/judge-prep",          label: "محاكاة المرافعة",      icon: Gavel,     feature: "ai" },
          { href: "/ai-workflow-builder", label: "بناء سير العمل",       icon: GitBranch, superAdminOnly: true },
        ],
      },
      {
        groupLabel: "الأتمتة والنماذج",
        groupIcon: FlaskConical,
        items: [
          { href: "/financial-intelligence", label: "الذكاء المالي",    icon: TrendingUp },
        ],
      },
    ],
  },

  /* ── 7. عدالة إفلاس (Standalone) ──────────────────────────────── */
  {
    id: "bankruptcy",
    label: "عدالة إفلاس",
    icon: Landmark,
    color: "#DC2626",
    standalone: true,
    lockFeature: "bankruptcy",
    items: [
      { href: "/bankruptcy",           label: "لوحة الإفلاس",   icon: Landmark },
      { href: "/bankruptcy/cases",     label: "قضايا الإفلاس",  icon: Scale },
      { href: "/bankruptcy/creditors", label: "الدائنون",       icon: Users },
      { href: "/bankruptcy/assets",    label: "الأصول والتصفية", icon: Database },
      { href: "/bankruptcy/reports",   label: "التقارير",        icon: FileText },
    ],
  },

  /* ── 8. مركز الاتصالات ─────────────────────────────────────────── */
  {
    id: "comms",
    label: "مركز الاتصالات",
    icon: MessageCircle,
    color: "#3B82F6",
    items: [
      { href: "/email-notifications",   label: "البريد الإلكتروني",  icon: MailIcon },
      { href: "/whatsapp-settings",     label: "واتساب",             icon: MessageSquare },
      { href: "/telegram-settings",     label: "تيليجرام",           icon: Send },
      { href: "/notification-settings", label: "الإشعارات",          icon: BellRing },
      { href: "/integrations",          label: "التكاملات والـ API",  icon: Plug },
      { href: "/website-builder",       label: "منشئ المواقع",        icon: LayoutIcon,  feature: "website" },
      { href: "/office-management",     label: "إدارة المكتب الرقمي", icon: Globe,       feature: "website" },
      { href: "/support",               label: "الدعم الفني",         icon: LifeBuoy },
    ],
  },

  /* ── 9. رأس المال البشري ────────────────────────────────────────── */
  {
    id: "hr",
    label: "رأس المال البشري",
    icon: Users,
    color: "#F59E0B",
    items: [
      { href: "/hr-enterprise", label: "HR المؤسسي",          icon: Shield },
      { href: "/hr-center",     label: "مركز الموارد البشرية", icon: Award },
      { href: "/hr-systems",    label: "أنظمة HR",             icon: Building2 },
      { href: "/employees",     label: "الموظفون",             icon: UserCog },
      { href: "/attendance",    label: "الحضور والانصراف",     icon: Clock },
      { href: "/leaves",        label: "الإجازات",             icon: CalendarDays },
      { href: "/payroll",       label: "الرواتب",              icon: DollarSign, permission: "payroll:view" },
      { href: "/warnings",      label: "التحقيقات والإنذارات", icon: AlertTriangle },
      { href: "/org-structure", label: "الهيكل الوظيفي",      icon: Network },
    ],
  },

  /* ── 10. التحليلات والحوكمة ─────────────────────────────────────── */
  {
    id: "analytics",
    label: "التحليلات والحوكمة",
    icon: BarChart3,
    color: "#EC4899",
    items: [
      { href: "/analytics",       label: "تحليلات الأداء",     icon: BarChart3,    feature: "advancedReports" },
      { href: "/risk-management", label: "إدارة المخاطر",      icon: AlertTriangle, feature: "advancedReports" },
      { href: "/activity-stream", label: "نبض النظام",          icon: Activity },
      { href: "/audit-logs",      label: "سجل المراقبة",        icon: FileText },
      { href: "/compliance",      label: "الامتثال والحوكمة",   icon: Shield },
      { href: "/login-tracking",  label: "تتبع الدخول",         icon: Lock },
      { href: "/team",            label: "الصلاحيات والأدوار",  icon: Shield },
      { href: "/users",           label: "المستخدمون",          icon: Users,        permission: "users:view" },
      { href: "/office-settings", label: "إعدادات المكتب",      icon: Building2,    permission: "settings:view" },
      { href: "/theme-builder",   label: "هوية المكتب البصرية", icon: Palette },
      { href: "/backup",          label: "النسخ الاحتياطي",     icon: Database },
      { href: "/branches",        label: "الفروع",              icon: GitBranch },
    ],
  },

  /* ── 11. Justice Legal World Model (مجموعات) ────────────────────── */
  {
    id: "jlwm",
    label: "مركز القيادة القانونية",
    icon: BrainCircuit,
    color: "#6366F1",
    groups: [
      {
        groupLabel: "Dashboard",
        groupIcon: LayoutDashboard,
        items: [
          { href: "/jlwm", label: "مركز القيادة القانونية", icon: Brain },
        ],
      },
      {
        groupLabel: "Intelligence",
        groupIcon: Sparkles,
        items: [
          { href: "/jlwm/world-state",             label: "العالم القانوني",    icon: Globe },
          { href: "/jlwm/memory-graph",            label: "الذاكرة القانونية",  icon: Network },
          { href: "/jlwm/predictions",             label: "محرك التنبؤ",        icon: Sparkles },
          { href: "/jlwm/litigation-intelligence", label: "ذكاء المرافعة",      icon: Shield },
          { href: "/jlwm/future-explorer",         label: "مستكشف المستقبل",    icon: TrendingUp },
        ],
      },
      {
        groupLabel: "Command Center",
        groupIcon: Cpu,
        items: [
          { href: "/jlwm/command",                label: "مركز القيادة",         icon: Cpu },
          { href: "/jlwm/executive-intelligence", label: "الذكاء التنفيذي",      icon: Crown },
          { href: "/jlwm/legal-coo",              label: "المدير التشغيلي",      icon: BrainCog },
          { href: "/jlwm/simulation",             label: "محاكاة السيناريوهات", icon: Zap },
        ],
      },
      {
        groupLabel: "Analytics",
        groupIcon: BarChart3,
        items: [
          { href: "/jlwm/prediction-accuracy", label: "مركز الموثوقية",         icon: Target },
          { href: "/jlwm/reliability",         label: "التحقق والتدقيق",         icon: ShieldCheck },
          { href: "/jlwm/enterprise",          label: "التقرير المؤسسي الشامل", icon: Award },
        ],
      },
    ],
  },

  /* ── 12. إدارة المنصة — SA Only (مجموعات) ─────────────────────── */
  {
    id: "superadmin",
    label: "إدارة المنصة",
    icon: Shield,
    color: "#EF4444",
    superAdminOnly: true,
    groups: [
      {
        groupLabel: "الإدارة العامة",
        groupIcon: Shield,
        items: [
          { href: "/super-admin",        label: "لوحة المشرف العام",    icon: Shield },
          { href: "/executive-dashboard",label: "القيادة التنفيذية",    icon: Crown },
          { href: "/studio",             label: "مركز الاستوديو",        icon: Cpu },
        ],
      },
      {
        groupLabel: "الأمان والصلاحيات",
        groupIcon: ShieldCheck,
        items: [
          { href: "/zero-trust",  label: "Zero Trust Shield",      icon: ShieldCheck },
          { href: "/hardening",   label: "قفل الإنتاج",             icon: Shield },
          { href: "/isolation",   label: "عزل المستأجرين",          icon: Lock },
          { href: "/soc",         label: "مركز العمليات الأمنية",   icon: Shield },
          { href: "/prevention",  label: "منع الانهيار",            icon: AlertTriangle },
        ],
      },
      {
        groupLabel: "البنية التحتية",
        groupIcon: Cpu,
        items: [
          { href: "/legal-os",          label: "نظام التشغيل القانوني", icon: Cpu },
          { href: "/production-launch", label: "مركز إطلاق الإنتاج",   icon: Rocket },
          { href: "/launch-gate",       label: "بوابة الانطلاقة",       icon: Sparkles },
          { href: "/self-healing",      label: "الإصلاح الذاتي",        icon: Activity },
        ],
      },
      {
        groupLabel: "المراقبة والتنبيهات",
        groupIcon: Activity,
        items: [
          { href: "/monitoring", label: "مركز المراقبة",   icon: Activity },
          { href: "/alerts",     label: "التنبيهات الذكية", icon: Bell },
        ],
      },
      {
        groupLabel: "المالية والتقارير",
        groupIcon: DollarSign,
        items: [
          { href: "/financial-engine",  label: "المحرك المالي",    icon: DollarSign },
          { href: "/finance-dashboard", label: "التقارير المالية", icon: BarChart2 },
          { href: "/audit-center",      label: "التدقيق المؤسسي",  icon: FileText },
        ],
      },
      {
        groupLabel: "أدوات المطور",
        groupIcon: Briefcase,
        items: [
          { href: "/engineering-center", label: "مركز الهندسة",      icon: Briefcase },
          { href: "/ai-command-center",  label: "مركز قيادة الذكاء", icon: Bot },
        ],
      },
    ],
  },
];

export interface Workspace {
  id: string;
  label: string;
  icon: ComponentType<any>;
  color: string;
  sections: string[];
}

export const WORKSPACES: Workspace[] = [
  { id: "litigation", label: "التقاضي", icon: Scale, color: "#6366F1", sections: ["dashboard", "cases", "crm", "docs", "ai"] },
  { id: "contracts", label: "العقود", icon: FileSignature, color: "#8B5CF6", sections: ["docs", "crm", "finance"] },
  { id: "finance", label: "المالية", icon: DollarSign, color: "#10B981", sections: ["finance", "analytics"] },
  { id: "hr", label: "الموارد البشرية", icon: Users, color: "#F59E0B", sections: ["hr", "analytics"] },
  { id: "ai", label: "الذكاء", icon: Sparkles, color: "#7C3AED", sections: ["ai", "jlwm"] },
  { id: "admin", label: "الإدارة", icon: Shield, color: "#EF4444", sections: ["dashboard", "analytics", "superadmin"] },
];

/** Primary hub entry per section for mobile "more" navigation. */
export function getMobileNavHubs() {
  return NAV_SECTIONS.map((s) => {
    const first =
      s.items?.[0] ??
      s.groups?.flatMap((g) => g.items)?.[0];
    return {
      id: s.id,
      label: s.label,
      icon: s.icon,
      href: first?.href ?? "/dashboard",
      color: s.color,
      superAdminOnly: s.superAdminOnly,
      badge: first?.badge,
    };
  });
}

/** Flattened command-palette navigation from the same contract. */
export function getCommandNavItems() {
  const items: { label: string; href: string; icon: ComponentType<any>; group: string }[] = [];
  for (const s of NAV_SECTIONS) {
    if (s.superAdminOnly) continue;
    const push = (label: string, href: string, icon: ComponentType<any>) => {
      items.push({ label, href, icon, group: s.label });
    };
    for (const it of s.items ?? []) {
      if (!it.superAdminOnly) push(it.label, it.href, it.icon);
    }
    for (const g of s.groups ?? []) {
      for (const it of g.items) {
        if (!it.superAdminOnly) push(it.label, it.href, it.icon);
      }
    }
  }
  return items;
}
