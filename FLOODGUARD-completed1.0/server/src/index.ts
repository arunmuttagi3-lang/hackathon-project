import 'dotenv/config';
import express, { type ErrorRequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { basename, extname, join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import { auth, cleanUser, roles, signToken } from './auth.js';
import { getStore, persist, resetStore, uploadsDirectory } from './store.js';
import { dijkstra } from '../../src/utils/routing.js';
import type { Activity, Hazard, Role, Shelter, Task, User } from '../../src/types.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', false);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '2mb', strict: true }));

const api = express.Router();
app.use('/api', api);

function rateLimit(max: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  let lastSweep = 0;
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    if (now - lastSweep > windowMs) {
      for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
      lastSweep = now;
    }
    const key = req.socket.remoteAddress || 'unknown';
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) buckets.set(key, { count: 1, resetAt: now + windowMs });
    else if (bucket.count >= max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      res.status(429).json({ error: 'Too many requests. Wait before trying again.' });
      return;
    } else bucket.count += 1;
    next();
  };
}

function addActivity(actor: User, action: string, entityType: string, entityId: string) {
  const activity: Activity = { id: randomUUID(), actorId: actor.id, actorName: actor.name, action, entityType, entityId, createdAt: new Date().toISOString() };
  const activities = getStore().activities;
  activities.unshift(activity);
  if (activities.length > 1000) activities.length = 1000;
}

function safeImageName(value: unknown) {
  if (typeof value !== 'string' || value.length > 180) return undefined;
  const leaf = basename(value).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return leaf ? leaf.slice(0, 120) : undefined;
}

function decodeImage(value: unknown): { bytes: Buffer; mime: 'image/jpeg' | 'image/png' | 'image/webp' } | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 1_400_000) throw new Error('Image must be a JPEG, PNG, or WebP file no larger than 1 MB.');
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw new Error('Image must be a JPEG, PNG, or WebP file no larger than 1 MB.');
  const mime = match[1] as 'image/jpeg' | 'image/png' | 'image/webp';
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > 1_048_576 || bytes.toString('base64') !== match[2]) throw new Error('Image must be a JPEG, PNG, or WebP file no larger than 1 MB.');
  const valid = mime === 'image/png'
    ? bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : mime === 'image/jpeg'
      ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      : bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!valid) throw new Error('The uploaded image content does not match its file type.');
  return { bytes, mime };
}

api.get('/health', (_req, res) => res.json({ ok: true, mode: 'local-demo' }));
api.post('/auth/login', rateLimit(10, 15 * 60 * 1000), async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (email.length > 320 || !password || Buffer.byteLength(password, 'utf8') > 72) {
    res.status(400).json({ error: 'Enter a valid email and password.' });
    return;
  }
  const store = getStore();
  const user = store.users.find((entry) => entry.email.toLowerCase() === email);
  if (!user || !await bcrypt.compare(password, store.passwords[user.id] || '')) {
    res.status(401).json({ error: 'Email or password is incorrect.' });
    return;
  }
  res.json({ token: signToken(user), user: cleanUser(user) });
});

api.post('/auth/register', rateLimit(8, 60 * 60 * 1000), async (req, res) => {
  const { name, email, phone, password, role, acceptedTerms } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100 ||
      typeof email !== 'string' || email.length > 320 || !/^\S+@\S+\.\S+$/.test(email.trim()) ||
      typeof password !== 'string' || password.length < 10 || Buffer.byteLength(password, 'utf8') > 72 ||
      (phone !== undefined && (typeof phone !== 'string' || phone.length > 30)) || acceptedTerms !== true) {
    res.status(400).json({ error: 'Enter a name, valid email, password of 10–72 bytes, and accept the demo terms.' });
    return;
  }
  if (role !== undefined && role !== 'citizen' && role !== 'volunteer') {
    res.status(403).json({ error: 'Public registration is limited to citizen and volunteer roles.' });
    return;
  }
  const store = getStore();
  const normalizedEmail = email.trim().toLowerCase();
  if (store.users.some((entry) => entry.email.toLowerCase() === normalizedEmail)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const user: User = {
    id: randomUUID(), name: name.trim(), email: normalizedEmail, phone: typeof phone === 'string' ? phone.trim() : '',
    role: (role || 'citizen') as Role, availability: role === 'volunteer' ? 'Available' : undefined, skills: [],
  };
  store.users.push(user);
  store.passwords[user.id] = await bcrypt.hash(password, 12);
  addActivity(user, 'created a demo account', 'user', user.id);
  await persist();
  res.status(201).json({ token: signToken(user), user: cleanUser(user) });
});

