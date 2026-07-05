#!/usr/bin/env node
/* ZineIt automated test-suite — drives the real index.html in jsdom.
   Section A = v2.0 core (43 tests) · Section B = v2.1 mobile + mini-zine print (22 tests). */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';

let passed = 0, failed = 0, n = 0;
const failures = [];
function test(name, fn){
  n++;
  const label = String(n).padStart(2,'0');
  try{ fn(); passed++; console.log(`  ✓ ${label} ${name}`); }
  catch(e){ failed++; failures.push({name, e}); console.log(`  ✗ ${label} ${name}\n      ${e.message}`); }
}
function assert(c, msg){ if(!c) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg){ if(a !== b) throw new Error(`${msg||'eq'}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function close(a, b, eps, msg){ if(Math.abs(a-b) > (eps ?? 1e-6)) throw new Error(`${msg||'close'}: expected ≈${b}, got ${a}`); }

function boot(opts = {}){
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e && e.message || e)));
  vc.on('error', (...a) => errors.push(a.join(' ')));
  const dom = new JSDOM(HTML, {
    url: 'https://zineit.local/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window){
      window.alert = () => {};
      window.confirm = () => true;
      window.prompt = () => null;
      window.print = () => {};
      window.URL.createObjectURL = () => 'blob:zineit';
      window.URL.revokeObjectURL = () => {};
      window.HTMLElement.prototype.setPointerCapture = () => {};
      if(opts.width) Object.defineProperty(window, 'innerWidth', { value: opts.width, configurable: true, writable: true });
    }
  });
  const w = dom.window;
  return { dom, w, d: w.document, Z: w.ZineIt, errors };
}

/* synthetic pointer / keyboard events for the exposed handlers */
function pev(x, y, extra){
  return Object.assign({
    clientX: x, clientY: y, button: 0,
    preventDefault(){}, stopPropagation(){},
    target: { setPointerCapture(){}, closest(){ return null; } }
  }, extra || {});
}
function kev(key, extra){
  return Object.assign({ key, preventDefault(){}, target: { tagName: 'BODY' } }, extra || {});
}

/* ======================= boot the main instance ======================= */
const M = boot();
const { w, d, Z } = M;
assert(Z, 'ZineIt API did not initialise');

const P = () => Z.docRef;                      // live document
const addStdPhoto = () => Z.addPhoto('field-'+Math.random().toString(36).slice(2,6)+'.jpg', GIF, 1200, 800);
const resetDoc = () => { Z._setDoc(Z.newDoc('zine', 'half')); return addStdPhoto(); };

console.log('\nZineIt test-suite');
console.log('\nSection A — v2.0 core (layout, spreads, text, images, guides, nav, print, backup)\n');

test('app boots: stage rendered and public API exposed', () => {
  assert(d.querySelectorAll('#stage .page').length >= 1, 'no pages on stage');
  ['goPage','toggleSpreadEl','buildImposition','validateBackup'].forEach(k =>
    assert(typeof Z[k] === 'function', 'missing API '+k));
});

test('default doc: front + back cover always present, 4 pages', () => {
  eq(P().pages.length, 4, 'pages');
  assert(Z.isCover(0) && Z.isCover(3), 'covers');
  assert(!Z.isCover(1) && !Z.isCover(2), 'interiors');
});

test('formats: 4 zine + 4 photobook at correct trim sizes', () => {
  eq(Object.keys(Z.FORMATS.zine).length, 4);
  eq(Object.keys(Z.FORMATS.photobook).length, 4);
  eq(Z.FORMATS.zine.mini.w, 2.75); eq(Z.FORMATS.zine.mini.fixedPages, 8);
  eq(Z.FORMATS.zine.half.w, 5.5); eq(Z.FORMATS.zine.half.h, 8.5);
  eq(Z.FORMATS.photobook.sq8.w, 8); eq(Z.FORMATS.photobook.l108.w, 10);
  close(Z.FORMATS.zine.a5.w, 5.827, 0.01, 'A5 width (148mm)');
});

test('spread model: cover alone on the right, back cover alone on the left', () => {
  const sps = Z.spreadsOf(8);
  eq(sps.length, 5);
  eq(sps[0].left, null); eq(sps[0].right, 0);
  eq(sps[1].left, 1); eq(sps[1].right, 2);
  eq(sps[4].left, 7); eq(sps[4].right, null);
  eq(Z.pageSide(0), 'right'); eq(Z.pageSide(1), 'left'); eq(Z.pageSide(2), 'right');
});

test('cover spread with null left page renders without crashing (v2.0 crash guard)', () => {
  Z.goPage(0);
  Z.renderTimeline();                          // used to dereference the null half
  Z.renderStage();
  assert(d.querySelectorAll('#timeline .tl-page').length === P().pages.length, 'one thumb per page');
});

test('facing pages always preview together; placeholder keeps cover alignment; fold guide', () => {
  Z.setView('spread'); Z.goPage(0);
  const nodes = d.querySelectorAll('#stage .page');
  eq(nodes.length, 2, 'two page slots');
  assert(nodes[0].classList.contains('no-page'), 'cover left slot is a placeholder');
  assert(d.querySelector('#stage .fold-line'), 'centre fold guide shown');
  P().settings.gFold = false; Z.renderStage();
  assert(!d.querySelector('#stage .fold-line'), 'fold guide toggles off');
  P().settings.gFold = true; Z.renderStage();
});

test('single-page view shows exactly one page; view toggle updates', () => {
  Z.setView('single'); Z.goPage(1);
  eq(d.querySelectorAll('#stage .page').length, 1);
  assert(d.getElementById('btnViewSingle').classList.contains('on'));
  Z.setView('spread');
  assert(d.getElementById('btnViewSpread').classList.contains('on'));
  eq(d.querySelectorAll('#stage .page').length, 2);
});

test('page navigation clamps at covers, never skips; timeline click navigates', () => {
  Z.goPage(0); Z.prevPage(); eq(Z.state.cur, 0, 'front cover clamps');
  const visited = [];
  for(let i=0;i<10;i++){ visited.push(Z.state.cur); Z.nextPage(); }
  eq(visited.join(','), '0,1,2,3,3,3,3,3,3,3', 'walks every page then clamps');
  const thumb = d.querySelector('#timeline .tl-page[data-pi="1"]');
  thumb.click();
  eq(Z.state.cur, 1, 'timeline click');
});

test('spread stepping walks all spreads forward and backward', () => {
  Z.goPage(0);
  const fwd = [];
  for(let i=0;i<4;i++){ fwd.push(Z.spreadIndexOf(Z.state.cur)); Z.nextSpread(); }
  eq(fwd.join(','), '0,1,2,2', 'forward: cover, interior pair, back');
  const back = [];
  for(let i=0;i<4;i++){ back.push(Z.spreadIndexOf(Z.state.cur)); Z.prevSpread(); }
  eq(back.join(','), '2,1,0,0', 'backward with clamp');
});

test('arrow keys navigate when nothing is selected', () => {
  Z.setView('single'); Z.goPage(1); Z.updateSel(null);
  Z._onKeyDown(kev('ArrowRight'));
  eq(Z.state.cur, 2);
  Z._onKeyDown(kev('ArrowLeft'));
  eq(Z.state.cur, 1);
});

test('arrow keys nudge a selected element; Shift = ⅛″ steps', () => {
  const ph = resetDoc();
  Z.setView('single'); Z.goPage(1);
  const el = Z.placePhotoOnPage(ph.id, 1, 2, 3);
  const x0 = el.x;
  Z._onKeyDown(kev('ArrowRight'));
  close(el.x, x0 + 0.03125, 1e-9, 'fine nudge');
  Z._onKeyDown(kev('ArrowRight', { shiftKey: true }));
  close(el.x, x0 + 0.03125 + 0.125, 1e-9, 'Shift = ⅛″');
});

test('zoom controls: 100%, ±, fit-to-screen', () => {
  Z.setZoom(1);
  eq(d.getElementById('zoomLabel').textContent, '100%');
  assert(d.getElementById('stage').style.transform.includes('scale(1)'));
  Z.setZoom(0.5);
  eq(d.getElementById('zoomLabel').textContent, '50%');
  Z.zoomFit();
  eq(Z.state.zoomMode, 'fit');
  assert(Z.state.zoom > 0, 'fit produces a positive zoom');
});

test('photo import: full-resolution data kept, library renders', () => {
  const before = P().photos.length;
  const p = Z.addPhoto('street.jpg', GIF, 4000, 3000);
  eq(P().photos.length, before + 1);
  eq(p.dataUrl, GIF, 'original bytes kept');
  eq(p.w, 4000); eq(p.h, 3000);
  assert(d.querySelectorAll('#photoList .lib-photo').length === P().photos.length);
});

test('placing a photo on a page keeps its aspect ratio', () => {
  const ph = P().photos[0];
  const el = Z.placePhotoOnPage(ph.id, 2, 2.75, 4);
  close(el.h / el.w, 800/1200, 1e-6, 'frame matches photo ratio');
  const r = Z.imgRect(el);
  close(r.w / r.h, 1200/800, 1e-6, 'image aspect preserved');
});

test('drop on frame fills it; keep-aspect reshapes the frame to the photo', () => {
  resetDoc();
  Z.goPage(1); Z.applyTemplate('grid4', 1);
  const frame = P().pages[1].els.find(e => e.type==='photo' && !e.photoId);
  const ph = P().photos[0];
  Z.dropPhotoOnFrame(ph.id, frame.id);
  eq(frame.photoId, ph.id, 'photo landed in frame');
  close(frame.h, frame.w * 800/1200, 1e-6, 'frame reshaped to true proportions');
});

test('templates build margin-aligned frames and keep existing text', () => {
  resetDoc();
  Z.addTextEl('caption', 1);
  Z.applyTemplate('grid4', 1);
  const page = P().pages[1];
  eq(page.els.filter(e => e.type==='photo').length, 4, 'four-grid');
  eq(page.els.filter(e => e.type==='text').length, 1, 'text kept');
  const m = P().settings.margin;
  page.els.filter(e => e.type==='photo').forEach(e => assert(e.x >= m - 1e-9 && e.y >= m - 1e-9, 'inside margins'));
  Z.applyTemplate('two-h', 2);
  eq(P().pages[2].els.filter(e => e.type==='photo').length, 2, 'two-up');
});

test('quick drag placement snaps a photo into an empty layout frame', () => {
  resetDoc();
  Z.applyTemplate('grid4', 1);
  const target = P().pages[1].els.find(e => !e.photoId);
  const ph = P().photos[0];
  const el = Z.placePhotoOnPage(ph.id, 1, 4.8, 7.5);   // dropped away from the frame
  el.x = target.x + target.w/2 - el.w/2;               // dragged over the empty frame
  el.y = target.y + target.h/2 - el.h/2;
  assert(Z.snapIntoFrame(el, 1), 'snapped');
  eq(target.photoId, ph.id, 'frame filled');
  assert(!P().pages[1].els.includes(el), 'loose element absorbed');
});

test('Fit: whole image visible at a single uniform scale', () => {
  resetDoc();
  const ph = P().photos[0];
  const el = Z.placePhotoOnPage(ph.id, 1, 2.75, 4);
  el.w = 2; el.h = 2;                                   // square frame, 3:2 photo
  Z.setCover(el, 'fit');
  const r = Z.imgRect(el);
  assert(r.w <= el.w + 1e-9 && r.h <= el.h + 1e-9, 'fully inside');
  close(r.w / r.h, 1200/800, 1e-6, 'aspect ratio preserved');
});

test('Fill: covers the frame by cropping — never stretches', () => {
  const el = P().pages[1].els[0];
  Z.setCover(el, 'fill');
  const r = Z.imgRect(el);
  assert(r.w >= el.w - 1e-9 && r.h >= el.h - 1e-9, 'covers frame');
  close(r.w / r.h, 1200/800, 1e-6, 'single scale — no distortion');
  assert(Z.cropPercent(el) > 0, 'fill on a mismatched frame crops');
});

test('Centre recentres a panned photo', () => {
  const el = P().pages[1].els[0];
  el.ix = -0.9; el.repositioned = true;
  Z.centrePhoto(el);
  const r = Z.imgRect(el);
  close(el.ix, (el.w - r.w)/2, 1e-9, 'x centred');
  close(el.iy, (el.h - r.h)/2, 1e-9, 'y centred');
  assert(!el.repositioned);
});

test('Shift+drag pan: pressed node survives pointerdown, pan tracks and clamps', () => {
  resetDoc();
  Z.setView('single'); Z.goPage(1); Z.setZoom(1);
  const ph = P().photos[0];
  const el = Z.placePhotoOnPage(ph.id, 1, 2.75, 4);
  el.w = 2; el.h = 2; Z.setCover(el, 'fill'); Z.renderStage();
  const node = d.querySelector(`#stage .el[data-elid="${el.id}"]`);
  assert(node, 'node exists');
  Z._startElDrag(pev(300, 300, { shiftKey: true }), el.id, 1, 0);
  assert(d.querySelector(`#stage .el[data-elid="${el.id}"]`) === node,
    'selection must not rebuild the page DOM (v2.0 fix #1)');
  const ix0 = el.ix;
  Z._onPointerMove(pev(320, 300));
  assert(el.ix !== ix0, 'pan tracked');
  assert(el.repositioned, 'marked repositioned');
  Z._onPointerMove(pev(3000, 300));            // drag way past the edge
  const r = Z.imgRect(el);
  assert(el.ix <= 0 + 1e-9 && el.ix >= el.w - r.w - 1e-9, 'pan clamped — no gap');
  Z._onPointerUp(pev(3000, 300));
});

