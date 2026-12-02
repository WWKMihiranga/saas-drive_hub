/**
 * Port of ModularityTests (Spring Modulith's verify): a module may use another module's public
 * files (api.ts, *.module.ts, json.ts, ...) but never what is under its internal/ folder. Shared
 * code (src/shared) must not depend on any module. src/generated is the Prisma client (a library
 * every module may use).
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '../src');
const ROOT_FILES = new Set(['modules.ts', 'app.ts', 'main.ts']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

function imports(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)].map((m) => relative(SRC, normalize(join(dirname(file), m[1]))));
}

describe('modularity', () => {
  it('modules respect their boundaries', () => {
    const violations: string[] = [];
    for (const file of files(SRC)) {
      const rel = relative(SRC, file);
      if (ROOT_FILES.has(rel)) continue;
      const mod = rel.split(sep)[0];
      if (mod === 'generated') continue;
      for (const target of imports(file)) {
        const [tmod, ...rest] = target.split(sep);
        if (tmod === mod || tmod === 'generated') continue;
        if (mod === 'shared' && !ROOT_FILES.has(target.replace(/\.js$/, '.ts'))) violations.push(`${rel} (shared) -> ${target}`);
        else if (rest.includes('internal')) violations.push(`${rel} -> ${target}`);
      }
    }
    expect(violations).toEqual([]);
  });
});
