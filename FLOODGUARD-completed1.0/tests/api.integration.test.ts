import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { Express } from 'express';

let app: Express;
let apiStore: typeof import('../server/src/store.js');
let server: Server;
let origin = '';
let tempDirectory = '';
const tokenCache = new Map<string, string>();

async function request(path: string, token?: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(`${origin}/api${path}`, { ...init, headers });
}
async function signIn(email: string) {
  const cached = tokenCache.get(email);
  if (cached) return cached;
  const response = await request('/auth/login', undefined, { method: 'POST', body: JSON.stringify({ email, password: 'FloodGuard2026!' }) });
  expect(response.status).toBe(200);
  const token = (await response.json() as { token: string }).token;
  tokenCache.set(email, token);
  return token;
}

beforeAll(async () => {
  tempDirectory = await mkdtemp(join(tmpdir(), 'floodguard-api-'));
  process.env.FLOODGUARD_STORE_PATH = join(tempDirectory, 'store.json');
  process.env.JWT_SECRET = randomBytes(48).toString('base64url');
  const [serverModule, storeModule] = await Promise.all([import('../server/src/index.js'), import('../server/src/store.js')]);
  app = serverModule.app;
  apiStore = storeModule;
  await apiStore.loadStore();
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not resolve integration test server address.');
  origin = `http://127.0.0.1:${address.port}`;
});

