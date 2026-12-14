-- The API binds a verified auth UUID to each transaction. Browser roles never
-- need access to these tables, including through the Supabase Data API.
ALTER TABLE macrotrackr.users ADD COLUMN auth_id uuid UNIQUE
  REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE FUNCTION macrotrackr.provision_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  account_id integer;
BEGIN
  IF NEW.email IS NULL THEN RETURN NEW; END IF;
  INSERT INTO macrotrackr.users (auth_id, email, first_name, last_name)
  VALUES (NEW.id, NEW.email,
    left(coalesce(NEW.raw_user_meta_data->>'firstName', ''), 100),
    left(coalesce(NEW.raw_user_meta_data->>'lastName', ''), 100))
  RETURNING id INTO account_id;
  INSERT INTO macrotrackr.user_details (user_id) VALUES (account_id);
  INSERT INTO macrotrackr.macro_targets (user_id) VALUES (account_id);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION macrotrackr.provision_user() FROM PUBLIC;
CREATE TRIGGER macrotrackr_signup AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION macrotrackr.provision_user();

CREATE FUNCTION macrotrackr.sync_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE macrotrackr.users SET email = NEW.email WHERE auth_id = NEW.id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION macrotrackr.sync_email() FROM PUBLIC;
CREATE TRIGGER macrotrackr_email AFTER UPDATE OF email ON auth.users
FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email)
EXECUTE FUNCTION macrotrackr.sync_email();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'macrotrackr_edge') THEN
    CREATE ROLE macrotrackr_edge NOLOGIN NOINHERIT;
  END IF;
END;
$$;
GRANT macrotrackr_edge TO postgres;
GRANT USAGE ON SCHEMA macrotrackr TO macrotrackr_edge;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA macrotrackr TO macrotrackr_edge;
GRANT SELECT, UPDATE (first_name, last_name, updated_at) ON macrotrackr.users TO macrotrackr_edge;
ALTER TABLE macrotrackr.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_profile ON macrotrackr.users TO macrotrackr_edge
USING (auth_id = nullif(current_setting('macrotrackr.auth_id', true), '')::uuid);

DO $$
DECLARE
  relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY['user_details','macro_entries','weight_goals',
      'macro_targets','habits','weight_log','saved_meals','partial_days'] LOOP
    EXECUTE format('ALTER TABLE macrotrackr.%I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON macrotrackr.%I TO macrotrackr_edge', relation);
    EXECUTE format('CREATE POLICY own_records ON macrotrackr.%I TO macrotrackr_edge
      USING (user_id IN (SELECT id FROM macrotrackr.users))', relation);
  END LOOP;
END;
$$;
