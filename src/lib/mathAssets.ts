/**
 * Where the formula libraries live.
 *
 * Both are served by this site (`npm run content` copies them into `public/vendor`), so reading and writing formulas
 * does not depend on a third-party CDN being reachable, fast, or unchanged.
 */
const base = import.meta.env.BASE_URL

/** MathJax 3, "full" build: every TeX package the notes need, in one file, with its own fonts beside it. */
export const mathJaxSrc = `${base}vendor/mathjax/tex-chtml-full.js`
export const mathJaxFontUrl = `${base}vendor/mathjax/output/chtml/fonts/woff-v2`

/** MathLive's own fonts for the visual formula field. */
export const mathLiveFontsDirectory = `${base}vendor/mathlive/fonts`
