#!/usr/bin/env node
// The two vendored files are pinned by sha256: the assurance machine (src/assurance/assurance-shared.ts, re-synced with the layer's
// packages/assurance/scripts/sync.mjs --profile moonbeam) and the payment scheme (src/resale/payment-scheme.mjs, made by
// scripts/scheme-copy.mjs). This checks the local copies against their pins (no network), and that the recorded quotes come from the
// pinned source; with TAIFOON_AGENTS set to a checkout of the layer it makes the scheme's copy again and compares.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES, generated } from './scheme-copy.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
let bad = 0;
for (const [file, pin] of [['src/assurance/assurance-shared.ts', 'src/assurance/assurance-shared.pin.json'], ['src/resale/payment-scheme.mjs', 'src/resale/payment-scheme.pin.json']]) {
  const want = JSON.parse(readFileSync(join(root, pin), 'utf8')).sha256; const got = sha(join(root, file));
  if (want !== got) { console.error(`${file}: sha256 ${got} is not the pinned ${want} (the copy was edited: re-sync it)`); bad++; } else console.log(`${file}: pinned ${got.slice(0, 12)}… ok`);
}
const source = (p) => JSON.parse(readFileSync(p, 'utf8')).source_sha256;
if (!source(FILES.pin) || source(FILES.pin) !== source(FILES.quotes)) { console.error('test/fixtures/resale/quotes.json was not recorded from the pinned source: run sync again'); bad++; }
const agents = process.env.TAIFOON_AGENTS;
if (agents) {
  const { commit, files } = await generated(resolve(agents), process.env.SCHEME_REF);
  for (const [file, text] of Object.entries(files)) {
    if (readFileSync(file, 'utf8') !== text) { console.error(`${relative(root, file)} differs from the source at ${commit}: run sync again`); bad++; } else console.log(`${relative(root, file)}: made from the source at ${commit}`);
  }
}
process.exit(bad ? 1 : 0);
