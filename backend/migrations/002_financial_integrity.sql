CREATE FUNCTION enforce_goal_contribution_transaction_match()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM transactions AS transaction_record
    WHERE transaction_record.user_id = NEW.user_id
      AND transaction_record.sync_id = NEW.transaction_sync_id
      AND transaction_record.type = 'expense'
      AND transaction_record.category = 'Tiết kiệm'
      AND transaction_record.amount = NEW.amount
      AND transaction_record.transaction_date = NEW.contribution_date
      AND transaction_record.source_sync_id = NEW.source_sync_id
  ) THEN
    RAISE EXCEPTION 'Goal contribution must match its savings transaction.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER goal_contribution_transaction_match
AFTER INSERT OR UPDATE ON goal_contributions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION enforce_goal_contribution_transaction_match();

CREATE FUNCTION enforce_transaction_goal_contribution_match()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM goal_contributions AS contribution
    WHERE contribution.user_id = NEW.user_id
      AND contribution.transaction_sync_id = NEW.sync_id
      AND (
        contribution.amount IS DISTINCT FROM NEW.amount
        OR NEW.type IS DISTINCT FROM 'expense'
        OR NEW.category IS DISTINCT FROM 'Tiết kiệm'
        OR contribution.contribution_date IS DISTINCT FROM NEW.transaction_date
        OR contribution.source_sync_id IS DISTINCT FROM NEW.source_sync_id
      )
  ) THEN
    RAISE EXCEPTION 'Transaction update would invalidate a goal contribution.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER transaction_goal_contribution_match
AFTER INSERT OR UPDATE ON transactions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION enforce_transaction_goal_contribution_match();

CREATE FUNCTION enforce_opening_balance_transaction_match()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.opening_balance_transaction_sync_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM transactions AS transaction_record
    WHERE transaction_record.user_id = NEW.user_id
      AND transaction_record.sync_id = NEW.opening_balance_transaction_sync_id
      AND transaction_record.source_sync_id = NEW.sync_id
      AND transaction_record.is_opening_balance IS TRUE
  ) THEN
    RAISE EXCEPTION 'Opening balance transaction must belong to its money source.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER money_source_opening_balance_match
AFTER INSERT OR UPDATE ON money_sources
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION enforce_opening_balance_transaction_match();

CREATE FUNCTION enforce_referenced_opening_balance_transaction_match()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM money_sources AS source
    WHERE source.user_id = NEW.user_id
      AND source.opening_balance_transaction_sync_id = NEW.sync_id
      AND (
        NEW.source_sync_id IS DISTINCT FROM source.sync_id
        OR NEW.is_opening_balance IS DISTINCT FROM TRUE
      )
  ) THEN
    RAISE EXCEPTION 'Transaction update would invalidate a money source opening balance.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER referenced_opening_balance_transaction_match
AFTER INSERT OR UPDATE ON transactions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION enforce_referenced_opening_balance_transaction_match();