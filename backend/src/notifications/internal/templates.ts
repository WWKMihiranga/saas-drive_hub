/**
 * Renders SMS templates from resources/notifications/templates_<locale>.properties (the same files
 * as the Java backend, read the way java.util.Properties reads them).
 *
 * Dates use the exact pattern and month / weekday names of the Java backend (JDK 21, CLDR 42):
 * "EEE d MMM, HH:mm" for instants (Asia/Colombo), "d MMM yyyy" for dates, "HH:mm" for times. The
 * names come from a table extracted from the JDK (jdk21-date-names.json) because Node's ICU has
 * newer CLDR data (e.g. different Sinhala month names), which would change the messages people get.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Injectable } from '@nestjs/common';
import { Instant, LocalDate, LocalTime } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { BusinessZone } from '../../shared/time/time.js';
import { resourcesDir } from '../../shared/resources.js';
import { Phrase } from '../api.js';

export const LOCALES = ['en', 'si', 'ta'];
export const PLACEHOLDER = /\{([A-Za-z]+)}/g;


interface Names {
  weekdays: string[];
  months: string[];
}

@Injectable()
export class Templates {
  private readonly byLocale = new Map<string, Map<string, string>>();
  private readonly names: Record<string, Names>;

  constructor(private readonly zone: BusinessZone) {
    const dir = resolve(resourcesDir(), 'notifications');
    for (const l of LOCALES) {
      let text: string;
      try {
        text = readFileSync(resolve(dir, `templates_${l}.properties`), 'utf8');
      } catch (e) {
        throw new Error(`Missing SMS templates for ${l}: ${(e as Error).message}`);
      }
      this.byLocale.set(l, parseProperties(text));
    }
    this.names = JSON.parse(readFileSync(resolve(dir, 'jdk21-date-names.json'), 'utf8'));
  }

  keys(locale: string): Set<string> {
    return new Set(this.byLocale.get(locale)!.keys());
  }

  raw(key: string, locale: string): string {
    let t = (this.byLocale.get(locale) ?? this.byLocale.get('en')!).get(key);
    if (t === undefined) t = this.byLocale.get('en')!.get(key);
    if (t === undefined) throw new Error(`Unknown SMS template '${key}'`);
    return t;
  }

  render(key: string, locale: string, params: ReadonlyMap<string, unknown>): string {
    const l = LOCALES.includes(locale) ? locale : 'en';
    const template = this.raw(key, l);
    return template.replace(PLACEHOLDER, (_m, name: string) => {
      if (!params.has(name)) throw new Error(`SMS template '${key}' needs {${name}}`);
      return this.format(params.get(name), l, params);
    });
  }

  private format(v: unknown, locale: string, params: ReadonlyMap<string, unknown>): string {
    if (v == null) return '';
    if (v instanceof Phrase) return this.render(v.key, locale, params);
    if (v instanceof Decimal) return money(v);
    const n = this.names[locale] ?? this.names.en;
    if (v instanceof Instant) {
      const z = v.atZone(this.zone.id);
      return `${n.weekdays[z.dayOfWeek().value() - 1]} ${z.dayOfMonth()} ${n.months[z.monthValue() - 1]}, ${pad2(z.hour())}:${pad2(z.minute())}`;
    }
    if (v instanceof LocalDate) return `${v.dayOfMonth()} ${n.months[v.monthValue() - 1]} ${String(v.year()).padStart(4, '0')}`;
    if (v instanceof LocalTime) return `${pad2(v.hour())}:${pad2(v.minute())}`;
    return String(v);
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Whole rupees with thousands separators, as the app shows them: 12,500 (half up). */
export function money(amount: Decimal): string {
  const whole = amount.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const neg = whole.isNegative() && !whole.isZero();
  const digits = whole.abs().toFixed(0);
  return (neg ? '-' : '') + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** java.util.Properties#load: comments (# !), key/value separators (= : white space), continuations, escapes. */
export function parseProperties(text: string): Map<string, string> {
  const out = new Map<string, string>();
  const lines = text.split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/^[ \t\f]+/, '');
    if (line === '' || line.startsWith('#') || line.startsWith('!')) continue;
    // logical line: a line ending in an odd number of backslashes continues on the next one
    while (/(^|[^\\])(\\\\)*\\$/.test(line) && i + 1 < lines.length) {
      line = line.slice(0, -1) + lines[++i].replace(/^[ \t\f]+/, '');
    }
    let k = 0;
    let key = '';
    while (k < line.length) {
      const c = line[k];
      if (c === '\\') {
        key += line.slice(k, k + 2);
        k += 2;
        continue;
      }
      if (c === '=' || c === ':' || c === ' ' || c === '\t' || c === '\f') break;
      key += c;
      k++;
    }
    let rest = line.slice(k).replace(/^[ \t\f]+/, '');
    if (rest.startsWith('=') || rest.startsWith(':')) rest = rest.slice(1).replace(/^[ \t\f]+/, '');
    out.set(unescape(key), unescape(rest));
  }
  return out;
}

function unescape(s: string): string {
  return s.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_m, e: string) => {
    if (e.length === 5) return String.fromCharCode(parseInt(e.slice(1), 16));
    return ({ t: '\t', n: '\n', r: '\r', f: '\f' } as Record<string, string>)[e] ?? e;
  });
}
