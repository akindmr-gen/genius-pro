import { Injectable } from "@nestjs/common";
import { createHash } from "crypto";
import { PrismaService } from "./prisma.service";

/** Hash zincirli, salt eklenebilir denetim kaydı */
@Injectable()
export class AuditService {
  constructor(private readonly db: PrismaService) {}

  async log(e: { actorId?: string; action: string; entityType: string; entityId?: string; before?: unknown; after?: unknown; ip?: string }) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(42001)`);
      const prev = await tx.auditLog.findFirst({ orderBy: { id: "desc" }, select: { hash: true } });
      const body = JSON.stringify({ ...e, at: new Date().toISOString(), prev: prev?.hash ?? null });
      const hash = createHash("sha256").update(body).digest("hex");
      return tx.auditLog.create({
        data: { actorId: e.actorId, action: e.action, entityType: e.entityType, entityId: e.entityId, before: e.before as any, after: e.after as any, ip: e.ip, prevHash: prev?.hash, hash },
      });
    });
  }
}
