"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Button, Card, Input, PageHeader } from "@/components/ui";

export default function Security() {
  const tr = useI18n().locale === "tr";
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: () => api("/auth/me") });
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const start = useMutation({ mutationFn: () => api("/auth/2fa/setup", { method: "POST" }), onSuccess: async (r: any) => setSetup({ secret: r.secret, qr: await QRCode.toDataURL(r.otpauth, { margin: 1, width: 200 }) }) });
  const enable = useMutation({ mutationFn: () => api("/auth/2fa/enable", { method: "POST", body: JSON.stringify({ code }) }), onSuccess: () => { setSetup(null); setMsg(tr ? "İki adımlı doğrulama etkinleştirildi." : "Two-factor authentication enabled."); qc.invalidateQueries({ queryKey: ["me"] }); }, onError: () => setMsg(tr ? "Kod hatalı, tekrar deneyin." : "Invalid code, try again.") });
  return (
    <div className="space-y-4">
      <PageHeader title={tr ? "Hesap güvenliği" : "Account security"} subtitle={tr ? "İki adımlı doğrulama (TOTP): Google Authenticator, 1Password vb. uygulamalarla çalışır." : "Two-factor authentication (TOTP): works with Google Authenticator, 1Password, etc."} />
      <Card title={tr ? "İki adımlı doğrulama" : "Two-factor authentication"}>
        {me.data?.totpEnabled ? (
          <p className="flex items-center gap-2 text-ok"><ShieldCheck className="size-4" />{tr ? "Etkin. Sıfırlamak için bir yöneticiye başvurun." : "Enabled. Ask an administrator to reset it."}</p>
        ) : setup ? (
          <div className="flex flex-wrap items-start gap-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="QR" className="rounded-lg bg-white p-2" />
            <div className="space-y-3">
              <p className="text-muted">{tr ? "QR kodu uygulamanızla okutun ya da anahtarı elle girin:" : "Scan the QR code or enter the key manually:"}</p>
              <p className="num break-all text-[12px]">{setup.secret}</p>
              <div className="flex gap-2"><Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="123456" className="w-32" /><Button variant="primary" disabled={code.length !== 6} onClick={() => enable.mutate()}>{tr ? "Doğrula ve etkinleştir" : "Verify & enable"}</Button></div>
            </div>
          </div>
        ) : (
          <Button variant="primary" onClick={() => start.mutate()}>{tr ? "Kurulumu başlat" : "Start setup"}</Button>
        )}
        {msg && <p className="mt-3 text-[12px] text-muted">{msg}</p>}
      </Card>
    </div>
  );
}
