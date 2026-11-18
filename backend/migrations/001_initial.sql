CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  username_normalized text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX sessions_user_id_idx ON sessions(user_id);

CREATE TABLE money_sources (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sync_id uuid NOT NULL DEFAULT gen_random_uuid(),
  local_id bigint NOT NULL CHECK (local_id > 0),
  name text NOT NULL,
  type text NOT NULL,
  financial_kind text CHECK (financial_kind IN ('income', 'expense', 'debt', 'lent')),
  initial_balance bigint NOT NULL,
  balance_mode text CHECK (balance_mode IN ('asset', 'debt')),
  credit_limit bigint CHECK (credit_limit IS NULL OR credit_limit >= 0),
  include_in_total boolean,
  opening_balance_transaction_sync_id uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  deleted_at timestamptz,
  PRIMARY KEY (user_id, sync_id),
  UNIQUE (user_id, local_id)
);

CREATE TABLE transactions (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sync_id uuid NOT NULL DEFAULT gen_random_uuid(),
  local_id bigint NOT NULL CHECK (local_id > 0),
  type text NOT NULL CHECK (type IN ('income', 'expense', 'borrow', 'repay', 'lend', 'collect', 'cardPayment')),
  amount bigint NOT NULL CHECK (amount > 0),
  category text NOT NULL,
  note text,
  transaction_date date NOT NULL,
  source_sync_id uuid,
  related_source_sync_id uuid,
  counterparty text,
  is_opening_balance boolean,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  deleted_at timestamptz,
  PRIMARY KEY (user_id, sync_id),
  UNIQUE (user_id, local_id),
  FOREIGN KEY (user_id, source_sync_id) REFERENCES money_sources(user_id, sync_id)
    DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (user_id, related_source_sync_id) REFERENCES money_sources(user_id, sync_id)
    DEFERRABLE INITIALLY DEFERRED
);

ALTER TABLE money_sources
  ADD CONSTRAINT money_sources_opening_transaction_fk
  FOREIGN KEY (user_id, opening_balance_transaction_sync_id)
  REFERENCES transactions(user_id, sync_id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE budgets (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sync_id uuid NOT NULL DEFAULT gen_random_uuid(),
  local_id bigint NOT NULL CHECK (local_id > 0),
  category text NOT NULL,
  note text,
  subcategories text[],
  budget_limit bigint NOT NULL CHECK (budget_limit >= 0),
  month text NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  deleted_at timestamptz,
  PRIMARY KEY (user_id, sync_id),
  UNIQUE (user_id, local_id)
);

CREATE TABLE goals (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sync_id uuid NOT NULL DEFAULT gen_random_uuid(),
  local_id bigint NOT NULL CHECK (local_id > 0),
  name text NOT NULL,
  target_amount bigint NOT NULL CHECK (target_amount > 0),
  saved_amount bigint NOT NULL CHECK (saved_amount >= 0),
  deadline date NOT NULL,
  task_rewarded boolean,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  deleted_at timestamptz,
  PRIMARY KEY (user_id, sync_id),
  UNIQUE (user_id, local_id)
);

CREATE TABLE goal_contributions (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sync_id uuid NOT NULL DEFAULT gen_random_uuid(),
  local_id bigint NOT NULL CHECK (local_id > 0),
  goal_sync_id uuid NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  contribution_date date NOT NULL,
  source_sync_id uuid NOT NULL,
  transaction_sync_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  deleted_at timestamptz,
  PRIMARY KEY (user_id, sync_id),
  UNIQUE (user_id, local_id),
  UNIQUE (user_id, transaction_sync_id),
  FOREIGN KEY (user_id, goal_sync_id) REFERENCES goals(user_id, sync_id)
    DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (user_id, source_sync_id) REFERENCES money_sources(user_id, sync_id)
    DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (user_id, transaction_sync_id) REFERENCES transactions(user_id, sync_id)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE tasks (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sync_id uuid NOT NULL DEFAULT gen_random_uuid(),
  local_id bigint NOT NULL CHECK (local_id > 0),
  title text NOT NULL,
  completed boolean NOT NULL,
  reward bigint NOT NULL CHECK (reward > 0),
  task_date date NOT NULL,
  completed_at timestamptz,
  goal_sync_id uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  deleted_at timestamptz,
  PRIMARY KEY (user_id, sync_id),
  UNIQUE (user_id, local_id),
  FOREIGN KEY (user_id, goal_sync_id) REFERENCES goals(user_id, sync_id)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE mochi_points (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sync_id uuid NOT NULL DEFAULT gen_random_uuid(),
  local_id bigint NOT NULL CHECK (local_id > 0),
  total bigint NOT NULL CHECK (total >= 0),
  unlocked_accessories text[],
  check_in_dates text[],
  point_history jsonb,
  budget_penalty_keys text[],
  category_setup_completed boolean,
  onboarding_enabled boolean,
  onboarding_completed_pages text[],
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  deleted_at timestamptz,
  PRIMARY KEY (user_id, sync_id),
  UNIQUE (user_id, local_id)
);

CREATE TABLE user_preferences (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preference_key text NOT NULL,
  value text,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  deleted_at timestamptz,
  PRIMARY KEY (user_id, preference_key)
);

CREATE INDEX transactions_user_updated_idx ON transactions(user_id, updated_at);
CREATE INDEX budgets_user_updated_idx ON budgets(user_id, updated_at);
CREATE INDEX goals_user_updated_idx ON goals(user_id, updated_at);
CREATE INDEX goal_contributions_user_updated_idx ON goal_contributions(user_id, updated_at);
CREATE INDEX tasks_user_updated_idx ON tasks(user_id, updated_at);
CREATE INDEX money_sources_user_updated_idx ON money_sources(user_id, updated_at);
CREATE INDEX mochi_points_user_updated_idx ON mochi_points(user_id, updated_at);

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'transactions', 'budgets', 'goals', 'goal_contributions', 'tasks',
    'money_sources', 'mochi_points', 'user_preferences'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE POLICY account_isolation ON %I USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''')::uuid) WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), '''')::uuid)',
      table_name
    );
  END LOOP;
END $$;