test('selected element shows all 8 resize handles', () => {
  const el = P().pages[1].els[0];
  Z.renderStage(); Z.selectEl(el.id);
  const node = d.querySelector(`#stage .el[data-elid="${el.id}"]`);
  assert(node.classList.contains('selected'));
  eq(node.querySelectorAll('.handle').length, 8);
  ['nw','n','ne','e','se','s','sw','w'].forEach(dir =>
    assert(node.querySelector('.handle.'+dir), 'handle '+dir));
});

test('edge resize crops (image scale unchanged); crop ghost + readout live, cleaned up', () => {
  Z.setZoom(1);
  const el = P().pages[1].els[0];
  const s0 = el.s, w0 = el.w;
  Z._startResize(pev(0, 0), el.id, 'e', 1);
  const node = d.querySelector(`#stage .el[data-elid="${el.id}"]`);
  assert(node.querySelector('.crop-ghost'), 'ghost shown');
  assert(/crop \d+%/.test(node.querySelector('.crop-readout').textContent), 'crop % readout');
  Z._onPointerMove(pev(48, 0));                // +0.5 in
  close(el.w, w0 + 0.5, 1e-6, 'frame grew');
  eq(el.s, s0, 'image scale untouched — resize crops, never stretches');
  Z._onPointerUp(pev(48, 0));
  assert(!d.querySelector('.crop-ghost'), 'ghost removed on release');
});