api.post('/auth/forgot-password', (req, res) => {
  if (typeof req.body?.email !== 'string' || !/^\S+@\S+\.\S+$/.test(req.body.email.trim())) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  res.status(501).json({ error: 'Password recovery is unavailable in local demo mode. Configure a trusted email provider first.' });
});
api.get('/auth/me', auth, (req, res) => res.json({ user: cleanUser(req.user!) }));

api.get('/bootstrap', auth, (req, res) => {
  const store = getStore();
  const user = req.user!;
  const { passwords: _passwords, ...safeStore } = store;
  const visibleUsers = user.role === 'super_admin' ? store.users.map(cleanUser) : [cleanUser(user)];
  const visibleSOS = user.role === 'super_admin'
    ? store.sos
    : user.role === 'citizen'
      ? store.sos.filter((item) => item.citizenId === user.id)
      : user.role === 'volunteer'
        ? store.sos.filter((item) => item.volunteerId === user.id)
        : store.sos.filter((item) => item.status !== 'Resolved').map((item) => ({ ...item, name: 'Community member', medical: '', description: '' }));
  res.json({
    ...safeStore,
    users: visibleUsers,
    activities: user.role === 'super_admin' ? store.activities.slice(0, 100) : [],
    hazards: user.role === 'citizen' ? store.hazards.filter((item) => item.reporterId === user.id || item.status !== 'Rejected') : store.hazards,
    sos: visibleSOS,
    tasks: user.role === 'super_admin' ? store.tasks : user.role === 'volunteer' ? store.tasks.filter((task) => task.volunteerId === user.id) : [],
    roads: store.roads.map((road) => ({ ...road, blocked: road.blocked || store.hazards.some((hazard) => hazard.status === 'Verified' && hazard.severity === 'High' && hazard.edgeId === road.id) })),
  });
});

api.get('/routes/:from/:to', auth, (req, res) => {
  const store = getStore();
  const route = dijkstra(store.nodes, store.roads, req.params.from, req.params.to, store.hazards);
  if (!route) {
    res.status(404).json({ error: 'No available route connects these locations.' });
    return;
  }
  const alternatives = route.roadIds
    .map((roadId) => dijkstra(store.nodes, store.roads, req.params.from, req.params.to, [...store.hazards, { id: 'alternative-block', edgeId: roadId, severity: 'High', status: 'Verified' } as Hazard]))
    .filter((candidate) => candidate && candidate.roadIds.join(',') !== route.roadIds.join(','));
  res.json({ route, alternatives });
});

