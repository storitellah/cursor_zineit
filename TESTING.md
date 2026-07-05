# TESTING.md — ZineIt v2.1 test report

**Result: 65 / 65 automated tests passing · 0 failures · zero console errors.**

The suite (`tests/run.js`, run with `npm test`) drives the **real
`index.html`** in jsdom — the exact file that ships — through the public
`window.ZineIt` API and synthetic pointer/keyboard events. No mocks of the
app's own code; only browser-environment shims (`window.print`,
`URL.createObjectURL`, `alert/confirm/prompt`) are stubbed.

Section A is the v2.0 core suite (43 tests). Section B adds 22 tests for the
v2.1 mobile + mini-zine-print round. **No defects were found in the v2.1
round**; the three defects found by the suite during v2.0 development
(cover-spread timeline crash, dead cross-fold transfer, Shift+drag pan losing
its node) are locked in as regression tests 05, 33 and 21.

Run it yourself:

```bash
npm install
npm test
```

## Section A — v2.0 core (43 tests)

| # | Test | Verifies |
|---|------|----------|
| 01 | App boots | Stage renders, public API exposed |
| 02 | Default document | Front + back cover always present |
| 03 | Formats | 4 zine + 4 photobook formats at correct trim sizes |
| 04 | Spread model | Cover alone on the right, back cover alone on the left |
| 05 | **Null-half guard** | Cover spread (`{left:null,right:0}`) renders without the v2.0 crash |
| 06 | Facing pages | Always previewed together; placeholder keeps alignment; fold guide toggles |
| 07 | Single view | Exactly one page; view buttons update |
| 08 | Page navigation | Clamps at covers, walks every page, never skips; timeline click |
| 09 | Spread stepping | Forward and backward across all spreads with clamps |
| 10 | Keyboard nav | Arrows turn pages when nothing is selected |
| 11 | Keyboard nudge | Arrows move a selection; Shift = ⅛″ steps |
| 12 | Zoom | 100%, ±, fit-to-screen |
| 13 | Photo import | Full-resolution originals kept; library renders |
| 14 | Placement | Dropped photos keep their aspect ratio |
| 15 | Drop on frame | Fills the frame; keep-aspect reshapes it to the photo |
| 16 | Templates | Margin-aligned frames; existing text preserved |
| 17 | Quick drag placement | Loose photo snaps into an empty layout frame |
| 18 | Fit | Whole image visible, one uniform scale |
| 19 | Fill | Covers by cropping — never stretches |
| 20 | Centre | Recentres a panned photo |
| 21 | **Shift+drag pan** | Pressed node survives pointerdown; pan tracks and clamps |
| 22 | Handles | All 8 resize handles on selection |
| 23 | Resize crops | Image scale untouched; live crop ghost + % readout, cleaned up |
| 24 | Centred resize | Photo stays centred unless repositioned |
| 25 | Anchored resize | Repositioned photo stays fixed in page space |
| 26 | Resets | Reset crop and reset frame |
| 27 | Bleed off | Hard clamp — nothing passes trim, ever |
| 28 | Bleed on | Exactly ⅛″ spill, no more; re-clamps when switched off |
| 29 | Margin warnings | Element badge + toolbar warning, and they clear |
| 30 | Snap | ⅛″ grid plus margin / fold / trim guide lines |
| 31 | Double-page spread | Stored once on the left page, painted on both, ratio kept across the fold |
| 32 | Spread limits | Blocked on covers; unmake returns to a single page |
| 33 | **Cross-fold transfer** | Drag across the fold re-homes the element to the facing page |
| 34 | Text Editor rows | Page, spread, type, editable field, preview link, save status; 13 roles |
| 35 | Text sync | Edits reach the layout; zine title syncs everywhere |
| 36 | Timeline | 96 px thumbs grouped by spread; ⇔ ▣ T ♪ ⚠ indicators |
| 37 | Reorder | Interiors drag-reorder; covers fixed |
| 38 | Preview numbers | Separate toggle; covers never numbered |
| 39 | Print numbers | Separate toggle; covers skipped; outer corners |
| 40 | Print DOM | Sequential pages at exact trim (8 for a mini zine); audio never printed |
| 41 | Imposition | 8 panels, top row rotated 180° |
| 42 | Backup | Verified round-trip; corrupt/foreign files rejected; v1→v2 migration |
| 43 | Console | Zero console errors across the whole desktop session |

## Section B — v2.1 mobile + mini-zine print (22 tests)

| # | Test | Verifies |
|---|------|----------|
| 44 | Breakpoint | 820 px, read from `window.innerWidth` |
| 45 | Mobile boot | Booting at 500 px enters mobile mode |
| 46 | Live resize | Crossing the breakpoint switches modes both ways |
| 47 | Photos drawer | Slides in; second tap closes |
| 48 | Exclusive drawers | Opening Tools closes Photos |
| 49 | Timeline sheet | Collapses into a bottom-sheet drawer |
| 50 | Mobile toolbar | Photos · Tools · Timeline · Text · Full all drive the app |
| 51 | Tap to edit | Edit chip on selection opens the tools drawer |
| 52 | Swipe left | Advances a page in single view |
| 53 | Swipe right | Goes back |
| 54 | Spread swipe | Steps a whole spread in spread view |
| 55 | Thresholds | 60 px horizontal / <50 px vertical; short & diagonal gestures ignored |
| 56 | Yielding | Swipe recognition yields to element drags |
| 57 | Fullscreen | Opens with indicator; ‹ › navigate |
| 58 | Esc | Exits fullscreen |
| 59 | Design sheet | Fixed 11×8.5″ sheet, 4×2 panels of 2.75×4.25″ |
| 60 | Letter | Prints at exactly 100%, no clipping |
| 61 | A4 fit | Prints at 97.3% (limited by A4's shorter height) |
| 62 | A4 100% | Clips → warning case; ¼″ margin reduces the scale correctly |
| 63 | Marks | 3 vertical + 1 horizontal fold marks, 8 edge ticks, ✂ across the middle panels only; all toggle off |
| 64 | Print preview | Dialog shows the actual imposed sheet, live scale label, A4 warning |
| 65 | PDF export | One uniform `scale()` onto exact paper size — aspect ratios preserved by construction |

## Manual checklist (spot-checked in a real browser)

- Open `index.html` by double-click — no server, no console errors.
- Import photos by drag and by file picker; lightbox on click.
- Print dialog shows sequential trim-size pages; *Save as PDF*, margins
  *None*, scale *100%* produces a correct PDF.
- Mini-zine dialog prints the imposed sheet on Letter and A4.
- `.bak` download, restore round-trip, and corrupt-file rejection.
- Phone-width window: drawers, bottom toolbar, swipe, fullscreen.
