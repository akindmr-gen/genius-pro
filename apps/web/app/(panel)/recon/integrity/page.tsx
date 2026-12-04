"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { api, fmtDate } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Button, Card, PageHeader } from "@/components/ui";

const LABEL: Record<string, [string, string]> = {
  "ledger.total_zero": ["Defter toplamı sıfır", "Ledger sums to zero"],
  "ledger.entries_balanced": ["Her yevmiye kaydı dengeli", "Every journal entry balanced"],
  "tx.succeeded_have_journal": ["Başarılı her işlemin defter kaydı var", "Every succeeded tx has a journal"],
  "tx.unsucceeded_no_journal": ["Başarısız işlemlerde defter kaydı yok", "No journal on unsucceeded tx"],
  "audit.hash_chain": ["Denetim kaydı hash zinciri sağlam", "Audit hash chain intact"],
  "merchant.no_negative_available": ["Hiçbir üye işyeri bakiyesi eksiye düşmemiş", "No merchant below zero available"],
};

export default function Page() {
  const { locale } = useI18n();
  const tr = locale === "tr";
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["integrity"], queryFn: () => api<any[]>("/recon/integrity") });
  const run = useMutation({ mutationFn: () => api("/recon/integrity/run", { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["integrity"] }) });
  const latest = new Map<string, any>();
  q.data?.forEach((r) => !latest.has(r.key) && latest.set(r.key, r));
  return (
    <div className="space-y-4">
      <PageHeader title={tr ? "Bütünlük kontrolleri" : "Integrity checks"} subtitle={tr ? "Defter, işlem ve denetim kayıtlarının tutarlılığını doğrular. Her gece otomatik çalışır." : "Verifies consistency of ledger, transactions and audit log. Runs nightly."}>
        <Button variant="primary" disabled={run.isPending} onClick={() => run.mutate()}>{tr ? "Şimdi çalıştır" : "Run now"}</Button>
      </PageHeader>
      <div className="grid gap-3 md:grid-cols-2">
        {[...latest.values()].map((r) => (
          <Card key={r.key}>
            <div className="flex items-start justify-between gap-3">
              <div><div className="font-medium">{LABEL[r.key]?.[tr ? 0 : 1] ?? r.key}</div><div className="num mt-1 text-[11px] text-muted">{r.key} · {JSON.stringify(r.detail)}</div></div>
              {r.ok ? <span className="inline-flex items-center gap-1 text-ok"><CheckCircle2 className="size-4" />{tr ? "Geçti" : "Pass"}</span> : <span className="inline-flex items-center gap-1 text-bad"><XCircle className="size-4" />{tr ? "Başarısız" : "Fail"}</span>}
            </div>
            <div className="mt-2 text-[11px] text-muted">{fmtDate(r.runAt, tr ? "tr-TR" : "en-GB")}</div>
          </Card>
        ))}
        {latest.size === 0 && <Card><p className="text-muted">{tr ? "Henüz çalıştırılmadı." : "Not run yet."}</p></Card>}
      </div>
    </div>
  );
}
