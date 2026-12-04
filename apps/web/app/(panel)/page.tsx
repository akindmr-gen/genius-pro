"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { api, fmtMoney } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { AXIS, DEP, GRID, SERIES, WD, tooltipStyle } from "@/lib/chart";
import { Card, Radio, Select, cx } from "@/components/ui";

type Period = "24h" | "7d" | "30d";

function pct(cur: number, prev: number) {
  if (!prev) return null;
  return ((cur - prev) / prev) * 100;
}

function Delta({ v, invert, unit = "%" }: { v: number | null; invert?: boolean; unit?: string }) {
  if (v == null || !isFinite(v)) return <span className="text-[11px] text-muted">—</span>;
  const good = invert ? v < 0 : v > 0;
  const Icon = v >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cx("inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] font-medium", good ? "bg-ok/12 text-ok" : "bg-bad/12 text-bad")}>
      <Icon className="size-3" />{v >= 0 ? "+" : ""}{v.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}{unit}
    </span>
  );
}

function Kpi({ title, value, delta, foot, spark, color }: { title: string; value: string; delta?: React.ReactNode; foot?: string; spark?: number[]; color?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-[150px] flex-col rounded-xl border border-line bg-panel p-4">
      <div className="text-[12px] text-muted">{title}</div>
      <div className="num mt-1.5 text-[22px] font-semibold">{value}</div>
      {delta && <div className="mt-1 flex items-center gap-1.5">{delta}<span className="text-[11px] text-muted">{t("vsPrev")}</span></div>}
      {spark && spark.length > 1 && (
        <div className="mt-auto h-9">
          <ResponsiveContainer><LineChart data={spark.map((v, i) => ({ i, v }))}><Line dataKey="v" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer>
        </div>
      )}
      {foot && <div className="mt-1 text-[11px] text-muted">{foot}</div>}
    </div>
  );
}

