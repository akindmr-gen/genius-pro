"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RefreshCw, X } from "lucide-react";
import { api, fmtDate, fmtIban, fmtMoney } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Pager } from "@/components/data-table";
import { Badge, Button, Input, PageHeader, Select, cx } from "@/components/ui";

const TABS = [
  ["all", "Tümü", "All"], ["open", "Açık işlemler", "Open"], ["mine", "Bende bekleyenler", "Assigned to me"],
  ["refunded", "İade edilen yatırımlar", "Refunded deposits"], ["returned", "Geri dönen çekimler", "Returned withdrawals"],
  ["expired", "Süresi dolan yatırımlar", "Expired deposits"], ["unknown", "Sonucu belirsiz çekimler", "Unknown withdrawals"],
  ["awaiting_proof", "Kanıt bekleyen çekimler", "Awaiting proof"], ["risk_review", "Risk incelemesinde", "Risk review"],
] as const;
const STATUSES = ["CREATED", "PENDING", "PROCESSING", "AWAITING_PROOF", "SUCCEEDED", "FAILED", "EXPIRED", "CANCELLED", "REFUNDED", "RETURNED", "UNKNOWN"];

export default function TransactionsPage() {
  const { t, locale } = useI18n();
  const loc = locale === "tr" ? "tr-TR" : "en-GB";
  const [tab, setTab] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState({ from: "", to: "", q: "" });
  const [applied, setApplied] = useState(draft);
  const [cf, setCf] = useState({ type: "", name: "", amountMin: "", iban: "", providerId: "", merchantId: "", status: "", riskStatus: "" });
  const [selected, setSelected] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["tx", tab, page, applied, cf],
    queryFn: () => api("/transactions", { query: { tab, page, pageSize: 50, from: applied.from || undefined, to: applied.to || undefined, q: applied.q.length >= 3 ? applied.q : undefined, ...cf } }),
    refetchInterval: 30_000,
  });
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => api<any[]>("/providers") });
  const merchants = useQuery({ queryKey: ["merchants-all"], queryFn: () => api("/merchants", { query: { pageSize: 200 } }) });
  const set = (k: keyof typeof cf) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setCf({ ...cf, [k]: e.target.value }); setPage(1); };

  return (
    <div>
      <PageHeader title={locale === "tr" ? "İşlemler" : "Transactions"} subtitle={locale === "tr" ? "Tüm üye işyerleri ve sağlayıcıların yatırım ve çekimleri." : "Deposits and withdrawals across all merchants and providers."} />

      <div className="mb-4 flex flex-wrap gap-1 rounded-lg border border-line bg-panel p-1 w-fit">
        {TABS.map(([k, tr, en]) => (
          <button key={k} onClick={() => { setTab(k); setPage(1); }} className={cx("rounded-md px-3 py-1.5 text-[12px]", tab === k ? "bg-white/10 text-text ring-1 ring-line" : "text-muted hover:text-text")}>{locale === "tr" ? tr : en}</button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-line bg-panel p-4">
        <label className="grid gap-1.5"><span className="text-[12px] font-medium">{t("start")}</span><Input type="datetime-local" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></label>
        <label className="grid gap-1.5"><span className="text-[12px] font-medium">{t("end")}</span><Input type="datetime-local" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></label>
        <label className="grid flex-1 gap-1.5"><span className="text-[12px] font-medium">{t("search")}</span>
          <Input placeholder={locale === "tr" ? "İşlem no, referans, isim, IBAN, üye işyeri / sağlayıcı… (en az 3 karakter)" : "Tx #, reference, name, IBAN, merchant / provider… (min 3 chars)"} value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} onKeyDown={(e) => e.key === "Enter" && setApplied(draft)} />
        </label>
        <Button variant="primary" onClick={() => { setApplied(draft); setPage(1); }}>{t("apply")}</Button>
        <Button onClick={() => { const e = { from: "", to: "", q: "" }; setDraft(e); setApplied(e); }}>{t("clear")}</Button>
        <Button variant="outline" onClick={() => query.refetch()}><RefreshCw className={cx("size-3.5", query.isFetching && "animate-spin")} />{t("refresh")}</Button>
        <p className="w-full text-[11px] text-muted">{locale === "tr" ? "En fazla 92 gün geriye; tarih boş bırakılırsa son 24 saat gösterilir." : "Up to 92 days back; defaults to the last 24 hours."}</p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <div className="flex items-center justify-end gap-4 border-b border-line px-4 py-2 text-[12px] text-muted">
          <button className="inline-flex items-center gap-1 hover:text-text"><Download className="size-3.5" />{t("export")}</button>
        </div>
        <table className="w-full text-left">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-muted">
              {["Tarih|Date", "Referanslar|References", "Tür|Type", "Müşteri|Customer", "Tutar|Amount", "Müşteri IBAN|Customer IBAN", "Hesap|Account", "Sağlayıcı|Provider", "Üye işyeri|Merchant", "Durum|Status", "Risk|Risk", ""].map((h) => (
                <th key={h} className="px-3 pt-3 pb-2 font-semibold whitespace-nowrap">{h.split("|")[locale === "tr" ? 0 : 1]}</th>
              ))}
            </tr>
            <tr className="border-b border-line">
              <th /><th />
              <th className="px-2 pb-2"><Select value={cf.type} onChange={set("type")} className="w-24"><option value="">{t("all")}</option><option value="DEPOSIT">{t("deposit")}</option><option value="WITHDRAWAL">{t("withdrawal")}</option></Select></th>
              <th className="px-2 pb-2"><Input value={cf.name} onChange={set("name")} placeholder={locale === "tr" ? "İsim" : "Name"} className="w-32" /></th>
              <th className="px-2 pb-2"><Input value={cf.amountMin} onChange={set("amountMin")} placeholder="≥" className="w-20" /></th>
              <th className="px-2 pb-2"><Input value={cf.iban} onChange={set("iban")} placeholder={locale === "tr" ? "Tam IBAN" : "Full IBAN"} className="w-44" /></th>
              <th />
              <th className="px-2 pb-2"><Select value={cf.providerId} onChange={set("providerId")} className="w-28"><option value="">{t("all")}</option>{providers.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></th>
              <th className="px-2 pb-2"><Select value={cf.merchantId} onChange={set("merchantId")} className="w-28"><option value="">{t("all")}</option>{merchants.data?.items.map((m: any) => <option key={m.id} value={m.id}>{m.code}</option>)}</Select></th>
              <th className="px-2 pb-2"><Select value={cf.status} onChange={set("status")} className="w-28"><option value="">{t("all")}</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</Select></th>
              <th className="px-2 pb-2"><Select value={cf.riskStatus} onChange={set("riskStatus")} className="w-24"><option value="">{t("all")}</option>{["ALLOWED", "REVIEW", "BLOCKED", "NOT_CHECKED"].map((s) => <option key={s}>{s}</option>)}</Select></th>
              <th />
            </tr>
          </thead>
          <tbody>
            {query.isLoading && <tr><td colSpan={12} className="py-10 text-center text-muted">{t("loading")}</td></tr>}
            {query.data?.items.length === 0 && <tr><td colSpan={12} className="py-10 text-center text-muted">{t("noData")}</td></tr>}
            {query.data?.items.map((r: any) => (
              <tr key={r.id} className="border-b border-line/60 hover:bg-white/[0.025]">
                <td className="px-3 py-2.5 whitespace-nowrap"><button onClick={() => setSelected(r.id)} className="text-dep underline-offset-2 hover:underline">{fmtDate(r.createdAt, loc)}</button></td>
                <td className="px-3 py-2.5"><div className="num text-[11.5px]">#{r.number}</div><div className="num text-[11px] text-muted">{r.merchantRef}</div></td>
                <td className="px-3 py-2.5"><Badge value={r.type} /></td>
                <td className="px-3 py-2.5 whitespace-nowrap">{r.customerName}</td>
                <td className="num px-3 py-2.5 text-right whitespace-nowrap">{fmtMoney(r.amount, r.currency, loc)}</td>
                <td className="num px-3 py-2.5 text-[11.5px] whitespace-nowrap">{fmtIban(r.customerIban)}</td>
                <td className="px-3 py-2.5"><div className="num text-[11.5px] whitespace-nowrap">{fmtIban(r.account?.iban)}</div><div className="text-[11px] text-muted">{r.account?.holderName} · {r.account?.bank?.name}</div></td>
                <td className="px-3 py-2.5 whitespace-nowrap">{r.provider?.name} <span className="num text-[11px] text-muted">{r.provider?.code}</span></td>
                <td className="px-3 py-2.5 whitespace-nowrap">{r.merchant?.name} <span className="num text-[11px] text-muted">{r.merchant?.code}</span></td>
                <td className="px-3 py-2.5"><Badge value={r.status} /></td>
                <td className="px-3 py-2.5"><Badge value={r.riskStatus} /></td>
                <td className="px-3 py-2.5"><Button variant="outline" onClick={() => setSelected(r.id)}>{t("details")}</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {query.data && <Pager page={page} pageSize={50} total={query.data.total} onPage={setPage} />}
      {selected && <TxDrawer id={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

const NEXT: Record<string, string[]> = {
  CREATED: ["PENDING", "CANCELLED", "EXPIRED", "FAILED"], PENDING: ["PROCESSING", "AWAITING_PROOF", "SUCCEEDED", "FAILED", "EXPIRED", "CANCELLED", "UNKNOWN"],
  PROCESSING: ["SUCCEEDED", "FAILED", "AWAITING_PROOF", "UNKNOWN"], AWAITING_PROOF: ["SUCCEEDED", "FAILED", "UNKNOWN"], UNKNOWN: ["SUCCEEDED", "FAILED"],
  SUCCEEDED: ["REFUNDED", "RETURNED"], EXPIRED: ["SUCCEEDED"],
};

function TxDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { locale } = useI18n();
  const loc = locale === "tr" ? "tr-TR" : "en-GB";
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["tx", id], queryFn: () => api(`/transactions/${id}`) });
  const [status, setStatus] = useState("");
  const [note, setNote] = useState("");
  const m = useMutation({
    mutationFn: () => api(`/transactions/${id}/status`, { method: "PATCH", body: JSON.stringify({ status, note: note || undefined }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["tx"] }); setStatus(""); setNote(""); },
  });
  const tx = q.data;
  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-4 border-b border-line/60 py-2"><span className="text-muted">{k}</span><span className="text-right">{v}</span></div>;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={onClose}>
      <div className="h-full w-full max-w-xl overflow-y-auto border-l border-line bg-panel p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h2 className="text-[15px] font-semibold">#{tx?.number}</h2><button onClick={onClose}><X className="size-4" /></button></div>
        {tx && (
          <div className="space-y-5">
            <div>
              {row("Tür / Type", <Badge value={tx.type} />)}
              {row("Durum / Status", <Badge value={tx.status} />)}
              {row("Risk", <><Badge value={tx.riskStatus} /> <span className="num text-muted">{tx.riskScore}</span></>)}
              {row("Tutar / Amount", <span className="num">{fmtMoney(tx.amount, tx.currency, loc)}</span>)}
              {row("Komisyon / Fee", <span className="num">{fmtMoney(tx.feeAmount, tx.currency, loc)}</span>)}
              {row("Müşteri / Customer", tx.customerName)}
              {row("Müşteri IBAN", <span className="num">{fmtIban(tx.customerIban)}</span>)}
              {row("Üye işyeri ref", <span className="num">{tx.merchantRef}</span>)}
              {row("Sağlayıcı ref", <span className="num">{tx.providerRef}</span>)}
              {row("Hesap / Account", <span className="num">{fmtIban(tx.account?.iban)}</span>)}
            </div>

            {NEXT[tx.status] && (
              <div className="rounded-lg border border-line p-3">
                <div className="mb-2 text-[12px] font-medium">{locale === "tr" ? "Durum değiştir" : "Change status"}</div>
                <div className="flex gap-2">
                  <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-44"><option value="">—</option>{NEXT[tx.status].map((s) => <option key={s}>{s}</option>)}</Select>
                  <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={locale === "tr" ? "Not" : "Note"} className="flex-1" />
                  <Button variant="primary" disabled={!status || m.isPending} onClick={() => m.mutate()}>{locale === "tr" ? "Kaydet" : "Save"}</Button>
                </div>
                {m.error && <p className="mt-2 text-[12px] text-bad">{(m.error as Error).message}</p>}
              </div>
            )}

            <div>
              <h3 className="mb-2 text-[12.5px] font-semibold">{locale === "tr" ? "Durum geçmişi" : "Status history"}</h3>
              <ol className="space-y-2 border-l border-line pl-4">
                {tx.events.map((e: any) => (
                  <li key={e.id} className="text-[12px]"><span className="text-muted">{fmtDate(e.createdAt, loc)}</span> · {e.fromStatus ?? "∅"} → <b>{e.toStatus}</b> <span className="text-muted">({e.source})</span>{e.note && <div className="text-muted">{e.note}</div>}</li>
                ))}
              </ol>
            </div>

            <div>
              <h3 className="mb-2 text-[12.5px] font-semibold">{locale === "tr" ? "Defter kayıtları" : "Ledger postings"}</h3>
              {tx.journalEntries.length === 0 && <p className="text-[12px] text-muted">—</p>}
              {tx.journalEntries.map((j: any) => (
                <div key={j.id} className="mb-2 rounded-lg border border-line p-2.5">
                  <div className="mb-1 text-[11px] text-muted">{j.kind} · {fmtDate(j.createdAt, loc)}</div>
                  {j.postings.map((p: any) => (
                    <div key={p.id} className="num flex justify-between text-[11.5px]"><span>{p.account.code}</span><span className={Number(p.amount) >= 0 ? "text-text" : "text-muted"}>{Number(p.amount) >= 0 ? "B " : "A "}{fmtMoney(Math.abs(Number(p.amount)), p.currency, loc)}</span></div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
