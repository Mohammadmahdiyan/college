# Editor audit — what was checked, what broke, what was fixed

This is the honest record of the work on the writing editor (`/editor`): the seven points that were asked for, the
evidence for each, the defects the real browser found, and what is still not perfect.

Everything below was run in this checkout (rounds 1–2: `arena/198a06c1-college`, branched from `098e576`; round 3:
the coordinate-plane upgrade on `arena/68361959-college`, branched from `dc4e454`). Nothing here is a claim based on
reading code alone: the browser numbers come from a real Chromium driving the real app.

---

## 1. The ZIP files, and whether the Weblogs project was reachable

- There were no `.zip` files of either project in the environment. A search of the workspace and home directory found
  none; the two projects are separate Git repositories, not attachments, so there was nothing to unpack.
- The Weblogs project **is** reachable, through GitHub: `gh api repos/Mohammadmahdiyan/Weblogs` reports the `main`
  branch and a 4149 KB repository, and `gh repo clone Mohammadmahdiyan/Weblogs` produced a complete 4.6 MB source tree
  (React + Vite + TypeScript, `src/`, `content/`, 45 test files, `package.json`).
- The comparison in §8 was made against that real checkout, file by file. The earlier claim of having "reviewed both
  projects" was not true at the time it was made; this document replaces it.

## 2. Browser testing (no jsdom)

The sandbox had no Chrome, Chromium or Firefox, and Playwright's own browser CDN is unreachable here
(`cdn.playwright.dev` and `storage.googleapis.com` both answer with no connection). Playwright was therefore combined
with the portable Chromium build that ships inside `@sparticuz/chromium`:

- `playwright@1.66.1` + `@sparticuz/chromium@158.0.1`, Chromium extracted and launched with `--no-sandbox`.
- The portable build does not unpack its own shared libraries; `al2023.tar.br` was decompressed and
  `LD_LIBRARY_PATH` pointed at it (the recipes are in `tests/browser/README.md`).
- Version actually used: `HeadlessChrome/158.0.8127.0`.

