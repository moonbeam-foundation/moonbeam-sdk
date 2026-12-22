#!/usr/bin/env node
// Re-sync what the SDK vendors from the coordination layer's sources:
//   src/assurance/assurance-shared.ts  ← packages/assurance (scripts/sync.mjs --profile moonbeam: the machine, the Moonbeam
//                                         venue and the attestation helper, one import-free file + its pin)
//   src/resale/payment-scheme.mjs      ← the payment scheme, read from git and made public by scripts/scheme-copy.mjs, with its pin
//                                         and the source's own quotes (test/fixtures/resale/quotes.json)
// TAIFOON_AGENTS names a checkout of the layer's source repository; SCHEME_REF the git ref the scheme is read at (origin/HEAD).
//   TAIFOON_AGENTS=<dir> node scripts/sync.mjs           write the copies and their pins
//   TAIFOON_AGENTS=<dir> node scripts/sync.mjs --scheme  the payment scheme alone
//   TAIFOON_AGENTS=<dir> node scripts/sync.mjs --check   exit 1 when a copy differs from its source
//   node scripts/sync.mjs --check                        without a checkout: the copies against their pins only
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generated } from './scheme-copy.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const agents = process.env.TAIFOON_AGENTS ? resolve(process.env.TAIFOON_AGENTS) : null;
const check = process.argv.includes('--check');

if (!agents) {
  execFileSync(process.execPath, [join(root, 'scripts', 'check-pins.mjs')], { stdio: 'inherit' });
  if (!check) { console.error('set TAIFOON_AGENTS to a checkout of the layer to re-sync'); process.exit(2); }
  process.exit(0);
}
let bad = 0;
if (!process.argv.includes('--scheme')) {
  const assuranceSync = join(agents, 'packages', 'assurance', 'scripts', 'sync.mjs');
  if (!existsSync(assuranceSync)) { console.error(`TAIFOON_AGENTS: no ${assuranceSync}`); process.exit(2); }
  try { execFileSync(process.execPath, [assuranceSync, join(root, 'src', 'assurance'), '--profile', 'moonbeam', ...(check ? ['--check'] : [])], { stdio: 'inherit' }); } catch (e) { console.error(`src/assurance: ${e.message}`); bad++; }
}
const { commit, files } = await generated(agents, process.env.SCHEME_REF);
for (const [file, text] of Object.entries(files)) {
  const name = relative(root, file);
  if (!check) { writeFileSync(file, text); console.log(`synced ${name} (${commit})`); }
  else if (!existsSync(file) || readFileSync(file, 'utf8') !== text) { console.error(`${name} differs from the source at ${commit}: run sync again`); bad++; }
  else console.log(`${name} equals the source at ${commit}`);
}
process.exit(bad ? 1 : 0);