test('photo stays centred during resize unless repositioned', () => {
  resetDoc(); Z.setView('single'); Z.goPage(1); Z.setZoom(1);
  const el = Z.placePhotoOnPage(P().photos[0].id, 1, 2.75, 4);
  el.w = 2; el.h = 2; Z.setCover(el, 'fill'); Z.renderStage();
  Z._startResize(pev(0, 0), el.id, 's', 1);
  Z._onPointerMove(pev(0, 96));                // +1 in tall
  const r = Z.imgRect(el);
  close(el.ix, (el.w - r.w)/2, 1e-9, 'still centred x');
  close(el.iy, (el.h - r.h)/2, 1e-9, 'still centred y');
  Z._onPointerUp(pev(0, 96));
});

test('repositioned photo stays anchored in page space during resize', () => {
  resetDoc(); Z.setView('single'); Z.goPage(1); Z.setZoom(1);
  const el = Z.placePhotoOnPage(P().photos[0].id, 1, 2.75, 4);
  el.w = 2; el.h = 2; Z.setCover(el, 'fill');  // 3:2 photo in a square: r.w = 3
  el.ix = -0.5; el.repositioned = true;        // panned half an inch left
  Z.renderStage();
  const pageX0 = el.x + el.ix;                 // image left edge in page space
  Z._startResize(pev(0, 0), el.id, 'w', 1);
  Z._onPointerMove(pev(24, 0));                // push the left frame edge in 0.25 in
  close(el.x + el.ix, pageX0, 1e-6, 'image anchored while the frame moves');
  assert(el.repositioned, 'stays repositioned');
  Z._onPointerUp(pev(24, 0));
});

