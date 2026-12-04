"use client";
import { use, useState } from "react";
import { notFound, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Columns3, Construction, Download, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { findPage } from "@/lib/nav";
import { useI18n } from "@/lib/i18n";
import { DataTable, Pager, get } from "@/components/data-table";
import { Button, Card, Input, PageHeader, cx } from "@/components/ui";

/** Menüdeki her sayfa için genel liste görünümü (nav.ts içindeki tanımdan üretilir) */
export default function GenericPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = use(params);
  const page = findPage(slug.join("/"));
  const { l, locale } = useI18n();
  const router = useRouter();
  const [p, setP] = useState(1);
  const [q, setQ] = useState("");
  const [auto, setAuto] = useState(true);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [picker, setPicker] = useState(false);
  const [endpointPath, endpointQs] = (page?.endpoint ?? "").split("?");
  const query = useQuery({
    queryKey: [page?.endpoint, p, q],
    queryFn: () => api(endpointPath, { query: { ...Object.fromEntries(new URLSearchParams(endpointQs ?? "")), ...(page?.paged ? { page: p, pageSize: 50 } : {}), q: q.length >= 2 ? q : undefined } }),
    enabled: !!page?.endpoint,
    refetchInterval: auto ? 30_000 : false,
  });
  if (!page) notFound();

  const rows = page.paged ? query.data?.items ?? [] : query.data ?? [];
  const cols = (page.cols ?? []).filter((c) => !hidden.has(c.k));
  /** Görünen sütunlarla CSV dışa aktarımı (bu sayfadaki satırlar) */
  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const val = (v: unknown) => (v != null && typeof v === "object" ? JSON.stringify(v) : v);
    const csv = [cols.map((c) => esc(l(c.h))).join(";"), ...rows.map((r: any) => cols.map((c) => esc(val(get(r, c.k)))).join(";"))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${page.slug.replace(/\//g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };
  return (
    <div>
      <PageHeader title={l(page.label)} subtitle={l(page.group.label)}>
        {page.endpoint && <Input placeholder={locale === "tr" ? "Ara…" : "Search…"} value={q} onChange={(e) => { setQ(e.target.value); setP(1); }} className="w-64" />}
      </PageHeader>
      {page.endpoint && page.cols ? (
        <>
          <div className="relative mb-2 flex items-center justify-end gap-1 text-[12px] text-muted">
            <Button onClick={exportCsv}><Download className="size-3.5" />{locale === "tr" ? "Dışa aktar" : "Export"}</Button>
            <Button onClick={() => setAuto(!auto)} className={cx(auto && "text-brand")}><RefreshCw className={cx("size-3.5", query.isFetching && "animate-spin")} />{auto ? "30 sn" : locale === "tr" ? "Kapalı" : "Off"}</Button>
            <Button onClick={() => setPicker(!picker)}><Columns3 className="size-3.5" />{locale === "tr" ? "Sütunlar" : "Columns"}</Button>
            {picker && (
              <div className="absolute right-0 top-9 z-20 w-56 rounded-lg border border-line bg-panel-2 p-2 shadow-xl">
                {page.cols.map((c) => (
                  <label key={c.k} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-white/5">
                    <input type="checkbox" checked={!hidden.has(c.k)} onChange={() => { const n = new Set(hidden); n.has(c.k) ? n.delete(c.k) : n.add(c.k); setHidden(n); }} />{l(c.h)}
                  </label>
                ))}
              </div>
            )}
          </div>
          <DataTable cols={cols} rows={rows} loading={query.isLoading} onRow={page.detail ? (r) => router.push(page.detail + r.id) : undefined} />
          {page.paged && query.data && <Pager page={p} pageSize={50} total={query.data.total} onPage={setP} />}
        </>
      ) : (
        <Card>
          <div className="flex flex-col items-center gap-2 py-16 text-center text-muted">
            <Construction className="size-8" />
            <div className="text-[13px] text-text">{locale === "tr" ? "Bu ekran sonraki fazda geliyor" : "Coming in a later phase"}</div>
            <div className="max-w-md text-[12px]">{locale === "tr" ? "Veri modeli hazır; arayüz ve iş akışı yol haritasındaki ilgili fazda eklenecek." : "The data model is ready; UI and workflow land in the matching roadmap phase."}</div>
          </div>
        </Card>
      )}
    </div>
  );
}
