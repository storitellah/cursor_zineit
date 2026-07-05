-- ZineIt sync API — PostgreSQL schema (Phase 2)
-- Photo binaries live in object storage; Postgres holds metadata + documents.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email      text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS projects (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      text NOT NULL DEFAULT 'Untitled Zine',
  kind       text NOT NULL DEFAULT 'zine',
  format     text NOT NULL DEFAULT 'half',
  doc        jsonb NOT NULL,          -- latest full document (photos externalised)
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS projects_user_idx ON projects (user_id, updated_at DESC);

-- Append-only history: the single-JSON document model makes snapshots cheap.
CREATE TABLE IF NOT EXISTS snapshots (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  doc        jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS snapshots_project_idx ON snapshots (project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS photos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name        text NOT NULL,
  mime        text NOT NULL,
  storage_key text NOT NULL,          -- S3-compatible object key
  width       integer,
  height      integer,
  bytes       bigint,
  created_at  timestamptz NOT NULL DEFAULT now()
);