test('reset crop and reset frame', () => {
  const el = P().pages[1].els[0];
  el.ix = -5; el.iy = -5;
  Z.resetCrop(el);
  const r = Z.imgRect(el);
  close(el.ix, (el.w - r.w)/2, 1e-9, 'crop reset recentres at fill');
  Z.resetFrame(el);
  const m = P().settings.margin;
  close(el.x, m, 1e-9); close(el.w, Z.pageW() - 2*m, 1e-9, 'frame reset to margins');
});

test('bleed OFF: hard clamp — nothing passes the trim edge, ever', () => {
  P().settings.bleedMode = false;
  const el = P().pages[1].els[0];
  el.x = -3; el.y = -3; Z.clampEl(el);
  eq(el.x, 0); eq(el.y, 0);
  el.w = 99; Z.clampEl(el);
  close(el.w, Z.pageW(), 1e-9, 'width clamps to trim');
});

test('bleed ON: exactly ⅛″ spill allowed past trim — no more', () => {
  P().settings.bleedMode = true;
  eq(Z.maxSpill(), 0.125);
  const el = P().pages[1].els[0];
  el.x = -3; Z.clampEl(el);
  close(el.x, -0.125, 1e-9, 'exactly ⅛″');
  el.w = 99; Z.clampEl(el);
  close(el.w, Z.pageW() + 0.25, 1e-9, 'trim + 2×⅛″ max');
  P().settings.bleedMode = false;
  P().pages.forEach(p => p.els.forEach(e => Z.clampEl(e)));
  assert(el.x >= 0, 'turning bleed off re-clamps');
});

test('margin-crossing warnings on the element and in the toolbar', () => {
  resetDoc(); Z.setView('single'); Z.goPage(1);
  const el = Z.placePhotoOnPage(P().photos[0].id, 1, 2.75, 4);
  el.x = 0;                                    // inside trim but across the ¼″ margin
  assert(Z.crossesMargin(el), 'detected');
  Z.renderStage();
  const node = d.querySelector(`#stage .el[data-elid="${el.id}"]`);
  assert(node.classList.contains('margin-warn'), 'badge class');
  assert(d.getElementById('marginWarn').classList.contains('show'), 'toolbar warning');
  el.x = 1; Z.renderStage();
  assert(!d.getElementById('marginWarn').classList.contains('show'), 'clears');
});

test('snap: ⅛″ grid plus margin / fold / trim guide lines', () => {
  P().settings.snap = true;
  close(Z.snapPos(0.26), 0.25, 1e-9, 'margin guide wins');
  close(Z.snapPos(0.4), 0.375, 1e-9, '⅛″ grid');
  close(Z.snapPos(Z.pageW()/2 + 0.03), Z.pageW()/2, 1e-9, 'fold line');
  P().settings.snap = false;
  eq(Z.snapPos(0.26), 0.26, 'snap off returns raw');
  P().settings.snap = true;
});

test('double-page spread: stored once on the left page, painted on both facing pages', () => {
  resetDoc(); Z.setView('spread'); Z.goPage(2);
  const el = Z.placePhotoOnPage(P().photos[0].id, 2, 2, 2);   // page 2 = right half
  assert(Z.toggleSpreadEl(el.id), 'toggled');
  assert(el.spread);
  assert(P().pages[1].els.includes(el), 'storage moved to the left page');
  assert(!P().pages[2].els.includes(el), 'not duplicated in the model');
  close(el.w, 2*Z.pageW(), 1e-9, 'spans both pages');
  const nodes = d.querySelectorAll(`#stage .el[data-elid="${el.id}"]`);
  eq(nodes.length, 2, 'rendered on both pages');
  const r = Z.imgRect(el);
  close(r.w / r.h, 1200/800, 1e-6, 'aligned image keeps its ratio across the fold');
});

