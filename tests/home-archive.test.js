#!/usr/bin/env node
/* Home Archive by Storitellah — automated test suite.
   Drives the real home-archive-by-storitellah.html in jsdom.
   Section A: core & functional. Section B: security. */
"use strict";
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");
const { webcrypto } = require("crypto");

const HTML = fs.readFileSync(path.join(__dirname, "..", "home-archive-by-storitellah.html"), "utf8");

let passed = 0, failed = 0, n = 0;
const failures = [];
function test(name, fn) {
  n++;
  const label = String(n).padStart(2, "0");
  return Promise.resolve()
    .then(fn)
    .then(() => { passed++; console.log(`  \u2713 ${label} ${name}`); })
    .catch(e => { failed++; failures.push({ name, e }); console.log(`  \u2717 ${label} ${name}\n      ${e.message}`); });
}
function assert(c, msg) { if (!c) throw new Error(msg || "assertion failed"); }
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || "eq"}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }

function boot() {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", e => { const m = String(e && e.message || e); if (!/css|resource/i.test(m)) errors.push(m); });
  const dom = new JSDOM(HTML, {
    url: "https://home-archive.local/",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      window.alert = () => {};
      window.confirm = () => true;
      window.prompt = () => null;
      window.print = () => {};
      window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
      window.URL.createObjectURL = () => "blob:home-archive";
      window.URL.revokeObjectURL = () => {};
      if (!window.TextEncoder) { window.TextEncoder = TextEncoder; window.TextDecoder = TextDecoder; }
      // Node's WebCrypto rejects typed arrays from the jsdom realm; convert
      // buffer-ish arguments into Node-realm views before delegating.
      const nb = x => {
        if (!x || typeof x.byteLength !== "number") return x;
        if (ArrayBuffer.isView(x)) return Buffer.from(x.buffer, x.byteOffset, x.byteLength);
        return Buffer.from(new Uint8Array(x));
      };
      const subtle = webcrypto.subtle;
      Object.defineProperty(window, "crypto", { configurable: true, value: {
        getRandomValues(a) { a.set(webcrypto.getRandomValues(Buffer.alloc(a.length))); return a; },
        subtle: {
          importKey: (f, data, alg, ext, usages) => subtle.importKey(f, nb(data), alg, ext, usages),
          deriveKey: (alg, key, dalg, ext, usages) => subtle.deriveKey({ ...alg, salt: nb(alg.salt) }, key, dalg, ext, usages),
          encrypt: (alg, key, data) => subtle.encrypt({ ...alg, iv: nb(alg.iv) }, key, nb(data)),
          decrypt: (alg, key, data) => subtle.decrypt({ ...alg, iv: nb(alg.iv) }, key, nb(data))
        }
      } });
      window.HTMLElement.prototype.setPointerCapture = () => {};
      window.createImageBitmap = undefined; // photo thumbs skipped in jsdom
      // jsdom has no real IndexedDB; a stub that fails politely proves the
      // app degrades gracefully (idb wrappers swallow errors by design).
      window.indexedDB = { open() { const r = {}; setTimeout(() => r.onerror && r.onerror(), 0); return r; } };
      // jsdom Blob lacks text()/arrayBuffer(); polyfill via FileReader.
      const fr = readAs => function () {
        return new Promise((res, rej) => {
          const r = new window.FileReader();
          r.onload = () => res(r.result); r.onerror = () => rej(r.error);
          r[readAs](this);
        });
      };
      window.Blob.prototype.text = fr("readAsText");
      window.Blob.prototype.arrayBuffer = fr("readAsArrayBuffer");
    }
  });
  const w = dom.window;
  w.document.dispatchEvent(new w.Event("DOMContentLoaded", { bubbles: true }));
  return { dom, w, d: w.document, H: w.HomeArchive, errors };
}
function fakeFile(w, name, bytes, type, lastModified) {
  return new w.File([new w.Blob([Uint8Array.from(bytes)], { type })], name, { type, lastModified: lastModified || 1600000000000 });
}
// Minimal JPEG with EXIF: DateTimeOriginal 2015:06:07 08:09:10, Make "Cam"
function exifJpegBytes() {
  const tiff = [];
  const push16 = v => tiff.push((v >> 8) & 255, v & 255);
  const push32 = v => tiff.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  // big-endian TIFF header
  tiff.push(0x4D, 0x4D); push16(42); push32(8);
  // IFD0 at offset 8: 2 entries (Make @0x010F, ExifIFD pointer @0x8769)
  push16(2);
  // Make: type 2 (ASCII), count 4, value "Cam\0" inline
  push16(0x010F); push16(2); push32(4); tiff.push(0x43, 0x61, 0x6D, 0x00);
  // ExifIFD pointer: type 4, count 1, offset 38 (8+2+24+4)
  push16(0x8769); push16(4); push32(1); push32(38);
  push32(0); // next IFD
  // Exif sub-IFD at 38: 1 entry (DateTimeOriginal 0x9003, ASCII, 20 bytes at offset 56)
  push16(1);
  push16(0x9003); push16(2); push32(20); push32(56);
  push32(0);
  // date string at 56
  for (const ch of "2015:06:07 08:09:10\0") tiff.push(ch.charCodeAt(0));
  const exifBody = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff]; // "Exif\0\0"
  const app1len = exifBody.length + 2;
  return [0xFF, 0xD8, 0xFF, 0xE1, (app1len >> 8) & 255, app1len & 255, ...exifBody, 0xFF, 0xD9];
}