api.post('/reports', auth, roles('citizen'), async (req, res) => {
  const { type, description, severity, affectedPeople, edgeId, imageName, imageData, clientId } = req.body || {};
  const store = getStore();
  if (typeof clientId === 'string' && /^[0-9a-f-]{36}$/i.test(clientId)) {
    const duplicate = store.hazards.find((hazard) => hazard.reporterId === req.user!.id && hazard.clientId === clientId);
    if (duplicate) {
      res.status(200).json(duplicate);
      return;
    }
  }
  const allowedTypes = ['Road flooding', 'Blocked bridge', 'Downed power line', 'Flooded underpass', 'Evacuation needed'];
  if (typeof type !== 'string' || !allowedTypes.includes(type) || typeof description !== 'string' || description.trim().length < 8 || description.length > 1200 ||
      !['Low', 'Medium', 'High'].includes(severity) || !Number.isInteger(affectedPeople) || affectedPeople < 1 || affectedPeople > 1000 ||
      !store.roads.some((road) => road.id === edgeId) || (clientId !== undefined && (typeof clientId !== 'string' || !/^[0-9a-f-]{36}$/i.test(clientId)))) {
    res.status(400).json({ error: 'Enter a valid incident, 8–1200 character description, 1–1000 people, and a known road location.' });
    return;
  }
  let image: ReturnType<typeof decodeImage>;
  try { image = decodeImage(imageData); } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid image.' });
    return;
  }
  const imageId = image ? randomUUID() : undefined;
  const report: Hazard = {
    id: randomUUID(), type, description: description.trim(), severity, affectedPeople, edgeId,
    status: 'Pending', reporterId: req.user!.id, createdAt: new Date().toISOString(), clientId,
    imageName: image ? safeImageName(imageName) : undefined, imageId, imageMimeType: image?.mime,
  };
  if (image && imageId) {
    const extension = image.mime === 'image/jpeg' ? '.jpg' : image.mime === 'image/png' ? '.png' : '.webp';
    await mkdir(uploadsDirectory, { recursive: true, mode: 0o700 });
    await chmod(uploadsDirectory, 0o700).catch(() => undefined);
    await writeFile(join(uploadsDirectory, `${imageId}${extension}`), image.bytes, { flag: 'wx', mode: 0o600 });
  }
  store.hazards.unshift(report);
  addActivity(req.user!, 'submitted a flood report', 'report', report.id);
  try { await persist(); } catch (error) {
    store.hazards = store.hazards.filter((hazard) => hazard.id !== report.id);
    if (imageId) await unlink(join(uploadsDirectory, `${imageId}${image?.mime === 'image/jpeg' ? '.jpg' : image?.mime === 'image/png' ? '.png' : '.webp'}`)).catch(() => undefined);
    throw error;
  }
  res.status(201).json(report);
});

