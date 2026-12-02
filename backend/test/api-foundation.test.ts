/** Port of ApiFoundationTests: the cross-cutting HTTP contract every endpoint relies on. */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Controller, Get, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Post } from '../src/shared/web/routing.js';
import { BusinessRuleException, NotFoundException } from '../src/shared/error/errors.js';
import { F, readBody, V, validate } from '../src/shared/web/input.js';
import { startApp, type TestApp } from './support/app.js';

@Controller()
class ProbeController {
  @Get('public/test/slot')
  slot() {
    throw new BusinessRuleException('slot-unavailable', "That slot can't be booked.", { problems: ['instructor_busy'] });
  }

  @Get('public/test/missing')
  missing() {
    throw new NotFoundException('enrolment', 'x');
  }

  @Get('public/test/boom')
  boom() {
    throw new Error('database password is hunter2');
  }

  @Post('public/test/validate')
  check(@Req() req: Request) {
    const b = readBody(req, { name: F.string() });
    validate(b, { name: [V.notBlank()] });
  }
}

let t: TestApp;
beforeAll(async () => {
  t = await startApp({ 'drivehub.cors.allowed-origins': 'http://localhost:3000', 'drivehub.seed.enabled': 'false', 'drivehub.dev-tools': 'false' }, { extraControllers: [ProbeController] });
});
afterAll(() => t.close());

describe('API foundation', () => {
  it('meta is served under /api/v1', async () => {
    const r = await t.http.get('/api/v1/meta').expect(200);
    expect(r.body.name).toBe('drivehub-api');
    expect(r.body.zone).toBe('Asia/Colombo');
    expect(r.body.today).toBeDefined();
  });

  it('request id is echoed or created', async () => {
    expect((await t.http.get('/api/v1/meta').set('X-Request-Id', 'abc-123')).headers['x-request-id']).toBe('abc-123');
    expect((await t.http.get('/api/v1/meta').set('X-Request-Id', 'bad id with spaces')).headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('business rule errors carry machine-readable problems', async () => {
    const r = await t.http.get('/api/v1/public/test/slot').expect(422);
    expect(r.headers['content-type']).toBe('application/problem+json');
    expect(r.body.type).toBe('https://api.drivehub.lk/problems/slot-unavailable');
    expect(r.body.code).toBe('slot-unavailable');
    expect(r.body.problems[0]).toBe('instructor_busy');
    expect(r.body.requestId).toBeDefined();
  });

  it('not found hides whether the record exists', async () => {
    expect((await t.http.get('/api/v1/public/test/missing').expect(404)).body.code).toBe('not-found');
  });

  it('unknown routes use the same problem format', async () => {
    const r = await t.http.get('/api/v1/public/does-not-exist').expect(404);
    expect(r.body.code).toBe('not-found');
    expect(r.body.requestId).toBeDefined();
  });

  it('protected routes need sign-in and say why', async () => {
    const r = await t.http.get('/api/v1/me/portal').expect(401);
    // Written through the servlet writer in Spring, hence Tomcat's default charset.
    expect(r.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(JSON.parse(r.text).code).toBe('unauthenticated');
    expect(JSON.parse(r.text).requestId).toBeDefined();
    await t.http.get('/api/v1/me/portal').set('Authorization', 'Bearer not-a-real-token').expect(401);
  });

  it('validation errors list the fields', async () => {
    const r = await t.http.post('/api/v1/public/test/validate').set('Content-Type', 'application/json').send('{"name":""}').expect(400);
    expect(r.body.code).toBe('validation-failed');
    expect(r.body.errors[0].field).toBe('name');
  });

  it('unexpected errors do not leak details', async () => {
    const r = await t.http.get('/api/v1/public/test/boom').expect(500);
    expect(r.body.code).toBe('internal-error');
    expect(r.body.detail).toBe('Something went wrong on our side.');
  });

  it('CORS allows the local frontend', async () => {
    const r = await t.http.options('/api/v1/meta').set('Origin', 'http://localhost:3000').set('Access-Control-Request-Method', 'GET').expect(200);
    expect(r.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  });

  it('the OpenAPI spec is published', async () => {
    const r = await t.http.get('/v3/api-docs').expect(200);
    expect(r.headers['content-type']).toBe('application/json');
    expect(r.body.info.title).toBe('DriveHub LK API');
    // Seed and dev tools are off here, as in production: their operations are left out.
    expect(r.body.paths['/api/v1/auth/demo-accounts']).toBeUndefined();
    expect(r.body.paths['/api/v1/dev/jobs']).toBeUndefined();
    expect(r.body.paths['/api/v1/webhooks/payhere']).toBeUndefined();
    expect(r.body.components.schemas.Account).toBeUndefined();
    expect(r.body.paths['/api/v1/me/portal'].get).toBeDefined();
    // Byte for byte what springdoc served for the Java backend in this configuration (captured
    // from the jar), apart from the server URL, which comes from the request.
    const java = readFileSync(new URL('./fixtures/openapi-production.json', import.meta.url), 'utf8');
    expect(r.text.replace(/"servers":\[[^\]]*\]/, '')).toBe(java.replace(/"servers":\[[^\]]*\]/, ''));
  });

  it('Swagger UI is served', async () => {
    const r = await t.http.get('/swagger-ui.html').expect(302);
    expect(r.headers.location).toMatch(/\/swagger-ui\/index\.html$/);
    const page = await t.http.get('/swagger-ui/index.html').expect(200);
    expect(page.headers['content-type']).toBe('text/html');
    expect((await t.http.get('/swagger-ui/swagger-initializer.js').expect(200)).text).toContain('"configUrl" : "/v3/api-docs/swagger-config"');
    expect((await t.http.get('/v3/api-docs/swagger-config').expect(200)).body.url).toBe('/v3/api-docs');
  });
});
