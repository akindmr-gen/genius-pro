"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Button, Input } from "@/components/ui";

export default function Login() {
  const { t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState("admin@example.com");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const r = await api<{ token: string }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password, ...(needTotp ? { totp } : {}) }) });
      localStorage.setItem("gp_token", r.token);
      router.replace("/");
    } catch (x) {
      const m = (x as Error).message;
      if (m === "totp_required") { setNeedTotp(true); setErr(""); } else setErr(m === "invalid_credentials" ? "E-posta veya şifre hatalı" : m === "invalid_totp" ? "Doğrulama kodu hatalı" : m);
    } finally { setBusy(false); }
  }
  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(ellipse_at_top,#14b8a61a,transparent_60%)]">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-panel p-7">
        <div className="mb-2 text-center"><div className="text-[18px] font-semibold">Genius<span className="text-brand"> Pro</span></div><div className="text-[12px] text-muted">Yönetim paneli</div></div>
        <label className="grid gap-1.5"><span className="text-[12px]">{t("email")}</span><Input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
        <label className="grid gap-1.5"><span className="text-[12px]">{t("password")}</span><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
        {needTotp && <label className="grid gap-1.5"><span className="text-[12px]">Doğrulama kodu (6 hane)</span><Input value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus /></label>}
        {err && <p className="text-[12px] text-bad">{err}</p>}
        <Button variant="primary" className="w-full justify-center" disabled={busy}>{t("login")}</Button>
      </form>
    </div>
  );
}
