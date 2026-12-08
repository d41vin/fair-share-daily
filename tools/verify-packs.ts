/**
 * CI gate for the shipped daily puzzle bank.
 *
 * Reads `src/shared/data/dailyPacks.json`, re-scores every stored par cut with
 * the real scorer, and checks structure, polygon simplicity, target sums and
 * item rules. Fast by design: it never re-solves a puzzle.
 *
 * Usage:
 *   npx tsx tools/verify-packs.ts
 *   npx tsx tools/verify-packs.ts --file=path/to/bank.json
 *
 * Exits non-zero on the first failing bank.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parsePackBank, validatePackBank } from '../src/shared/data/packs';

type CliOptions = { file: string };

function parseCli(argv: readonly string[]): CliOptions {
  let file = resolve(process.cwd(), 'src/shared/data/dailyPacks.json');
  for (const arg of argv) {
    const eq = arg.indexOf('=');
    if (eq < 0) continue;
    const key = arg.slice(0, eq);
    const value = arg.slice(eq + 1);
    if (key === '--file' && value.length > 0) file = resolve(process.cwd(), value);
  }
  return { file };
}

function main(): void {
  const options = parseCli(process.argv.slice(2));
  const text = readFileSync(options.file, 'utf8');
  const raw: unknown = JSON.parse(text);
  const bank = parsePackBank(raw);
  const issues = validatePackBank(bank);

  if (issues.length > 0) {
    console.error(`FAIL ${options.file}: ${issues.length} issue(s)`);
    for (const issue of issues) {
      const where =
        issue.roundIndex >= 0
          ? `pack ${issue.packIndex} (day ${issue.dayNumber}) round ${issue.roundIndex + 1}`
          : `pack ${issue.packIndex} (day ${issue.dayNumber})`;
      console.error(`  ${where}: ${issue.message}`);
    }
    process.exitCode = 1;
    return;
  }

  const rounds = bank.packs.reduce((sum, pack) => sum + pack.rounds.length, 0);
  console.log(`OK ${options.file}`);
  console.log(`  packs: ${bank.packs.length}  rounds: ${rounds}  version: ${bank.version}`);
}

main();
