"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, fmtDate } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Input, PageHeader, Select } from "@/components/ui";

export default function Exceptions() {
  const { locale } = useI18n();
  const tr = locale === "tr";
  const loc = tr ? "tr-TR" : "en-GB";
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["exceptions"], queryFn: () => api<any[]>("/ops/exceptions") });
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ action: "CLOSE", reason: "", accountCode: "" });
  const [err, setErr] = useState("");
  const resolve = useMutation({
    mutationFn: (id: string) => api(`/ops/exceptions/${id}/resolve`, { method: "POST", body: JSON.stringify({ ...form, accountCode: form.accountCode || undefined }) }),
    onSuccess: () => { setOpen(null); setErr(""); setForm({ action: "CLOSE", reason: "", accountCode: "" }); qc.invalidateQueries({ queryKey: ["exceptions"] }); },
    onError: (e: Error) => setErr(e.message),
  });
  const actions: [string, string, string][] = [["CLOSE", "Gerekçeyle kapat", "Close with reason"], ["PROVIDER_RECEIVABLE", "Sağlayıcı alacağı olarak kaydet", "Book as provider receivable"], ["MERCHANT_DEBIT", "Üye işyerine borç yaz", "Debit merchant"]];
  return (
    <div>
      <PageHeader title={tr ? "İstisnalar" : "Exceptions"} subtitle={tr ? "Mutabakatta ortaya çıkan sorunlu işlemler. Defteri etkileyen çözümler onaya düşer." : "Problem items from reconciliation. Ledger-affecting resolutions go to approval."} />
      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table className="w-full text-left">
          <thead><tr className="border-b border-line text-[11px] uppercase tracking-wide text-muted">{[tr ? "Oluşturulma" : "Created", tr ? "Önem" : "Severity", tr ? "Tür" : "Kind", tr ? "Ayrıntı" : "Detail", tr ? "Durum" : "Status", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {q.data?.map((e) => (
              <tr key={e.id} className="border-b border-line/60 align-top">
                <td className="px-4 py-2.5 whitespace-nowrap">{fmtDate(e.createdAt, loc)}</td>
                <td className="px-4 py-2.5"><Badge value={e.detail?.severity ?? "warning"} t={e.detail?.severity === "critical" ? "bad" : "warn"} /></td>
                <td className="num px-4 py-2.5 text-[12px]">{e.kind}</td>
                <td className="px-4 py-2.5 text-[12px] text-muted">{e.detail?.expected ? `${tr ? "beklenen" : "expected"} ${e.detail.expected} · ${tr ? "gelen" : "actual"} ${e.detail.actual}` : e.detail?.amount ? `${e.detail.amount} ${e.detail.currency}` : ""}{e.detail?.resolution && <div>→ {e.detail.resolution}: {e.detail.reason}</div>}</td>
                <td className="px-4 py-2.5"><Badge value={e.resolvedAt ? (tr ? "ÇÖZÜLDÜ" : "RESOLVED") : (tr ? "AÇIK" : "OPEN")} t={e.resolvedAt ? "ok" : "warn"} /></td>
                <td className="px-4 py-2.5">
                  {!e.resolvedAt && (open === e.id ? (
                    <div className="grid w-80 gap-2">
                      <Select value={form.action} onChange={(x) => setForm({ ...form, action: x.target.value })}>{actions.map(([k, t1, t2]) => <option key={k} value={k}>{tr ? t1 : t2}</option>)}</Select>
                      {form.action !== "CLOSE" && <Input value={form.accountCode} onChange={(x) => setForm({ ...form, accountCode: x.target.value })} placeholder={tr ? "Defter hesabı (ör. PROVIDER:PRV1:TRY)" : "Ledger account (e.g. PROVIDER:PRV1:TRY)"} />}
                      <Input value={form.reason} onChange={(x) => setForm({ ...form, reason: x.target.value })} placeholder={tr ? "Gerekçe" : "Reason"} />
                      <div className="flex gap-2"><Button variant="primary" disabled={form.reason.length < 5} onClick={() => resolve.mutate(e.id)}>{tr ? "Uygula" : "Apply"}</Button><Button onClick={() => setOpen(null)}>{tr ? "Vazgeç" : "Cancel"}</Button></div>
                      {err && <p className="text-[12px] text-bad">{err}</p>}
                    </div>
                  ) : <Button variant="outline" onClick={() => setOpen(e.id)}>{tr ? "Çöz" : "Resolve"}</Button>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
