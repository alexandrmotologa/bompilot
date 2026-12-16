-- Standalone Supabase migration script for bompilot.
-- Isolated bompilot_* tables inside testeazycode-apps (ref: sudzuehzbxdtnhyhgrxn).
-- Required server env vars:
--   SUPABASE_URL, SUPABASE_API_KEY, BOMPILOT_SERVER_DB_SECRET

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS bompilot_internal;
REVOKE ALL ON SCHEMA bompilot_internal FROM PUBLIC;
GRANT USAGE ON SCHEMA bompilot_internal TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS bompilot_internal.app_config (
  key text PRIMARY KEY,
  secret_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE bompilot_internal.app_config FROM PUBLIC, anon, authenticated;
ALTER TABLE bompilot_internal.app_config ENABLE ROW LEVEL SECURITY;

-- Set server secret hash (lowercase hex SHA-256 of BOMPILOT_SERVER_DB_SECRET):
-- INSERT INTO bompilot_internal.app_config (key, secret_hash)
-- VALUES ('server_secret', '<SHA256_HEX>')
-- ON CONFLICT (key) DO UPDATE SET secret_hash = EXCLUDED.secret_hash, updated_at = now();

CREATE OR REPLACE FUNCTION bompilot_internal.verify_server_secret()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  provided text;
  expected_hash text;
BEGIN
  provided := coalesce(current_setting('request.headers', true)::jsonb ->> 'x-bompilot-server-secret', '');
  IF provided = '' THEN
    RETURN false;
  END IF;
  SELECT secret_hash INTO expected_hash
  FROM bompilot_internal.app_config
  WHERE key = 'server_secret'
  LIMIT 1;
  IF expected_hash IS NULL THEN
    RETURN false;
  END IF;
  RETURN encode(extensions.digest(convert_to(provided, 'UTF8'), 'sha256'), 'hex') = expected_hash;
END;
$$;

REVOKE ALL ON FUNCTION bompilot_internal.verify_server_secret() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bompilot_internal.verify_server_secret() TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.bompilot_workspaces (
  id text PRIMARY KEY,
  version int NOT NULL DEFAULT 1,
  project_name text NOT NULL,
  order_date text NOT NULL,
  need_by_date text NOT NULL,
  active_strategy text NOT NULL DEFAULT 'RESILIENT_SPLIT',
  premium_cap_pct numeric NOT NULL DEFAULT 8,
  include_surplus_credit boolean NOT NULL DEFAULT false,
  rules jsonb NOT NULL,
  bom_items jsonb NOT NULL,
  award_signoff jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bompilot_quotes (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public.bompilot_workspaces(id) ON DELETE CASCADE,
  vendor_name text NOT NULL,
  vendor_country text NOT NULL,
  quote_ref text NOT NULL,
  raw_text text NOT NULL,
  extraction_source text NOT NULL DEFAULT 'deterministic',
  extraction_provider text NOT NULL DEFAULT 'deterministic',
  lines jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bompilot_audit_log (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public.bompilot_workspaces(id) ON DELETE CASCADE,
  actor text NOT NULL,
  action text NOT NULL,
  target_id text NOT NULL DEFAULT '',
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bompilot_outbox (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public.bompilot_workspaces(id) ON DELETE CASCADE,
  channel text NOT NULL,
  recipient text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'QUEUED',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bompilot_rate_limits (
  bucket_key text NOT NULL,
  window_start bigint NOT NULL,
  count int NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket_key, window_start)
);

ALTER TABLE public.bompilot_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bompilot_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bompilot_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bompilot_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bompilot_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bompilot_workspaces_policy ON public.bompilot_workspaces;
CREATE POLICY bompilot_workspaces_policy ON public.bompilot_workspaces
  FOR ALL USING (bompilot_internal.verify_server_secret())
  WITH CHECK (bompilot_internal.verify_server_secret());

DROP POLICY IF EXISTS bompilot_quotes_policy ON public.bompilot_quotes;
CREATE POLICY bompilot_quotes_policy ON public.bompilot_quotes
  FOR ALL USING (bompilot_internal.verify_server_secret())
  WITH CHECK (bompilot_internal.verify_server_secret());

DROP POLICY IF EXISTS bompilot_audit_log_policy ON public.bompilot_audit_log;
CREATE POLICY bompilot_audit_log_policy ON public.bompilot_audit_log
  FOR ALL USING (bompilot_internal.verify_server_secret())
  WITH CHECK (bompilot_internal.verify_server_secret());

DROP POLICY IF EXISTS bompilot_outbox_policy ON public.bompilot_outbox;
CREATE POLICY bompilot_outbox_policy ON public.bompilot_outbox
  FOR ALL USING (bompilot_internal.verify_server_secret())
  WITH CHECK (bompilot_internal.verify_server_secret());

DROP POLICY IF EXISTS bompilot_rate_limits_policy ON public.bompilot_rate_limits;
CREATE POLICY bompilot_rate_limits_policy ON public.bompilot_rate_limits
  FOR ALL USING (bompilot_internal.verify_server_secret())
  WITH CHECK (bompilot_internal.verify_server_secret());
