/* ZineIt sync API — Phase-2 scaffold (Express + PostgreSQL).
   The editor NEVER requires this server; it exists for optional multi-device
   history. Runs against Postgres when DATABASE_URL is set, otherwise falls
   back to an in-memory store so the scaffold works with zero infrastructure. */
'use strict';
const express = require('express');
const crypto = require('crypto');

const PORT = process.env.PORT || 8787;
const DATABASE_URL = process.env.DATABASE_URL || null;

/* ---------------- storage layer ---------------- */
let store;
if (DATABASE_URL) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: DATABASE_URL });
  store = {
    async create(userId, doc) {
      const { rows } = await pool.query(
        `INSERT INTO projects (user_id, title, kind, format, doc)
         VALUES ($1,$2,$3,$4,$5) RETURNING id, title, kind, format, updated_at`,
        [userId, doc.title || 'Untitled Zine', doc.kind || 'zine', doc.format || 'half', doc]);
      return rows[0];
    },
    async list(userId) {
      const { rows } = await pool.query(
        `SELECT id, title, kind, format, updated_at FROM projects
         WHERE user_id=$1 ORDER BY updated_at DESC`, [userId]);
      return rows;
    },
    async get(userId, id) {
      const { rows } = await pool.query(
        `SELECT doc FROM projects WHERE id=$1 AND user_id=$2`, [id, userId]);
      return rows[0] ? rows[0].doc : null;
    },
    async update(userId, id, doc) {
      const { rowCount } = await pool.query(
        `UPDATE projects SET doc=$3, title=$4, updated_at=now()
         WHERE id=$1 AND user_id=$2`, [id, userId, doc, doc.title || 'Untitled Zine']);
      if (!rowCount) return false;
      await pool.query(`INSERT INTO snapshots (project_id, doc) VALUES ($1,$2)`, [id, doc]);
      return true;
    },
    async remove(userId, id) {
      const { rowCount } = await pool.query(
        `DELETE FROM projects WHERE id=$1 AND user_id=$2`, [id, userId]);
      return rowCount > 0;
    },
    async snapshots(userId, id) {
      const { rows } = await pool.query(
        `SELECT s.id, s.created_at FROM snapshots s
         JOIN projects p ON p.id=s.project_id
         WHERE s.project_id=$1 AND p.user_id=$2
         ORDER BY s.created_at DESC LIMIT 100`, [id, userId]);
      return rows;
    },
  };
} else {
  const projects = new Map();   // id → {userId, doc, updatedAt, snapshots:[]}
  store = {
    async create(userId, doc) {
      const id = crypto.randomUUID();
      projects.set(id, { userId, doc, updatedAt: new Date(), snapshots: [] });
      return { id, title: doc.title, kind: doc.kind, format: doc.format, updated_at: new Date() };
    },
    async list(userId) {
      return [...projects.entries()]
        .filter(([, p]) => p.userId === userId)
        .map(([id, p]) => ({ id, title: p.doc.title, kind: p.doc.kind, format: p.doc.format, updated_at: p.updatedAt }));
    },
    async get(userId, id) {
      const p = projects.get(id);
      return p && p.userId === userId ? p.doc : null;
    },
    async update(userId, id, doc) {
      const p = projects.get(id);
      if (!p || p.userId !== userId) return false;
      p.snapshots.push({ id: crypto.randomUUID(), doc: p.doc, created_at: new Date() });
      p.doc = doc; p.updatedAt = new Date();
      return true;
    },
    async remove(userId, id) {
      const p = projects.get(id);
      if (!p || p.userId !== userId) return false;
      projects.delete(id);
      return true;
    },
    async snapshots(userId, id) {
      const p = projects.get(id);
      if (!p || p.userId !== userId) return null;
      return p.snapshots.map(s => ({ id: s.id, created_at: s.created_at })).reverse();
    },
  };
}

/* ---------------- validation — same rules as the client's .bak restore ---- */
function validDoc(d) {
  return d && typeof d === 'object' &&
    typeof d.title === 'string' &&
    Array.isArray(d.pages) && d.pages.length >= 1 &&
    d.pages.every(p => Array.isArray(p.els)) &&
    Array.isArray(d.photos);
}

/* ---------------- app ---------------- */
const app = express();
app.use(express.json({ limit: '2mb' }));   // photos go to object storage, not here

/* Scaffold auth: a bearer token IS the user id. Replace with real auth in
   production — the surface (stateless bearer tokens) is what matters. */
app.use((req, res, next) => {
  if (req.path === '/health') return next();
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) return res.status(401).json({ error: 'missing bearer token' });
  req.userId = m[1];
  next();
});

app.get('/health', (_req, res) => res.json({ ok: true, storage: DATABASE_URL ? 'postgres' : 'memory' }));

app.post('/api/projects', async (req, res) => {
  if (!validDoc(req.body)) return res.status(422).json({ error: 'not a valid ZineIt document' });
  res.status(201).json(await store.create(req.userId, req.body));
});

app.get('/api/projects', async (req, res) => {
  res.json(await store.list(req.userId));
});

app.get('/api/projects/:id', async (req, res) => {
  const doc = await store.get(req.userId, req.params.id);
  if (!doc) return res.status(404).json({ error: 'not found' });
  res.json(doc);
});

app.put('/api/projects/:id', async (req, res) => {
  if (!validDoc(req.body)) return res.status(422).json({ error: 'not a valid ZineIt document' });
  const ok = await store.update(req.userId, req.params.id, req.body);
  if (!ok) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

app.delete('/api/projects/:id', async (req, res) => {
  const ok = await store.remove(req.userId, req.params.id);
  if (!ok) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

app.get('/api/projects/:id/snapshots', async (req, res) => {
  const rows = await store.snapshots(req.userId, req.params.id);
  if (!rows) return res.status(404).json({ error: 'not found' });
  res.json(rows);
});

/* Photo upload endpoint — scaffold only: production brokers signed
   object-store URLs instead of accepting bytes through the API. */
app.post('/api/projects/:id/photos', (_req, res) => {
  res.status(501).json({ error: 'photo storage is Phase-2 work: broker a signed upload URL to S3-compatible storage' });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`zineit-sync-api on :${PORT} (${DATABASE_URL ? 'postgres' : 'in-memory'})`));
}
module.exports = app;
