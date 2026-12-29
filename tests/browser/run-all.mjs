/** Runs every browser scenario in order and reports the totals. See README.md for the setup. */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const scenarios = ['smoke', 'editing', 'formulas', 'paste', 'persistence', 'blocks', 'every-block-form', 'mobile-touch', 'cartesian', 'cartesian-upgrade', 'cartesian-tools', 'geometry', 'public', 'saved-public']
let failed = 0
for (const scenario of scenarios) {
  const result = spawnSync(process.execPath, [path.join(here, `${scenario}.mjs`)], { stdio: 'inherit', env: process.env })
  if (result.status !== 0) failed += 1
}
console.log(failed ? `\n${failed} scenario(s) failed` : '\nall browser scenarios passed')
process.exit(failed ? 1 : 0)
