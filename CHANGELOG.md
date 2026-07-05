# Changelog — ZineIt by Storitellah

All notable changes to the zine & photobook builder. The product is a single
`index.html`: zero build, fully local, works by double-click.

## v2.1 — mobile studio + Mini Zine print mode

### Mobile & touch (breakpoint 820 px, read from `window.innerWidth`)
- Fully responsive interface: below 820 px the editor becomes a mobile app.
- Photos and Tools panels slide in as drawers (mutually exclusive); the
  timeline collapses into a bottom sheet.
- Five-button mobile toolbar: **Photos · Tools · Timeline · Text · Full**.
- Touch drag, touch pan, and touch resize share the desktop pointer-event
  pipeline; resize handles grow to 18 px on coarse pointers.
- **Swipe navigation**: 60 px horizontal / <50 px vertical threshold, steps a
  page in single view and a whole spread in spread view, and always yields to
  element drags.
- **Tap to edit**: tapping a block selects it and shows an Edit chip that opens
  the tools drawer straight to its settings.
- **Fullscreen preview** (mobile and desktop): distraction-free view with
  ‹ › navigation, a page/spread indicator, and Esc to exit.
- Preview fits to screen; layout overflow prevented; facing pages stay readable.

### Mini Zine print mode
- Dedicated print dialog with an **A4 / US Letter** toggle and a live preview
  of the actual imposed sheet.
- Dashed **fold marks** (3 vertical + 1 horizontal) with printer-style edge
  ticks, and a ✂ **cut mark** across the middle two panels only.
- Toggles: fold guide, cut guide, page numbers, **fit to paper**, ¼″ paper
  margin.
- The imposition is authored on a fixed 11 × 8.5″ design sheet
  (4 × 2.75″ by 2 × 4.25″ panels) and mapped onto the chosen paper with one
  uniform `scale()` — image aspect ratios are preserved by construction.
  US Letter prints at 100%; A4 fit-to-paper prints at 97.3% (limited by A4's
  shorter height), with a clear warning if 100% would clip.
- Export to PDF through the browser's Save-as-PDF at the exact paper size.

### Testing
- Suite grown to **65 tests** (22 new for mobile, touch, swipe, fullscreen and
  the mini-zine print pipeline). All green; see `TESTING.md`.

## v2.0 — a proper visual layout tool

### Layout & spreads
- **Facing-page spreads**: Single/Spread view toggle; left and right pages
  always preview together (the cover keeps its placeholder half so alignment
  never shifts); centre-fold guide.
- **Double-page spread photos**: one photo spans both facing pages, stored once
  on the left page of the pair and painted on both — in the editor, the
  preview, the print export, and the mini-zine imposition. Gutter bleed
  supported; one click returns it to a single page. Covers can never spread.
- Cross-fold element transfer: dragging in spread view clamps in spread space,
  so an element can cross the fold and re-home to the facing page on release.

### Text
- **Text Editor tab**: every text item in one table — zine title, page titles,
  captions, quotes, participant names & bios, reflections, project notes,
  credits, back-cover text, copyright, page-number text, custom blocks
  (13 content roles). Each row shows page number, spread number, content type,
  an editable field, a live-preview jump, and save status.
- Zine title syncs between the header, the Text Editor, and cover title blocks.
- One-click "Add title to cover".

### Images
- Fix: **Shift+drag repositioning** — selection now mutates classes/handles in
  place (`updateSelectionDom`) instead of rebuilding the page DOM on
  pointerdown, so the pressed node survives and the pan drag tracks. A Pan-mode
  toolbar button gives a modifier-free path.
- Quick drag placement; drag from the library, the timeline, and between
  frames; photos snap into empty layout frames on drop.
- **Fit / Fill / Centre** — instant, aspect ratio always preserved; Fill crops,
  never stretches.
- **8 resize handles** (4 corners + 4 edges). Resizing crops — the image keeps
  its scale and is never stretched. The photo stays centred during resize
  unless it has been repositioned, in which case it stays anchored in page
  space. Live crop ghost (full uncropped image at 35% opacity) with a crop-%
  readout during pan and resize. Reset crop / Reset frame.

### Guides, margins & bleed
- Margin, safe-area, bleed, centre-fold, and ⅛″ grid guides, individually
  toggleable; snap-to-guide (margins, fold, trim edges) plus the ⅛″ grid.
- Images stay inside the margins by default with a warning badge (and a
  toolbar warning) when they cross.
- **Bleed mode**: off — hard clamp at trim, nothing can pass the edge, ever;
  on — a controlled spill of exactly ⅛″ past trim. Never accidental spill past
  the print-safe area.

### Preview, timeline & navigation
- Reduced, centred preview with zoom controls: fit-to-screen, 100%, − / +.
- **Enlarged timeline**: 96 px thumbnails grouped by spread, page numbers,
  drag-and-drop reordering (covers fixed), selected-page highlight, and
  ⇔ / ▣ / T / ♪ / ⚠-empty indicators.
- Navigation that never breaks: next/previous page, next/previous spread,
  keyboard arrows (navigate when nothing is selected, nudge — ⅛″ with Shift —
  when something is), timeline clicks. No skips; covers safe.
- **Page numbers**: separate toggles for preview and print export; covers stay
  unnumbered; numbers sit in the outer corners.

### Data & misc
- Page **audio notes** (editor-only, never printed) with a ♪ timeline flag.
- v1 → v2 document migration on load and on restore.
- Automated jsdom test-suite (43 tests) driving the real HTML.

### Fixed
1. Shift+drag pan died on pointerdown (page DOM rebuild) — see Images above.
2. Timeline crash on the cover spread: painting spread halves dereferenced the
   null left page (`{left:null,right:0}`); found by the automated suite, guarded.
3. Cross-fold transfer was dead code: per-page clamping ran before the transfer
   check; spread-view drags now clamp in spread space.
4. Spread halves hung off the paper in single view — `.page` clips at trim.
5. Invalid CSS colour token in the page-number style.

## v1.1

- Lively colour system with a neutral canvas so photographs read true.
- 40-font Google Fonts picker, each option previewed in its own face, with
  offline system-stack fallbacks.
- Keep-aspect-ratio placement (frames reshape to the photo's true proportions).
- Lightbox; in-frame photo panning.
- Architecture docs (`docs/ARCHITECTURE.md`) + Phase-2 sync API scaffold
  (`server/`).

## v1.0

- Core layout engine — all geometry in inches, converted to pixels at render
  time.
- Zine formats (mini 8-page one-sheet, quarter, half-letter, A5) and photobook
  formats (8×8, 8×10, 10×8, A4); front + back covers always.
- Page templates (full bleed, single, two-up ×2, four-grid), ⅛″ snap grid.
- Full-resolution photo import; drag / resize / reposition.
- Print & PDF through the browser print engine (`@page` at exact trim size).
- Mini-zine one-sheet imposition (8 panels, top row rotated) with fold
  instructions.
- Verified `.bak` backups (test restore before download), autosave, daily
  backup reminder, live clock, date/time stamps.