beforeEach(async () => { await apiStore.resetStore(); });
afterAll(async () => {
  if (server?.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (tempDirectory) await rm(tempDirectory, { recursive: true, force: true });
  delete process.env.FLOODGUARD_STORE_PATH;
  delete process.env.JWT_SECRET;
});

describe('FloodGuard API and role security', () => {
  it('requires a valid token and limits bootstrap user details by role', async () => {
    expect((await request('/bootstrap')).status).toBe(401);
    expect((await request('/bootstrap', 'not-a-jwt')).status).toBe(401);
    const citizen = await signIn('citizen@floodguard.demo');
    const response = await request('/bootstrap', citizen);
    expect(response.status).toBe(200);
    const body = await response.json() as { users: unknown[]; passwords?: unknown; activities: unknown[] };
    expect(body.users).toHaveLength(1);
    expect(body).not.toHaveProperty('passwords');
    expect(body.activities).toHaveLength(0);
    expect((await request('/reports/h-100/status', citizen, { method: 'PATCH', body: JSON.stringify({ status: 'Verified' }) })).status).toBe(403);
    const registration = await request('/auth/register', undefined, { method: 'POST', body: JSON.stringify({ name: 'Attempted Admin', email: 'admin-upgrade@example.test', password: 'long-enough-password', acceptedTerms: true, role: 'super_admin' }) });
    expect(registration.status).toBe(403);
  });

  it('supports an idempotent report, verified road avoidance, and administrative reopening', async () => {
    const citizen = await signIn('citizen@floodguard.demo');
    const admin = await signIn('admin@floodguard.demo');
    const clientId = randomUUID();
    const payload = { type: 'Road flooding', description: 'Water across the crossing.', severity: 'High', affectedPeople: 6, edgeId: 'r-v-0-0', clientId };
    const created = await request('/reports', citizen, { method: 'POST', body: JSON.stringify(payload) });
    expect(created.status).toBe(201);
    const report = await created.json() as { id: string; edgeId: string };
    const duplicate = await request('/reports', citizen, { method: 'POST', body: JSON.stringify(payload) });
    expect(duplicate.status).toBe(200);
    expect((await duplicate.json() as { id: string }).id).toBe(report.id);
    const reviewed = await request(`/reports/${report.id}/status`, admin, { method: 'PATCH', body: JSON.stringify({ status: 'Verified', note: 'Checked by response staff.' }) });
    expect(reviewed.status).toBe(200);
    expect((await reviewed.json() as { verificationNote: string }).verificationNote).toBe('Checked by response staff.');
    const routed = await request('/routes/n00/n23', citizen);
    expect(routed.status).toBe(200);
    expect((await routed.json() as { route: { roadIds: string[] } }).route.roadIds).not.toContain('r-v-0-0');
    const reopened = await request('/roads/r-v-0-0', admin, { method: 'PATCH', body: JSON.stringify({ blocked: false }) });
    expect(reopened.status).toBe(200);
    const after = await request('/bootstrap', admin);
    const afterData = await after.json() as { roads: Array<{ id: string; blocked: boolean }>; hazards: Array<{ id: string; status: string }> };
    expect(afterData.roads.find((road) => road.id === 'r-v-0-0')?.blocked).toBe(false);
    expect(afterData.hazards.find((hazard) => hazard.id === report.id)?.status).toBe('Resolved');
  });

  it('validates and serves image uploads only to the report author or an administrator', async () => {
    const citizen = await signIn('citizen@floodguard.demo');
    const volunteer = await signIn('volunteer@floodguard.demo');
    const admin = await signIn('admin@floodguard.demo');
    const imageData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const payload = { type: 'Road flooding', description: 'Water across road edge.', severity: 'Medium', affectedPeople: 2, edgeId: 'r-h-0-0', imageName: '../unsafe.png', imageData };
    const response = await request('/reports', citizen, { method: 'POST', body: JSON.stringify(payload) });
    expect(response.status).toBe(201);
    const report = await response.json() as { id: string; imageId?: string; imageName?: string };
    expect(report.imageId).toBeTruthy();
    expect(report.imageName).toBe('unsafe.png');
    expect((await request(`/reports/${report.id}/image`, citizen)).status).toBe(200);
    expect((await request(`/reports/${report.id}/image`, admin)).status).toBe(200);
    expect((await request(`/reports/${report.id}/image`, volunteer)).status).toBe(404);
    const malformed = await request('/reports', citizen, { method: 'POST', body: JSON.stringify({ ...payload, clientId: randomUUID(), edgeId: 'r-h-0-1', imageData: 'data:image/png;base64,SGVsbG8=' }) });
    expect(malformed.status).toBe(400);
  });

  it('assigns SOS to one volunteer, enforces ownership, progresses tasks and frees availability', async () => {
    const citizen = await signIn('citizen@floodguard.demo');
    const admin = await signIn('admin@floodguard.demo');
    const response = await request('/sos', citizen, { method: 'POST', body: JSON.stringify({ locationNode: 'n22', people: 2, type: 'Medical', medical: 'First aid', description: 'Need assistance at the junction.' }) });
    expect(response.status).toBe(201);
    const sos = await response.json() as { id: string };
    const assigned = await request(`/sos/${sos.id}/assign`, admin, { method: 'POST', body: JSON.stringify({ volunteerId: 'u-vol-4' }) });
    expect(assigned.status).toBe(201);
    const task = (await assigned.json() as { task: { id: string } }).task;
    expect((await request(`/sos/${sos.id}/assign`, admin, { method: 'POST', body: JSON.stringify({ volunteerId: 'u-vol-3' }) })).status).toBe(409);
    const volunteer = await signIn('responder4@floodguard.demo');
    expect((await request(`/tasks/task-1`, volunteer, { method: 'PATCH', body: JSON.stringify({ status: 'Accepted' }) })).status).toBe(403);
    for (const status of ['Accepted', 'In Progress', 'Completed']) {
      const updated = await request(`/tasks/${task.id}`, volunteer, { method: 'PATCH', body: JSON.stringify({ status }) });
      expect(updated.status).toBe(200);
    }
    const adminData = await (await request('/bootstrap', admin)).json() as { sos: Array<{ id: string; status: string }>; users: Array<{ id: string; availability?: string }> };
    expect(adminData.sos.find((item) => item.id === sos.id)?.status).toBe('Resolved');
    expect(adminData.users.find((item) => item.id === 'u-vol-4')?.availability).toBe('Available');
  });

  it('restricts shelter updates, validates capacity and persists the change', async () => {
    const shelterAdmin = await signIn('shelter@floodguard.demo');
    const updated = await request('/shelters/s-harbor', shelterAdmin, { method: 'PATCH', body: JSON.stringify({ occupied: 90, food: 50 }) });
    expect(updated.status).toBe(200);
    expect((await request('/shelters/s-north', shelterAdmin, { method: 'PATCH', body: JSON.stringify({ occupied: 50 }) })).status).toBe(403);
    expect((await request('/shelters/s-harbor', shelterAdmin, { method: 'PATCH', body: JSON.stringify({ occupied: 121 }) })).status).toBe(400);
    await apiStore.loadStore();
    const admin = await signIn('admin@floodguard.demo');
    const data = await (await request('/bootstrap', admin)).json() as { shelters: Array<{ id: string; occupied: number; food: number }> };
    expect(data.shelters.find((item) => item.id === 's-harbor')).toMatchObject({ occupied: 90, food: 50 });
  });
});
