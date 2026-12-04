"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, fmtDate, fmtIban, fmtMoney } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, PageHeader } from "@/components/ui";

export default function Matching() {
  const { locale } = useI18n();
  const tr = locale === "tr";
  const loc = tr ? "tr-TR" : "en-GB";
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["matching"], queryFn: () => api("/ops/match-suggestions"), refetchInterval: 30_000 });
  const decide = useMutation({ mutationFn: ({ id, accept }: { id: string; accept: boolean }) => api(`/ops/match-suggestions/${id}/decide`, { method: "POST", body: JSON.stringify({ accept }) }), onSuccess: () => qc.invalidateQueries({ queryKey: ["matching"] }) });
  const th = "px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-muted";
  return (
    <div className="space-y-4">
      <PageHeader title={tr ? "Hareket eşleştirme önerileri" : "Match suggestions"} subtitle={tr ? "Banka hareketleriyle işlemler arasındaki önerilen eşleşmeleri onaylayın ya da reddedin." : "Confirm or reject suggested matches between bank movements and transactions."} />
      <Card title={tr ? "Talepli yatırım eşleştirme önerileri" : "Deposit match suggestions"}>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b border-line">{[tr ? "Sağlayıcı" : "Provider", tr ? "Hareket" : "Movement", tr ? "Gönderen" : "Sender", tr ? "Tutar" : "Amount", tr ? "Önerilen yatırım" : "Suggested deposit", tr ? "Skor" : "Score", ""].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody>
              {q.data?.suggested.map((l: any) => l.matches.map((m: any) => (
                <tr key={m.id} className="border-b border-line/60">
                  <td className="px-3 py-2.5">{l.account.provider.name}</td>
                  <td className="px-3 py-2.5"><div className="num text-[11.5px]">{l.externalRef}</div><div className="text-[11px] text-muted">{fmtDate(l.bookedAt, loc)}</div></td>
                  <td className="px-3 py-2.5"><div>{l.counterName}</div><div className="num text-[11px] text-muted">{fmtIban(l.counterIban)}</div></td>
                  <td className="num px-3 py-2.5 whitespace-nowrap">{fmtMoney(l.amount, l.currency, loc)}</td>
                  <td className="px-3 py-2.5"><div className="num text-[11.5px]">#{m.transaction.number} · {m.transaction.merchantRef}</div><div className="text-[11px] text-muted">{m.transaction.customerName} · {fmtMoney(m.transaction.amount, l.currency, loc)} · {m.transaction.status}</div></td>
                  <td className="px-3 py-2.5"><Badge value={`%${m.score}`} t={m.score >= 80 ? "ok" : "warn"} /></td>
                  <td className="px-3 py-2.5 whitespace-nowrap"><Button variant="outline" onClick={() => decide.mutate({ id: m.id, accept: false })}>{tr ? "Reddet" : "Reject"}</Button> <Button variant="primary" onClick={() => decide.mutate({ id: m.id, accept: true })}>{tr ? "Eşleştir" : "Match"}</Button></td>
                </tr>
              )))}
              {q.data?.suggested.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-muted">—</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title={tr ? "Eşi bulunamayan hareketler" : "Unmatched movements"}>
        {q.data?.unmatched.map((l: any) => (
          <div key={l.id} className="flex flex-wrap justify-between gap-3 border-b border-line/60 py-2 text-[12px]">
            <span>{l.account.provider.name} · <span className="num">{l.externalRef}</span> · {l.counterName}</span>
            <span className="num">{fmtMoney(l.amount, l.currency, loc)} <span className="text-muted">· {fmtDate(l.bookedAt, loc)}</span></span>
          </div>
        ))}
      </Card>
    </div>
  );
}
