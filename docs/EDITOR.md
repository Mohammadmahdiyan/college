# The writing editor

`/college/editor` (the draft wizard) edits articles **as the reader will see them**. The author types into a normal
document, selects words and presses «پررنگ», and never reads or writes Markdown or LaTeX.

The stored file does not change: the editor reads `index.md` into a document model and writes the same Markdown back,
so the content pipeline, the public pages and every other tool keep working exactly as before.

```
src/editor/
  model/          the document model: one node or mark for each construct of the project's Markdown
  markdown/       Markdown ⇄ document; inline syntax, HTML fallbacks, escaping, round-trip verification
  math/           LaTeX normalisation, MathML → LaTeX (for formulas pasted from other sites), clipboard math
  blocks/         reading and writing chat threads, long quotes, dividers, notes and `:::` directives with fields
  clipboard/      what arrives from the clipboard → editor blocks
  ui/             the writing surface: toolbar, dialogs, block editors, node views, styling
src/cartesian/      the coordinate plane: model, safe expression engine, geometry, theme palettes, typed quick-add, snap-to-grid, shared SVG, visual editor
src/components/math/
  Formula.tsx     the one formula renderer (MathJax), shared by the editor and the article pages
  HonorificMark.tsx  the honorific picture `(ص)` …, shared by the editor and the article pages
```

## What the author sees

- **Text, headings, lists, quotes, tables, images and links** are real elements. Formatting shows as formatting; the
  toolbar shows which formatting is active at the caret.
- **Formulas** are typeset by MathJax exactly as on the article page. Double-clicking a formula (or pressing Enter while
  it is selected) opens MathLive *in place*: the author edits the mathematics, not its code. Fractions, exponents,
  roots, integrals, sums, limits, matrices, systems, statistics and physics symbols are one button away.
- **Project constructs** (chat threads, galleries, embeds, accordions, long quotes, text dividers) are shown rendered, by
  the site's own renderer. Their editor appears when the author asks for it («ویرایش این بلوک») and it is made of
  fields and prose, never of the construct's syntax (`src/editor/ui/BlockEditorDialog.tsx`):
  a chat is a name per side plus message bubbles, an accordion/tabs/columns block is a list of titled items whose
  bodies are written in the same rich text, a long quote is prose with a «بازشدنی / کامل» choice, a divider is a text
  and an optional id, and a note or link definition is a label plus its value. Every one of them shows the real
  preview next to the fields. An accordion item additionally carries «کپی محتوا» (adds the «copy» attribute to the
  item, which renders the «کپی محتوا» button on the page) and a per-item hint on the two optional SVG slots
  (`svg-title` next to the chevron, `svg-foot` at the end of the panel).
- **Two constructs have no visual form at all**: a raw HTML block and an unknown directive. They show their preview,
  and their source only behind an explicit «ویرایش کد (پیشرفته)» disclosure.
- **The coordinate plane** is inserted from «دستگاه مختصات» and edited in a full-screen visual tool: square grid, both axes with arrows and numbers, quadrants, points, shapes and functions. Chart colours follow the site's light/dark theme live (custom colours are kept), a typed quick-add box accepts `(2, 3)`, `x = 1`, `y = 2` and any safe expression, every element can be deleted with Delete/Backspace or the right-click menu (undoable), snap to grid pulls the pointer to grid lines in zoom-independent pixels, and the block is a live SVG in the document; its saved form is a versioned `cartesian` fence. See `docs/CARTESIAN.md`.
- **Nothing in the normal flow shows Markdown or LaTeX.** There is no Markdown insert popover and no LaTeX text box;
  the formula is written with MathLive, the palette and the preview.
- **Accordions** insert with one of the two «آکاردئون» toolbar buttons (inserts an empty `:::accordion` at the caret):
  «آکاردئون» for the standard one, «آکاردئون + کپی» for the one whose item carries the `copy` attribute (the page
  renders a «کپی محتوا» button that copies exactly that item). The SVG slots (`svg-title` next to the chevron,
  `svg-foot` at the end of the panel) are authored by hand as fenced code blocks with those languages; see
  `docs/COMPONENTS.md`.
- **Empty slots** of a template (`x^{□}`, `\frac{□}{□}`) are part of the visual editor; they are removed when the
  formula is closed without filling them, so no placeholder is ever saved.

## Pasting

Pasted content is turned into real content, never into remembered syntax
(`src/editor/clipboard/paste.ts`):

| clipboard | result |
| --- | --- |
| HTML from a page, Word or ChatGPT | headings, lists, tables, links, bold/italic, colours; MathML, KaTeX (with its TeX annotation) and our own `data-latex` become formulas |
| Markdown text | parsed as this project's Markdown (including `$…$`, `$$…$$`, `\(…\)`, `\[…\]`) |
| text with formulas | formulas are kept as formulas, the rest as text |
| anything else | inserted as text with its line breaks — nothing is dropped |

## Round-trip rule

Markdown is the source of truth. When a construct has no Markdown spelling (for example `<u>`, a coloured run or an
aligned table), the editor writes the same inline HTML the article pages already render. Every inline run is read back
and compared before it is accepted, so saving never silently changes the meaning of a paragraph.

## Adding a toolbar action

1. Add the template to `src/editor/math/quick.ts` (`#0` = selected text, `#?` = the slot the cursor goes to).
2. List its id in `QUICK_BUTTONS`, `PHYSICS_BUTTONS` or `STATS_BUTTONS`, or add it to a menu in `Toolbar.tsx`.
3. Add a case to `tests/editor/ui.test.ts` if the template has rules worth pinning down.

Formula templates are inserted as one atom, then the visual field opens on the slot — there is no code to learn.
The field is filled with `insert … selectionMode: 'placeholder'`, so the first keystroke replaces the `#?` slot
instead of landing beside it.

## Formulas and fonts without a CDN

MathJax and MathLive's fonts are served by this site, not by jsDelivr. `npm run content` (and therefore `npm run dev`
and `npm run build`) runs `scripts/copy-vendor.ts`, which copies

- `node_modules/mathjax/es5/tex-chtml-full.js` and its `output/chtml/fonts/woff-v2` to `public/vendor/mathjax` (the
  full build contains every TeX package, so no component is fetched later), and
- `node_modules/mathlive/fonts` to `public/vendor/mathlive/fonts`.

`src/lib/mathAssets.ts` derives those URLs from `import.meta.env.BASE_URL`. The copied files are ignored by git
(`public/vendor/`) and are reproduced from `node_modules` at build time. A published article makes no request outside
this origin.

## Tests

- `npx vitest run` — unit and jsdom tests. Five tests fail on the base commit as well; the exact list and causes are in
  `docs/EDITOR_AUDIT.md` §3.
- `node tests/browser/run-all.mjs` — the real-browser suite (Chromium through Playwright, 11 scenarios / 125 checks):
  selection, bold, power and index, formulas, pasting from ChatGPT, save/reload, the public page, undo/redo, a form for
  every structural block, touch on a 390 px phone and desktop widths. Setup in `tests/browser/README.md`.
- `npx tsx scripts/audit-legacy-content.ts content [more roots…]` — round-trips real `*.md` files through the editor
  model and reports any lost text, structure or frontmatter. Results for this repository and for the Weblogs checkout
  are in `docs/EDITOR_AUDIT.md` §3.1.
