# AGENTS.md

## Cursor Cloud specific instructions

This repo is a **zero-build, local-first** project with two independent single-file web apps plus one optional backend scaffold. Dependencies (`npm install` at the repo root and in `server/`) are already installed by the startup update script, so start from running/testing.

### Components & how to run them

- **ZineIt web app** — `index.html` (the primary product). Pure static HTML/CSS/vanilla JS. No build step. Just open it in a browser; for cloud testing serve it statically, e.g. `python3 -m http.server 8080` from the repo root, then load `http://localhost:8080/index.html`.
- **Home Archive web app** — `home-archive-by-storitellah.html`. Same deal: static, open directly or via the static server (`http://localhost:8080/home-archive-by-storitellah.html`). Uses IndexedDB + strict CSP.
- **Sync API (optional)** — `server/` (Express + PostgreSQL). Not used by either editor. Run with `cd server && npm start` (listens on port `8787`). With **no `DATABASE_URL` it runs fully in-memory** (zero infrastructure) — no Postgres needed for a smoke test. Health check: `GET /health`. Auth in the scaffold is `Authorization: Bearer <userId>`. The POST/PUT project endpoints validate the body as a real ZineIt document: it must have `title` (string), `photos` (array), and `pages` (non-empty array where every page has an `els` array).

### Testing / lint / build

- **Tests:** `npm test` at the repo root runs both jsdom suites (`tests/run.js` = 65 ZineIt tests, `tests/home-archive.test.js` = 43 tests). The suites drive the *real shipped HTML files* through jsdom, so keep the HTML and test files in sync. Also `npm run test:zineit` / `npm run test:home-archive`.
- **Lint:** none configured (no ESLint/Prettier).
- **Build:** none — the products ship as-is.
- The `server/` directory has no tests or lint.

### Gotchas

- A `favicon.ico` 404 in the browser console is expected and harmless (no favicon is shipped).
- Serving statically is only for convenience/testing; the apps are designed to work when opened directly from disk with no server.
