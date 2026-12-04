"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Button, Card, Input, PageHeader, Select } from "./ui";
import type { Col } from "@/lib/nav";
import { DataTable } from "./data-table";

export interface Field { k: string; tr: string; en: string; type?: "text" | "number" | "date" | "account" | "merchant" | "provider" | "select" | "list" | "json"; options?: string[]; }

/** Basit talep formu: gönderilince sunucu yanıtını (ör. onaya gönderildi) gösterir ve ilgili sorguları yeniler */
export function RequestForm({ title, path, fields, invalidate, extra }: { title: string; path: string; fields: Field[]; invalidate: string[]; extra?: Record<string, unknown> }) {
  const { locale } = useI18n();
  const tr = locale === "tr";
  const qc = useQueryClient();
  const [v, setV] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [secret, setSecret] = useState<Record<string, string> | null>(null);
  const needs = (t: Field["type"]) => fields.some((f) => f.type === t);
  const accounts = useQuery({ queryKey: ["ledger-accounts"], queryFn: () => api<any[]>("/finance/accounts"), enabled: needs("account") });
  const merchants = useQuery({ queryKey: ["merchants-all"], queryFn: () => api("/merchants", { query: { pageSize: 200 } }), enabled: needs("merchant") });
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => api<any[]>("/providers"), enabled: needs("provider") });
  const m = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { ...extra };
      for (const f of fields) {
        const raw = v[f.k];
        if (raw === undefined || raw === "") continue;
        body[f.k] = f.type === "list" ? raw.split(",").map((x) => x.trim()).filter(Boolean) : f.type === "json" ? JSON.parse(raw) : f.type === "number" ? Number(raw) : raw;
      }
      return api(path, { method: "POST", body: JSON.stringify(body) });
    },
    onSuccess: (r: any) => { setV({}); setSecret(Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => ["apiKey", "secret", "tempPassword"].includes(k))) as Record<string, string>); setMsg({ ok: true, text: r?.pendingApproval ? (tr ? "Talep onaya gönderildi." : "Request sent for approval.") : (tr ? "Kaydedildi." : "Saved.") }); invalidate.forEach((k) => qc.invalidateQueries({ queryKey: [k] })); },
    onError: (e: Error) => setMsg({ ok: false, text: e.message }),
  });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <Card title={title}>
      <div className="flex flex-wrap items-end gap-3">
        {fields.map((f) => (
          <label key={f.k} className="grid gap-1.5">
            <span className="text-[11.5px] text-muted">{tr ? f.tr : f.en}</span>
            {f.type === "account" ? (
              <Select value={v[f.k] ?? ""} onChange={set(f.k)} className="w-60"><option value="">—</option>{accounts.data?.map((a) => <option key={a.code} value={a.code}>{a.code}</option>)}</Select>
            ) : f.type === "merchant" ? (
              <Select value={v[f.k] ?? ""} onChange={set(f.k)} className="w-52"><option value="">—</option>{merchants.data?.items.map((x: any) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</Select>
            ) : f.type === "provider" ? (
              <Select value={v[f.k] ?? ""} onChange={set(f.k)} className="w-44"><option value="">—</option>{providers.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
            ) : f.type === "select" ? (
              <Select value={v[f.k] ?? ""} onChange={set(f.k)} className="w-44"><option value="">—</option>{f.options?.map((o) => <option key={o}>{o}</option>)}</Select>
            ) : (
              <Input type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} value={v[f.k] ?? ""} onChange={set(f.k)} className={f.type === "number" ? "w-32" : f.type === "date" ? "w-40" : "w-56"} />
            )}
          </label>
        ))}
        <Button variant="primary" disabled={m.isPending} onClick={() => m.mutate()}>{tr ? "Gönder" : "Submit"}</Button>
      </div>
      {msg && <p className={msg.ok ? "mt-2 text-[12px] text-ok" : "mt-2 text-[12px] text-bad"}>{msg.text}</p>}
      {secret && Object.keys(secret).length > 0 && (
        <div className="mt-3 rounded-lg border border-warn/40 bg-warn/10 p-3 text-[12px]">
          <div className="mb-1 font-medium text-warn">{tr ? "Bu değer yalnızca bir kez gösterilir, şimdi güvenli bir yere kopyalayın:" : "Shown only once. Copy it somewhere safe now:"}</div>
          {Object.entries(secret).map(([k, val]) => <div key={k} className="num break-all"><span className="text-muted">{k}: </span>{val}</div>)}
        </div>
      )}
    </Card>
  );
}


/** Üstte talep formu, altta liste: finans ve mutabakat ekranlarının ortak iskeleti */
export function FormListPage({ title, subtitle, form, list, cols, pick, children }: {
  title: string; subtitle?: string; form?: React.ComponentProps<typeof RequestForm>; list: string; cols: Col[]; pick?: (d: any) => any[]; children?: (d: any) => React.ReactNode;
}) {
  const q = useQuery({ queryKey: [list], queryFn: () => api(list), refetchInterval: 30_000 });
  const rows = q.data ? (pick ? pick(q.data) : q.data) : [];
  return (
    <div className="space-y-4">
      <PageHeader title={title} subtitle={subtitle} />
      {form && <RequestForm {...form} invalidate={[list, ...form.invalidate]} />}
      {children?.(q.data)}
      <DataTable cols={cols} rows={rows} loading={q.isLoading} />
    </div>
  );
}
