/**
 * The registered routes, so an unmatched request can be answered like Spring MVC: 405 with an
 * Allow header when the path exists under another method, the OPTIONS Allow list, else 404.
 */
import type { Express } from 'express';

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  match(path: string): boolean;
}

let layers: Layer[] = [];

export function captureRoutes(app: Express) {
  const router = (app as unknown as { router?: { stack: Layer[] }; _router?: { stack: Layer[] } }).router ?? (app as unknown as { _router?: { stack: Layer[] } })._router;
  layers = (router?.stack ?? []).filter((l) => l.route);
}

/** Upper-case methods mapped to this path, as declared; `withHead` adds HEAD after GET (the OPTIONS Allow list). */
export function methodsFor(path: string, withHead = true): string[] {
  const out: string[] = [];
  for (const l of layers) {
    let matched = false;
    try {
      matched = l.match(path);
    } catch {
      matched = false;
    }
    if (!matched || !l.route) continue;
    for (const [m, on] of Object.entries(l.route.methods)) {
      const up = m.toUpperCase();
      if (on && up !== '_ALL' && !out.includes(up)) out.push(up);
    }
  }
  if (withHead && out.includes('GET') && !out.includes('HEAD')) out.splice(out.indexOf('GET') + 1, 0, 'HEAD');
  return out;
}

/** Every registered "METHOD /path" (path variables as {name}, like Spring's patterns). */
export function routeList(): string[] {
  const out: string[] = [];
  for (const l of layers) {
    if (!l.route) continue;
    const path = l.route.path.replace(/:([A-Za-z]+)/g, '{$1}');
    for (const [m, on] of Object.entries(l.route.methods)) if (on && m !== '_all') out.push(`${m.toUpperCase()} ${path}`);
  }
  return out;
}
