"use client";
import { FormListPage } from "@/components/forms";
import { useI18n } from "@/lib/i18n";
const c = (k: string, tr: string, en: string, f?: any) => ({ k, h: { tr, en }, f });
export default function Page() {
  const tr = useI18n().locale === "tr";
  return <FormListPage title={tr ? "Hesaplaşmalar" : "Settlements"} subtitle={tr ? "Üye işyeri için dönemsel ekstre: başarılı yatırım ve çekimler, komisyon ve net tutar. Dönemler çakışamaz; onayla kesinleşir." : "Periodic merchant statement: succeeded deposits and withdrawals, fees and net. Periods can't overlap; final once approved."}
    form={{ title: tr ? "Yeni hesaplaşma" : "New settlement", path: "/finance/settlements", invalidate: [],
      fields: [{ k: "merchantId", tr: "Üye işyeri", en: "Merchant", type: "merchant" }, { k: "periodStart", tr: "Başlangıç", en: "Start", type: "date" }, { k: "periodEnd", tr: "Bitiş (hariç)", en: "End (exclusive)", type: "date" }] }}
    list="/finance/settlements"
    cols={[c("owner.name", "Üye işyeri", "Merchant"), c("periodStart", "Başlangıç", "From", "date"), c("periodEnd", "Bitiş", "To", "date"), c("gross", "Brüt (yatırım − çekim)", "Gross", "money"), c("fees", "Komisyon", "Fees", "money"), c("net", "Net", "Net", "money"), c("status", "Durum", "Status", "badge")]} />;
}
