// Encrypt sketches/solutions/*.ino into assets/solutions.enc with the teacher passcode.
//   MPMC_TEACHER_PASSCODE=... node scripts/encrypt-solutions.mjs
// Without the variable the development passcode "mpmc2026" is used (and a warning printed).
// The plaintext sketches/ folder is NOT shipped in the installer; only the .enc file is.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encryptVault } from '../src/vault/vault.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'sketches', 'solutions');
const outFile = join(root, 'assets', 'solutions.enc');

let passcode = process.env.MPMC_TEACHER_PASSCODE;
if (!passcode) {
  passcode = 'mpmc2026';
  console.warn('WARNING: MPMC_TEACHER_PASSCODE not set — using the development passcode. Set it for a real build.');
}

const solutions = {};
for (const f of readdirSync(srcDir).filter((f) => f.endsWith('.ino')).sort()) {
  const id = Number(f.slice(0, 2));
  if (!Number.isInteger(id)) throw new Error(`cannot read experiment number from ${f}`);
  solutions[String(id)] = readFileSync(join(srcDir, f), 'utf8');
}
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(encryptVault(solutions, passcode), null, 1));
console.log(`encrypted ${Object.keys(solutions).length} solutions → ${outFile}`);
