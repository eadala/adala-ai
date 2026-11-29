/**
 * Explicit development sandbox entry — env-scoped, Clerk-independent.
 * Activates existing demo-login → live-demo fixtures (no real APIs).
 */
import { Link, useLocation } from "wouter";
import { FlaskConical, ShieldAlert, ArrowLeft, Play } from "lucide-react";
import {
  getDevSandboxDecision,
  markSandboxSessionActive,
  sandboxDenialMessage,
} from "@/lib/devSandboxPolicy";
import { installSandboxApiGuard } from "@/lib/sandboxApiGuard";

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";

export default function DevSandboxPage() {
  const [, nav] = useLocation();
  const decision = getDevSandboxDecision();

  if (!decision.allowed) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] flex items-center justify-center px-4"
        style={{ background: "linear-gradient(160deg,#0F1B35,#1A2744)" }}
        data-testid="dev-sandbox-denied"
      >
        <div className="max-w-md w-full rounded-2xl border border-amber-500/30 bg-amber-50 px-6 py-8 text-center shadow-xl">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-600 mb-3" />
          <h1 className="text-lg font-black text-slate-900">بيئة التطوير غير متاحة</h1>
          <p className="mt-2 text-sm text-slate-600 leading-6">
            {sandboxDenialMessage(decision.reason)}
          </p>
          <p className="mt-3 text-xs text-slate-500">
            لا يتم تجاوز مصادقة واجهات الإنتاج. استخدم Clerk على المسارات المحمية.
          </p>
          <Link href={`${BASE}/`}>
            <button className="mt-6 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white">
              <ArrowLeft className="h-4 w-4" />
              العودة للرئيسية
            </button>
          </Link>
        </div>
      </div>
    );
  }

  function enterSandbox() {
    markSandboxSessionActive();
    installSandboxApiGuard();
    nav(`${BASE}/demo-login?sandbox=1`);
  }

  return (
    <div
      dir="rtl"
      className="min-h-[100dvh] flex items-center justify-center px-4"
      style={{ background: "linear-gradient(135deg,#0F1B35 0%,#1A2744 55%,#0D1829 100%)" }}
      data-testid="dev-sandbox-entry"
    >
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-white/5 backdrop-blur-md px-6 py-8 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 shadow-lg">
          <FlaskConical className="h-7 w-7 text-white" />
        </div>
        <h1 className="text-2xl font-black text-white">بيئة تطوير عدالة (Sandbox)</h1>
        <p className="mt-3 text-sm leading-7 text-slate-300">
          معاينة وتنقّل وتحسين الواجهات دون الاعتماد على Clerk.
          البيانات اصطناعية بالكامل — بلا جلسات حقيقية وبلا وصول لواجهات API المحمية.
        </p>
        <ul className="mt-5 space-y-2 text-right text-xs text-slate-400">
          <li>• مكاتب وشخصيات وأدوار تجريبية</li>
          <li>• قضايا وعملاء ومستندات وفواتير ومهام وهمية</li>
          <li>• لا مدفوعات ولا إشعارات خارجية ولا بيانات مستأجرين حقيقية</li>
        </ul>
        <button
          type="button"
          onClick={enterSandbox}
          data-testid="dev-sandbox-enter"
          className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-black text-white hover:bg-blue-500 transition-colors"
        >
          <Play className="h-4 w-4" />
          الدخول إلى بيئة المحاكاة
        </button>
        <p className="mt-4 text-[11px] text-slate-500">
          المصدر: {decision.source === "vite_dev" ? "Vite DEV" : "VITE_ENABLE_DEV_SANDBOX"}
        </p>
      </div>
    </div>
  );
}
