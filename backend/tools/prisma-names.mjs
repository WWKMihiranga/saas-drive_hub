#!/usr/bin/env node
/**
 * `prisma db pull` names models and fields after the tables and columns (snake_case). This rewrites
 * prisma/schema.prisma to TypeScript names: models PascalCase (`training_package` ->
 * `TrainingPackage` with @@map), fields camelCase (`school_id` -> `schoolId` with @map), relation
 * fields and index/unique field lists to match. The database is unchanged. Run by `pnpm db:pull`.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2] ?? 'prisma/schema.prisma';
const text = readFileSync(file, 'utf8');

const SCALARS = new Set(['String', 'Int', 'BigInt', 'Float', 'Decimal', 'Boolean', 'DateTime', 'Json', 'Bytes', 'Unsupported']);
const camel = (s) => s.replace(/_+([a-z0-9])/g, (_, c) => c.toUpperCase());
const pascal = (s) => camel(s).replace(/^[a-z]/, (c) => c.toUpperCase());
const models = new Set([...text.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]));
const renameList = (list) => list.replace(/\[([^\]]*)\]/, (_, inner) => `[${inner.split(',').map((x) => {
  const t = x.trim();
  // Entries may carry arguments, e.g. `name(sort: Desc)`.
  const m = /^(\w+)(.*)$/.exec(t);
  return m ? camel(m[1]) + m[2] : t;
}).join(', ')}]`);

const out = [];
let model = null;
for (const line of text.split('\n')) {
  const start = /^model (\w+) \{/.exec(line);
  if (start) {
    model = { name: start[1], mapped: false };
    out.push(`model ${pascal(start[1])} {`);
    continue;
  }
  if (model && line.startsWith('}')) {
    if (!model.mapped && pascal(model.name) !== model.name) out.push(`  @@map("${model.name}")`);
    model = null;
    out.push(line);
    continue;
  }
  if (!model) {
    out.push(line);
    continue;
  }
  const block = /^(\s*)@@(\w+)\((.*)\)\s*$/.exec(line);
  if (block) {
    if (block[2] === 'map') model.mapped = true;
    const args = ['index', 'unique', 'id'].includes(block[2]) ? renameList(block[3]) : block[3];
    out.push(`${block[1]}@@${block[2]}(${args})`);
    continue;
  }
  const field = /^(\s+)(\w+)(\s+)(\w+)(\[\]|\?)?(\(.*?\))?(.*)$/.exec(line);
  if (!field || line.trim().startsWith('//')) {
    out.push(line);
    continue;
  }
  const [, indent, name, gap, type, suffix = '', typeArgs = '', rest0] = field;
  let rest = rest0;
  const isModel = models.has(type);
  if (isModel) {
    rest = rest.replace(/fields: \[[^\]]*\]/, (m) => renameList(m)).replace(/references: \[[^\]]*\]/, (m) => renameList(m));
  } else if (SCALARS.has(type) && camel(name) !== name && !/@map\(/.test(rest)) {
    rest = rest.replace(/^(\s*)/, '$1') + ` @map("${name}")`;
  }
  out.push(`${indent}${camel(name)}${gap}${isModel ? pascal(type) : type}${suffix}${typeArgs}${rest}`);
}
writeFileSync(file, out.join('\n'));
console.log(`renamed ${models.size} models in ${file}`);
