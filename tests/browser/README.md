# Browser tests of the editor

These scripts drive the real editor in a real Chromium. They are not part of `vitest`: they catch the things jsdom
cannot — selection, focus, MathLive, MathJax, paste, scrolling, phone widths and the public page.

## What they need

- the app running: `npm run dev` (default `http://localhost:5173/college`)
- Playwright's client and a Chromium build. Downloads from `cdn.playwright.dev` are blocked in some networks, so this
  repository uses the portable build that ships inside `@sparticuz/chromium`:

```bash
npm install --no-save --ignore-scripts playwright @sparticuz/chromium
node -e "const c=require('@sparticuz/chromium');c.default.executablePath().then(console.log)"
```

The portable build does not unpack its own shared libraries. If starting it fails with `libnspr4.so: cannot open
shared object file`, decompress `node_modules/@sparticuz/chromium/bin/al2023.tar.br` (brotli) and point
`CHROMIUM_LIB_PATH` at the directory that contains the `.so` files.

## Running

```bash
APP_URL=http://localhost:5173/college \
CHROMIUM_LIB_PATH=/path/to/al2023/lib \
node tests/browser/run-all.mjs
```

Each file can also run on its own (`node tests/browser/formulas.mjs`); every check prints `PASS`/`FAIL` and the process
exits non-zero when anything failed. The whole suite is 11 scenarios and 125 checks.

Limits of this environment (also in `docs/EDITOR_AUDIT.md` §10): only portable Chromium 158 headless is available, so
there is no Firefox/Safari, no physical phone, no Android touch-selection handles (the mobile scenario selects with
three taps) and no OS clipboard menu (it dispatches a `ClipboardEvent` with real clipboard data). Screenshots are written next to the scripts (and ignored by git).

| file | what it proves |
| --- | --- |
| `smoke.mjs` | the editor opens, formulas load from this site (no CDN request) |
| `editing.mjs` | Persian selection, bold from the toolbar keeps the selection, power and index |
| `formulas.mjs` | fraction with a radical inside, editing one part of a formula, a click inside the field keeps it open |
| `paste.mjs` | ChatGPT's KaTeX/MathML, `\(…\)` and `$$…$$` become formulas, never code |
| `persistence.mjs` | draft saved and restored after reload, undo/redo, phone width |
| `blocks.mjs` | chat/accordion are forms with fields, never Markdown, in the page and in the dialog |
| `every-block-form.mjs` | every structural block opens a form or a preview; raw HTML source is opt-in; a media address is a labelled field whose edit reaches the draft |
| `cartesian.mjs` | the coordinate plane: sample chart, empty chart, ranges, opacity, add/edit points, mouse and touch drag, segment drawing, quadratic and rational functions, zoom, undo/redo, save/reload, public SVG, responsive width, touch, sanitised payload |
| `mobile-touch.mjs` | 390×844 with real touch events: one-row toolbar, no sideways scroll, touch selection + bold, formula by taps, paste, reload |
| `public.mjs` | an existing published article renders formulas from this origin only |
| `saved-public.mjs` | writes an article, builds the site, opens its public page, then removes it again |
