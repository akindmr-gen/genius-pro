"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/ui";
const c = (k: string, tr: string, en: string, f?: any) => ({ k, h: { tr, en }, f });
export default function Archive() {
  const tr = useI18n().locale === "tr";
  const periods = useQuery({ queryKey: ["/recon/periods"], queryFn: () => api<any[]>("/recon/periods") });
  const settlements = useQuery({ queryKey: ["/finance/settlements"], queryFn: () => api<any[]>("/finance/settlements") });
  const exports = useQuery({ queryKey: ["/exports"], queryFn: () => api<any[]>("/exports") });
  return (
    <div className="space-y-5">
      <PageHeader title={tr ? "Arşiv" : "Archive"} subtitle={tr ? "Kapanmış mutabakat dönemleri, kesinleşmiş hesaplaşmalar ve geçmiş dışa aktarımlar. 92 günden eski işlemler dışa aktarım ile alınır." : "Closed reconciliation periods, final settlements and past exports. Transactions older than 92 days are retrieved via export."} />
      <div><h2 className="mb-2 font-semibold">{tr ? "Kapanmış mutabakat dönemleri" : "Closed periods"}</h2>
        <DataTable rows={(periods.data ?? []).filter((p) => p.status === "CLOSED")} cols={[c("start", "Başlangıç", "Start", "date"), c("end", "Bitiş", "End", "date"), c("summary.system.amount", "Sistem tutar", "System amount", "money"), c("summary.difference", "Fark", "Difference", "money")]} /></div>
      <div><h2 className="mb-2 font-semibold">{tr ? "Kesinleşmiş hesaplaşmalar" : "Final settlements"}</h2>
        <DataTable rows={(settlements.data ?? []).filter((s) => s.status === "APPROVED")} cols={[c("owner.name", "Üye işyeri", "Merchant"), c("periodStart", "Başlangıç", "From", "date"), c("periodEnd", "Bitiş", "To", "date"), c("net", "Net", "Net", "money")]} /></div>
      <div><h2 className="mb-2 font-semibold">{tr ? "Dışa aktarımlar" : "Exports"}</h2>
        <DataTable rows={exports.data ?? []} cols={[c("createdAt", "Tarih", "Date", "date"), c("kind", "Tür", "Kind", "badge"), c("params.from", "Başlangıç", "From", "date"), c("params.to", "Bitiş", "To", "date"), c("status", "Durum", "Status", "badge")]} /></div>
    </div>
  );
}
