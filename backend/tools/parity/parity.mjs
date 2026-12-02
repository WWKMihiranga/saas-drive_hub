#!/usr/bin/env node
/**
 * Differential test: runs the same requests against the Spring backend (MySQL) and the NestJS
 * backend (PostgreSQL), both freshly seeded with the demo data for the same day, and compares
 * status, key headers and JSON bodies.
 *
 *   node tools/parity/parity.mjs http://localhost:8080/api/v1 http://localhost:8090/api/v1
 *   PARITY_READONLY=1 node tools/parity/parity.mjs ...   (reads only, against already-shared data)
 *
 * Values that legitimately differ between two runs are masked before comparing: random UUIDs
 * (demo ids are name-based v3 UUIDs and stay), timestamps that depend on when each server seeded or
 * handled the request, request ids, tokens, random receipt numbers. Object key order is ignored;
 * array order is compared (it is behaviour).
 */
import { scenario } from './scenario.mjs';

const [JAVA, NEST] = process.argv.slice(2);
if (!JAVA || !NEST) {
  console.error('usage: parity.mjs <java base url> <nest base url>');
  process.exit(2);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-([0-9a-f])[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:(\d{2})(\.\d+)?Z$/;

/**
 * Lists the Java API sorted by a non-unique key: rows with equal keys came back in whatever order
 * MySQL produced (it changes as rows are updated), so only the order within a tie is normalised.
 */
const TIE_KEYS = { enrolments: 'createdAt', events: 'start', calendar: 'start' };

function mask(v, key = '') {
  if (Array.isArray(v)) {
    let list = v;
    if (TIE_KEYS[key]) {
      const k = TIE_KEYS[key];
      list = v.map((x, i) => ({ x, i })).sort((a, b) => (a.x?.[k] === b.x?.[k] ? String(a.x?.id).localeCompare(String(b.x?.id)) : a.i - b.i)).map(({ x }) => x);
    }
    // Bean Validation collects violations in a hash set: their order isn't stable between JVM runs.
    if (key === 'errors') list = [...v].sort((a, b) => String(a?.field).localeCompare(String(b?.field)) || String(a?.message).localeCompare(String(b?.message)));
    return list.map((x) => mask(x, key));
  }
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = mask(v[k], k);
    return out;
  }
  if (typeof v === 'string') {
    if (key === 'requestId') return '<rid>';
    if (key === 'accessToken') return '<jwt>';
    const u = UUID.exec(v);
    if (u) return u[1] === '3' ? v : '<uuid>';
    const t = INSTANT.exec(v);
    if (t && (t[1] !== '00' || t[2])) return '<ts>';
    if (/^PH-\d{6}$/.test(v)) return '<ref>';
    if (/^(LOCAL-)/.test(v)) return '<local-ref>';
    // ids and timestamps inside text (problem details, SMS bodies)
    return v
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (m) => (m[14] === '3' ? m : '<uuid>'))
      .replace(/PH-\d{6}/g, '<ref>');
  }
  if (key === 'expiresIn' || typeof v !== 'number') return v;
  return v;
}

