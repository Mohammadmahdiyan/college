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
  model.ts             versioned data model, defaults, sample chart, additive migration, sanitisation
  expression.ts        tokenizer + Pratt parser + sampler; no eval/new Function
  geometry.ts          equal-unit viewport, ticks, line/ray clipping, zoom and pan maths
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
- **Shapes:** segment, line, ray, vector, polygon, triangle, rectangle, circle, parallel and perpendicular lines,
  with colour, width, opacity, solid/dashed/dotted and optional fill. The drawing toolbar adds points, segments and
  circles by clicking the canvas; all other shapes have an “add” button and numeric vertex fields.
- **Functions:** any number of expressions, each with colour, width, opacity, line style, legend name and
  visibility. Examples: `y = 2x + 3`, `x² − 4`, `√x`, `1/x`, `sin(x)`, `log(x)`, `2(x+1)` and `(x+1)(x−1)`.
- **Undo/redo:** toolbar buttons and Ctrl/Shift+Ctrl+Z. A drag is one history entry, not one per pointer move.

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
- `tests/browser/cartesian.mjs` — 43 real-browser checks: toolbar insertion, sample chart, empty chart, ranges,
  opacity, add/remove/edit point, mouse drag, touch drag through CDP, segment drawing, quadratic and rational
  functions, zoom/reset, undo/redo, save/reload, public SVG, sanitised payload, desktop and 390 px phone widths.
- The rest of `tests/browser/run-all.mjs` still runs unchanged (11 scenarios / 125 checks in total).

## Known limits

- The chart is intentionally static on the public page; zoom/pan/readout are editor interactions. The saved view is
  what the reader sees.
- Touch pinch zoom is implemented with pointer events but the automated phone scenario covers touch dragging, not a
  two-finger pinch.
- The expression grammar is not a computer-algebra system: no absolute-value bars, factorial, implicit function
  composition such as `sin cos x`, or symbolic simplification. `|x|` should be written `abs(x)`.
- Axis numbers use Latin digits (the mathematical convention); the surrounding interface is Persian.
- Screenshots in the browser scenario verify the chart visually; no visual-diff baseline is stored in the repository.
