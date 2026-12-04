"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, fmtDate } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, PageHeader } from "@/components/ui";

export default function Approvals() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["approvals"], queryFn: () => api<any[]>("/approvals") });
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => api(`/approvals/${id}/decide`, { method: "POST", body: JSON.stringify({ approve }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["approvals"] }); qc.invalidateQueries({ queryKey: ["approvals-count"] }); },
  });
  return (
    <div>
      <PageHeader title={t("pendingApprovals")} subtitle={locale === "tr" ? "Dört göz kuralı: kendi talebinizi onaylayamazsınız." : "Four-eyes rule: you cannot approve your own request."} />
      {decide.error && <p className="mb-3 text-bad">{(decide.error as Error).message}</p>}
      <div className="grid gap-3">
        {q.data?.length === 0 && <Card><p className="py-8 text-center text-muted">{t("noData")}</p></Card>}
        {q.data?.map((r) => (
          <Card key={r.id} title={<span className="flex items-center gap-2">{r.scheme.name} <Badge value={r.status} /></span>} subtitle={`${r.requestedBy.name} · ${fmtDate(r.createdAt)} · ${r.decisions.filter((d: any) => d.approve).length}/${r.scheme.requiredCount}`}
            actions={<div className="flex gap-2"><Button variant="outline" onClick={() => decide.mutate({ id: r.id, approve: false })}>{t("reject")}</Button><Button variant="primary" onClick={() => decide.mutate({ id: r.id, approve: true })}>{t("approve")}</Button></div>}>
            <pre className="overflow-x-auto rounded-lg bg-panel-2 p-3 text-[11.5px] text-muted">{JSON.stringify(r.payload, null, 2)}</pre>
          </Card>
        ))}
      </div>
    </div>
  );
}
