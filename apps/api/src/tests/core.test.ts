import { test } from "node:test";
import assert from "node:assert/strict";
import { validIban } from "../services/routing.service";
import { nameSimilarity } from "../services/risk.service";
import { canTransition } from "../modules/transactions/state-machine";
import { base32, verifyTotp } from "../common/totp";
import { createHmac } from "crypto";
import { backoffMs, sign } from "../services/webhook.service";
import { decrypt, encrypt } from "../common/totp";

test("IBAN mod-97 doğrulaması", () => {
  assert.equal(validIban("TR330006100519786457841326"), true);
  assert.equal(validIban("TR33 0006 1005 1978 6457 8413 26"), true);
  assert.equal(validIban("TR330006100519786457841327"), false);
  assert.equal(validIban("TR000000000000000000000001"), false);
  assert.equal(validIban("TR330006100519786457841326", { length: 22, pattern: "^TR\\d{20}$" }), false);
});

test("İsim benzerliği: sıra ve aksandan bağımsız", () => {
  assert.equal(nameSimilarity("Ornek Yaptirimli Kisi", "Örnek Yaptırımlı Kişi"), 100);
  assert.equal(nameSimilarity("Kisi Yaptirimli Ornek", "Ornek Yaptirimli Kisi"), 100);
  assert.ok(nameSimilarity("Ahmet Yılmaz", "Ornek Yaptirimli Kisi") < 40);
});

test("Durum makinesi geçişleri", () => {
  assert.equal(canTransition("PENDING", "SUCCEEDED"), true);
  assert.equal(canTransition("SUCCEEDED", "FAILED"), false);
  assert.equal(canTransition("FAILED", "SUCCEEDED"), false);
  assert.equal(canTransition("EXPIRED", "SUCCEEDED"), true);
});

test("TOTP (RFC 6238 test vektörü, SHA1)", () => {
  const secret = base32(Buffer.from("12345678901234567890"));
  // RFC 6238: T=59s → 94287082 (8 hane); 6 haneli karşılığı 287082
  assert.equal(verifyTotp(secret, "287082", 59_000), true);
  assert.equal(verifyTotp(secret, "000000", 59_000), false);
});

test("Şifreleme gidiş-dönüş", () => {
  assert.equal(decrypt(encrypt("gizli")), "gizli");
});

test("Webhook imzası ve geri çekilme", () => {
  assert.equal(sign("s", "1", "{}"), createHmac("sha256", "s").update("1.{}").digest("hex"));
  assert.equal(backoffMs(1), 30_000);
  assert.equal(backoffMs(2), 60_000);
  assert.equal(backoffMs(20), 6 * 3600_000);
});
