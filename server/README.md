# ZineIt sync API — Phase-2 scaffold

**The editor never needs this.** `index.html` is complete and fully local.
This scaffold exists so optional multi-device history can be added later
without redesigning anything — see `../docs/ARCHITECTURE.md`.

```bash
cd server
npm install

# zero-infrastructure dev mode (in-memory store)
npm start

# against PostgreSQL
export DATABASE_URL=postgres://user:pass@host/zineit
npm run migrate
npm start
```

Endpoints (bearer token = user id in the scaffold):

```
GET    /health
POST   /api/projects                  create (body = ZineIt document JSON)
GET    /api/projects                  list
GET    /api/projects/:id              latest document
PUT    /api/projects/:id              replace document (+ snapshot)
DELETE /api/projects/:id
GET    /api/projects/:id/snapshots    history
POST   /api/projects/:id/photos      501 — production brokers signed S3 URLs
```
