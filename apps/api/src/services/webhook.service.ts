import { Injectable, Logger } from "@nestjs/common";
import { createHmac } from "crypto";
import { PrismaService } from "../common/prisma.service";

export const MAX_ATTEMPTS = 8;
/** Üstel geri çekilme: 30 sn, 1 dk, 2 dk, ... en fazla 6 saat */
export const backoffMs = (attempt: number) => Math.min(30_000 * 2 ** (attempt - 1), 6 * 3600_000);
export const sign = (secret: string, ts: string, body: string) => createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");

@Injectable()
export class WebhookService {
  private readonly log = new Logger("Webhook");
  constructor(private readonly db: PrismaService) {}

  /** İşlem durumu değiştiğinde üye işyerinin abone uç noktalarına teslimat kuyruğa alınır */
  async enqueueTransaction(transactionId: string) {
    const t = await this.db.transaction.findUnique({ where: { id: transactionId } });
    if (!t) return;
    const event = `${t.type === "DEPOSIT" ? "deposit" : "withdrawal"}.${t.status.toLowerCase()}`;
    const endpoints = await this.db.webhookEndpoint.findMany({ where: { active: true, app: { merchantId: t.merchantId, active: true } } });
    const payload = { event, data: { id: t.id, number: t.number.toString(), merchantRef: t.merchantRef, type: t.type, status: t.status, amount: t.amount.toString(), currency: t.currency, updatedAt: t.updatedAt } };
    for (const ep of endpoints.filter((e) => e.events.length === 0 || e.events.includes(event) || e.events.includes("*")))
      await this.db.webhookDelivery.create({ data: { endpointId: ep.id, event, payload, nextRetryAt: new Date() } });
  }

  /** Vadesi gelen teslimatları gönderir (işçi tarafından çağrılır) */
  async deliverDue(limit = 50) {
    const due = await this.db.webhookDelivery.findMany({ where: { deliveredAt: null, attempts: { lt: MAX_ATTEMPTS }, nextRetryAt: { lte: new Date() } }, include: { endpoint: true }, take: limit, orderBy: { nextRetryAt: "asc" } });
    let ok = 0;
    for (const d of due) {
      const body = JSON.stringify(d.payload);
      const ts = Math.floor(Date.now() / 1000).toString();
      let status = 0;
      try {
        const res = await fetch(d.endpoint.url, { method: "POST", body, signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json", "x-gp-timestamp": ts, "x-gp-signature": sign(d.endpoint.secret, ts, body), "x-gp-delivery": d.id } });
        status = res.status;
      } catch (e) {
        this.log.warn(`delivery ${d.id} failed: ${(e as Error).message}`);
      }
      const attempts = d.attempts + 1;
      const delivered = status >= 200 && status < 300;
      if (delivered) ok++;
      await this.db.webhookDelivery.update({ where: { id: d.id }, data: { attempts, lastStatus: status || null, deliveredAt: delivered ? new Date() : null, nextRetryAt: delivered || attempts >= MAX_ATTEMPTS ? null : new Date(Date.now() + backoffMs(attempts)) } });
    }
    return { processed: due.length, delivered: ok };
  }
}