api.get('/reports/:id/image', auth, async (req, res) => {
  const hazard = getStore().hazards.find((entry) => entry.id === req.params.id);
  if (!hazard?.imageId || !hazard.imageMimeType || (req.user!.role !== 'super_admin' && hazard.reporterId !== req.user!.id)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  const extension = hazard.imageMimeType === 'image/jpeg' ? '.jpg' : hazard.imageMimeType === 'image/png' ? '.png' : '.webp';
  try {
    const bytes = await readFile(join(uploadsDirectory, `${hazard.imageId}${extension}`));
    res.setHeader('Content-Type', hazard.imageMimeType);
    res.setHeader('Content-Length', bytes.length);
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(hazard.imageName || `report${extension}`)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(bytes);
  } catch {
    res.status(404).json({ error: 'Image not found.' });
  }
});

api.patch('/reports/:id/status', auth, roles('super_admin'), async (req, res) => {
  const report = getStore().hazards.find((entry) => entry.id === req.params.id);
  const status = req.body?.status;
  const note = req.body?.note;
  if (!report) { res.status(404).json({ error: 'Report not found.' }); return; }
  if (report.status !== 'Pending' || !['Verified', 'Rejected'].includes(status) || (note !== undefined && (typeof note !== 'string' || note.length > 500))) {
    res.status(400).json({ error: 'Only pending reports can be reviewed; notes must be 500 characters or fewer.' });
    return;
  }
  report.status = status;
  report.verifiedBy = req.user!.id;
  report.verifiedAt = new Date().toISOString();
  report.verificationNote = typeof note === 'string' ? note.trim() : undefined;
  addActivity(req.user!, `${status.toLowerCase()} a flood report`, 'report', report.id);
  await persist();
  res.json(report);
});

api.post('/sos', auth, roles('citizen'), async (req, res) => {
  const { locationNode, people, type, medical = '', description = '' } = req.body || {};
  const store = getStore();
  if (!store.nodes.some((node) => node.id === locationNode) || !Number.isInteger(people) || people < 1 || people > 100 ||
      !['Evacuation', 'Medical', 'Rescue', 'Supplies', 'Other', 'Mobility assistance'].includes(type) ||
      typeof medical !== 'string' || medical.length > 500 || typeof description !== 'string' || description.length > 1000) {
    res.status(400).json({ error: 'Enter a valid location, emergency type, people count, and details under the allowed length.' });
    return;
  }
  const sos = { id: randomUUID(), citizenId: req.user!.id, name: req.user!.name, locationNode, people, type, medical: medical.trim(), description: description.trim(), status: 'New' as const, priority: people >= 4 ? 'High' as const : 'Medium' as const, createdAt: new Date().toISOString() };
  store.sos.unshift(sos);
  addActivity(req.user!, 'created a simulated SOS request', 'sos', sos.id);
  await persist();
  res.status(201).json(sos);
});

api.patch('/sos/:id/status', auth, roles('super_admin'), async (req, res) => {
  const store = getStore();
  const sos = store.sos.find((entry) => entry.id === req.params.id);
  const status = req.body?.status;
  if (!sos) { res.status(404).json({ error: 'SOS request not found.' }); return; }
  if (!['New', 'Assigned', 'In Progress', 'Resolved'].includes(status)) { res.status(400).json({ error: 'Invalid SOS status.' }); return; }
  if (status === 'Assigned' && !sos.volunteerId) { res.status(409).json({ error: 'Assign a volunteer before marking this request assigned.' }); return; }
  if (status === 'In Progress' && !sos.volunteerId) { res.status(409).json({ error: 'Assign a volunteer before starting this request.' }); return; }
  if (status === 'New' || status === 'Resolved') {
    for (const task of store.tasks.filter((entry) => entry.sosId === sos.id && !['Completed', 'Rejected'].includes(entry.status))) {
      task.status = status === 'Resolved' ? 'Completed' : 'Rejected';
      const volunteer = store.users.find((entry) => entry.id === task.volunteerId);
      if (volunteer) volunteer.availability = 'Available';
    }
    delete sos.volunteerId;
  }
  sos.status = status;
  addActivity(req.user!, `changed SOS status to ${status}`, 'sos', sos.id);
  await persist();
  res.json(sos);
});

api.post('/sos/:id/assign', auth, roles('super_admin'), async (req, res) => {
  const store = getStore();
  const incident = store.sos.find((entry) => entry.id === req.params.id);
  const volunteer = store.users.find((entry) => entry.id === req.body?.volunteerId && entry.role === 'volunteer');
  if (!incident || !volunteer) { res.status(404).json({ error: 'Choose an active SOS and a valid volunteer.' }); return; }
  if (incident.status !== 'New' || incident.volunteerId || volunteer.availability !== 'Available') {
    res.status(409).json({ error: 'This request is already assigned or the volunteer is not available.' });
    return;
  }
  const task: Task = { id: randomUUID(), sosId: incident.id, volunteerId: volunteer.id, status: 'Assigned', createdAt: new Date().toISOString() };
  store.tasks.unshift(task);
  incident.status = 'Assigned';
  incident.volunteerId = volunteer.id;
  volunteer.availability = 'Busy';
  addActivity(req.user!, 'assigned a volunteer to an SOS request', 'sos', incident.id);
  await persist();
  res.status(201).json({ task, sos: incident, volunteer: cleanUser(volunteer) });
});

api.patch('/tasks/:id', auth, roles('volunteer', 'super_admin'), async (req, res) => {
  const store = getStore();
  const task = store.tasks.find((entry) => entry.id === req.params.id);
  const status = req.body?.status;
  if (!task) { res.status(404).json({ error: 'Task not found.' }); return; }
  if (req.user!.role === 'volunteer' && task.volunteerId !== req.user!.id) { res.status(403).json({ error: 'You can only update your own assignments.' }); return; }
  const allowedNext: Record<Task['status'], string[]> = {
    Assigned: ['Assigned', 'Accepted', 'Rejected'], Accepted: ['Accepted', 'In Progress', 'Rejected'],
    'In Progress': ['In Progress', 'Completed', 'Rejected'], Completed: ['Completed'], Rejected: ['Rejected'],
  };
  if (typeof status !== 'string' || !allowedNext[task.status].includes(status)) { res.status(400).json({ error: 'Task status must move forward through Assigned, Accepted, In Progress, and Completed; a volunteer may reject an open task.' }); return; }
  task.status = status as Task['status'];
  const sos = store.sos.find((entry) => entry.id === task.sosId);
  if (sos) {
    sos.status = task.status === 'Completed' ? 'Resolved' : task.status === 'Rejected' ? 'New' : task.status === 'Accepted' ? 'Assigned' : task.status === 'In Progress' ? 'In Progress' : sos.status;
    if (task.status === 'Rejected') delete sos.volunteerId;
  }
  if (['Completed', 'Rejected'].includes(task.status)) {
    const volunteer = store.users.find((entry) => entry.id === task.volunteerId);
    if (volunteer) volunteer.availability = 'Available';
  }
  addActivity(req.user!, `updated response task to ${task.status}`, 'task', task.id);
  await persist();
  res.json(task);
});

api.patch('/shelters/:id', auth, async (req, res) => {
  const store = getStore();
  const shelter = store.shelters.find((entry) => entry.id === req.params.id);
  if (!shelter) { res.status(404).json({ error: 'Shelter not found.' }); return; }
  if (req.user!.role !== 'super_admin' && (req.user!.role !== 'shelter_admin' || req.user!.shelterId !== shelter.id)) {
    res.status(403).json({ error: 'You can only manage your assigned shelter.' }); return;
  }
  const { occupied, food, water, medical, status } = req.body || {};
  const resources = ['food', 'water', 'medical'] as const;
  if ((occupied !== undefined && (!Number.isInteger(occupied) || occupied < 0 || occupied > shelter.capacity)) ||
      resources.some((key) => req.body[key] !== undefined && (!Number.isInteger(req.body[key]) || req.body[key] < 0 || req.body[key] > 100)) ||
      (status !== undefined && !['Open', 'Full', 'Temporarily Closed'].includes(status)) ||
      (status === 'Open' && (occupied ?? shelter.occupied) >= shelter.capacity)) {
    res.status(400).json({ error: 'Occupancy must stay within capacity, stock levels must be 0–100, and full shelters cannot be marked open.' });
    return;
  }
  const nextStatus = status ?? (occupied !== undefined ? (occupied === shelter.capacity ? 'Full' : shelter.status === 'Full' ? 'Open' : shelter.status) : shelter.status);
  Object.assign(shelter, { occupied: occupied ?? shelter.occupied, food: food ?? shelter.food, water: water ?? shelter.water, medical: medical ?? shelter.medical, status: nextStatus });
  addActivity(req.user!, 'updated shelter resources', 'shelter', shelter.id);
  await persist();
  res.json(shelter);
});

api.post('/shelters', auth, roles('super_admin'), async (req, res) => {
  const { name, address, nodeId, contact = '', capacity, occupied = 0, food = 100, water = 100, medical = 100 } = req.body || {};
  const store = getStore();
  const node = store.nodes.find((entry) => entry.id === nodeId);
  if (typeof name !== 'string' || name.trim().length < 3 || name.trim().length > 120 || typeof address !== 'string' || !address.trim() || address.length > 240 ||
      typeof contact !== 'string' || contact.length > 60 || !node || !Number.isInteger(capacity) || capacity < 1 || capacity > 10000 ||
      !Number.isInteger(occupied) || occupied < 0 || occupied > capacity || ![food, water, medical].every((value) => Number.isInteger(value) && value >= 0 && value <= 100)) {
    res.status(400).json({ error: 'Enter a name, address, map junction, valid capacity and 0–100 supply levels.' });
    return;
  }
  const shelter: Shelter = { id: randomUUID(), name: name.trim(), address: address.trim(), nodeId, lat: node.lat, lng: node.lng, contact: contact.trim(), capacity, occupied, food, water, medical, status: occupied === capacity ? 'Full' : 'Open', adminId: req.user!.id };
  store.shelters.push(shelter);
  addActivity(req.user!, 'added a shelter', 'shelter', shelter.id);
  await persist();
  res.status(201).json(shelter);
});

api.patch('/roads/:id', auth, roles('super_admin'), async (req, res) => {
  const store = getStore();
  const road = store.roads.find((entry) => entry.id === req.params.id);
  if (!road) { res.status(404).json({ error: 'Road not found.' }); return; }
  if (typeof req.body?.blocked !== 'boolean') { res.status(400).json({ error: 'blocked must be true or false.' }); return; }
  road.blocked = req.body.blocked;
  if (!road.blocked) {
    for (const hazard of store.hazards) if (hazard.edgeId === road.id && hazard.status === 'Verified' && hazard.severity === 'High') {
      hazard.status = 'Resolved';
      hazard.resolvedAt = new Date().toISOString();
      hazard.verificationNote = [hazard.verificationNote, 'Road reopened by super administrator.'].filter(Boolean).join(' ');
    }
  }
  addActivity(req.user!, road.blocked ? 'blocked a road' : 'reopened a road', 'road', road.id);
  await persist();
  res.json({ ...road, blocked: road.blocked });
});

api.patch('/users/:id/role', auth, roles('super_admin'), async (req, res) => {
  const user = getStore().users.find((entry) => entry.id === req.params.id);
  const role = req.body?.role;
  if (!user) { res.status(404).json({ error: 'User not found.' }); return; }
  if (!['citizen', 'volunteer', 'shelter_admin', 'super_admin'].includes(role)) { res.status(400).json({ error: 'Invalid role.' }); return; }
  if (user.id === req.user!.id && role !== 'super_admin') { res.status(400).json({ error: 'You cannot remove your own administrator access.' }); return; }
  if (user.role === 'volunteer' && role !== 'volunteer' && getStore().tasks.some((task) => task.volunteerId === user.id && !['Completed', 'Rejected'].includes(task.status))) {
    res.status(409).json({ error: 'Complete or reassign this volunteer’s open tasks before changing their role.' }); return;
  }
  user.role = role as Role;
  addActivity(req.user!, `changed a user role to ${user.role}`, 'user', user.id);
  await persist();
  res.json(cleanUser(user));
});

api.post('/alerts', auth, roles('super_admin'), async (req, res) => {
  const { title, body, level } = req.body || {};
  if (typeof title !== 'string' || title.trim().length < 3 || title.length > 120 || typeof body !== 'string' || body.trim().length < 8 || body.length > 1000 || !['info', 'warning', 'danger'].includes(level)) {
    res.status(400).json({ error: 'Enter a title, message under 1000 characters, and a valid severity.' }); return;
  }
  const alert = { id: randomUUID(), title: title.trim(), body: body.trim(), level, active: true, createdAt: new Date().toISOString() };
  getStore().alerts.unshift(alert);
  addActivity(req.user!, 'published an emergency alert', 'alert', alert.id);
  await persist();
  res.status(201).json(alert);
});
api.delete('/alerts/:id', auth, roles('super_admin'), async (req, res) => {
  const store = getStore();
  const alert = store.alerts.find((entry) => entry.id === req.params.id);
  if (!alert) { res.status(404).json({ error: 'Alert not found.' }); return; }
  alert.active = false;
  addActivity(req.user!, 'archived an emergency alert', 'alert', alert.id);
  await persist();
  res.json(alert);
});
api.post('/demo/reset', auth, roles('super_admin'), async (req, res) => {
  await resetStore();
  addActivity(req.user!, 'reset the demo scenario', 'system', 'demo');
  await persist();
  res.json({ ok: true });
});

const dist = resolve('dist');
if (existsSync(dist)) {
  app.use(express.static(dist, { fallthrough: true, index: 'index.html' }));
  app.get(/.*/, (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(join(dist, 'index.html'));
  });
}

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) return;
  if (error instanceof SyntaxError && 'body' in error) {
    res.status(400).json({ error: 'Request body must contain valid JSON.' });
    return;
  }
  const parseError = error as { type?: string; status?: number };
  if (parseError?.type === 'entity.too.large' || parseError?.status === 413) {
    res.status(413).json({ error: 'Request body is too large.' });
    return;
  }
  console.error('FloodGuard request failed:', error instanceof Error ? error.message : 'unknown error');
  res.status(500).json({ error: 'Unexpected server error. Try again.' });
};
app.use(errorHandler);

export { app };
