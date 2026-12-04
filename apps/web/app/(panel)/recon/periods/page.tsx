"use client";
import { FormListPage } from "@/components/forms";
import { useI18n } from "@/lib/i18n";
const c = (k: string, tr: string, en: string, f?: any) => ({ k, h: { tr, en }, f });
export default function Page() {
  const tr = useI18n().locale === "tr";
  return <FormListPage title={tr ? "Mutabakat dönemleri" : "Reconciliation periods"} subtitle={tr ? "Sistemdeki başarılı yatırımları banka hareketleriyle dönem bazında karşılaştırır. Sağlayıcı boş bırakılırsa tümü." : "Compares succeeded deposits with bank movements per period. Leave provider empty for all."}
    form={{ title: tr ? "Dönem çalıştır" : "Run period", path: "/recon/periods", invalidate: [],
      fields: [{ k: "providerId", tr: "Sağlayıcı", en: "Provider", type: "provider" }, { k: "start", tr: "Başlangıç", en: "Start", type: "date" }, { k: "end", tr: "Bitiş (hariç)", en: "End (exclusive)", type: "date" }] }}
    list="/recon/periods"
    cols={[c("start", "Başlangıç", "Start", "date"), c("end", "Bitiş", "End", "date"), c("providerId", "Sağlayıcı", "Provider", "mono"), c("summary.system.count", "Sistem adet", "System #"), c("summary.system.amount", "Sistem tutar", "System amount", "money"), c("summary.difference", "Fark", "Difference", "money"), c("status", "Durum", "Status", "badge")]} />;
}
