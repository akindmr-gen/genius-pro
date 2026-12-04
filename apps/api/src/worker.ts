import "reflect-metadata";
import { Injectable, Logger, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { PrismaModule, PrismaService } from "./common/prisma.service";
import { WebhookService } from "./services/webhook.service";

/**
 * Arka plan işçisi. Her görev PostgreSQL advisory lock ile tek örnekte çalışır,
 * böylece birden fazla işçi güvenle çalıştırılabilir. Sonuç ScheduledJob tablosuna yazılır.
 */
@Injectable()
class Jobs {
  private readonly log = new Logger("Worker");
  constructor(private readonly db: PrismaService, private readonly webhooks: WebhookService) {}

  /** Süresi dolan bekleyen yatırımları EXPIRED yapar ve webhook kuyruğa alır */
  async expireTransactions() {
    const due = await this.db.transaction.findMany({ where: { type: "DEPOSIT", status: { in: ["CREATED", "PENDING"] }, expiresAt: { lt: new Date() } }, select: { id: true, status: true }, take: 500 });
    for (const t of due) {
      await this.db.$transaction([
        this.db.transaction.update({ where: { id: t.id }, data: { status: "EXPIRED" } }),
        this.db.transactionEvent.create({ data: { transactionId: t.id, fromStatus: t.status, toStatus: "EXPIRED", source: "system", note: "expired_by_worker" } }),
      ]);
      await this.webhooks.enqueueTransaction(t.id);
    }
    return { expired: due.length };
  }

  /** Yaptırım listesi tazeleme: gerçek kaynak bağlantısı ortam yapılandırmasıyla eklenir */
  async refreshSanctions() {
    const lists = await this.db.sanctionsList.findMany({ include: { _count: { select: { entries: true } } } });
    return { lists: lists.map((l) => ({ source: l.source, entries: l._count.entries })) };
  }

  readonly table: Record<string, { everyMs: number; run: () => Promise<unknown> }> = {
    "transactions.expire": { everyMs: 60_000, run: () => this.expireTransactions() },
    "webhooks.retry": { everyMs: 15_000, run: () => this.webhooks.deliverDue() },
    "sanctions.refresh": { everyMs: 24 * 3600_000, run: () => this.refreshSanctions() },
  };

  async tick(key: string, lockId: number) {
    const job = await this.db.scheduledJob.findUnique({ where: { key } });
    if (job && !job.active) return;
    const [{ locked }] = await this.db.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_lock(${lockId}) AS locked`;
    if (!locked) return;
    try {
      const res = await this.table[key].run();
      await this.db.scheduledJob.upsert({ where: { key }, update: { lastRunAt: new Date(), lastOk: true }, create: { key, cron: `every ${this.table[key].everyMs / 1000}s`, lastRunAt: new Date(), lastOk: true } });
      this.log.log(`${key} ${JSON.stringify(res)}`);
    } catch (e) {
      await this.db.scheduledJob.update({ where: { key }, data: { lastRunAt: new Date(), lastOk: false } }).catch(() => undefined);
      this.log.error(`${key} failed: ${(e as Error).message}`);
    } finally {
      await this.db.$queryRaw`SELECT pg_advisory_unlock(${lockId})`;
    }
  }
}

@Module({ imports: [PrismaModule], providers: [Jobs, WebhookService] })
class WorkerModule {}

async function main() {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  const jobs = app.get(Jobs);
  Object.entries(jobs.table).forEach(([key, j], i) => {
    const lockId = 77000 + i;
    jobs.tick(key, lockId);
    setInterval(() => jobs.tick(key, lockId), j.everyMs);
  });
  console.log("Worker started:", Object.keys(jobs.table).join(", "));
}
main();
