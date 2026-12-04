import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(buf: Buffer) {
  let bits = 0, val = 0, out = "";
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function unbase32(s: string) {
  let bits = 0, val = 0; const out: number[] = [];
  for (const c of s.replace(/=+$/, "")) { val = (val << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function hotp(secret: Buffer, counter: number) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", secret).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, "0");
}
/** RFC 6238 TOTP doğrulaması, ±1 adım saat kayması toleransı */
export function verifyTotp(secretB32: string, code: string, now = Date.now()) {
  const secret = unbase32(secretB32);
  const step = Math.floor(now / 30_000);
  return [-1, 0, 1].some((d) => { const c = Buffer.from(hotp(secret, step + d)); const g = Buffer.from(code.padStart(6, "0")); return c.length === g.length && timingSafeEqual(c, g); });
}
export const newTotpSecret = () => base32(randomBytes(20));
export const otpauthUrl = (secret: string, email: string) => `otpauth://totp/Genius%20Pro:${encodeURIComponent(email)}?secret=${secret}&issuer=Genius%20Pro&period=30&digits=6`;

/** TOTP sırları veritabanında AES-256-GCM ile şifreli tutulur */
const key = () => createHash("sha256").update(process.env.TOTP_ENC_KEY ?? process.env.JWT_SECRET ?? "dev-secret").digest();
export function encrypt(plain: string) {
  const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${enc.toString("base64")}`;
}
export function decrypt(blob: string) {
  const [, iv, tag, data] = blob.split(":");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64")); d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}
