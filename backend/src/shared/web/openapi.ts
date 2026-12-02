/**
 * springdoc's /v3/api-docs and Swagger UI. The document is the one springdoc generated for the Java
 * backend with every optional controller switched on (resources/openapi-full.json, captured from
 * the jar); here it is cut down to the operations this instance actually serves (dev tools, demo
 * accounts, PayHere webhook are conditional, as they were in Spring) and to the schemas those still
 * reference, which reproduces springdoc's output for that configuration byte for byte. springdoc
 * fills `servers` from the request URL.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import express, { type Request, type Response } from 'express';
import { resourcesDir } from '../resources.js';
import { routeList } from './routes.js';

type Json = Record<string, unknown>;

let cached: Json | undefined;

/** The spec for the routes this app serves (computed once, after the routes are registered). */
export function apiDocs(): Json {
  const full = JSON.parse(readFileSync(join(resourcesDir(), 'openapi-full.json'), 'utf8')) as Json;
  const served = new Set(routeList());
  const paths: Json = {};
  for (const [path, ops] of Object.entries(full.paths as Record<string, Json>)) {
    const kept: Json = {};
    for (const [method, op] of Object.entries(ops)) if (served.has(`${method.toUpperCase()} ${path}`)) kept[method] = op;
    if (Object.keys(kept).length) paths[path] = kept;
  }
  // Schemas still reachable from the kept operations (springdoc only lists referenced ones).
  const schemas = (full.components as { schemas: Record<string, unknown> }).schemas;
  const used = new Set<string>();
  const visit = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (k === '$ref' && typeof x === 'string' && x.startsWith('#/components/schemas/')) {
          const name = x.substring('#/components/schemas/'.length);
          if (!used.has(name)) {
            used.add(name);
            visit(schemas[name]);
          }
        } else visit(x);
      }
    }
  };
  visit(paths);
  const keptSchemas: Json = {};
  for (const [name, s] of Object.entries(schemas)) if (used.has(name)) keptSchemas[name] = s;
  return { ...full, paths, components: { ...(full.components as Json), schemas: keptSchemas } };
}

function serverUrl(req: Request): string {
  return `${req.protocol}://${req.get('host') ?? 'localhost'}`;
}

export function openApi(server: express.Express) {
  server.get('/v3/api-docs', (req: Request, res: Response) => {
    const doc = (cached ??= apiDocs());
    const body = JSON.stringify({ openapi: doc.openapi, info: doc.info, servers: [{ url: serverUrl(req), description: 'Generated server url' }], paths: doc.paths, components: doc.components });
    res.status(200).setHeader('Content-Type', 'application/json');
    res.end(Buffer.from(body));
  });
  server.get('/v3/api-docs/swagger-config', (req: Request, res: Response) => {
    res.status(200).setHeader('Content-Type', 'application/json');
    res.end(Buffer.from(JSON.stringify({ configUrl: '/v3/api-docs/swagger-config', oauth2RedirectUrl: `${serverUrl(req)}/swagger-ui/oauth2-redirect.html`, url: '/v3/api-docs', validatorUrl: '' })));
  });
  server.get('/swagger-ui.html', (req: Request, res: Response) => {
    res.status(302).setHeader('Location', `${serverUrl(req)}/swagger-ui/index.html`);
    res.end();
  });
  // springdoc's rewrite of the webjar's initializer (resources/swagger-initializer.js, as it served it).
  const initializer = readFileSync(join(resourcesDir(), 'swagger-initializer.js'));
  server.get('/swagger-ui/swagger-initializer.js', (_req: Request, res: Response) => {
    res.status(200).setHeader('Content-Type', 'text/javascript');
    res.end(initializer);
  });
  let dist: string | undefined;
  try {
    dist = join(createRequire(import.meta.url).resolve('swagger-ui-dist/package.json'), '..');
  } catch {
    dist = undefined; // UI files not installed: the spec is still served
  }
  if (dist) server.use('/swagger-ui', express.static(dist, {
        index: false,
        etag: false,
        redirect: false,
        // Spring's resource handler sends the media type without a charset.
        setHeaders: (res, path) => {
          const type = /\.html$/.test(path) ? 'text/html' : /\.js$/.test(path) ? 'text/javascript' : /\.css$/.test(path) ? 'text/css' : null;
          if (type) res.setHeader('Content-Type', type);
        },
      }));
}
