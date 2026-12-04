"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, fmtDate } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, Input, PageHeader, Select } from "@/components/ui";

export default function IntakeControl() {
  const { locale } = useI18n();
  const tr = locale === "tr";
  const loc = tr ? "tr-TR" : "en-GB";
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["intake"], queryFn: () => api("/ops/intake"), refetchInterval: 15_000 });
  const [direction, setDirection] = useState("DEPOSIT");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const act = useMutation({
    mutationFn: (kind: "stop" | "reopen") => api(`/ops/intake/${kind}`, { method: "POST", body: JSON.stringify({ direction, reason }) }),
    onSuccess: (r: any) => { setReason(""); setMsg(r.pendingApproval ? (tr ? "Yeniden açma talebi onaya gönderildi." : "Reopen request sent for approval.") : (tr ? "İşlem kabulü durduruldu." : "Intake stopped.")); qc.invalidateQueries({ queryKey: ["intake"] }); },
    onError: (e: Error) => setMsg(e.message),
  });
  const d = q.data;
  return (
    <div className="space-y-4">
      <PageHeader title={tr ? "Yatırım kabulü" : "Intake control"} subtitle={tr ? "Yeni işlem kabulünü acil durumda durdurun. Durdurma anında etkili olur; yeniden açma ikinci bir kişinin onayını gerektirir." : "Stop new transaction intake in an emergency. Stopping is immediate; reopening needs a second person's approval."} />
      <div className="grid gap-3 md:grid-cols-2">
        {d && Object.entries(d.state).map(([dir, s]: any) => (
          <Card key={dir} title={dir === "DEPOSIT" ? (tr ? "Yatırımlar" : "Deposits") : (tr ? "Çekimler" : "Withdrawals")}>
            <div className="flex items-center gap-3"><Badge value={s.open ? (tr ? "AÇIK" : "OPEN") : (tr ? "DURDURULDU" : "STOPPED")} t={s.open ? "ok" : "bad"} />{s.since && <span className="text-[12px] text-muted">{fmtDate(s.since, loc)}</span>}</div>
            {s.reason && <p className="mt-2 text-[12px] text-muted">{s.reason}</p>}
          </Card>
        ))}
      </div>
      <Card title={tr ? "Yeni işlem kabulü" : "New intake"}>
        <div className="flex flex-wrap gap-2">
          <Select value={direction} onChange={(e) => setDirection(e.target.value)} className="w-40"><option value="DEPOSIT">{tr ? "Yatırım" : "Deposit"}</option><option value="WITHDRAWAL">{tr ? "Çekim" : "Withdrawal"}</option><option value="ALL">{tr ? "Tümü" : "All"}</option></Select>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr ? "Gerekçe (en az 5 karakter)" : "Reason (min 5 chars)"} className="flex-1" />
          <Button variant="outline" className="text-bad" disabled={reason.length < 5} onClick={() => act.mutate("stop")}>{tr ? "Durdur" : "Stop"}</Button>
          <Button variant="outline" disabled={reason.length < 5} onClick={() => act.mutate("reopen")}>{tr ? "Yeniden açma talebi" : "Request reopen"}</Button>
        </div>
        {msg && <p className="mt-2 text-[12px] text-muted">{msg}</p>}
      </Card>
      <Card title={tr ? "Bekleyen yeniden açma talepleri" : "Pending reopen requests"}>
        {d?.pending.length ? d.pending.map((p: any) => <div key={p.id} className="flex justify-between border-b border-line/60 py-2 text-[12px]"><span>{p.payload.direction} · {p.payload.reason}</span><span className="text-muted">{p.requestedBy.name} · {fmtDate(p.createdAt, loc)}</span></div>) : <p className="text-muted">—</p>}
      </Card>
      <Card title={tr ? "Geçmiş" : "History"}>
        {d?.history.length ? d.history.map((h: any) => <div key={h.id} className="flex justify-between border-b border-line/60 py-2 text-[12px]"><span className="flex items-center gap-2"><Badge value={h.action} t={h.action === "STOP" ? "bad" : "ok"} />{h.direction} · {h.reason}</span><span className="text-muted">{fmtDate(h.createdAt, loc)}</span></div>) : <p className="text-muted">—</p>}
      </Card>
    </div>
  );
}
