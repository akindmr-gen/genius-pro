"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, fmtDate, fmtIban, fmtMoney } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Input, PageHeader } from "@/components/ui";

export default function Suspense() {
  const { locale } = useI18n();
  const tr = locale === "tr";
  const loc = tr ? "tr-TR" : "en-GB";
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["suspense"], queryFn: () => api<any[]>("/ops/suspense") });
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const refund = useMutation({ mutationFn: (id: string) => api(`/ops/suspense/${id}/refund`, { method: "POST", body: JSON.stringify({ reason: reasons[id] }) }), onSuccess: () => qc.invalidateQueries({ queryKey: ["suspense"] }) });
  return (
    <div>
      <PageHeader title={tr ? "Askıdaki paralar" : "Suspense funds"} subtitle={tr ? "Hiçbir işlemle eşleşmeyen gelen paralar. Gönderene iade talebi onaya düşer." : "Incoming funds matching no transaction. Refunds to sender require approval."} />
      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table className="w-full text-left">
          <thead><tr className="border-b border-line text-[11px] uppercase tracking-wide text-muted">{[tr ? "Tarih" : "Date", tr ? "Hareket" : "Movement", tr ? "Gönderen" : "Sender", tr ? "Tutar" : "Amount", tr ? "İadenin gideceği IBAN" : "Refund IBAN", tr ? "Durum" : "Status", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {q.data?.map((l) => (
              <tr key={l.id} className="border-b border-line/60">
                <td className="px-4 py-2.5 whitespace-nowrap">{fmtDate(l.bookedAt, loc)}</td>
                <td className="px-4 py-2.5"><div className="num text-[11.5px]">{l.externalRef}</div><div className="text-[11px] text-muted">{l.account.provider.name} · {l.description}</div></td>
                <td className="px-4 py-2.5">{l.counterName}</td>
                <td className="num px-4 py-2.5 whitespace-nowrap">{fmtMoney(l.amount, l.currency, loc)}</td>
                <td className="num px-4 py-2.5 text-[11.5px] whitespace-nowrap">{fmtIban(l.counterIban)}</td>
                <td className="px-4 py-2.5"><Badge value={l.status} t={l.status === "REFUNDED" ? "ok" : "warn"} /></td>
                <td className="px-4 py-2.5">{l.status === "SUSPENSE" && <div className="flex gap-2"><Input value={reasons[l.id] ?? ""} onChange={(e) => setReasons({ ...reasons, [l.id]: e.target.value })} placeholder={tr ? "Gerekçe" : "Reason"} className="w-40" /><Button variant="outline" disabled={(reasons[l.id] ?? "").length < 5} onClick={() => refund.mutate(l.id)}>{tr ? "İade talebi" : "Request refund"}</Button></div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