test('spreads are blocked on covers; unmake returns to a single page', () => {
  eq(Z.interiorPair(0), null, 'front cover has no facing pair');
  eq(Z.interiorPair(P().pages.length-1), null, 'back cover has no facing pair');
  const coverEl = Z.placePhotoOnPage(P().photos[0].id, 0, 2, 2);
  assert(!Z.toggleSpreadEl(coverEl.id), 'cover spread refused');
  const spreadEl = P().pages[1].els.find(e => e.spread);
  assert(Z.toggleSpreadEl(spreadEl.id), 'unmade');
  assert(!spreadEl.spread);
  assert(spreadEl.w <= Z.pageW(), 'back on a single page');
});

test('cross-fold drag re-homes an element to the facing page (v2.0 fix #3)', () => {
  resetDoc(); Z.setView('spread'); Z.goPage(1); Z.setZoom(1);
  const el = Z.placePhotoOnPage(P().photos[0].id, 1, 1, 1);   // page 1 = left half
  el.w = 1; el.h = 1; el.x = 1; el.y = 1; Z.setCover(el,'fill'); Z.renderStage();
  Z._startElDrag(pev(0, 0), el.id, 1, 0);
  Z._onPointerMove(pev(96*4.8, 0));            // +4.8 in → centre lands on the right page
  Z._onPointerUp(pev(96*4.8, 0));
  assert(P().pages[2].els.includes(el), 'transferred to the facing page');
  assert(!P().pages[1].els.includes(el), 'left the source page');
  assert(el.x >= 0 && el.x <= Z.pageW(), 'coordinates re-based to the new page');
});

test('Text Editor rows carry page, spread, type and save status; 13 content roles', () => {
  eq(Z.ROLES.length, 13, '13 roles');
  resetDoc();
  Z.addTextEl('caption', 1);
  Z.addTextEl('quote', 2);
  Z.setTab('text');
  const rows = d.querySelectorAll('#textRows tr');
  eq(rows.length, 3, 'doc title + 2 elements');
  const cells = rows[1].querySelectorAll('td');
  eq(cells[0].textContent, '2', 'page number');
  eq(cells[1].textContent, '1', 'spread number');
  eq(cells[2].textContent, 'Caption', 'content type');
  assert(rows[1].querySelector('.te-status.saved'), 'save status');
  assert(rows[1].querySelector('button'), 'live preview link');
  Z.ROLES.forEach(([role]) => Z.addTextEl(role, 1));   // every role can be created
  eq(P().pages[1].els.filter(e => e.type==='text').length, 1 + 13);
  Z.setTab('layout');
});

test('text edits sync to the layout; zine title syncs everywhere', () => {
  resetDoc();
  const t = Z.addTextEl('title', 0);
  const items = Z.textItems();
  Z.setTextItem(items[0], 'Nairobi Nights');
  eq(P().title, 'Nairobi Nights');
  eq(t.text, 'Nairobi Nights', 'cover title follows the document title');
  const cap = Z.addTextEl('caption', 1);
  const capItem = Z.textItems().find(i => i.elId === cap.id);
  Z.setTextItem(capItem, 'Dawn over Kibera');
  eq(cap.text, 'Dawn over Kibera');
  Z.renderStage();
});

test('timeline: 96px thumbs grouped by spread, labels, ⇔▣T♪⚠ indicators', () => {
  resetDoc();
  Z.placePhotoOnPage(P().photos[0].id, 1, 2, 2);
  Z.addTextEl('caption', 1);
  Z.attachAudio(1, 'field.m4a', 'data:audio/mp4;base64,AAAA');
  Z.renderTimeline();
  const thumb = d.querySelector('#timeline .tl-page[data-pi="1"]');
  eq(thumb.style.width, '96px', 'enlarged thumbnails');
  assert(thumb.querySelector('.f-photo'), '▣ photo');
  assert(thumb.querySelector('.f-text'), 'T text');
  assert(thumb.querySelector('.f-audio'), '♪ audio');
  const empty = d.querySelector('#timeline .tl-page[data-pi="2"]');
  assert(empty.querySelector('.f-empty'), '⚠ empty page');
  assert(d.querySelector('#timeline .tl-spread-label'), 'spread grouping labels');
  const el2 = Z.placePhotoOnPage(P().photos[0].id, 1, 2, 2);
  Z.toggleSpreadEl(el2.id);
  assert(d.querySelector('#timeline .tl-page[data-pi="2"] .f-spread'), '⇔ spread flag on both halves');
});

test('timeline reorder: interiors move, covers are fixed', () => {
  resetDoc(); Z.addSpread();                   // now 6 pages
  eq(P().pages.length, 6);
  const id1 = P().pages[1].id;
  assert(Z.movePage(1, 3), 'interior reorder allowed');
  eq(P().pages[3].id, id1, 'page moved');
  assert(!Z.movePage(0, 2), 'front cover fixed');
  assert(!Z.movePage(P().pages.length-1, 2), 'back cover fixed');
});

