/**
 * Permanent redirects for articles whose address changed (the file moved; the content did not).
 *
 * One map, three consumers, so a moved address never starts resolving to a second page
 * and never needs a copy of the article:
 *
 * 1. `src/lib/routeResolution.ts` answers the old address with `kind: 'redirect'`
 *    (client-side, via `<Navigate replace>`), so in-app navigation lands on the canonical URL.
 * 2. `scripts/prerender.ts` writes a static redirect page to `dist/<old path>/index.html`
 *    (meta refresh + `location.replace`, canonical link, `noindex`) so the old address works
 *    without JavaScript and for crawlers. GitHub Pages cannot send an HTTP 301; this is the
 *    strongest signal a fully static host can give.
 * 3. `public/_redirects` carries the same mapping with a real HTTP 301 for hosts that honor
 *    that file (Netlify / Cloudflare Pages). GitHub Pages ignores it.
 *
 * Key: the old path (leading slash, no trailing slash). Value: the canonical article path.
 * A redirect wins over every other resolution rule except `/`, by design: a moved address
 * should never silently come alive again on its own.
 */
export const permanentRedirects: Readonly<Record<string, string>> = {
  '/media/sem1/mathIntro': '/media/sem1/basicMath/intro',
  // The Basic Math intro article became a course hub with one article per topic (2026-12-31).
  '/media/sem1/basicMath/Intro': '/media/sem1/basicMath/intro',
}
