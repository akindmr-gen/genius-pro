import { TransactionStatus } from "@gp/db";

/** İzinli durum geçişleri. Son durumlardan çıkış yalnızca iade/ters kayıt ile olur. */
export const TRANSITIONS: Record<TransactionStatus, TransactionStatus[]> = {
  CREATED: ["PENDING", "CANCELLED", "EXPIRED", "FAILED"],
  PENDING: ["PROCESSING", "AWAITING_PROOF", "SUCCEEDED", "FAILED", "EXPIRED", "CANCELLED", "UNKNOWN"],
  PROCESSING: ["SUCCEEDED", "FAILED", "AWAITING_PROOF", "UNKNOWN"],
  AWAITING_PROOF: ["SUCCEEDED", "FAILED", "UNKNOWN"],
  UNKNOWN: ["SUCCEEDED", "FAILED"],
  SUCCEEDED: ["REFUNDED", "RETURNED"],
  FAILED: [],
  EXPIRED: ["SUCCEEDED"], // geç gelen ödeme, eşleştirme ile kabul edilir
  CANCELLED: [],
  REFUNDED: [],
  RETURNED: [],
};

export const canTransition = (from: TransactionStatus, to: TransactionStatus) => TRANSITIONS[from].includes(to);
export const OPEN_STATUSES: TransactionStatus[] = ["CREATED", "PENDING", "PROCESSING", "AWAITING_PROOF", "UNKNOWN"];