test('page numbers in preview: separate toggle, covers never numbered', () => {
  resetDoc();
  P().settings.pageNumsPreview = true;
  const interior = Z.buildPageDom(1, { side:'left' });
  assert(interior.querySelector('.page-num'), 'interior numbered');
  eq(interior.querySelector('.page-num').textContent, '2');
  const cover = Z.buildPageDom(0, { side:'right' });
  assert(!cover.querySelector('.page-num'), 'cover unnumbered');
  P().settings.pageNumsPreview = false;
  assert(!Z.buildPageDom(1, { side:'left' }).querySelector('.page-num'), 'toggle off');
  P().settings.pageNumsPreview = true;
});

test('page numbers in print: separate toggle, covers skipped, outer corners', () => {
  P().settings.pageNumsPrint = false;
  Z.buildPrintDom();
  eq(d.querySelectorAll('#printRoot .page-num').length, 0, 'off by default');
  P().settings.pageNumsPrint = true;
  Z.buildPrintDom();
  const nums = d.querySelectorAll('#printRoot .page-num');
  eq(nums.length, P().pages.length - 2, 'interiors only');
  assert(nums[0].classList.contains('outer-left') || nums[0].classList.contains('outer-right'), 'outer corner');
  P().settings.pageNumsPrint = false;
});

test('print DOM: sequential pages at exact trim size (8 for a mini zine)', () => {
  Z.setFormat('zine', 'mini');
  eq(P().pages.length, 8, 'mini zine fixed at 8 pages');
  Z.buildPrintDom();
  const pages = d.querySelectorAll('#printRoot .print-page');
  eq(pages.length, 8);
  eq(pages[0].style.width, '2.75in'); eq(pages[0].style.height, '4.25in');
  assert(d.getElementById('pageStyle').textContent.includes('size:2.75in 4.25in'), '@page at trim');
  eq(d.querySelectorAll('#printRoot audio').length, 0, 'audio notes never printed');
});

test('mini-zine imposition: 8 panels, top row rotated 180°', () => {
  const sheet = Z.buildImposition({});
  eq(sheet.querySelectorAll('.impo-panel').length, 8);
  eq(sheet.querySelectorAll('.impo-panel.rot').length, 4, 'top row upside-down');
  eq(Z.IMPO_ORDER.bottom.join(','), '6,7,8,1');
  eq(Z.IMPO_ORDER.top.join(','), '5,4,3,2');
});

test('backup: verified round-trip, corrupt file rejected, v1→v2 migration', () => {
  resetDoc();
  Z.setTextItem(Z.textItems()[0], 'Backup Test');
  const bytes = Z.makeBackup();
  assert(typeof bytes === 'string', 'backup produced');
  assert(P().lastBackupAt, 'backup timestamp set');
  const v = Z.validateBackup(bytes);
  assert(v.ok, 'test-restore passes before download');
  eq(v.doc.title, 'Backup Test');
  assert(!Z.validateBackup('not json at all').ok, 'garbage rejected');
  assert(!Z.validateBackup('{"app":"Other","doc":{}}').ok, 'foreign file rejected');
  assert(!Z.validateBackup('{"app":"ZineIt","doc":{"title":"x","pages":"nope"}}').ok, 'corrupt pages rejected');
  Z.restoreDoc(v.doc);
  eq(P().title, 'Backup Test', 'restore replaces the project');
  const v1 = { title:'old zine', kind:'zine', format:'half', photos:[],
               pages:[{ els:[{ id:'e1', type:'photo', x:0, y:0, w:1, h:1, photoId:null, ix:0, iy:0, s:0 }] }] };
  const m = Z.migrateDoc(v1);
  eq(m.version, 2, 'migrated');
  eq(m.pages[0].els[0].spread, false, 'spread flag added');
  eq(m.pages[0].els[0].gutterBleed, false, 'gutter flag added');
  eq(m.pages[0].audio, null, 'audio slot added');
  assert(m.settings && typeof m.settings.bleedMode === 'boolean', 'settings filled in');
});

test('zero console errors across the whole desktop session', () => {
  const real = M.errors.filter(e => !/Could not parse CSS/i.test(e));
  eq(real.length, 0, 'console errors: ' + real.join(' | '));
});

/* ================= Section B — v2.1 mobile + mini-zine print ================= */
console.log('\nSection B — v2.1 mobile, touch, fullscreen, mini-zine print\n');

test('mobile breakpoint is 820px and is read from window.innerWidth', () => {
  eq(Z.MOBILE_BP, 820);
  assert(!d.body.classList.contains('is-mobile'), 'desktop width → desktop mode');
});

test('booting at 500px enters mobile mode', () => {
  const B = boot({ width: 500 });
  assert(B.d.body.classList.contains('is-mobile'));
  B.dom.window.close();
});

