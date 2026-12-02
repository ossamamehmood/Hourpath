-- Dedicated, non-privileged role used for every application query.
-- Each request transaction runs SET LOCAL ROLE hourpath_app, so Row Level
-- Security applies even if the connecting role has BYPASSRLS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hourpath_app') THEN
    CREATE ROLE hourpath_app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

DO $$
BEGIN
  EXECUTE format('GRANT hourpath_app TO %I', current_user);
EXCEPTION WHEN others THEN
  RAISE NOTICE 'Could not grant hourpath_app to %: %', current_user, SQLERRM;
END $$;

GRANT USAGE ON SCHEMA public TO hourpath_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hourpath_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hourpath_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO hourpath_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hourpath_app;
REVOKE ALL ON hp_migrations FROM hourpath_app;