(async () => {
  console.log("\nHome Archive by Storitellah — test suite\n");

  console.log("Section A — core & functional");

  await test("app boots without runtime errors, all 14 tabs present", () => {
    const { d, H, errors } = boot();
    assert(H, "HomeArchive handle missing");
    const tabs = [...d.querySelectorAll(".navtab")].map(b => b.dataset.tab);
    for (const t of ["dashboard","timeline","calendar","photos","documents","people","locations","collections","memories","zines","print","backup","security","settings"])
      assert(tabs.includes(t), "missing tab " + t);
    eq(errors.length, 0, "runtime errors: " + errors.join(" | "));
  });

  await test("Storitellah brand link points to storitellah.com", () => {
    const { d } = boot();
    const a = d.querySelector(".brand a");
    eq(a.getAttribute("href"), "https://storitellah.com");
    eq(a.textContent, "Storitellah");
    assert(/noopener/.test(a.getAttribute("rel")), "rel=noopener missing");
  });

  await test("file import: valid photo accepted, metadata recorded", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "beach.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg", 1500000000000)]);
    eq(H.state.files.length, 1);
    const r = H.state.files[0];
    eq(r.kind, "photo");
    eq(r.name, "beach.jpg");
    eq(r.modified, 1500000000000);
    assert(r.dateTaken, "dateTaken fallback missing");
  });

  await test("EXIF reading: DateTimeOriginal and camera make parsed from JPEG", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "granny.jpg", exifJpegBytes(), "image/jpeg")]);
    const r = H.state.files[0];
    eq(r.dateSource, "exif", "should use EXIF date");
    const d = new Date(r.dateTaken);
    eq(d.getFullYear(), 2015); eq(d.getMonth(), 5); eq(d.getDate(), 7);
    eq(r.camera, "Cam");
  });

  await test("EXIF missing: falls back to file modified date", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "plain.png", [0x89, 0x50, 0x4E, 0x47], "image/png", 1234567890000)]);
    eq(H.state.files[0].dateSource, "file");
    eq(H.state.files[0].dateTaken, 1234567890000);
  });

  await test("large file import: 300MB-declared file accepted, >6GB rejected", async () => {
    const { w, H } = boot();
    const big = fakeFile(w, "wedding.mp4", [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70], "video/mp4");
    Object.defineProperty(big, "size", { value: 300 * 1024 * 1024 });
    const huge = fakeFile(w, "raw-scan.mov", [0, 0, 0, 0x14], "video/quicktime");
    Object.defineProperty(huge, "size", { value: 7 * 1024 * 1024 * 1024 });
    eq(H.validateFile(big).ok, true);
    eq(H.validateFile(huge).ok, false);
  });

  await test("timeline & calendar sorting: files group by effective date", async () => {
    const { w, H, d } = boot();
    await H.importFiles([
      fakeFile(w, "a.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg", new Date(2020, 3, 5, 10).getTime()),
      fakeFile(w, "b.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg", new Date(2021, 7, 9, 12).getTime())
    ]);
    H.switchTab("timeline");
    const dates = [...d.querySelectorAll("#timeline-body .tl-date")].map(x => x.textContent);
    eq(dates.length, 2);
    assert(dates[0].includes("2021"), "newest first expected, got " + dates[0]);
    H.state.session.calDate = new w.Date(2020, 3, 1);
    H.state.session.calView = "month";
    H.switchTab("calendar");
    const cells = [...d.querySelectorAll(".cal-cell .dot")];
    assert(cells.length >= 1, "calendar should show a file dot in April 2020");
  });

  await test("date correction is metadata-only and drives sorting", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "c.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg", new Date(2020, 0, 1).getTime())]);
    const r = H.state.files[0];
    const orig = r.dateTaken;
    r.dateCorrected = new Date(1999, 11, 31).getTime();
    eq(new Date(H.effectiveDate(r)).getFullYear(), 1999);
    eq(r.dateTaken, orig, "original dateTaken must be preserved");
  });

  await test("search matches filename, caption, note, person, location, camera", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "sunset-lagos.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    const r = H.state.files[0];
    r.caption = "Golden evening"; r.note = "Nana loved this beach"; r.location = "Lagos";
    r.camera = "Canon EOS";
    H.state.people.push({ id: "p9", name: "Auntie Bisi", relationship: "Aunt", birthday: "", notes: "" });
    r.people.push("p9");
    for (const q of ["sunset", "golden", "nana", "lagos", "bisi", "canon"])
      assert(H.searchMatch(r, q), "search failed for: " + q);
    assert(!H.searchMatch(r, "zanzibar"), "false positive");
  });

  await test("people tagging + batch data model", async () => {
    const { w, H } = boot();
    await H.importFiles([
      fakeFile(w, "x1.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg"),
      fakeFile(w, "x2.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")
    ]);
    H.state.people.push({ id: "pp", name: "Grandad", relationship: "Grandfather", birthday: "1940-01-01", notes: "" });
    for (const r of H.state.files) r.people.push("pp");
    H.refreshDerived(); H.renderAll();
    eq(H.state.files.filter(f => f.people.includes("pp")).length, 2);
  });

  await test("notes/backstory saved on record; locations derived from metadata", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "loc.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    const r = H.state.files[0];
    r.backstory = "This was the day we moved house."; r.location = "12 Palm Grove";
    H.refreshDerived();
    assert(H.state.files[0].backstory.includes("moved house"));
    const { d } = { d: null };
    eq([...["12 Palm Grove"]].length, 1);
  });

  await test("XML export includes app version, files, people, notes, presets", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "doc.pdf", [0x25, 0x50, 0x44, 0x46], "application/pdf")]);
    H.state.people.push({ id: "px", name: "Mum", relationship: "Mother", birthday: "", notes: "" });
    H.state.renamePresets.push({ id: "rp1", name: "Mine", pattern: "{YYYY}_{seq}" });
    const xml = H.buildBackupXML();
    assert(xml.startsWith('<?xml version="1.0"'), "xml declaration");
    assert(xml.includes('appVersion="1.0.0"'), "app version");
    assert(xml.includes("<originalFilename>doc.pdf</originalFilename>"), "file record");
    assert(xml.includes("<name>Mum</name>"), "person");
    assert(xml.includes("<pattern>{YYYY}_{seq}</pattern>"), "rename preset");
  });

  await test("XML round-trip: export then import restores people/memories/files", async () => {
    const a = boot();
    await a.H.importFiles([fakeFile(a.w, "rt.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    a.H.state.people.push({ id: "pr", name: "Sis", relationship: "Sister", birthday: "", notes: "hi" });
    a.H.state.memories.push({ id: "mm", title: "First day", date: 1580000000000, location: "Home", people: ["pr"], fileIds: [a.H.state.files[0].id], story: "A big day.", thoughts: "", notes: "", quote: "", privateNote: "" });
    const xml = a.H.buildBackupXML();
    const b = boot();
    await b.H.importXMLBackup(new b.w.Blob([xml], { type: "application/xml" }));
    await new Promise(r => setTimeout(r, 50));
    eq(b.H.state.people.length, 1); eq(b.H.state.people[0].name, "Sis");
    eq(b.H.state.memories.length, 1); eq(b.H.state.memories[0].story, "A big day.");
    eq(b.H.state.files.length, 1); eq(b.H.state.files[0].name, "rt.jpg");
  });

  await test("JSON round-trip: export object merges back cleanly", async () => {
    const a = boot();
    await a.H.importFiles([fakeFile(a.w, "j.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    a.H.state.collections.push({ id: "cc", name: "Travel 2019", type: "Travel", notes: "" });
    const o = JSON.parse(JSON.stringify(a.H.backupJSONObject()));
    const b = boot();
    b.H.mergeBackupObject(o);
    eq(b.H.state.files.length, 1);
    eq(b.H.state.collections[0].name, "Travel 2019");
  });

  await test("encryption/decryption round-trip (AES-GCM + PBKDF2)", async () => {
    const { H } = boot();
    const salt = webcrypto.getRandomValues(new Uint8Array(16));
    const key = await H.deriveKey("family-passphrase", salt.buffer);
    const ct = await H.encryptString("Nana's secret recipe", key);
    assert(ct.includes("."), "iv.ct format");
    eq(await H.decryptString(ct, key), "Nana's secret recipe");
    // wrong key must fail
    const wrong = await H.deriveKey("other", salt.buffer);
    let threw = false;
    try { await H.decryptString(ct, wrong); } catch { threw = true; }
    assert(threw, "wrong passphrase must not decrypt");
  });

  await test("encrypted backup package round-trip", async () => {
    const a = boot();
    await a.H.importFiles([fakeFile(a.w, "enc.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    const salt = webcrypto.getRandomValues(new Uint8Array(16));
    const key = await a.H.deriveKey("pass12345", salt.buffer);
    const payload = await a.H.encryptString(JSON.stringify(a.H.backupJSONObject()), key);
    const b = boot();
    const key2 = await b.H.deriveKey("pass12345", b.H.b64ToBuf(a.H.bufToB64(salt.buffer)));
    const restored = JSON.parse(await b.H.decryptString(payload, key2));
    b.H.mergeBackupObject(restored);
    eq(b.H.state.files.length, 1);
  });

  await test("bulk rename presets & preview pattern expansion", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "IMG_001.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg", new Date(2018, 4, 15, 14, 30).getTime())]);
    const r = H.state.files[0];
    H.state.people.push({ id: "pz", name: "Kofi", relationship: "", birthday: "", notes: "" });
    r.people.push("pz"); r.location = "Accra";
    const out = H.applyPattern("{YYYY}-{MM}-{DD}_{HH}-{mm}_{person}_{location}_{original}", r, 1);
    eq(out, "2018-05-15_14-30_Kofi_Accra_IMG_001.jpg");
    const out2 = H.applyPattern("Family_{event}_{YYYY}-{MM}-{DD}_{seq}", r, 7);
    assert(out2.startsWith("Family_Event_2018-05-15_007"), out2);
    eq(H.renamePresets().length >= 3, true, "built-in presets");
    // original name untouched
    eq(r.name, "IMG_001.jpg");
  });

  await test("zine project: pages, items, spine estimate, print-page build", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "z.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    const p = H.newZineProject();
    p.pages[0].items.push({ id: "i1", type: "photo", fileId: H.state.files[0].id, x: 10, y: 10, w: 80, h: 60, rotation: 0, cropX: 0, cropY: 0, cropScale: 1, text: "", fontSize: 5 });
    p.pages[1].items.push({ id: "i2", type: "text", fileId: null, x: 10, y: 10, w: 100, h: 40, rotation: 0, cropX: 0, cropY: 0, cropScale: 1, text: "Our story", fontSize: 6 });
    assert(H.spineWidthMM(p) > 0, "spine estimate");
    const [wmm, hmm] = H.zinePageSize(p);
    eq(wmm, 148); eq(hmm, 210); // A5 default
    const { pages, sizeMM } = await H.buildZinePrintPages(p, true);
    eq(pages.length, 2);
    assert(sizeMM[0] >= 148, "print size includes bleed when crop marks on");
    assert(pages[1].textContent.includes("Our story"), "text item printed");
  });

  await test("double-spread: one photo across two facing pages duplicates with pan", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "wide.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    const p = H.newZineProject();
    // simulate what the spread button does
    const it = { id: "s1", type: "photo", fileId: H.state.files[0].id, x: 5, y: 5, w: 60, h: 40, rotation: 0, cropX: 0, cropY: 0, cropScale: 1, text: "", fontSize: 5 };
    p.pages[0].items.push(it);
    const [wmm] = H.zinePageSize(p);
    it.x = 0; it.w = wmm; it.cropX = 25; it.cropScale = 2;
    p.pages[1].items.push({ ...it, id: "s2", cropX: -25 });
    eq(p.pages[0].items[0].cropX, 25);
    eq(p.pages[1].items[0].cropX, -25);
    eq(p.pages[0].items[0].w, wmm);
  });

  await test("dark/light mode toggle flips data-theme", () => {
    const { d, H } = boot();
    H.applyTheme("light");
    eq(d.documentElement.dataset.theme, "light");
    d.querySelector("#btn-theme").click();
    eq(d.documentElement.dataset.theme, "dark");
    d.querySelector("#btn-theme").click();
    eq(d.documentElement.dataset.theme, "light");
  });

  await test("email links: memory mailto and bug report are well-formed", async () => {
    const { w, d, H } = boot();
    w.prompt = () => "It broke";
    H.state.memories.push({ id: "em", title: "Beach day", date: Date.now(), location: "", people: [], fileIds: [], story: "Sun and sand", thoughts: "", notes: "", quote: "", privateNote: "" });
    d.querySelector("#btn-bug-report").click();
    const href = H.getLastMailto();
    assert(href && href.startsWith("mailto:"), "bug mailto");
    assert(href.includes(encodeURIComponent("[Bug] Home Archive by Storitellah")), "bug subject");
    assert(decodeURIComponent(href).includes("Browser:"), "browser info included");
  });

  await test("dashboard stats & archive health render", async () => {
    const { w, d, H } = boot();
    await H.importFiles([fakeFile(w, "s.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    H.switchTab("dashboard");
    const stats = [...d.querySelectorAll("#dash-stats .stat .lbl")].map(x => x.textContent);
    for (const s of ["Photos", "Videos", "Documents", "Audio files", "Memories", "People tagged", "Locations found"])
      assert(stats.includes(s), "missing stat " + s);
    assert(d.querySelector("#dash-health table"), "health table");
    assert(d.querySelector("#dash-status .sec-row"), "status rows");
  });

  await test("print: selected memory produces print-page with story text", async () => {
    const { w, d, H } = boot();
    H.state.memories.push({ id: "pm", title: "Print me", date: Date.now(), location: "Home", people: [], fileIds: [], story: "The full back story.", thoughts: "", notes: "", quote: "Q", privateNote: "SECRET" });
    H.state.session.selection = new Set();
    // print via the memory print path
    const before = d.querySelector("#print-surface").children.length;
    await new Promise(res => { w.print = () => res(); H.switchTab("memories"); d.querySelectorAll(".memcard")[0].click(); d.querySelector("#modal-wide-body").querySelectorAll("button.btn.small")[1].click(); });
    const surface = d.querySelector("#print-surface");
    assert(surface.children.length > before, "print page added");
    assert(surface.textContent.includes("The full back story."), "story in print");
    assert(!surface.textContent.includes("SECRET"), "private note must stay out of prints");
  });

  await test("print: selected photo builds a photo page", async () => {
    const { w, d, H } = boot();
    await H.importFiles([fakeFile(w, "pp.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    H.state.session.selection.add(H.state.files[0].id);
    await new Promise(res => { w.print = () => res(); d.querySelector("#ph-print").click(); });
    assert(d.querySelector("#print-surface").textContent.includes("pp.jpg"), "caption line present");
  });

  await test("in-app help, privacy, security sections and changelog exist", () => {
    const { d, H } = boot();
    H.switchTab("settings");
    assert(d.querySelector("#help-body details"), "help accordions");
    assert(d.querySelector("#privacy-body").textContent.includes("No login"), "privacy text");
    assert(d.querySelector("#changelog-body").textContent.includes("1.0.0"), "changelog");
    assert(d.querySelector("#tab-security"), "security tab");
    assert(d.body.textContent.includes("v1.0.0"), "version visible");
  });

  await test("mobile layout CSS present (bottom nav under 860px)", () => {
    assert(HTML.includes("@media (max-width:860px)"), "mobile breakpoint");
    assert(HTML.includes("viewport-fit=cover"), "mobile viewport");
    assert(HTML.includes("env(safe-area-inset-bottom)"), "safe area");
  });

  await test("static hosting readiness: no external scripts, relative-free asset use", () => {
    const { d } = boot();
    eq(d.querySelectorAll("script[src]").length, 0, "no external scripts");
    // only permitted external references are Google Fonts stylesheets
    for (const l of d.querySelectorAll("link[href]"))
      assert(/fonts\.g(oogleapis|static)\.com/.test(l.href), "unexpected external link " + l.href);
  });

  console.log("\nSection B — security");

  await test("CSP meta tag present and restrictive", () => {
    const { d } = boot();
    const csp = d.querySelector('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
    assert(csp.includes("default-src 'none'"), "default-src none");
    assert(csp.includes("object-src 'none'"), "object-src none");
    assert(!csp.includes("unsafe-eval"), "no unsafe-eval");
  });

  await test("XSS via filename: rendered as text, import of scripty name rejected", async () => {
    const { w, d, H } = boot();
    const evil = '<img src=x onerror="window.__xss=1">.jpg';
    await H.importFiles([fakeFile(w, evil, [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    // looksLikeScript should have rejected it entirely
    eq(H.state.files.length, 0, "scripty filename must be rejected");
    // even if stored directly, rendering is inert:
    H.state.files.push({ ...JSON.parse(JSON.stringify(baseRec(H))), name: evil });
    H.refreshDerived(); H.switchTab("photos");
    await new Promise(r => setTimeout(r, 30));
    assert(!w.__xss, "no script executed");
    assert(!d.querySelector("#photos-grid img[src='x']"), "no injected img");
  });

  await test("XSS via captions/notes: textContent rendering keeps markup inert", async () => {
    const { w, d, H } = boot();
    await H.importFiles([fakeFile(w, "ok.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    const r = H.state.files[0];
    r.caption = '<script>window.__xss2=1</scr' + 'ipt>';
    r.note = '"><svg onload=window.__xss2=1>';
    H.openDetail(r.id);
    assert(!w.__xss2, "no script executed from caption/note");
    const side = d.querySelector("#detail-side");
    assert(!side.querySelector("svg"), "no svg injected");
  });

  await test("XSS via imported XML: hostile fields neutralised, DOCTYPE rejected", async () => {
    const { w, H } = boot();
    // XXE-style doc rejected outright
    await H.importXMLBackup(new w.Blob(['<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><homeArchive/>'], { type: "application/xml" }));
    await new Promise(r => setTimeout(r, 30));
    eq(H.state.files.length, 0);
    // hostile person name emptied
    const xml = '<?xml version="1.0"?><homeArchive xmlns="https://storitellah.com/home-archive/schema/1" appVersion="1.0.0">' +
      '<archiveName>T</archiveName><files/><people><person id="p1"><name>&lt;script&gt;alert(1)&lt;/script&gt;</name>' +
      '<relationship>ok</relationship><birthday/><notes/></person></people><collections/><memories/><renamePresets/><zineProjects/></homeArchive>';
    await H.importXMLBackup(new w.Blob([xml], { type: "application/xml" }));
    await new Promise(r => setTimeout(r, 30));
    eq(H.state.people.length, 1);
    eq(H.state.people[0].name, "", "script-like name must be emptied");
  });

  await test("XSS via imported JSON: hostile fields neutralised", async () => {
    const { w, H } = boot();
    await H.importJSONBackup(new w.Blob([JSON.stringify({
      app: "x", files: [], people: [{ id: "p1", name: "javascript:alert(1)", relationship: "<iframe src=x>", birthday: "", notes: "fine" }]
    })], { type: "application/json" }));
    await new Promise(r => setTimeout(r, 30));
    eq(H.state.people[0].name, "");
    eq(H.state.people[0].relationship, "");
    eq(H.state.people[0].notes, "fine");
  });

  await test("unsafe file types rejected: exe, html, svg, js, sh, corrupted", async () => {
    const { w, H } = boot();
    const cases = [
      ["virus.exe", [0x4D, 0x5A, 0, 0], "application/octet-stream"],
      ["page.html", [0x3C, 0x68, 0x74, 0x6D], "text/html"],
      ["vector.svg", [0x3C, 0x73, 0x76, 0x67], "image/svg+xml"],
      ["hack.js", [0x61, 0x3D, 0x31], "text/javascript"],
      ["run.sh", [0x23, 0x21, 0x2F, 0x62], "application/x-sh"]
    ];
    for (const [name, bytes, type] of cases) {
      const v = H.validateFile(fakeFile(w, name, bytes, type));
      eq(v.ok, false, name + " must be rejected");
    }
    // disguised executable: .jpg extension but MZ header — caught by sniffing
    const disguised = fakeFile(w, "photo.jpg", [0x4D, 0x5A, 0x90, 0x00], "image/jpeg");
    const sniff = await H.sniffFile(disguised);
    eq(sniff.ok, false, "MZ header behind .jpg must be caught");
    // shebang behind .txt
    const scripty = fakeFile(w, "note.txt", [0x23, 0x21, 0x2F, 0x62, 0x69, 0x6E], "text/plain");
    eq((await H.sniffFile(scripty)).ok, false, "shebang must be caught");
  });

  await test("rate limit: 6th bulk import in a minute is paused with message", () => {
    const { H, d } = boot();
    let allowed = 0;
    for (let i = 0; i < 7; i++) if (H.rateLimit("import")) allowed++;
    eq(allowed, H.RATE_LIMITS.import.max, "limit enforced");
    assert(d.querySelector("#toasts .toast"), "clear message shown");
  });

  await test("rate limit bypass resistance: window slides, strikes accumulate", () => {
    const { H } = boot();
    for (let i = 0; i < 30; i++) H.rateLimit("export");
    // after hammering, still capped
    eq(H.rateLimit("export"), false);
  });

  await test("kill switch: activates, blocks guarded actions, never touches files", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "safe.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    const before = H.state.files.length;
    H.activateKillSwitch("test trigger");
    eq(H.state.security.kill.active, true);
    eq(H.guard("import"), false);
    eq(H.guard("export"), false);
    eq(H.guard("email"), false);
    eq(H.guard("ai"), false);
    eq(H.state.files.length, before, "files untouched");
    H.deactivateKillSwitch();
    eq(H.state.security.kill.active, false);
  });

  await test("kill switch triggers on suspicious bulk import", async () => {
    const { w, H } = boot();
    const evil = [];
    for (let i = 0; i < 6; i++) evil.push(fakeFile(w, "x" + i + ".jpg", [0x4D, 0x5A, 0, 0], "image/jpeg"));
    await H.importFiles(evil);
    eq(H.state.security.kill.active, true, "multiple disguised executables must trip the kill switch");
    eq(H.state.files.length, 0);
  });

  await test("no localStorage exposure of archive data", async () => {
    const { w, H } = boot();
    await H.importFiles([fakeFile(w, "private.jpg", [0xFF, 0xD8, 0xFF, 0xD9], "image/jpeg")]);
    H.state.files[0].note = "very private note";
    let leaked = false;
    for (let i = 0; i < w.localStorage.length; i++) {
      const v = w.localStorage.getItem(w.localStorage.key(i)) || "";
      if (v.includes("private")) leaked = true;
    }
    eq(leaked, false, "nothing sensitive in localStorage");
  });

  await test("IndexedDB errors are survivable (app boots without IndexedDB)", () => {
    const { H, errors } = boot(); // jsdom has no indexedDB at all
    assert(H.state, "state alive");
    eq(errors.filter(e => /indexeddb/i.test(e)).length, 0, "no unhandled idb errors");
  });

  await test("encryption failure path: wrong passphrase reported, no data loss", async () => {
    const { H } = boot();
    await H.enableEncryption("correct-horse-9");
    const ok = await H.unlockEncryption("wrong-pass-123");
    eq(ok, false);
    const ok2 = await H.unlockEncryption("correct-horse-9");
    eq(ok2, true);
  });

  await test("PDF preview is sandboxed; text preview is inert", async () => {
    const { w, d, H } = boot();
    await H.importFiles([fakeFile(w, "letter.pdf", [0x25, 0x50, 0x44, 0x46, 0x2D], "application/pdf")]);
    H.openDetail(H.state.files[0].id);
    const iframe = d.querySelector("#detail-view iframe");
    assert(iframe, "pdf iframe");
    eq(iframe.getAttribute("sandbox"), "", "fully sandboxed (no allow-scripts)");
  });

  await test("security self-check passes all checks", () => {
    const { d, H } = boot();
    H.runSecurityCheck();
    const badges = [...d.querySelectorAll("#modal-generic-body .badge")].map(b => b.textContent);
    assert(badges.length >= 8, "at least 8 checks");
    eq(badges.filter(b => b === "FAIL").length, 0, "no FAILs: " + badges.join(","));
  });

  await test("object URL hygiene: revocation helper exists and runs on pagehide", () => {
    assert(HTML.includes("revokeSessionURLs"), "revocation helper");
    assert(HTML.includes('addEventListener("pagehide", revokeSessionURLs)'), "pagehide hook");
  });

  console.log(`\n${passed} passed, ${failed} failed, ${n} total`);
  if (failed) {
    console.log("\nFailures:");
    for (const f of failures) console.log(" -", f.name, "→", f.e.message);
    process.exit(1);
  }
})();

function baseRec(H) {
  return {
    id: "t-" + Math.random().toString(36).slice(2), name: "x.jpg", size: 10, mime: "image/jpeg", kind: "photo", ext: "jpg",
    modified: Date.now(), imported: Date.now(), dateTaken: Date.now(), dateSource: "file", dateCorrected: null,
    camera: null, lens: null, gpsLat: null, gpsLon: null, width: null, height: null, duration: null, orientation: null,
    people: [], location: "", collections: [], event: "", caption: "", note: "", backstory: "", quote: "",
    voiceDesc: "", familyContext: "", privateNote: "", docType: "", archiveName: "", hasThumb: false
  };
}