test('resizing across the breakpoint switches modes live', () => {
  Object.defineProperty(w, 'innerWidth', { value: 500, configurable: true, writable: true });
  w.dispatchEvent(new w.Event('resize'));
  assert(d.body.classList.contains('is-mobile'), 'shrink → mobile');
  Object.defineProperty(w, 'innerWidth', { value: 1200, configurable: true, writable: true });
  w.dispatchEvent(new w.Event('resize'));
  assert(!d.body.classList.contains('is-mobile'), 'grow → desktop');
});

const MB = boot({ width: 500 });               // dedicated mobile instance
test('photos drawer slides in and toggles closed', () => {
  MB.Z.openDrawer('photos');
  assert(MB.d.body.classList.contains('drawer-photos'));
  assert(MB.d.getElementById('mPhotos').classList.contains('on'));
  MB.Z.openDrawer('photos');
  assert(!MB.d.body.classList.contains('drawer-photos'), 'second tap closes');
});

test('drawers are exclusive: tools closes photos', () => {
  MB.Z.openDrawer('photos');
  MB.Z.openDrawer('tools');
  assert(MB.d.body.classList.contains('drawer-tools'));
  assert(!MB.d.body.classList.contains('drawer-photos'));
});

test('timeline collapses into a bottom-sheet drawer', () => {
  MB.Z.openDrawer('timeline');
  assert(MB.d.body.classList.contains('drawer-timeline'));
  MB.Z.closeDrawers();
  assert(!MB.d.body.classList.contains('drawer-timeline'));
});

test('mobile toolbar drives everything: Photos · Tools · Timeline · Text · Full', () => {
  const btns = MB.d.querySelectorAll('#mToolbar button');
  eq(btns.length, 5);
  MB.d.getElementById('mText').click();
  eq(MB.Z.state.tab, 'text', 'Text button opens the text editor');
  MB.d.getElementById('mText').click();
  eq(MB.Z.state.tab, 'layout');
  MB.d.getElementById('mFull').click();
  assert(MB.d.getElementById('fsOverlay').classList.contains('open'), 'Full opens fullscreen');
  MB.Z.closeFullscreen();
});

test('tap-to-edit: selected block exposes an Edit chip that opens the tools drawer', () => {
  const ph = MB.Z.addPhoto('m.jpg', GIF, 1200, 800);
  MB.Z.setView('single'); MB.Z.goPage(1);
  const el = MB.Z.placePhotoOnPage(ph.id, 1, 2, 2);
  const node = MB.d.querySelector(`#stage .el[data-elid="${el.id}"]`);
  const chip = node.querySelector('.edit-chip');
  assert(chip, 'chip rendered');
  chip.click();
  assert(MB.d.body.classList.contains('drawer-tools'), 'chip opens tools drawer');
  MB.Z.closeDrawers();
});

test('swipe left advances a page in single view', () => {
  Z.setView('single'); Z.goPage(1); Z.updateSel(null);
  Z._onCanvasPointerDown(pev(300, 300));
  Z._onCanvasPointerUp(pev(210, 305));         // 90px left, 5px vertical
  eq(Z.state.cur, 2);
});

test('swipe right goes back', () => {
  Z._onCanvasPointerDown(pev(200, 300));
  Z._onCanvasPointerUp(pev(290, 296));
  eq(Z.state.cur, 1);
});

test('in spread view a swipe steps a whole spread', () => {
  Z.setView('spread'); Z.goPage(1);
  const si0 = Z.spreadIndexOf(Z.state.cur);
  Z._onCanvasPointerDown(pev(300, 300));
  Z._onCanvasPointerUp(pev(220, 300));
  eq(Z.spreadIndexOf(Z.state.cur), si0 + 1, 'whole spread');
  Z.setView('single');
});

test('short or vertical gestures do not navigate (60px / <50px thresholds)', () => {
  Z.goPage(1);
  Z._onCanvasPointerDown(pev(300, 300));
  Z._onCanvasPointerUp(pev(260, 300));         // only 40px
  eq(Z.state.cur, 1, 'short swipe ignored');
  Z._onCanvasPointerDown(pev(300, 300));
  Z._onCanvasPointerUp(pev(210, 380));         // 80px vertical drift
  eq(Z.state.cur, 1, 'diagonal scroll ignored');
});

test('swipe recognition yields to element drags', () => {
  Z.goPage(1);
  Z._onCanvasPointerDown(pev(300, 300, { target: { closest: () => ({}) } }));  // finger on an element
  Z._onCanvasPointerUp(pev(150, 300));
  eq(Z.state.cur, 1, 'no page turn while dragging an element');
});

test('fullscreen preview: opens with an indicator, ‹ › navigate', () => {
  Z.setView('single'); Z.goPage(1);
  Z.openFullscreen();
  assert(d.getElementById('fsOverlay').classList.contains('open'));
  assert(/Page 2 \/ \d+/.test(d.getElementById('fsIndicator').textContent), 'page indicator');
  Z.fsStep(1);
  assert(/Page 3/.test(d.getElementById('fsIndicator').textContent), '› steps forward');
  Z.fsStep(-1);
  assert(/Page 2/.test(d.getElementById('fsIndicator').textContent), '‹ steps back');
});

