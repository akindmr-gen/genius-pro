"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { api, fmtDate, fmtIban, fmtMoney } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { AXIS, DEP, tooltipStyle } from "@/lib/chart";
import { Badge, Button, Card, Input, Select } from "./ui";

type Kind = "merchants" | "providers";

export function OrgDetail({ kind, id }: { kind: Kind; id: string }) {
  const { locale } = useI18n();
  const tr = locale === "tr";
  const loc = tr ? "tr-TR" : "en-GB";
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["org", kind, id], queryFn: () => api(`/${kind}/${id}/summary`) });
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const done = (r: any) => { qc.invalidateQueries({ queryKey: ["org", kind, id] }); setReason(""); setMsg(r?.pendingApproval ? (tr ? "Kapatma talebi onaya gönderildi." : "Close request sent for approval.") : (tr ? "Kaydedildi." : "Saved.")); };
  const status = useMutation({ mutationFn: (s: string) => api(`/${kind}/${id}/status`, { method: "POST", body: JSON.stringify({ status: s, reason }) }), onSuccess: done, onError: (e: Error) => setMsg(e.message) });
  const kyc = useMutation({ mutationFn: (k: string) => api(`/merchants/${id}/kyc`, { method: "POST", body: JSON.stringify({ kycStatus: k }) }), onSuccess: done });
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const profile = useMutation({ mutationFn: () => api(`/${kind}/${id}/profile`, { method: "PATCH", body: JSON.stringify(edit) }), onSuccess: (r) => { setEdit(null); done(r); } });

  if (!q.data) return <p className="text-muted">{tr ? "Yükleniyor…" : "Loading…"}</p>;
  const { org, last7, daily, balances, openRequests, changes } = q.data;
  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-4 border-b border-line/60 py-2 last:border-0"><span className="text-muted">{k}</span><span className="text-right">{v ?? "—"}</span></div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[17px] font-semibold">{org.name}</h1>
        <span className="num text-muted">{org.code}</span>
        <Badge value={org.status} />
        {org.kycStatus && <Badge value={org.kycStatus} />}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Card title={tr ? "Son 7 gün" : "Last 7 days"}>
          {row(tr ? "Yatırım" : "Deposits", <span className="num">{last7.deposits}</span>)}
          {row(tr ? "Çekim" : "Withdrawals", <span className="num">{last7.withdrawals}</span>)}
          {row(tr ? "Başarılı" : "Succeeded", <span className="num">{last7.succeeded}</span>)}
          {row(tr ? "Yatırım tutarı" : "Deposit amount", <span className="num">{fmtMoney(last7.deposit_amount, "TRY", loc)}</span>)}
          {row(tr ? "Çekim tutarı" : "Withdrawal amount", <span className="num">{fmtMoney(last7.withdrawal_amount, "TRY", loc)}</span>)}
        </Card>
        <Card title={tr ? "İşlem sayısı (son 30 gün)" : "Transactions (30 days)"}>
          <div className="h-40">
            <ResponsiveContainer>
              <BarChart data={daily.map((d: any) => ({ ...d, label: new Date(d.day).toLocaleDateString(loc, { day: "numeric", month: "short" }) }))}>
                <XAxis dataKey="label" stroke={AXIS} fontSize={10} tickLine={false} axisLine={false} interval={6} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(255,255,255,0.04)" }} formatter={(v: any) => [v, tr ? "İşlem" : "Transactions"]} />
                <Bar dataKey="count" fill={DEP} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={tr ? "Bakiye özeti" : "Balance summary"}>
          <table className="w-full text-[12px]">
            <thead><tr className="text-muted"><th className="text-left font-medium">{tr ? "PB" : "Cur"}</th><th className="text-right font-medium">{tr ? "Bakiye" : "Balance"}</th><th className="text-right font-medium">{tr ? "Çekimde" : "In payout"}</th><th className="text-right font-medium">{tr ? "Bloke" : "Held"}</th><th className="text-right font-medium">{tr ? "Kullanılabilir" : "Available"}</th></tr></thead>
            <tbody>{balances.map((b: any) => <tr key={b.code} className="num"><td>{b.currency}</td><td className="text-right">{fmtMoney(b.balance, "", loc)}</td><td className="text-right">{fmtMoney(b.inWithdrawal, "", loc)}</td><td className="text-right">{fmtMoney(b.held, "", loc)}</td><td className="text-right">{fmtMoney(b.available, "", loc)}</td></tr>)}</tbody>
          </table>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card title={tr ? "Durum ve işlemler" : "Status & actions"}>
          <div className="space-y-3">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr ? "Gerekçe (zorunlu)" : "Reason (required)"} className="w-full" />
            <div className="flex flex-wrap gap-2">
              {org.status !== "ACTIVE" && org.status !== "CLOSED" && <Button variant="outline" disabled={reason.length < 3} onClick={() => status.mutate("ACTIVE")}>{tr ? "Aktifleştir" : "Activate"}</Button>}
              {org.status === "ACTIVE" && <Button variant="outline" disabled={reason.length < 3} onClick={() => status.mutate("SUSPENDED")}>{tr ? "Askıya al" : "Suspend"}</Button>}
              {org.status !== "CLOSED" && <Button variant="outline" className="text-bad" disabled={reason.length < 3} onClick={() => status.mutate("CLOSED")}>{tr ? "Kapat (onaylı)" : "Close (approval)"}</Button>}
              {kind === "merchants" && (
                <Select value="" onChange={(e) => e.target.value && kyc.mutate(e.target.value)} className="w-48">
                  <option value="">{tr ? "KYC incelemesi…" : "KYC review…"}</option>
                  {["IN_REVIEW", "VERIFIED", "REJECTED"].map((k) => <option key={k}>{k}</option>)}
                </Select>
              )}
            </div>
            {msg && <p className="text-[12px] text-muted">{msg}</p>}
          </div>
        </Card>
        <Card title={tr ? "Açık talepler" : "Open requests"}>
          {openRequests.length === 0 ? <p className="text-muted">—</p> : openRequests.map((r: any) => <div key={r.id} className="flex justify-between border-b border-line/60 py-2 text-[12px]"><span>{r.scheme.name}</span><span className="text-muted">{r.requestedBy.name} · {fmtDate(r.createdAt, loc)}</span></div>)}
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card title={tr ? "Şirket bilgileri" : "Company"} actions={!edit && <Button variant="outline" onClick={() => setEdit({ name: org.name ?? "", legalName: org.legalName ?? "", taxNo: org.taxNo ?? "" })}>{tr ? "Düzenle" : "Edit"}</Button>}>
          {edit ? (
            <div className="space-y-2">
              {Object.keys(edit).map((k) => <label key={k} className="grid gap-1"><span className="text-[11px] text-muted">{k}</span><Input value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></label>)}
              <div className="flex gap-2 pt-1"><Button variant="primary" onClick={() => profile.mutate()}>{tr ? "Kaydet" : "Save"}</Button><Button onClick={() => setEdit(null)}>{tr ? "Vazgeç" : "Cancel"}</Button></div>
            </div>
          ) : (
            <>
              {row(tr ? "Sistem kodu" : "System code", <span className="num">{org.code}</span>)}
              {row(tr ? "Görünen ad" : "Display name", org.name)}
              {row(tr ? "Ticari unvan" : "Legal name", org.legalName)}
              {row(tr ? "Vergi no" : "Tax no", org.taxNo && <span className="num">{org.taxNo}</span>)}
              {row(tr ? "Ülke" : "Country", org.countryCode)}
              {row(tr ? "Grup" : "Group", org.group?.name ?? org.groups?.map((g: any) => g.group.name).join(", "))}
              {row(tr ? "Oluşturuldu" : "Created", fmtDate(org.createdAt, loc))}
            </>
          )}
        </Card>
        <Card title={tr ? "Son değişiklikler" : "Recent changes"}>
          {changes.length === 0 ? <p className="text-muted">—</p> : changes.map((c: any) => (
            <div key={c.id} className="flex justify-between gap-3 border-b border-line/60 py-2 text-[12px]"><span className="num">{c.action}</span><span className="text-muted">{c.actor?.name ?? "system"} · {fmtDate(c.createdAt, loc)}</span></div>
          ))}
        </Card>
      </div>

      {kind === "merchants" && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Card title={tr ? "Ücretler" : "Fees"}>
            {org.fees.map((f: any) => row(`${f.txType} ${f.paymentMethod ?? ""}`, <span className="num">%{Number(f.percent)} + {fmtMoney(f.fixed, f.currency, loc)}</span>))}
          </Card>
          <Card title={tr ? "Dönüş alan adları" : "Return domains"}>
            {org.domains.map((d: any) => row(d.domain, <Badge value={d.verified ? "✓" : "✗"} t={d.verified ? "ok" : "muted"} />))}
          </Card>
        </div>
      )}
      {kind === "providers" && (
        <Card title={tr ? "Hesaplar" : "Accounts"}>
          {org.accounts.map((a: any) => row(`${a.holderName} · ${a.bank?.name ?? ""}`, <span className="num">{fmtIban(a.iban)}</span>))}
        </Card>
      )}
    </div>
  );
}
