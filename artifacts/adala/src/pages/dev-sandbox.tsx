/**
 * Seamless sandbox entry — env-scoped, Clerk-independent.
 * When allowed: activate persisted prefs and go straight to the synthetic dashboard.
 * No repeated welcome / confirmation screen in the normal flow.
 */
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { ShieldAlert, ArrowLeft, Loader2 } from "lucide-react";
import {
  getDevSandboxDecision,
  markSandboxSessionActive,
  sandboxDenialMessage,
  sandboxWorkspacePath,
} from "@/lib/devSandboxPolicy";
import { installSandboxApiGuard } from "@/lib/sandboxApiGuard";

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";

export default function DevSandboxPage() {
  const [, nav] = useLocation();
  const decision = getDevSandboxDecision();
  const [denied] = useState(() => !decision.allowed);

  useEffect(() => {
    if (!decision.allowed) return;
    const state = markSandboxSessionActive();
    installSandboxApiGuard();
    // Replace so Back does not return to a useless /sandbox interstitial.
    nav(sandboxWorkspacePath(BASE, state), { replace: true });
  }, [decision.allowed, nav]);

  if (denied && !decision.allowed) {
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

  return (
    <div
      dir="rtl"
      className="min-h-[100dvh] flex flex-col items-center justify-center gap-3"
      style={{ background: "#0F1B35" }}
      data-testid="dev-sandbox-redirecting"
    >
      <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
      <p className="text-sm text-slate-300">جارٍ فتح لوحة التطوير…</p>
    </div>
  );
}