test('Esc exits fullscreen', () => {
  assert(Z.state.fullscreen);
  Z._onKeyDown(kev('Escape'));
  assert(!Z.state.fullscreen);
  assert(!d.getElementById('fsOverlay').classList.contains('open'));
});

test('imposition is authored on a fixed 11×8.5″ sheet of 4×2 panels (2.75×4.25″)', () => {
  eq(Z.IMPO_SHEET.w, 11); eq(Z.IMPO_SHEET.h, 8.5);
  eq(Z.IMPO_SHEET.cols, 4); eq(Z.IMPO_SHEET.rows, 2);
  eq(Z.IMPO_SHEET.panelW, 2.75); eq(Z.IMPO_SHEET.panelH, 4.25);
});

test('US Letter prints at exactly 100% with no clipping', () => {
  const m = Z.miniPaperScale('letter', true, false);
  eq(m.scale, 1); eq(m.clips, false);
});

test('A4 fit-to-paper prints at 97.3% (limited by A4\'s shorter height)', () => {
  const m = Z.miniPaperScale('a4', true, false);
  close(m.scale, 8.268/8.5, 1e-6);
  close(m.scale, 0.9727, 0.0005);
  eq(m.clips, false, 'uniform scaling never clips');
});

test('A4 at 100% clips (warning case); ¼″ paper margin reduces the scale', () => {
  const noFit = Z.miniPaperScale('a4', false, false);
  eq(noFit.clips, true, '11″ sheet cannot fit A4 at 100%');
  const margined = Z.miniPaperScale('letter', true, true);
  close(margined.scale, 8/8.5, 1e-6, 'margin shrinks the printable area (height-limited)');
});

test('fold marks (3 vertical + 1 horizontal + edge ticks) and ✂ cut across the middle panels', () => {
  const sheet = Z.buildImposition({ foldMarks: true, cutMark: true });
  eq(sheet.querySelectorAll('.fold-mark.v').length, 3, 'vertical folds at ¼ ½ ¾');
  eq(sheet.querySelectorAll('.fold-mark.h').length, 1, 'horizontal fold at ½');
  eq(sheet.querySelectorAll('.tick').length, 8, 'printer-style edge ticks');
  const cut = sheet.querySelector('.cut-mark');
  assert(cut, 'cut mark present');
  close(parseFloat(cut.style.left), 11*0.25*96, 0.5, 'starts at ¼ width');
  close(parseFloat(cut.style.width), 11*0.5*96, 0.5, 'spans the middle two panels only');
  const bare = Z.buildImposition({ foldMarks: false, cutMark: false });
  eq(bare.querySelectorAll('.fold-mark.v, .fold-mark.h, .cut-mark').length, 0, 'guides toggle off');
});

test('print preview dialog renders the imposed sheet with live scale label and A4 warning', () => {
  Z.setFormat('zine', 'mini');
  Z.renderMiniPreview();
  assert(d.querySelector('#miniSheet .impo-sheet'), 'preview shows the actual sheet');
  assert(/prints at 100\.0%/.test(d.getElementById('miniScaleLabel').textContent), 'letter at 100%');
  d.querySelector('input[name=miniPaper][value=a4]').checked = true;
  Z.renderMiniPreview();
  assert(/prints at 97\.3%/.test(d.getElementById('miniScaleLabel').textContent), 'A4 at 97.3%');
  d.getElementById('miniFit').checked = false;
  Z.renderMiniPreview();
  assert(d.getElementById('miniWarn').classList.contains('show'), 'clip warning at 100% on A4');
  d.getElementById('miniFit').checked = true;
  d.querySelector('input[name=miniPaper][value=letter]').checked = true;
});

test('mini print maps the sheet with one uniform scale at exact paper size (PDF via browser print)', () => {
  d.getElementById('miniNums').checked = true;
  d.querySelector('input[name=miniPaper][value=a4]').checked = true;
  Z.printMini();
  const root = d.getElementById('impoSheetP');
  eq(root.style.width, '11.693in', 'exact A4 paper width');
  eq(root.style.height, '8.268in', 'exact A4 paper height');
  assert(d.getElementById('pageStyle').textContent.includes('size:11.693in 8.268in'), '@page at paper size');
  const tf = root.firstChild.style.transform;
  const mScale = /scale\(([\d.]+)\)$/.exec(tf);
  assert(mScale, 'single uniform scale(): ' + tf);
  close(parseFloat(mScale[1]), 8.268/8.5, 1e-4, 'aspect ratios preserved by construction');
  assert(root.querySelectorAll('.impo-panel').length === 8, 'all 8 panels in the print DOM');
});

/* ============================== summary ============================== */
console.log(`\n${passed} passed, ${failed} failed, ${n} total`);
if(failures.length){
  console.log('\nFailures:');
  failures.forEach(f => console.log('  - ' + f.name + ': ' + f.e.stack.split('\n').slice(0,3).join('\n    ')));
}
try{ MB.dom.window.close(); M.dom.window.close(); }catch(e){}
process.exit(failed ? 1 : 0);
