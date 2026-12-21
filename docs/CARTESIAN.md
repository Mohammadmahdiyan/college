# دستگاه مختصات (the coordinate plane)

The editor's coordinate-plane tool is a block whose saved form is **structured JSON in an ordinary fenced code
block**, and whose visual form is the same SVG in the editor and on the public page. It is not an image, not HTML and
not a screenshot.

````markdown
```cartesian
{
  "version": 1,
  "view": { "xMin": -6, "xMax": 6, "yMin": -6, "yMax": 6 },
  "points": [
    { "id": "point-1", "label": "A", "x": 2, "y": 3, "color": "#dc2626", "size": 5, "showLabel": true, "showCoords": false, "labelDx": 10, "labelDy": -10 }
  ],
  "shapes": []
}
```
````

A normal Markdown fenced block was chosen deliberately: the content pipeline, the editor's round-trip and every
external tool already understand fences. The language tag is `cartesian`. Empty or missing fields are filled with
defaults, so hand-written and future payloads keep working, and an invalid payload remains a visible code block
instead of disappearing.

## Files

```
src/cartesian/
  model.ts             versioned data model, defaults, sample chart, additive migration, sanitisation, AUTO_COLOR
  expression.ts        tokenizer + Pratt parser + sampler; no eval/new Function
  geometry.ts          equal-unit viewport, ticks, line/ray clipping, zoom and pan maths, snap-to-grid
  theme.ts             light/dark chart palettes, useEffectiveDark (no refresh), colour resolution
  quickAdd.ts          typed input parser: (x, y) → point, x = n / y = n → line, everything else → function
  CartesianChart.tsx   one SVG renderer (public + editor), all pointer/touch/wheel interaction
  CartesianEditor.tsx  the full-screen visual editor: toolbar, live preview, settings and element panels, undo/redo
src/editor/ui/CartesianNodeView.tsx
                       the block in the writing surface: shows the SVG, opens the editor
```

The model, expression engine and geometry have no React and are tested on their own. The renderer receives only the
normalised model and draws SVG elements; it never injects HTML. The editor is the only place that changes the model.

## What can be set

- **Grid:** visible/hidden (square grid or none), spacing (0.5/1/2/5), opacity, line width and colour.
- **View:** independent X and Y min/max, number step (0.5/1/2/5), zoom, pan, reset. The unit scale is shared by both
  axes (`computeLayout` uses `min(plotWidth/xSpan, plotHeight/ySpan)`), so cells stay square at every size and range.
- **Axes:** colour per axis, width, arrowheads, names, helper lines from points to both axes, numbers on the negative
  and positive sides, tick size, quadrant labels, origin label and its corner, background, font family/size.
- **Points:** label, X/Y, colour, size, label visibility, coordinate display, label offset in pixels, delete; click
  selects; mouse and touch drag update the coordinates live.
- **Colours and dark mode:** every colour field accepts either a custom hex value or `auto`, the default that follows
  the site theme. `auto` resolves to the light or dark palette at render time; the palette switch is driven by a
  `MutationObserver` on `<html class="dark">`, so toggling the theme re-paints the open dialog immediately with no
  reload and no white flash. A custom colour a user picked is never rewritten by a theme change. The settings panels,
  toolbar, context menu and the dialog chrome follow the same theme via the app's CSS variables.
- **Shapes:** segment, line, ray, vector, polygon, triangle, rectangle, circle, parallel and perpendicular lines,
  with colour, width, opacity, solid/dashed/dotted and optional fill. The drawing toolbar adds points, segments and
  circles by clicking the canvas; all other shapes have an “add” button and numeric vertex fields.
- **Functions:** any number of expressions, each with colour, width, opacity, line style, legend name and
  visibility. Examples: `y = 2x + 3`, `x² − 4`, `√x`, `1/x`, `sin(x)`, `log(x)`, `2(x+1)` and `(x+1)(x−1)`.
- **Typed quick-add:** one text box in the toolbar accepts what a person would type, without choosing a tool first.
  `(2, 3)` → a point, `x = 1` → a vertical line, `y = 2` → a horizontal line, everything else is compiled with the
  same safe expression engine and added as an independent, editable, hideable, deletable function element. Invalid
  input shows a readable Persian message (role=alert) and adds nothing; nothing is ever evaluated as JavaScript.
- **Deleting anything drawn:** every element (point, shape, function) can be selected with a click, is highlighted
  with a dashed ring, and is deleted with Delete, Backspace, the trash button in its own settings panel, or the
  right-click context menu («حذف …»). Ctrl/Shift+Ctrl+Z and Ctrl+Y undo/redo a deletion. «پاک‌کردن همهٔ عناصر…» in the
  same menu (or the toolbar) clears every drawn element after an explicit confirmation; the axes and the grid are
  not elements and always survive. Deleting one element never breaks another.
