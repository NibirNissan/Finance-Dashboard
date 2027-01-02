import { pool } from "@workspace/db";
import { logger } from "./logger";

/**
 * Runs idempotent schema migrations on every server start using the shared
 * connection pool (SSL already configured for cloud Postgres providers).
 *
 * Every statement uses IF NOT EXISTS / DO…EXCEPTION guards — safe to replay
 * against a database that already has the correct schema.
 *
 * Column names and types here must stay in sync with lib/db/src/schema/*.ts.
 */
const MIGRATION_SQL = `
-- ── Enums ──────────────────────────────────────────────────────────────────

DO $$ BEGIN
  CREATE TYPE account_type AS ENUM ('Single Person', 'Family');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('user', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE user_status AS ENUM ('active', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE expense_type AS ENUM ('recurring', 'one-time');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE payment_method AS ENUM ('bKash', 'Nagad');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE payment_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE income_kind AS ENUM ('business', 'freelance', 'job');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE family_role AS ENUM ('owner', 'member');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ── users ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS users (
  id                  SERIAL PRIMARY KEY,
  clerk_user_id       TEXT UNIQUE,
  name                TEXT NOT NULL,
  email               TEXT NOT NULL UNIQUE,
  password_hash       TEXT,
  phone               TEXT,
  account_type        account_type,
  income_kinds        TEXT[]      NOT NULL DEFAULT '{}',
  role                user_role   NOT NULL DEFAULT 'user',
  subscription_plan   TEXT        NOT NULL DEFAULT 'free',
  subscription_expiry TIMESTAMPTZ,
  status              user_status NOT NULL DEFAULT 'active',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── categories ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS categories (
  id         SERIAL PRIMARY KEY,
  name       TEXT        NOT NULL UNIQUE,
  icon       TEXT,
  is_active  BOOLEAN     NOT NULL DEFAULT TRUE,
  sort_order INTEGER     NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── families ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS families (
  id                SERIAL PRIMARY KEY,
  name              TEXT        NOT NULL,
  invite_code       TEXT        UNIQUE,
  invite_expires_at TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One row per person: nobody is in two families at once
CREATE TABLE IF NOT EXISTS family_members (
  user_id   INTEGER     PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  family_id INTEGER     NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  role      family_role NOT NULL DEFAULT 'member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS family_members_family ON family_members (family_id);

-- ── expenses ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS expenses (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id),
  title      TEXT         NOT NULL,
  amount     NUMERIC(12,2) NOT NULL,
  category   TEXT         NOT NULL,
  date       DATE         NOT NULL,
  type       expense_type NOT NULL DEFAULT 'one-time',
  note       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── incomes ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS incomes (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       income_kind   NOT NULL,
  client     TEXT          NOT NULL,
  amount     NUMERIC(12,2) NOT NULL,
  method     TEXT          NOT NULL,
  work       TEXT,
  date       DATE          NOT NULL,
  note       TEXT,
  created_at TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS incomes_user_date ON incomes (user_id, date);

-- ── pricing_plans ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS pricing_plans (
  id                  SERIAL PRIMARY KEY,
  plan_name           TEXT          NOT NULL,
  slug                TEXT          NOT NULL UNIQUE,
  price               NUMERIC(10,2) NOT NULL,
  duration_in_months  INTEGER       NOT NULL,
  features            TEXT[]        NOT NULL DEFAULT '{}',
  is_active           BOOLEAN       NOT NULL DEFAULT TRUE,
  sort_order          INTEGER       NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── system_settings ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS system_settings (
  id                       SERIAL PRIMARY KEY,
  announcement_text        TEXT    NOT NULL DEFAULT '',
  is_announcement_active   BOOLEAN NOT NULL DEFAULT FALSE,
  allow_registrations      BOOLEAN NOT NULL DEFAULT TRUE,
  bkash_number             TEXT    NOT NULL DEFAULT '',
  nagad_number             TEXT    NOT NULL DEFAULT '',
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ── payment_requests ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS payment_requests (
  id             SERIAL PRIMARY KEY,
  user_id        INTEGER        NOT NULL REFERENCES users(id)          ON DELETE CASCADE,
  plan_id        INTEGER        NOT NULL REFERENCES pricing_plans(id)  ON DELETE CASCADE,
  amount         INTEGER        NOT NULL,
  payment_method payment_method NOT NULL,
  sender_number  TEXT           NOT NULL,
  transaction_id TEXT           NOT NULL UNIQUE,
  status         payment_status NOT NULL DEFAULT 'pending',
  reviewed_by    INTEGER        REFERENCES users(id),
  reviewed_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_one_pending_per_user
  ON payment_requests (user_id)
  WHERE status = 'pending';

-- ── admin_logs ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS admin_logs (
  id          SERIAL PRIMARY KEY,
  admin_id    INTEGER NOT NULL,
  action_type TEXT    NOT NULL,
  description TEXT    NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Repair tables created by older versions of this migration ─────────────
-- An earlier release created some tables with different columns. CREATE
-- TABLE IF NOT EXISTS skips those, so bring them in line here: rename or
-- relax legacy columns and add any missing ones. Nothing is dropped.

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'users' AND column_name = 'clerk_id')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'users' AND column_name = 'clerk_user_id') THEN
    ALTER TABLE users RENAME COLUMN clerk_id TO clerk_user_id;
  END IF;
END $$;

DO $$
DECLARE r record;
BEGIN
  -- Legacy NOT NULL columns the current app never writes.
  FOR r IN SELECT * FROM (VALUES
      ('users', 'clerk_id'),
      ('users', 'clerk_user_id'),
      ('categories', 'user_id'),
      ('pricing_plans', 'name'),
      ('system_settings', 'key'),
      ('admin_logs', 'action')
    ) AS t(tbl, col)
  LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_name = r.tbl AND column_name = r.col) THEN
      EXECUTE format('ALTER TABLE %I ALTER COLUMN %I DROP NOT NULL', r.tbl, r.col);
    END IF;
  END LOOP;
END $$;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS clerk_user_id       TEXT,
  ADD COLUMN IF NOT EXISTS password_hash       TEXT,
  ADD COLUMN IF NOT EXISTS phone               TEXT,
  ADD COLUMN IF NOT EXISTS account_type        account_type,
  ADD COLUMN IF NOT EXISTS income_kinds        TEXT[]      NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS role                user_role   NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS subscription_plan   TEXT        NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS subscription_expiry TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS status              user_status NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE users SET name = split_part(email, '@', 1) WHERE name IS NULL;
ALTER TABLE users ALTER COLUMN name SET NOT NULL;

DO $$ BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS users_clerk_user_id_unique ON users (clerk_user_id);
EXCEPTION WHEN others THEN NULL;
END $$;

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS icon       TEXT,
  ADD COLUMN IF NOT EXISTS is_active  BOOLEAN     NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER     NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$ BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS categories_name_unique ON categories (name);
EXCEPTION WHEN others THEN NULL;
END $$;

ALTER TABLE expenses
  ADD COLUMN IF NOT EXISTS type expense_type NOT NULL DEFAULT 'one-time',
  ADD COLUMN IF NOT EXISTS note TEXT,
  -- Empty for personal entries, which is every entry made before families existed.
  -- When a family ends, its entries go back to whoever added them.
  ADD COLUMN IF NOT EXISTS family_id INTEGER REFERENCES families(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS expenses_family_date ON expenses (family_id, date) WHERE family_id IS NOT NULL;

ALTER TABLE pricing_plans
  ADD COLUMN IF NOT EXISTS plan_name          TEXT,
  ADD COLUMN IF NOT EXISTS slug               TEXT,
  ADD COLUMN IF NOT EXISTS duration_in_months INTEGER,
  ADD COLUMN IF NOT EXISTS sort_order         INTEGER     NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'pricing_plans' AND column_name = 'name') THEN
    UPDATE pricing_plans SET plan_name = name WHERE plan_name IS NULL;
  END IF;
END $$;
UPDATE pricing_plans SET plan_name = 'Plan ' || id WHERE plan_name IS NULL;
UPDATE pricing_plans SET slug = 'plan-' || id WHERE slug IS NULL;
UPDATE pricing_plans SET duration_in_months = 1 WHERE duration_in_months IS NULL;
UPDATE pricing_plans SET features = '{}' WHERE features IS NULL;
ALTER TABLE pricing_plans
  ALTER COLUMN plan_name SET NOT NULL,
  ALTER COLUMN slug SET NOT NULL,
  ALTER COLUMN duration_in_months SET NOT NULL,
  ALTER COLUMN features SET DEFAULT '{}',
  ALTER COLUMN features SET NOT NULL;

DO $$ BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS pricing_plans_slug_unique ON pricing_plans (slug);
EXCEPTION WHEN others THEN NULL;
END $$;

ALTER TABLE system_settings
  ADD COLUMN IF NOT EXISTS announcement_text      TEXT        NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_announcement_active BOOLEAN     NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS allow_registrations    BOOLEAN     NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS bkash_number           TEXT        NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS nagad_number           TEXT        NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Seed one settings row if the table is empty
INSERT INTO system_settings (id)
  SELECT 1
  WHERE NOT EXISTS (SELECT 1 FROM system_settings WHERE id = 1);
SELECT setval(pg_get_serial_sequence('system_settings', 'id'),
              GREATEST((SELECT MAX(id) FROM system_settings), 1));

ALTER TABLE admin_logs
  ADD COLUMN IF NOT EXISTS action_type TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'admin_logs' AND column_name = 'action') THEN
    UPDATE admin_logs SET action_type = action WHERE action_type IS NULL;
  END IF;
END $$;
UPDATE admin_logs SET action_type = 'unknown' WHERE action_type IS NULL;
UPDATE admin_logs SET description = '' WHERE description IS NULL;
ALTER TABLE admin_logs
  ALTER COLUMN action_type SET NOT NULL,
  ALTER COLUMN description SET NOT NULL;

-- ── Paid plans ─────────────────────────────────────────────────────────────

ALTER TABLE system_settings
  ADD COLUMN IF NOT EXISTS locked_features TEXT[] NOT NULL DEFAULT '{income,family}',
  ADD COLUMN IF NOT EXISTS site            JSONB  NOT NULL DEFAULT '{}';

ALTER TABLE payment_requests
  ADD COLUMN IF NOT EXISTS review_note TEXT NOT NULL DEFAULT '',
  ALTER COLUMN amount TYPE NUMERIC(10,2);

-- Runs once: afterwards the admin panel owns the plans
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema()
                   AND table_name = 'pricing_plans' AND column_name = 'price_usd') THEN
    ALTER TABLE pricing_plans
      ADD COLUMN price_usd NUMERIC(10,2),
      ADD COLUMN IF NOT EXISTS badge TEXT NOT NULL DEFAULT '';

    -- An existing taka price stays. A new plan gets 0, "not set yet", and can't be bought until it has one.
    UPDATE pricing_plans SET price_usd = 2.99, is_active = TRUE,
      features = ARRAY['Everything in Free', 'Income tracking', 'Family sharing']
      WHERE slug = 'monthly';
    INSERT INTO pricing_plans (plan_name, slug, price, price_usd, duration_in_months, features, sort_order)
      SELECT 'Monthly', 'monthly', 0, 2.99, 1,
             ARRAY['Everything in Free', 'Income tracking', 'Family sharing'], 1
      WHERE NOT EXISTS (SELECT 1 FROM pricing_plans WHERE slug = 'monthly');

    UPDATE pricing_plans SET price_usd = 24.99, is_active = TRUE, badge = 'Save 30%',
      features = ARRAY['Everything in Monthly', 'Pay once for the whole year']
      WHERE slug = 'yearly';
    INSERT INTO pricing_plans (plan_name, slug, price, price_usd, duration_in_months, features, badge, sort_order)
      SELECT 'Yearly', 'yearly', 0, 24.99, 12,
             ARRAY['Everything in Monthly', 'Pay once for the whole year'], 'Save 30%', 2
      WHERE NOT EXISTS (SELECT 1 FROM pricing_plans WHERE slug = 'yearly');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema()
                   AND table_name = 'users' AND column_name = 'last_seen_at') THEN
    ALTER TABLE users ADD COLUMN last_seen_at TIMESTAMPTZ;
    -- The best guess for the time before visits were noted: the last entry they added
    UPDATE users SET last_seen_at = GREATEST(
      (SELECT MAX(created_at) FROM expenses WHERE user_id = users.id),
      (SELECT MAX(created_at) FROM incomes  WHERE user_id = users.id),
      users.created_at);
  END IF;
END $$;
`;

export async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query(MIGRATION_SQL);
    logger.info("Database migrations applied");
  } catch (err) {
    logger.error({ err }, "Migration failed — aborting startup");
    throw err;
  } finally {
    client.release();
  }
}