Twelve scenario files now live in `tests/browser/` (in this branch's patch), so every claim below can be re-run:

```bash
APP_URL=http://localhost:5173/college CHROMIUM_LIB_PATH=/path/to/al2023/lib \
  node tests/browser/run-all.mjs
```

**Result (this round): 12/12 scenarios pass** — `smoke` 1/1, `editing` 7/7, `formulas` 8/8, `paste` 8/8,
`persistence` 9/9, `blocks` 17/17, `every-block-form` 7/7, `mobile-touch` 11/11, `cartesian` 43/43,
`cartesian-upgrade` 51/51, `public` 5/5, `saved-public` 9/9. One caveat, stated rather than hidden: in this sandbox the
portable Chromium occasionally dies with SIGSEGV at *launch* (no page is ever opened); every scenario that hit this in
the logs was re-run alone and passed, so it is an environment flake, not an app failure. Screenshots are written next to
the scripts (`tests/browser/*.png`, ignored by git).

## 3. The five failing tests: all pre-existed

A worktree of the base commit (`git worktree add /tmp/baseline 098e576`) and this branch were each run repeatedly
(three times in round 1, again in round 2) with identical outcomes:

| | tests | passed | failed | skipped |
| --- | --- | --- | --- | --- |
| base commit `098e576` | 394 | 389 | **5** | 0 |
| this branch | 466 | 460 | **5** | 1 |

The one skipped test is the opt-in legacy-corpus mount (§3.1): it runs only with `LEGACY_EXTRA_ROOT` pointing at a
Weblogs checkout, and it is skipped, never silently passed, when that corpus is absent.

The same five tests fail on the untouched base commit, with the same messages:

| test | assertion | root cause |
| --- | --- | --- |
| `tests/content-path.test.ts` › discovers nested book/media index files | `expected [] to include 'answer-to-shobhat/alhad-noven-part1'` | the test walks the real `content/` tree for sample articles; this checkout has no such fixtures (`content/books` is empty), so discovery returns nothing |
| `tests/content-path.test.ts` › keeps the previous leaf-slug date record | `TypeError: Cannot read properties of undefined (reading 'date')` | same missing fixture: there is no previous record to keep |
| `tests/editorDoc.test.ts` › is `content/<collection>/<folders>/<article>/index.md` | `content/lives-nour/…` vs expected `content/media/lives-nour/…` | `articleDirectory()` deliberately leaves out the `media` folder (media articles live directly under `content/`, e.g. `content/sem1/…`); the test still expects the older `content/media/…` layout |
| `tests/editorDoc.test.ts` › exports sticker files… | `content/article/index.md` vs expected `content/media/article/index.md` | same changed media root |
| `tests/editorElements.test.ts` › have unique ids and every group is used | `expected 8 to be 7` | an eighth palette group (`math`) was added to `GROUP_LABELS`; the test still asserts seven |

Re-checked in round 2: none of the five involves the new editor. The failing three files import only
`scripts/lib/content-path.ts` + `scripts/lib/blog.ts`, `src/lib/editorDoc.ts` and `src/lib/editorElements.ts`; none of them
imports anything from `src/editor/`. The two `content-path` tests read the real
`content/books` and `content/media` trees, and this checkout has neither (`content/books` is empty; media articles live
directly under `content/sem1/…`). The two `editorDoc` tests assert the older `content/media/…` layout for the ZIP;
`articleDirectory()` deliberately writes media articles below `content/` (their public routes are `/media/…`), which is
the layout the real repository uses. The `editorElements` test counts the groups of the palette in the legacy library;
an eighth group is present. None of these paths is used to save an article or to render a public page: the
`persistence` and `saved-public` scenarios write a draft, rebuild the site and open the published article successfully.

No test was deleted, skipped or weakened. The failing assertions are untouched; regression tests were added to
existing files (`tests/editorDoc.test.ts`, `tests/embed.test.ts`) and a new file (`tests/editor/legacyContent.test.tsx`).
Conversely, the existing suite caught a regression this work introduced in directive parsing (see fix 3), which is
exactly what it is for.

### 3.1 The real legacy corpus, round-tripped and opened

Two corpora were audited with `scripts/audit-legacy-content.ts` (kept in the repository; it prints one JSON summary per
root and exits non-zero on a problem):

```bash
npx tsx scripts/audit-legacy-content.ts content /path/to/Weblogs/content
```

For every `*.md` it parses the file with the editor's own `parseMarkdownFile`, serializes the document twice, rebuilds
the frontmatter and compares: reader-visible text, headings, code fences, display/inline formulas, image and link
destinations, directives, link definitions, frontmatter keys and values, and whether two saves converge to the same
bytes.

| corpus | files | frontmatter preserved | visible text identical | structure identical | saves converge | problems |
| --- | --- | --- | --- | --- | --- | --- |
| this repository, `content/` | 5 | 5 | 5 | 5 | 5 | **0** |
| Weblogs checkout, `content/` | 33 | 33 | 33 | 33 | 33 | **0** |

One difference is whitespace-only and counted as identical: an honorific written `(ص )` is stored as the honorific
atom and written `(ص)`. It is the same picture on the page.

The audit found two real data bugs, both fixed:

- **Block-list `tags:` were dropped.** Twelve old files write `tags:` and then `  - …` lines; the hand-written
  frontmatter parser only understood `tags: [a, b]`, so saving such an article would have emptied its tags. The parser
  now reads a block list (and the existing `suggestions` form) the same way. Regression test in
  `tests/editorDoc.test.ts`.
- **A legacy link with spaces in its destination showed as Markdown.** A real Weblogs line is
  `[متن](https://…/## مجلسی : …)`. That is not valid Markdown, so the parser left `[متن](` as text and auto-linked the
  URL; the author saw brackets and a doubled link. `src/editor/markdown/parse.ts` now repairs such a destination into a
  CommonMark angle destination before parsing (code fences and valid titles are untouched); the serializer then writes
  it as the same HTML anchor the public renderer would show. Regression tests in `tests/editor/markdown.test.ts`.

A third bug surfaced while opening the whole corpus: a raw `<iframe height="360">` reaches `SafeEmbed` with a
**number**, and `cleanHeight` called `.trim()` on it. The article's error boundary replaced the block with a failure
message. `cleanHeight` now accepts a string or a number; regression test in `tests/embed.test.ts`.

Finally, all 33 Weblogs bodies and all 5 bodies of this repository were mounted with the actual editor component in jsdom
(`tests/editor/legacyContent.test.tsx`): every one shows the toolbar, keeps its text (compared with the public
renderer's output, excluding code and formula internals) and shows no `$$`, `](`, `![`, `<span`, `<div` or named
directive. One malformed template (`media/_example-media/index.md`) contains a bare `:::` line because its accordion is
missing a closing fence; the public renderer prints that line too, so it is pre-existing content, not the editor
leaking source. Images, iframes and the other directives are checked in the browser scenarios, not in jsdom.

## 4. No Markdown, HTML or LaTeX in normal editing

What was still visible as syntax before this round, and what replaced it:

| before | now |
| --- | --- |
| a «متن Markdown» popover in the toolbar that inserted literal Markdown | removed from `Toolbar.tsx`; there is no Markdown entry any more |
| the formula dialog could reveal a LaTeX textarea | removed; the visual MathLive field, the symbol palette and the live preview are the only way in |
| a project-construct dialog with the raw source in a `<textarea>` (chat `::chat{a=…} a(…)/b(…)`, accordion `::::…:::item{…}`, `>$` quotes, `--- text ---`) | visual editors in `src/editor/ui/BlockEditorDialog.tsx`: chat = named speakers + message bubbles; accordion/tabs/columns = a list of titled items whose bodies are written in the same rich text; quote = prose + «بازشدنی/کامل»; divider = text + optional id; footnote/link definition = labelled fields |
| directive type names (`accordion`) in the dialog header | Persian names («آکاردئون پرسش‌ها», «پیام برجسته», …); unknown constructs say «بلوک ساختاری» |
| technical `key=value` text for the other attributes (`link="./a.mp4"`, `size="md"`) | labelled fields («نشانی فایل یا صفحه», «اندازه», …) in a collapsed «تنظیمات بیشتر این بلوک» section; an address can be changed and saved |

Browser evidence (`tests/browser/blocks.mjs`): the page text for a document containing a chat, an accordion, a text
divider and a long quote contains none of `::chat`, `a(`, `:::`, `item{`, `>$`, `--- بخش`; the chat dialog contains
neither `::chat` nor `a(`; the accordion dialog lists two titled items and contains no fence syntax.

`tests/browser/every-block-form.mjs` opens all 20 structural blocks of a mixed document (chat, accordion, alert, tabs,
columns, steps, figure, audio, details, gallery, video, embed, card, note, unknown directive, raw HTML, divider, long
quote, footnote, link definition) one by one: every dialog
shows a form or a typeset preview, none shows a visible `<textarea>` or Markdown by default, the raw-HTML source appears
only after the explicit «باز کردن» control, and changing the video address through its labelled field writes
`link="./other.mp4"` to the draft.

**Deliberate exception:** a raw-HTML block and an unknown directive have no visual form to offer. They show the
rendered preview, and their source sits behind an explicit «ویرایش کد (پیشرفته)» disclosure that the author has to
open. The alternative would be to invent a form for arbitrary HTML, which is not honest.

## 5. The requested flows in a real browser

| flow | scenario | checks |
| --- | --- | --- |
| Persian text, word selection, bold, selection kept after the toolbar | `editing.mjs` | selection `«است»`, `<strong>است</strong>`, selection unchanged after the click |
| writing a power and an index | `editing.mjs` | `\text{جرم}^{#?}` → typing fills the slot → `\text{جرم}^2`; `_{i}` for the index |
| editing one part of an existing formula | `formulas.mjs` | `\frac{1}{\sqrt{2}}` → arrows to the digit → `\frac{1}{\sqrt{5}}`, draft updated, still typeset |
| nested fraction and radical | `formulas.mjs` | built with palette buttons + <kbd>Tab</kbd>: `\frac{1}{\sqrt{2}}` |
| pasting a formula copied from ChatGPT | `paste.mjs` | KaTeX + TeX annotation, MathML-only, `\(…\)` and `$$…$$` all become formula atoms; no code shown |
| save, then reload | `persistence.mjs`, `mobile-touch.mjs` | draft restored after `page.reload()`, bold and formula included |
| every editable block without source | `every-block-form.mjs` | 20 block dialogs; no visible textarea/Markdown; the source of raw HTML is opt-in; a media address is a labelled field whose edit reaches the draft |
| saved content on the public page | `saved-public.mjs` | article written from the saved draft, site rebuilt, public URL shows the chat, the accordion and typeset formulas |
| undo / redo | `persistence.mjs` | <kbd>Ctrl</kbd>+<kbd>Z</kbd> removes, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> restores |
| mobile (touch) | `mobile-touch.mjs`, `persistence.mjs`, `public.mjs`, `saved-public.mjs` | 390×844, `hasTouch`: toolbar is one 42 px row (it used to wrap into 504 px), no sideways scrolling, three taps select Persian text, the toolbar bolds it and keeps the selection, two taps open a formula, the field is editable, a paste becomes a formula, the draft survives reload; the public page fits |
| desktop | every scenario | 1440×1000 |

RTL note that cost time and is worth writing down: in right-to-left text <kbd>Shift</kbd>+<kbd>ArrowRight</kbd> extends
the selection backwards. The first keyboard-selection test used the wrong arrow and reported a false failure; the
mouse-drag and keyboard tests now both pass.

## 6. CDN dependence

Before this round the editor and the article pages loaded **MathJax from jsDelivr**, and MathLive's fonts pointed at
`cdn.jsdelivr.net/npm/mathlive@0.111.4/fonts`. On a network like this one, formulas would not typeset at all.

Now:

- `mathjax@3.2.2` is a dependency; `scripts/copy-vendor.ts` (run by `npm run content`, and therefore by dev and build)
  copies the self-contained `es5/tex-chtml-full.js` and its `output/chtml/fonts/woff-v2` into `public/vendor/mathjax`.
- MathLive's own fonts (300 KB) are copied to `public/vendor/mathlive/fonts`.
- `src/lib/mathAssets.ts` builds both URLs from `import.meta.env.BASE_URL`, so they work under `/college/` and in a
  production build.
- `mathJaxConfig.ts` no longer uses `loader.load`: the full build already contains every TeX package, so nothing is
  fetched later (a `loader.load` would have requested files the copy does not include).
- The generated assets are ignored by git (`public/vendor/`) and rebuilt by `npm run content`; `dist/vendor` is part of
  the production build (verified).

Evidence from the browser, on the editor page and on a published article: **zero requests outside the site's own
origin**, and MathJax's woff files are requested from `/college/vendor/mathjax/output/chtml/fonts/woff-v2/`.

Cost: about 1.7 MB of static files (MathJax 1.3 MB + fonts 0.4 MB) before gzip; the whole `dist` is 5.2 MB. That is
the price of not depending on somebody else's CDN for the formulas.

The only remaining external loads are content, by design: embedded YouTube videos and user-supplied links.

## 7. Defects found while testing, and their fixes

1. **Typing an exponent landed beside the slot, not in it** (`MathLive`). The field was filled by assigning
   `mathfield.value` and then setting `mathfield.position = value.indexOf('#?')` — a string index used as a model
   position. Fixed in `src/editor/ui/MathField.tsx`: fill the field with `insert … selectionMode: 'placeholder'` after
   it is in the document, so the first keystroke replaces the `#?` slot. *Re-tested: `\text{جرم}^{#?}` + `2` →
   `\text{جرم}^2`.*
2. **Clicking a point inside an open formula did not put the caret there** (round 2). Three separate causes:
   - ProseMirror's atom wrapper computes `user-select: none` (its `.ProseMirror [draggable][contenteditable=false]`
     rule), and MathLive refuses to place a caret from a press on non-selectable text. Fixed in
     `src/editor/ui/editor.css`: `.md-editor-prose .md-node-math.is-editing` now sets `user-select: text` (and the
     `-webkit-` form). The rule is invisible to `document.styleSheets` walking and to CDP's matched-styles call
     because it comes from ProseMirror's imported stylesheet; it was found with an inline-override experiment and a
     detached `contenteditable=false` probe.
   - React capture handlers used in round 1 stopped MathLive's own `pointerdown`. Replaced with a native **bubble**
     listener in `FormulaNodeView.tsx` that stops ProseMirror-only propagation while editing.
   - MathLive blurs and refocuses its own inner span while placing the caret; the field's `blur` handler treated that
     as “the author left” and closed the formula. The decision is now deferred to the next task and ignored while the
     field still holds focus or a press inside it is in progress (`MathField.tsx`).
   *Re-tested: clicking the `2` in `\frac{1}{\sqrt{2}}` moved the position 7 → 5; <kbd>Backspace</kbd>, `5`,
   <kbd>Enter</kbd> saved `$\frac{1}{\sqrt5}$`; a click on the field no longer closes it
   (`formulas.mjs`). The earlier “standalone field never moves the caret” result was a test artefact: all its click
   points were to the right of the short formula, so the caret correctly stayed at the end; clicking the expression
   itself gives positions 1, 4, 5 and 6 for points 3 %, 6 %, 10 % and 15 % across the field.*
3. **An accordion swallowed everything after it** (data loss). `splitSpecialSegments` counted a `:::item` child as a
   nested container, so an accordion written as `::::accordion` + `:::item` never closed and the following headings,
   dividers and quotes became part of its source. Fixed in `src/editor/markdown/parse.ts` with a fence stack (a shorter
   fence inside is content; `:::item` closes with its own fence). *Re-tested: a document with chat + accordion +
   divider + quote now produces four separate blocks; the dialog preview no longer contains the following sections;
   new regression tests in `tests/editor/blocks.test.ts`; the existing round-trip suite still passes.*
4. **React warning: "state update on a component that hasn't mounted yet"** on every editor mount. Tiptap was creating
   the editor during render. Fixed with `immediatelyRender: false` in `RichTextEditor.tsx` and
   `MiniMarkdownField.tsx`. *Re-tested: no console errors on load.*
5. **The new mini editor crashed when the dialog opened** (`Cannot read properties of null (reading 'isActive')`)
   because `useEditorState` ran its selector before the editor existed. Fixed with a null-safe selector.
6. **Raw syntax was still an editing surface** (see §4): the Markdown popover, the LaTeX textarea, and the
   source-textarea dialog were replaced by visual editors.
7. **CDN dependence** (see §6).
8. **Technical names in the UI** (`نوع: accordion`): replaced with Persian labels and titles; unknown attributes are
   preserved untouched in a collapsed section, and known attributes are labelled fields.
9. **Block-list `tags` were lost when saving old articles** (round 2, §3.1). Fixed in `src/lib/editorDoc.ts`;
   regression test in `tests/editorDoc.test.ts`.
10. **A legacy link with spaces in its destination was shown as Markdown** (round 2, §3.1). Fixed in
    `src/editor/markdown/parse.ts`; regression tests in `tests/editor/markdown.test.ts` cover the repaired link, the
    public renderer's anchor, a valid titled link and a code fence left untouched.
11. **A raw `<iframe height="360">` crashed its block** (round 2, §3.1): `cleanHeight` called `.trim()` on a number.
    Fixed in `src/components/mdx/SafeEmbed.tsx`; regression test in `tests/embed.test.ts`.
12. **The phone toolbar was 504 px tall** (round 2): each group wrapped its own buttons into a column, leaving about
    330 px for the article. Groups are now `shrink-0 flex-nowrap` on small screens, so the toolbar is one horizontally
    scrollable 42 px row (`Toolbar.tsx`). *Re-tested in `mobile-touch.mjs`.*
13. **Media attributes were a `key=value` list** (round 2): `DirectiveEditor` now shows labelled inputs (an address is
    `dir="ltr"`), and the video address edit reaches the saved source (`every-block-form.mjs`).

## 8. Comparison with Weblogs (the real checkout)

Weblogs and this project are both Persian, RTL, Vite + React + TypeScript Markdown publishers, and both keep Markdown
files as the source of truth. Their editors solve the same problem in different ways:

| | Weblogs (`/tmp/weblogs`, `main`) | this project |
| --- | --- | --- |
| editing surface | *preview-first block editor*: the article is split into blocks, each block is rendered with the site renderer and edited in its own textarea (`src/components/editor/MarkdownEditor.tsx`, 557 lines; removed from this project in round 2 because it was unused) | one continuous writing surface (ProseMirror): the author types into the rendered document; blocks are atoms inside it |
| what the author types | Markdown for formatting; the element palette shows its syntax as the hint (`{ id: 'bold', label: 'پررنگ', hint: '**متن**' }`) | rich text; the toolbar shows the *effect*, never the syntax |
| element palette | `src/lib/editorElements.ts` (620 lines): 7 groups (`text`, `heading`, `block`, `link`, `media`, `embed`, `structure`) plus `ElementDialog` for the element's fields | toolbar groups + dialogs for link/image/table/formula, plus visual editors for chat/accordion/quote/divider/notes |
| formulas | **none**: no math library in `package.json`, no `math`, `katex`, `mathjax` or formula element in `src/` | MathLive in-place editing, MathJax rendering, symbol palette, quick power/index/fraction/root/matrix/statistics/physics actions, clipboard handling for ChatGPT/Word MathML and KaTeX |
| where the two projects are comparable | block ordering, insert-before/after, delete, mobile-sized buttons (`size-11` targets), accordion title editing, preview fidelity | same concerns, handled inside the document instead of per block |
| tests | 45 Vitest files, including `editorElements.test.ts`, `textSelection.test.ts`, `zip.test.ts` | 47 Vitest files here, plus the 10 real-browser scenarios that Weblogs does not have |

Conclusion: Weblogs is a **good reference for block-level affordances** (explicit insert above/below, generous touch
targets, a rendered preview for every block) and it is **not a reference for formulas**, because it has none. What was
worth borrowing — clear per-construct affordances and a rendered preview inside the editing dialog — is in
`BlockEditorDialog.tsx`; what must not be borrowed — showing `**متن**` as the button hint — is exactly what this round
removed.

## 9. Verification run (after all fixes)

- `npx vitest run` → **460 passed, 5 failed, 1 skipped**; the five are the pre-existing ones in §3 (identical on the
  base commit); the skipped one is the opt-in legacy-corpus mount, which **passes** when run with
  `LEGACY_EXTRA_ROOT=/tmp/weblogs/content` (2/2).
- `npx tsc -p tsconfig.app.json --noEmit`, `tsconfig.node.json`, `tsconfig.test.json` → no errors.
- `npx eslint src scripts tests` → **0 errors**, 1 pre-existing `react-hooks/exhaustive-deps` warning in
  `EditorPage.tsx`. The old error in `src/components/editor/MarkdownEditor.tsx` is gone because that file was removed
  (§10).
- `npm run build` → succeeds; `dist/vendor/mathjax/tex-chtml-full.js` present; `dist` = 5.2 MB.
- `node tests/browser/run-all.mjs` → **11/11 scenarios, 125/125 checks** (including the coordinate-plane scenario); page console errors empty in every scenario.

## 10. What is still not perfect

- **No normal Chrome, Firefox or physical phone was available.** The sandbox has no system browser, Playwright's
  browser download is blocked, `apt-get` is not permitted, and there is no `adb`. Everything browser-side was run in
  portable **Chromium 158 headless**; iOS Safari, Android Chrome and a real on-screen Persian keyboard are unverified.
  In that headless build, Chrome's Android touch-selection handles do not exist, so word selection by double tap could
  not be produced: the mobile scenario uses three taps on the paragraph, which does select real Persian text, and taps
  the toolbar with that selection. The OS clipboard menu is likewise unavailable; the paste check dispatches a
  `ClipboardEvent` with real clipboard data, so it exercises the app's paste handler, not the OS.
- **The five pre-existing tests are still failing** (fixtures and an outdated expected media root). They were neither
  fixed nor removed, because they belong to the content pipeline rather than the editor; §3 records exactly what each
  one needs, and none affects saving or the public pages.
- **One malformed legacy template still prints a bare `:::` line**: `media/_example-media/index.md` has an accordion
  whose closing fence is missing one level. The public renderer prints the same line, so the editor neither introduced
  nor hides it; repairing it would mean guessing where the missing fence belongs.
- **Raw HTML blocks and unknown directives** still expose their source, behind an explicit «باز کردن» (advanced)
  disclosure. There is no honest visual form for arbitrary HTML.
- **Attributes of uncommon directives** appear as labelled text fields, not as pickers: a `size` or `variant` is typed
  as text rather than chosen from a list. Common fields (title, alert type, accordion flags, item titles and rich
  bodies) are real controls; media addresses are labelled address fields.
- **Bold that ends with a space right before a formula is saved as `<strong>`**, not `**…**`. That is deliberate (the
  serializer avoids delimiter runs Markdown would read differently), it renders identically on the public page, and the
  round-trip tests pin it down — but it is inline HTML in the file, so it is stated here rather than hidden. Old HTML
  (`<strong>`) is preserved on the first save and normalised to `**` by the second; the audit treats that as converged,
  not as loss.
- **Book `pages/N.md` files have no title line of their own**, so the round-trip audit checks their body and frontmatter
  as page files instead of rebuilding them as an `index.md`; this is how the editor treats them (`pageCount`, separate
  page bodies), and the page tests cover that path.
- **Cost of self-hosting**: 1.7 MB of MathJax assets (1.3 MB script). They are static, cached and local; splitting the
  full TeX build into only the packages the notes use would reduce it, at the cost of more moving files.
- **Unused legacy files**: `src/components/editor/MarkdownEditor.tsx` was removed in round 2 (nothing imported it).
  `EditorSelectionToolbar.tsx`, `MathFieldInput.tsx`, `ElementDialog.tsx`, `ui.tsx`, `ui.styles.ts` and
  `textSelection.ts` are still imported by the current editor or page, and `src/lib/editorElements.ts` is imported by
  the toolbar, the element dialog and its tests, so they are kept. `MarkdownEditor.tsx` remains in git history if it is
  ever needed.

## 11. The coordinate-plane upgrade (round 4)

The request was four things, and only four things: (1) full dark mode for the chart and its dialog, (2) deletion of
every drawn element (point, segment, line, ray, vector, polygon, triangle, rectangle, circle, parallel, perpendicular,
function) with Select/Delete/Backspace/context-menu/undo/redo and a confirmed clear-all, (3) typed coordinate/equation
input as independent elements with readable Persian errors and no `eval`, (4) Photoshop-like snap to grid in real pixels,
plus compatibility and mandatory real-browser testing.

What the real browser found, and what was fixed:

1. **The snap indicator intercepted every drag of a snapped point.** The crosshair/circle that shows the snapped
   position is painted on top of the hit circle of the point being dragged, so `pointerdown` landed on the indicator,
   `beginPointDrag` never ran, and the point could not be moved at all while snap was on (it passed with snap off, which
   is how the pre-existing scenario appeared to regress). Fixed with `pointerEvents="none"` on the indicator group.
   *Re-tested in a real browser: a drag from (2,3) by (+55 px, −35 px) now lands on (3, 3.74) — x snapped to the grid,
   y free — exactly the smart-guide behaviour asked for.*
2. **Delete/Backspace did nothing after the quick-add box had been used**, because focus remained in the `<input>`.
   Keyboard shortcuts moved from a div-scoped handler to a document-level capture listener that deliberately ignores
   events whose target is a field (and a canvas-focus helper is called on pointer down). *Re-tested: Delete, Backspace,
   Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y all behave.*
3. **Right-click opened the wrong menu branch for elements under the pointer** (the background menu with «پاک‌کردن
   همهٔ عناصر…» instead of the element's «حذف …»). The right button is now reserved for the context menu everywhere
   (background pan/drag handlers ignore button 2), and each element owns its `onContextMenu` branch. *Re-tested: the
   element menu opens and its «حذف …» button deletes the element and is undoable.*
4. **The snap radius used layout pixels, not screen pixels** and the snap applied radially (a point could stay snapped
   on one axis only via the other axis's distance). Both were rewritten: the radius is divided by the on-screen scale,
   and each axis snaps independently (smart guides). A point at 0.95 goes to 1, a point at 1.04 goes to 1, and a point
   past the radius moves freely at every zoom.
5. **The function list used non-undoable deletes** (raw `apply(filter)` bypassing history). All three list trash icons
   (points, shapes, functions) now route through the same undoable `deleteElement` as the keyboard and the context menu.
6. **Theme change applied on refresh only.** The chart resolves its palette once at render; now `useEffectiveDark`
   observes `<html class="dark">` with a `MutationObserver`, so flipping the site theme re-paints an open chart
   immediately, and `auto` colours follow while custom hex colours are untouched.
7. **Typed input had no home.** A quick-add box in the toolbar now parses `(x, y)` → point, `x = n` / `y = n` → a real
   vertical/horizontal line element (not text), and any other expression through the existing safe engine
   (`compileExpression`, no `eval`/`Function`) → an independent function element. Errors surface as a readable Persian
   `role=alert` message and add nothing; hostile input like `alert(1)//` is rejected as an expression, never executed.
8. **Clear-all was a boolean flag without a real confirmation flow for every element kind.** One confirmed
   «پاک‌کردن همهٔ عناصر…» action now clears points, shapes and functions atomically (undoable); the axes and grid are
   not elements and are intentionally kept.
9. **The scenario's function-node selector matched legend entries** (`[data-function-id]` exists in both the graph and
   the legend). The test now scopes to `[data-functions] [data-function-id]` — an assertion-selector fix, no assertion
   weakened.

Verification (all in this checkout):

- `npx tsc -b` → clean. `npx eslint .` → 0 errors (the one remaining `react-hooks/exhaustive-deps` warning in
  `EditorPage.tsx` is pre-existing and untouched).
- `npx vitest run` → **492 passed, 1 skipped, 5 failed** — the five are the pre-existing ones in §3, unchanged.
- `npm run build` → succeeds.
- `tests/browser/run-all.mjs` → **12/12 scenarios pass**, including `cartesian-upgrade.mjs` **51/51** and `cartesian.mjs`
  **43/43**. One isolated scenario in one batch hit the known sandbox launch SIGSEGV and passed on re-run alone.
- The upgrade scenario writes its throwaway article to `content/sem1/cartesian-upgrade-test` and restores
  `content/media.json` afterwards; `git status` is clean of content after the run.

What is still not perfect (round 4):

- **The right-click smoke test had to target a known-empty point of the parabola** (y = x² at x = 0.6); right-clicking
  a curve exactly under the axes lines still hits the axis handlers first (they are painted above the curve). This is
  inherent to SVG paint order, documented rather than hidden.
- **Touch pinch zoom is unit-tested for the math but not browser-tested** (headless Chromium has no two-finger gesture
  path here).
**`auto` is a sentinel in stored JSON, and legacy payloads migrate honestly.** The built-in defaults that older
  versions wrote (`#ffffff` background, `#94a3b8` grid, `#1f2937` axes) are rewritten to `auto` when the data is
  normalised on load, so old charts become theme-aware for free; anything the user actually picked (including `#ffffff`
  chosen by hand — indistinguishable from the old default, and accepted as such) passes through verbatim.
- Known limits of the snap: it is a design-tool magnet, not an absolute grid lock — coordinates inside the radius snap,
  everything else is stored exactly as typed or dragged. Snapped values are plain data units and survive any zoom.
- Public-page CSP still allows inline styles; the cartesian SVG emits no scripts, fonts or external URLs (verified:
  zero CDN requests on the saved public article).