- **Snap to grid (magnet):** while drawing or dragging, each axis independently snaps to the configured step when the
  pointer is within a radius measured in actual screen pixels (divided by the on-screen scale, like a design tool).
  Far enough away the pointer moves freely — the grid never locks the whole canvas to integers. Step is selectable
  (1, 0.5, 0.25, 0.1), the feature toggles from the toolbar and remembers its setting, and a small crosshair plus a
  live «(x, y)» readout show the exact snapped coordinates next to the pointer. Snapped coordinates are what gets
  stored, and they are plain data units — independent of zoom and screen size.
- **Undo/redo:** toolbar buttons and Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z / Ctrl+Y. A drag is one history entry, not one per
  pointer move. Keyboard shortcuts work on the document, so they also work right after a toolbar button drops focus.

## Expressions are parsed, never executed

`compileExpression` normalises Persian digits and `²`/`√`, strips `y =`/`f(x) =` and parses a small grammar:
numbers, `x`, `pi`/`e`, `+ - * / ^`, parentheses, implicit multiplication and a fixed function list. Unknown
identifiers are an error. Nothing is passed to `eval`, `Function` or the DOM. The renderer applies the same
sanitiser to labels and colours (`sanitizeLabel`, `sanitizeColor`), and React writes all text as text.

`sampleExpression` walks the visible x range. Undefined values (`sqrt` of a negative number, `ln(0)`, a pole) end a
polyline. A very large sign-changing jump is treated as an asymptote, so `1/x` produces two paths and `tan(x)` is
not bridged across its poles. This is a numeric heuristic: a finite jump discontinuity without a pole will not be
detected, which is documented as a limitation.

## Round-trip and the public page

`markdown/parse.ts` turns a `cartesian` fence into the `cartesianPlane` atom; `markdown/serialize.ts` writes the
canonical JSON back with the same fence. `MarkdownRenderer`'s `<pre>` handler recognises the language and renders
`CartesianChart` directly, with no editor controls. The public SVG has the same viewBox, settings and elements as the
editor's non-editable node view. Selection rings and the cursor readout exist only in the editor dialog.

Old articles cannot contain the fence (the tag is new). A malformed payload stays as code, unknown JSON keys are
dropped, and `version` is normalised so a future reader can migrate it.

## Tests

- `tests/editor/cartesian.test.tsx` — 15 Vitest checks: empty/sample charts, round-trip, migration, sanitisation,
  copy/paste (Markdown and clipboard HTML), quadratic/root/trig expressions, rational asymptote, radical domain and equal-axis geometry.
- `tests/editor/cartesian-upgrade.test.tsx` — 17 Vitest checks for dark-mode palettes and `auto` resolution, per-axis
  snap to the grid (independent axes, step and pixel radius, zoomed scale), typed quick-add parsing (points,
  vertical/horizontal lines, functions, hostile input) and delete-everything semantics.
- `tests/browser/cartesian.mjs` — 43 real-browser checks: toolbar insertion, sample chart, empty chart, ranges,
  opacity, add/remove/edit point, mouse drag, touch drag through CDP, segment drawing, quadratic and rational
  functions, zoom/reset, undo/redo, save/reload, public SVG, sanitised payload, desktop and 390 px phone widths.
- `tests/browser/cartesian-upgrade.mjs` — 51 real-browser checks (round 4): live dark/light flip of an open dialog
  and the public page, every delete path (Delete, Backspace, context menu, settings panel, undo/redo), clear-all with
  confirmation, typed quick-add end-to-end, snap 0.95 → 1 at default and zoomed scale, snap-off free movement, and
  save → reload persistence.
- The rest of `tests/browser/run-all.mjs` still runs (12 scenarios in total).

## Known limits

- The chart is intentionally static on the public page; zoom/pan/readout are editor interactions. The saved view is
  what the reader sees.
- Touch pinch zoom is implemented with pointer events but the automated phone scenario covers touch dragging, not a
  two-finger pinch.
- The expression grammar is not a computer-algebra system: no absolute-value bars, factorial, implicit function
  composition such as `sin cos x`, or symbolic simplification. `|x|` should be written `abs(x)`.
- Axis numbers use Latin digits (the mathematical convention); the surrounding interface is Persian.
- Screenshots in the browser scenario verify the chart visually; no visual-diff baseline is stored in the repository.
