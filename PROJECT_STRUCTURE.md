# Project structure

```
content/books/<path>/index.md  recursive book/article path; `pages/<number>.md` for book pages
content/<path>/index.md        recursive media/article path (public route starts with /media); files beside each index
content/<category>.json       per-category date/name/route registry (`books.json`, `media.json`)
content/<category>/story/     reserved, independent category stories (not article/listing folders)
docs/COMPONENTS.md             cheat-sheet of every markdown directive
docs/EDITOR.md                 how the writing editor works (model, formulas, pasting, round-trip)
docs/EDITOR_AUDIT.md           the editor audit: browser evidence, CDN work, fixed defects, remaining limits
docs/CARTESIAN.md              the coordinate-plane tool: storage format, architecture, tests, limits
public/fonts/                  fonts.css + fonts.json + font files (pluggable)
scripts/
  build-content.ts             content → src/generated + sitemap/rss/robots/_headers
  prerender.ts                 post-build prerender of nested category routes and legacy /blog redirects
  new-article.ts               `npm run new -- slug "title"`
  blog-cli.ts                  publish/delete/create-test commands for media and books
  copy-vendor.ts               self-hosts MathJax + MathLive fonts into public/vendor (run by `npm run content`)
  audit-legacy-content.ts      round-trips real *.md corpora through the editor model (report, non-zero on loss)
  lib/                         recursive content discovery, category date registries, media/story builders
src/
  emojis/                      emojis.ts (name → svg) + the emoji svg files
  components/                  shell, search, sidebar, lightbox, cover, font controls…
  components/mdx/              components behind markdown directives (SafeEmbed, Source, …)
  components/math/             Formula (the one MathJax renderer) + HonorificMark, shared with the editor
  cartesian/                   coordinate plane: data model, safe expressions, geometry, theme palettes, quick-add, snap, shared SVG, visual editor
  editor/                      the writing editor: model, Markdown round-trip, math, clipboard, ui (see docs/EDITOR.md)
  layouts/                     ArticleLayout (the single page layout)
  lib/                         markdown pipeline, embed helpers, search, normalize, toc, appearance…
  pages/                       HomePage, ArticlePage, NotFoundPage, EditorPage (draft wizard + the editor)
  styles/theme.css             design tokens (light/dark) + colour palettes
  styles/blog-styles.css       article look + reader's small variants (quote / accordion / button)
  site.config.ts               site name, nav, footer, embed allowlist…
  generated/                   auto-generated per-category metadata, search, body loaders, stories
tests/                         Vitest unit tests
tests/browser/                 real-browser scenarios (Playwright + portable Chromium), see its README
```
