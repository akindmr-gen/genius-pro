"use client";
import { useQuery } from "@tanstack/react-query";
import { AlertOctagon, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, fmtDate } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { AXIS, GRID, SERIES, tooltipStyle } from "@/lib/chart";
import { Card, PageHeader, cx } from "@/components/ui";

const LABELS: Record<string, [string, string]> = {
  deposits_near_expiry: ["Süresinin %75'ini geçen yatırımlar", "Deposits past 75% of expiry"],
  unknown_withdrawals: ["Sonucu belirsiz çekimler", "Withdrawals with unknown outcome"],
  risk_review_deposits: ["Risk incelemesindeki yatırımlar", "Deposits in risk review"],
  risk_review_withdrawals: ["Risk incelemesindeki çekimler", "Withdrawals in risk review"],
  unscreened_open: ["Taranmadan kabul edilen açık işlemler", "Open transactions not screened"],
  sanctions_lists_empty: ["Yüklenmemiş zorunlu yaptırım listeleri", "Mandatory sanctions lists not loaded"],
  intake_stopped: ["Elle durdurulan işlem kabulü", "Manually stopped intake"],
  open_tasks: ["Açık görevler", "Open tasks"],
  unmatched_bank_lines: ["Eşleşmeyen banka hareketleri", "Unmatched bank movements"],
};
const LEVEL = {
  ok: { icon: CheckCircle2, cls: "text-ok", tr: "Normal", en: "Normal" },
  warning: { icon: AlertTriangle, cls: "text-warn", tr: "Uyarı", en: "Warning" },
  critical: { icon: AlertOctagon, cls: "text-bad", tr: "Kritik", en: "Critical" },
} as const;

export default function LiveMonitor() {
  const { locale } = useI18n();
  const tr = locale === "tr";
  const q = useQuery({ queryKey: ["monitoring"], queryFn: () => api("/ops/monitoring"), refetchInterval: 15_000 });
  const d = q.data;
  const loadText = { normal: tr ? "Normal" : "Normal", elevated: tr ? "Yükselmiş" : "Elevated", critical: tr ? "Kritik" : "Critical" } as Record<string, string>;
  const loc = tr ? "tr-TR" : "en-GB";
  return (
    <div className="space-y-4">
      <PageHeader title={tr ? "Canlı izleme" : "Live monitor"} subtitle={d ? `${tr ? "Son ölçüm" : "Last sample"}: ${fmtDate(d.at, loc)} · ${tr ? "15 sn'de bir yenilenir" : "refreshes every 15s"}` : undefined} />
      <Card title={tr ? "Yük seviyesi" : "Load level"}>
        <div className={cx("text-[20px] font-semibold", d?.load === "critical" ? "text-bad" : d?.load === "elevated" ? "text-warn" : "text-ok")}>{d ? loadText[d.load] : "…"}</div>
      </Card>
      <div className="grid gap-3 md:grid-cols-3">
        {d?.signals.map((s: any) => {
          const L = LEVEL[s.level as keyof typeof LEVEL];
          const Icon = L.icon;
          return (
            <div key={s.key} className="flex items-center justify-between rounded-xl border border-line bg-panel p-4">
              <div><div className="text-[12px] text-muted">{LABELS[s.key]?.[tr ? 0 : 1] ?? s.key}</div><div className="num mt-1 text-[20px] font-semibold">{s.value}</div></div>
              <span className={cx("inline-flex items-center gap-1 text-[11.5px]", L.cls)}><Icon className="size-4" />{tr ? L.tr : L.en}</span>
            </div>
          );
        })}
      </div>
      <Card title={tr ? "Webhook gönderimleri (son 24 saat)" : "Webhook deliveries (24h)"}>
        {d && d.webhooks.length === 0 ? <p className="py-6 text-center text-muted">{tr ? "Son 24 saatte gönderim yok" : "No deliveries in the last 24h"}</p> : (
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={(d?.webhooks ?? []).map((w: any) => ({ ...w, label: new Date(w.hour).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" }) }))}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Bar stackId="a" name={tr ? "Teslim edildi" : "Delivered"} dataKey="delivered" fill={SERIES[0]} stroke="#0f1626" strokeWidth={2} />
                <Bar stackId="a" name={tr ? "Bekliyor" : "Pending"} dataKey="pending" fill={SERIES[1]} stroke="#0f1626" strokeWidth={2} />
                <Bar stackId="a" name={tr ? "Gönderilemedi" : "Failed"} dataKey="failed" fill={SERIES[2]} stroke="#0f1626" strokeWidth={2} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
