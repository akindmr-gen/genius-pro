"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/ui";
const c = (k: string, tr: string, en: string, f?: any) => ({ k, h: { tr, en }, f });
export default function Page() {
  const tr = useI18n().locale === "tr";
  const q = useQuery({ queryKey: ["provider-reports"], queryFn: () => api<any[]>("/reports/providers") });
  return (
    <div>
      <PageHeader title={tr ? "Sağlayıcı raporları" : "Provider reports"} subtitle={tr ? "Son 30 gün: hacim, komisyon, başarı oranı ve eşleşmemiş banka hareketleri." : "Last 30 days: volume, fees, success rate and open bank lines."} />
      <DataTable rows={q.data ?? []} loading={q.isLoading} cols={[c("code", "Kod", "Code", "mono"), c("name", "Sağlayıcı", "Provider"), c("deposits", "Yatırım", "Deposits"), c("withdrawals", "Çekim", "Withdrawals"), c("deposit_volume", "Yatırım hacmi", "Deposit volume", "money"), c("withdrawal_volume", "Çekim hacmi", "Withdrawal volume", "money"), c("fees", "Komisyon", "Fees", "money"), c("success_rate", "Başarı %", "Success %"), c("open_lines", "Açık hareket", "Open lines")]} />
    </div>
  );
}
