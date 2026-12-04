"use client";
import { use, useState } from "react";
import { notFound, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Construction } from "lucide-react";
import { api } from "@/lib/api";
import { findPage } from "@/lib/nav";
import { useI18n } from "@/lib/i18n";
import { DataTable, Pager } from "@/components/data-table";
import { Card, Input, PageHeader } from "@/components/ui";

/** Menüdeki her sayfa için genel liste görünümü (nav.ts içindeki tanımdan üretilir) */
export default function GenericPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = use(params);
  const page = findPage(slug.join("/"));
  const { l, locale } = useI18n();
  const router = useRouter();
  const [p, setP] = useState(1);
  const [q, setQ] = useState("");
  const [endpointPath, endpointQs] = (page?.endpoint ?? "").split("?");
  const query = useQuery({
    queryKey: [page?.endpoint, p, q],
    queryFn: () => api(endpointPath, { query: { ...Object.fromEntries(new URLSearchParams(endpointQs ?? "")), ...(page?.paged ? { page: p, pageSize: 50 } : {}), q: q.length >= 2 ? q : undefined } }),
    enabled: !!page?.endpoint,
  });
  if (!page) notFound();

  const rows = page.paged ? query.data?.items ?? [] : query.data ?? [];
  return (
    <div>
      <PageHeader title={l(page.label)} subtitle={l(page.group.label)}>
        {page.endpoint && <Input placeholder={locale === "tr" ? "Ara…" : "Search…"} value={q} onChange={(e) => { setQ(e.target.value); setP(1); }} className="w-64" />}
      </PageHeader>
      {page.endpoint && page.cols ? (
        <>
          <DataTable cols={page.cols} rows={rows} loading={query.isLoading} onRow={page.detail ? (r) => router.push(page.detail + r.id) : undefined} />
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
