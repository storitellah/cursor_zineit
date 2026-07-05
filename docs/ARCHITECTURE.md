# ZineIt — architecture

## Design philosophy: local-first

ZineIt is deliberately a **single `index.html`** — no build step, no server,
no account. A photojournalist in the field opens the file by double-click,
lays out a zine, and prints it. Photos never leave the machine.

Everything below the line "Phase 2" is optional and additive; the editor never
requires it.

## Client architecture (the shipped product)

```
index.html
├── CSS      colour system, editor chrome, print rules, 820px mobile layer
├── HTML     panels (photos / tools), centre stage, timeline, modals,
│            mobile toolbar, hidden print roots (#printRoot, #impoRoot)
└── JS (one IIFE, exposed as window.ZineIt for the test-suite)
    ├── model        single JSON document (see schema below)
    ├── geometry     all layout maths in INCHES; converted to px at render
    │                time (96 px/in at 100% zoom)
    ├── rendering    buildPageDom() is the one page painter — the editor
    │                stage, timeline thumbs, fullscreen preview, print DOM
    │                and mini-zine imposition all reuse it
    ├── interaction  one pointer-event pipeline for mouse and touch:
    │                move / pan / 8-way resize / swipe
    ├── persistence  localStorage autosave + verified .bak files
    └── print        @page at exact trim size; mini-zine one-sheet imposition
```

### The document model

One JSON object holds the entire project — this is what autosave stores, what
`.bak` files wrap, and what a future sync API would ship as history:

```jsonc
{
  "app": "ZineIt", "version": 2,
  "title": "Untitled Zine",
  "kind": "zine",              // zine | photobook
  "format": "half",            // mini | quarter | half | a5 | sq8 | p810 | l108 | a4
  "pages": [
    {
      "id": "z1_ab12cd",
      "audio": null,           // {name, dataUrl} — editor-only, never printed
      "els": [
        { "id": "…", "type": "photo",
          "x": 0.25, "y": 0.25, "w": 5.0, "h": 3.33,   // inches
          "photoId": "…",
          "ix": -0.4, "iy": 0, "s": 0.0042,            // image offset + in/px scale
          "spread": false, "gutterBleed": false, "repositioned": false },
        { "id": "…", "type": "text", "role": "caption",
          "text": "…", "font": "Inter", "size": 9,
          "weight": "400", "align": "left", "color": "#1d1c1a",
          "x": 0.25, "y": 7.9, "w": 5.0, "h": 0.4, "spread": false }
      ]
    }
  ],
  "photos": [ { "id": "…", "name": "street.jpg", "dataUrl": "data:image/jpeg;base64,…",
                "w": 4000, "h": 3000 } ],
  "settings": { "margin": 0.25, "keepAspect": true, "snap": true,
                "bleedMode": false, "gMargin": true, "gSafe": false,
                "gBleed": false, "gFold": true, "gGrid": false,
                "pageNumsPreview": true, "pageNumsPrint": false },
  "createdAt": 0, "lastBackupAt": null, "savedAt": null
}
```

Key invariants:

- **Inches everywhere.** Pixels only exist inside render functions
  (`px(v) = v × 96 × zoom`). Print output relies on CSS's definition of
  `1in = 96px`, so the editor page DOM *is* the print page DOM.
- **One image scale `s`.** A photo is positioned by `(ix, iy)` and one scalar
  scale. There is no independent x/y scale, which makes stretching impossible
  by construction — Fill/Fit/resize can only crop.
- **Spread photos are stored once**, on the left page of the facing pair, with
  `spread: true` and a frame that spans `2 × pageW`. Every renderer paints
  them on both pages with an x-offset of `pageW` on the right half. The spread
  model (`spreadsOf`) places the front cover alone on the right
  (`{left:null, right:0}`) and the back cover alone on the left — all painters
  must survive null halves.
- **Bleed is a clamp policy**, not stored geometry: `maxSpill()` is 0 with
  bleed mode off and exactly ⅛″ with it on; `clampEl()` applies it to every
  mutation.
- **v1 → v2 migration** (`migrateDoc`) runs on every load and restore, filling
  in `version`, `spread`/`gutterBleed`/`repositioned` flags, page `audio`
  slots and new settings.

### Persistence & backup

- Autosave: debounced write of the whole document to `localStorage`
  (~5 MB ceiling — IndexedDB is the noted upgrade path for large photo sets),
  plus a 30-second heartbeat and a save on `beforeunload`.
- `.bak` backup: the exact bytes to be downloaded are **parsed and validated
  first** (`validateBackup` — a test restore). If verification fails, nothing
  downloads. Restore validates again, shows name / pages / format /
  last-modified, and asks before replacing.

### Print pipeline

1. `buildPrintDom()` repaints every page into `#printRoot` at physical units
   (`width: 5.5in`, …) and sets `@page { size: 5.5in 8.5in; margin: 0 }`.
2. `@media print` hides the app and shows only the print root.
3. The browser print engine does the rest — Save-as-PDF gives exact trim-size
   pages with photos at their original resolution.

The mini-zine imposition is authored once on a fixed 11 × 8.5″ design sheet
(panels of 2.75 × 4.25″, bottom row pages 6-7-8-1, top row 5-4-3-2 rotated
180°) and mapped onto Letter or A4 with a single uniform `scale()` —
aspect-ratio preservation is structural, not per-image.

---

## Phase 2 — optional sync API (`server/`)

The same design scales to millions of users because the client is complete
without a server:

```
static CDN  ──►  index.html (the whole product)
                     │  optional, explicit opt-in
                     ▼
             sync API (stateless Node/Express, N replicas behind an LB)
                     │
                     ▼
             PostgreSQL (projects + append-only snapshot history)
                     +  object store (S3-compatible) for photo blobs
```

### Database schema

```sql
users     (id uuid PK, email unique, created_at)
projects  (id uuid PK, user_id FK, title, kind, format,
           doc jsonb,             -- latest full document (photos externalised)
           updated_at, created_at)
snapshots (id uuid PK, project_id FK, doc jsonb, created_at)
photos    (id uuid PK, project_id FK, name, mime,
           storage_key,           -- object-store key; dataUrl never hits Postgres
           width, height, bytes, created_at)
```

The single-JSON document model makes history trivial: a snapshot is one row.

### API endpoints

```
GET    /health                          liveness
POST   /api/projects                    create (body = document)
GET    /api/projects                    list for the authenticated user
GET    /api/projects/:id                fetch latest document
PUT    /api/projects/:id                replace document (writes a snapshot)
DELETE /api/projects/:id                delete
GET    /api/projects/:id/snapshots      history list
POST   /api/projects/:id/photos        upload photo → returns storage key
GET    /photos/:key                     serve/redirect to the object store
```

Sync strategy: last-write-wins on the whole document with snapshot history for
recovery — the client is single-author per device, so CRDTs are unnecessary at
this phase.

### Scaling plan

1. **Now** — static file, zero infrastructure. CDN if hosted.
2. **First server** — one Node process + one Postgres. The API is stateless;
   sessions are bearer tokens, so any replica can serve any request.
3. **Growth** — horizontal API replicas behind a load balancer; Postgres
   read replicas for list/history reads; photos on S3-compatible storage with
   CDN-fronted reads (the API only brokers signed URLs).
4. **Large** — partition `projects`/`snapshots` by `user_id`; move snapshot
   history older than N days to cold storage; rate-limit writes per user.

The scaffold in `server/` implements the endpoint surface and schema with an
in-memory fallback when `DATABASE_URL` is absent, so it runs without any
infrastructure for development.
