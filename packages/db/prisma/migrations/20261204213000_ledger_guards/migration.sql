-- Çift kayıt garantisi: bir yevmiye kaydının postingleri commit anında sıfıra toplanmalı.
CREATE OR REPLACE FUNCTION gp_check_entry_balanced() RETURNS trigger AS $$
DECLARE s NUMERIC;
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO s FROM "LedgerPosting" WHERE "entryId" = NEW."entryId";
  IF s <> 0 THEN
    RAISE EXCEPTION 'Journal entry % is unbalanced (sum=%)', NEW."entryId", s;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER ledger_posting_balanced
AFTER INSERT OR UPDATE ON "LedgerPosting"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION gp_check_entry_balanced();

-- Defter ve denetim kayıtları değiştirilemez / silinemez (düzeltme = ters kayıt).
CREATE OR REPLACE FUNCTION gp_forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_posting_immutable BEFORE UPDATE OR DELETE ON "LedgerPosting"
FOR EACH ROW EXECUTE FUNCTION gp_forbid_mutation();
CREATE TRIGGER audit_log_immutable BEFORE UPDATE OR DELETE ON "AuditLog"
FOR EACH ROW EXECUTE FUNCTION gp_forbid_mutation();

-- Bakiye görünümü
CREATE VIEW "LedgerBalance" AS
SELECT a.id AS "accountId", a.code, a."ownerType", a."ownerId", a.currency,
       COALESCE(SUM(p.amount), 0) AS balance,
       COALESCE((SELECT SUM(h.amount) FROM "BalanceHold" h WHERE h."accountId" = a.id AND h."releasedAt" IS NULL), 0) AS held
FROM "LedgerAccount" a
LEFT JOIN "LedgerPosting" p ON p."accountId" = a.id
GROUP BY a.id;