export default function Dashboard() {
  const { t, locale } = useI18n();
  const [period, setPeriod] = useState<Period>("7d");
  const [granularity, setGranularity] = useState<"hour" | "day">("day");
  const [merchantId, setMerchantId] = useState("");
  const [providerId, setProviderId] = useState("");
  const [merchantGroupId, setMerchantGroupId] = useState("");
  const [providerGroupId, setProviderGroupId] = useState("");
  const hourlyAllowed = period === "24h";
  const gran = hourlyAllowed ? granularity : "day";

  const q = useQuery({
    queryKey: ["dashboard", period, gran, merchantId, providerId, merchantGroupId, providerGroupId],
    queryFn: () => api("/dashboard/summary", { query: { period, granularity: gran, merchantId, providerId, merchantGroupId, providerGroupId } }),
    refetchInterval: 30_000,
  });
  const merchants = useQuery({ queryKey: ["merchants-all"], queryFn: () => api("/merchants", { query: { pageSize: 200 } }) });
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => api<any[]>("/providers") });
  const mGroups = useQuery({ queryKey: ["mgroups"], queryFn: () => api<any[]>("/merchant-groups") });
  const pGroups = useQuery({ queryKey: ["pgroups"], queryFn: () => api<any[]>("/provider-groups") });

  const d = q.data;
  const loc = locale === "tr" ? "tr-TR" : "en-GB";
  const series = (d?.series ?? []).map((s: any) => ({
    ...s,
    label: new Date(s.bucket).toLocaleString(loc, gran === "hour" ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" }),
    rate: s.concluded ? Math.round((s.succeeded / s.concluded) * 1000) / 10 : null,
  }));
  const cur = d?.current ?? {};
  const prev = d?.previous ?? {};
  const amount = (list: any[] | undefined, type: string) => Number(list?.find((a) => a.type === type)?.total ?? 0);
  const secs = Math.round(cur.median_completion_s ?? 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div><h1 className="text-[15px] font-semibold">{t("home")}</h1><p className="mt-1 text-muted">{t("dashSubtitle")}</p></div>
        <div className="flex gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-ok/10 px-2 py-1 text-ok"><span className="size-1.5 animate-pulse rounded-full bg-ok" />{t("live")}</span>
          <span className="rounded-md bg-white/5 px-2 py-1 text-muted">{q.isFetching ? t("loading") : t("upToDate")}</span>
        </div>
      </div>

      {/* Filtreler: grafiklerin üstünde tek satır */}
      <Card>
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <div>
            <div className="mb-2 text-[12px] font-medium">{t("period")}</div>
            <div className="flex gap-4">
              <Radio checked={period === "24h"} onChange={() => setPeriod("24h")} label={t("last24h")} />
              <Radio checked={period === "7d"} onChange={() => setPeriod("7d")} label={t("last7d")} />
              <Radio checked={period === "30d"} onChange={() => setPeriod("30d")} label={t("last30d")} />
            </div>
          </div>
          <div>
            <div className="mb-2 text-[12px] font-medium">{t("granularity")}</div>
            <div className="flex gap-4">
              <Radio checked={gran === "hour"} onChange={() => setGranularity("hour")} label={t("hourly")} disabled={!hourlyAllowed} />
              <Radio checked={gran === "day"} onChange={() => setGranularity("day")} label={t("daily")} />
            </div>
          </div>
          <Filter label={t("merchant")} value={merchantId} onChange={setMerchantId} options={merchants.data?.items} all={t("all")} />
          <Filter label={t("provider")} value={providerId} onChange={setProviderId} options={providers.data} all={t("all")} />
          <Filter label={t("merchantGroup")} value={merchantGroupId} onChange={setMerchantGroupId} options={mGroups.data} all={t("allGroups")} />
          <Filter label={t("providerGroup")} value={providerGroupId} onChange={setProviderGroupId} options={pGroups.data} all={t("allGroups")} />
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi title={t("deposits")} value={(cur.deposits ?? 0).toLocaleString(loc)} delta={<Delta v={pct(cur.deposits, prev.deposits)} />} spark={series.map((s: any) => s.deposits)} color={DEP} foot={`${cur.deposits_ok ?? 0} ${t("succeeded")}`} />
        <Kpi title={t("withdrawals")} value={(cur.withdrawals ?? 0).toLocaleString(loc)} delta={<Delta v={pct(cur.withdrawals, prev.withdrawals)} />} spark={series.map((s: any) => s.withdrawals)} color={WD} foot={`${cur.withdrawals_ok ?? 0} ${t("succeeded")}`} />
        <Kpi title={t("successRate")} value={cur.successRate != null ? `%${cur.successRate.toLocaleString(loc, { maximumFractionDigits: 1 })}` : "—"} delta={<Delta v={cur.successRate != null && prev.successRate != null ? cur.successRate - prev.successRate : null} unit={locale === "tr" ? " puan" : " pt"} />} />
        <Kpi title={t("avgCompletion")} value={secs ? `${Math.floor(secs / 60)} dk ${secs % 60} sn` : "—"} delta={<Delta v={pct(cur.median_completion_s, prev.median_completion_s)} invert />} />
        <Kpi title={t("refunds")} value={String(cur.refunds ?? 0)} />
        <Kpi title={t("awaitingYou")} value={String(d?.pendingApprovals ?? 0)} />
      </div>

      <div>
        <h2 className="text-[14px] font-semibold">{t("amounts")}</h2>
        <p className="mt-1 mb-3 text-[11.5px] text-muted">{t("amountsNote")}</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {(["DEPOSIT", "WITHDRAWAL"] as const).map((type) => (
            <Kpi key={type} title={`${type === "DEPOSIT" ? t("deposit") : t("withdrawal")} · TRY`} value={fmtMoney(amount(d?.amounts, type), "TRY", loc)} delta={<Delta v={pct(amount(d?.amounts, type), amount(d?.prevAmounts, type))} />} />
          ))}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title={t("txCount")} subtitle={t("txCountNote")}>
          <div className="h-64">
            <ResponsiveContainer>
              <AreaChart data={series} margin={{ left: -10, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="gDep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={DEP} stopOpacity={0.35} /><stop offset="1" stopColor={DEP} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: AXIS, strokeDasharray: 3 }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Area name={t("deposit")} type="monotone" dataKey="deposits" stroke={DEP} strokeWidth={2} fill="url(#gDep)" activeDot={{ r: 4 }} />
                <Area name={t("withdrawal")} type="monotone" dataKey="withdrawals" stroke={WD} strokeWidth={2} fill="transparent" activeDot={{ r: 4 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={t("successRate")} subtitle={t("successRateNote")}>
          <div className="h-64">
            <ResponsiveContainer>
              <LineChart data={series} margin={{ left: -10, right: 8, top: 8 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} domain={[0, 100]} tickFormatter={(v) => `%${v}`} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [`%${v}`, t("successRate")]} cursor={{ stroke: AXIS, strokeDasharray: 3 }} />
                <Line type="monotone" dataKey="rate" stroke={DEP} strokeWidth={2} dot={false} connectNulls activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={`${t("netAmount")} (TRY)`}>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={series} margin={{ left: 10, right: 8, top: 8 }} barGap={2}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => Number(v).toLocaleString(loc, { notation: "compact" })} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: any, n: any) => [fmtMoney(v, "TRY", loc), n]} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Bar name={t("deposit")} dataKey="deposit_amount" fill={DEP} radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar name={t("withdrawal")} dataKey="withdrawal_amount" fill={WD} radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={t("methodDist")}>
          <div className="flex h-64 items-center gap-6">
            <ResponsiveContainer width="55%">
              <PieChart>
                <Tooltip contentStyle={tooltipStyle} />
                <Pie data={d?.methods ?? []} dataKey="count" nameKey="method" innerRadius="60%" outerRadius="90%" stroke="#0f1626" strokeWidth={2} paddingAngle={1}>
                  {(d?.methods ?? []).map((_: any, i: number) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <ul className="space-y-2 text-[12px]">
              {(d?.methods ?? []).map((m: any, i: number) => (
                <li key={m.method} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: SERIES[i] }} /><span className="w-28">{m.method}</span><span className="num text-muted">{m.count}</span></li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Filter({ label, value, onChange, options, all }: { label: string; value: string; onChange: (v: string) => void; options?: { id: string; name: string }[]; all: string }) {
  return (
    <div>
      <div className="mb-2 text-[12px] font-medium">{label}</div>
      <Select value={value} onChange={(e) => onChange(e.target.value)} className="w-48">
        <option value="">{all}</option>
        {options?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </Select>
    </div>
  );
}
