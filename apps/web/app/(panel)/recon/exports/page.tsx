"use client";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { api, fmtDate, getToken } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { RequestForm } from "@/components/forms";
import { Badge, Button, PageHeader } from "@/components/ui";

async function download(id: string, kind: string) {
  const res = await fetch(`/api/exports/${id}/download`, { headers: { authorization: `Bearer ${getToken()}` } });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await res.blob());
  a.download = `${kind}-${id}.csv`;
  a.click();
}

export default function Page() {
  const { locale } = useI18n();
  const tr = locale === "tr";
  const q = useQuery({ queryKey: ["/exports"], queryFn: () => api<any[]>("/exports") });
  return (
    <div className="space-y-4">
      <PageHeader title={tr ? "Dışa aktarımlar" : "Exports"} subtitle={tr ? "İşlem ve defter kayıtlarını CSV olarak dışa aktarın (en fazla 366 gün). Her indirme denetim kaydına yazılır." : "Export transactions or ledger postings as CSV (max 366 days). Every download is audited."} />
      <RequestForm title={tr ? "Yeni dışa aktarım" : "New export"} path="/exports" invalidate={["/exports"]} fields={[{ k: "kind", tr: "Tür (transactions / journal)", en: "Kind (transactions / journal)" }, { k: "from", tr: "Başlangıç", en: "From", type: "date" }, { k: "to", tr: "Bitiş", en: "To", type: "date" }]} />
      <div className="rounded-xl border border-line bg-panel">
        {q.data?.map((j) => (
          <div key={j.id} className="flex items-center justify-between border-b border-line/60 px-4 py-2.5 last:border-0">
            <span className="flex items-center gap-3"><Badge value={j.kind} t="info" /><span className="text-muted">{fmtDate(j.params.from)} → {fmtDate(j.params.to)}</span></span>
            <span className="flex items-center gap-3"><span className="text-[11px] text-muted">{fmtDate(j.createdAt)}</span><Button variant="outline" onClick={() => download(j.id, j.kind)}><Download className="size-3.5" />CSV</Button></span>
          </div>
        ))}
      </div>
    </div>
  );
}
