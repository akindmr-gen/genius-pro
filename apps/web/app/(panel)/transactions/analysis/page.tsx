"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { AXIS, GRID, SERIES, tooltipStyle } from "@/lib/chart";
import { DataTable } from "@/components/data-table";
import { Card, PageHeader, Radio } from "@/components/ui";
const c = (k: string, tr: string, en: string, f?: any) => ({ k, h: { tr, en }, f });

export default function Page() {
  const tr = useI18n().locale === "tr";
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ["analysis", days], queryFn: () => api("/reports/analysis", { query: { from: new Date(Date.now() - days * 86400_000).toISOString() } }) });
  const withRate = (rows: any[] = []) => rows.map((r) => ({ ...r, rate: r.total ? Math.round((r.succeeded / r.total) * 1000) / 10 : 0, median: r.median_s ? `${Math.floor(r.median_s / 60)} dk ${Math.round(r.median_s % 60)} sn` : "—" }));
  const cols = [c("key", tr ? "Kırılım" : "Group", tr ? "Group" : "Group"), c("total", "Toplam", "Total"), c("succeeded", "Başarılı", "Succeeded"), c("failed", "Başarısız", "Failed"), c("rate", "Başarı %", "Success %"), c("volume", "Hacim", "Volume", "money"), c("fees", "Komisyon", "Fees", "money"), c("median", "Medyan süre", "Median time")];
  return (
    <div className="space-y-4">
      <PageHeader title={tr ? "İşlem analizi" : "Transaction analysis"}>
        <div className="flex gap-4">{[7, 30, 90].map((d) => <Radio key={d} checked={days === d} onChange={() => setDays(d)} label={tr ? `Son ${d} gün` : `Last ${d} days`} />)}</div>
      </PageHeader>
      <Card title={tr ? "Saate göre işlem (TSİ)" : "Transactions by hour (TRT)"} subtitle={tr ? "Başarılı ve diğer işlemler" : "Succeeded vs other"}>
        <div className="h-56">
          <ResponsiveContainer>
            <BarChart data={(q.data?.byHour ?? []).map((h: any) => ({ hour: `${String(h.hour).padStart(2, "0")}:00`, succeeded: h.succeeded, other: h.total - h.succeeded }))}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="hour" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} interval={2} />
              <YAxis stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
              <Bar stackId="a" name={tr ? "Başarılı" : "Succeeded"} dataKey="succeeded" fill={SERIES[0]} stroke="#0f1626" strokeWidth={2} />
              <Bar stackId="a" name={tr ? "Diğer" : "Other"} dataKey="other" fill={SERIES[1]} stroke="#0f1626" strokeWidth={2} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      {([["byType", "Türe göre", "By type"], ["byMethod", "Ödeme tipine göre", "By payment method"], ["byProvider", "Sağlayıcıya göre", "By provider"], ["byMerchant", "Üye işyerine göre", "By merchant"]] as const).map(([k, t1, t2]) => (
        <div key={k}><h2 className="mb-2 text-[13px] font-semibold">{tr ? t1 : t2}</h2><DataTable rows={withRate(q.data?.[k])} cols={cols} loading={q.isLoading} /></div>
      ))}
    </div>
  );
}