function diff(a, b, path = '$') {
  const out = [];
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b) || (a === null) !== (b === null)) {
    out.push(`${path}: java=${short(a)} nest=${short(b)}`);
    return out;
  }
  if (Array.isArray(a)) {
    if (a.length !== b.length) out.push(`${path}: length java=${a.length} nest=${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) out.push(...diff(a[i], b[i], `${path}[${i}]`));
    return out;
  }
  if (a && typeof a === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in a)) out.push(`${path}.${k}: missing in java (nest=${short(b[k])})`);
      else if (!(k in b)) out.push(`${path}.${k}: missing in nest (java=${short(a[k])})`);
      else out.push(...diff(a[k], b[k], `${path}.${k}`));
    }
    return out;
  }
  if (typeof a === 'number' ? a !== b : a !== b) out.push(`${path}: java=${short(a)} nest=${short(b)}`);
  return out;
}

function short(v) {
  const s = JSON.stringify(v);
  return s === undefined ? 'undefined' : s.length > 120 ? s.slice(0, 117) + '...' : s;
}

class Side {
  constructor(name, base) {
    this.name = name;
    this.base = base;
    this.tokens = {};
    this.cookies = {};
    this.ctx = {};
  }

  async call(step) {
    const headers = { Accept: 'application/json', ...(step.headers ?? {}) };
    if (step.as) headers.Authorization = `Bearer ${this.tokens[step.as]}`;
    if (step.cookie) headers.Cookie = this.cookies[step.cookie] ?? '';
    let body;
    if (step.body !== undefined) {
      body = typeof step.body === 'function' ? step.body(this.ctx) : step.body;
      if (typeof body !== 'string') body = JSON.stringify(body);
      headers['Content-Type'] ??= 'application/json';
    }
    const path = typeof step.path === 'function' ? step.path(this.ctx) : step.path;
    const res = await fetch(this.base + path, { method: step.method ?? 'GET', headers, body, redirect: 'manual' });
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { __text: text.slice(0, 200) };
    }
    const setCookie = res.headers.get('set-cookie');
    return { status: res.status, json, headers: res.headers, setCookie };
  }
}

const java = new Side('java', JAVA);
const nest = new Side('nest', NEST);
let failures = 0;
let steps = 0;
const ignored = [];

// PARITY_READONLY=1: only reads (and sign-ins), for two servers already holding the same data,
// e.g. Java on the live MySQL and Nest on the PostgreSQL copy made by dist/tools/mysql-import.js.
const READONLY = process.env.PARITY_READONLY === '1';
const steps_ = READONLY ? scenario.filter((s) => (s.method ?? 'GET') === 'GET' || String(typeof s.path === 'function' ? '' : s.path).startsWith('/auth/')) : scenario;

for (const step of steps_) {
  steps++;
  if (step.waitMs) await new Promise((r) => setTimeout(r, step.waitMs));
  const [a, b] = [await java.call(step), await nest.call(step)];
  for (const [side, r] of [
    [java, a],
    [nest, b],
  ]) {
    if (step.saveToken) side.tokens[step.saveToken] = r.json?.accessToken;
    if (step.saveCookie && r.setCookie) side.cookies[step.saveCookie] = r.setCookie.split(';')[0];
    if (step.save) for (const [k, f] of Object.entries(step.save)) {
      try {
        side.ctx[k] = f(r.json, side.ctx);
      } catch {
        side.ctx[k] = undefined;
      }
    }
  }
  const problems = [];
  if (a.status !== b.status) problems.push(`status: java=${a.status} nest=${b.status}`);
  for (const h of ['content-type', 'cache-control', 'allow', 'retry-after', 'content-disposition']) {
    const x = a.headers.get(h);
    const y = b.headers.get(h);
    if ((x ?? '') !== (y ?? '') && !(h === 'content-disposition' && x && y && x.replace(/\d{4}-\d{2}-\d{2}/, '') === y.replace(/\d{4}-\d{2}-\d{2}/, ''))) problems.push(`header ${h}: java=${x} nest=${y}`);
  }
  const pick = step.pick ?? ((j) => j);
  let ja, nb;
  try {
    ja = mask(pick(a.json));
    nb = mask(pick(b.json));
  } catch (e) {
    problems.push(`pick failed: ${e.message}`);
  }
  if (ja !== undefined || nb !== undefined) problems.push(...diff(ja, nb).filter((d) => !(step.ignore ?? []).some((p) => d.startsWith(p))));
  const label = `${String(steps).padStart(3)} ${step.method ?? 'GET'} ${typeof step.path === 'function' ? step.path(java.ctx) : step.path}${step.as ? ` (${step.as})` : ''}${step.note ? ` - ${step.note}` : ''}`;
  if (problems.length) {
    failures++;
    console.log(`✗ ${label}`);
    for (const p of problems.slice(0, 12)) console.log(`    ${p}`);
    if (problems.length > 12) console.log(`    ... ${problems.length - 12} more`);
  } else {
    console.log(`✓ ${label}`);
  }
  if (step.ignore) ignored.push(...step.ignore.map((i) => `${label}: ${i}`));
}

console.log(`\n${steps - failures}/${steps} steps identical`);
if (ignored.length) console.log(`ignored paths:\n  ${ignored.join('\n  ')}`);
process.exit(failures ? 1 : 0);
