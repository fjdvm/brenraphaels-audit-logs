-- Retention (ADR-0006). Run once as the database owner, then set audit_retention's login password separately.
-- audit_runtime gains nothing on audit_events: deletion runs only under audit_retention.
CREATE ROLE audit_retention LOGIN;
CREATE TABLE retention_archives (
  id uuid PRIMARY KEY,
  before timestamptz NOT NULL,
  recorded_through timestamptz NOT NULL,
  event_count integer NOT NULL,
  requested_by_id text NOT NULL,
  requested_by_name text NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE retention_runs (
  cycle_end timestamptz NOT NULL,
  stage text NOT NULL CHECK (stage IN ('notice_7d', 'notice_3d', 'purge')),
  claimed_at timestamptz NOT NULL,
  completed_at timestamptz,
  deleted_count integer,
  PRIMARY KEY (cycle_end, stage)
);
GRANT USAGE ON SCHEMA public TO audit_retention;
GRANT SELECT, INSERT, DELETE ON audit_events TO audit_retention;
GRANT SELECT ON retention_archives TO audit_retention;
GRANT SELECT, INSERT, UPDATE, DELETE ON retention_runs TO audit_retention;
GRANT SELECT, INSERT ON retention_archives TO audit_runtime;
GRANT SELECT ON retention_runs TO audit_runtime;
