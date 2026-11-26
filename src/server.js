// Renewfy Calling CRM — HTTP server
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const compression = require('compression');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const { db, init, setting, saveSetting, phoneKey, DATA_DIR, TABLES, isPg } = require('./db');
const L = require('./logic');
const kommuno = require('./kommuno');
const getgabs = require('./getgabs');
const features = require('./features');
const dashboards = require('./dashboards');

let SECRET = process.env.JWT_SECRET || null;

const app = express();
app.set('trust proxy', true);
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- auth ----------
const auth = wrap(async (req, res, next) => {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : req.query.token;
  let p;
  try { p = jwt.verify(token, SECRET); } catch { return res.status(401).json({ error: 'Please log in' }); }
  const u = await db.get('SELECT id, name, username, role, phone, active, must_change_password, presence, last_seen_at FROM users WHERE id = ?', [p.id]);
  if (!u || !u.active) return res.status(401).json({ error: 'Session expired, please log in again' });
  req.user = u;
  // attendance: first activity after being offline counts as a login; keep "last seen" fresh
  if (!/^\/attendance\/(logout)/.test(req.path)) {
    if (u.presence === 'offline') await features.attEvent(u.id, 'login', { req });
    else if (!u.last_seen_at || Date.now() - new Date(u.last_seen_at).getTime() > 60000) await db.run('UPDATE users SET last_seen_at = ? WHERE id = ?', [new Date().toISOString(), u.id]);
  }
  next();
});
const isMgr = (u) => u.role === 'admin' || u.role === 'manager';
function mgr(req, res, next) { if (!isMgr(req.user)) return res.status(403).json({ error: 'Only managers/admins can do this' }); next(); }
function admin(req, res, next) { if (req.user.role !== 'admin') return res.status(403).json({ error: 'Only admins can do this' }); next(); }

const canSee = (user, lead) => lead && (isMgr(user) || lead.assigned_to === user.id);
async function loadLead(req) {
  const lead = await L.getLead(Number(req.params.id));
  if (!canSee(req.user, lead)) throw L.httpError(404, 'Lead not found');
  return lead;
}

// company-timezone day boundaries -> UTC ISO
function dayRange(offsetDays = 0) {
  const l = L.toLocal(new Date());
  l.setUTCHours(0, 0, 0, 0); l.setUTCDate(l.getUTCDate() + offsetDays);
  const start = L.fromLocal(l);
  return [start.toISOString(), new Date(start.getTime() + 86400000).toISOString()];
}
function parseDateParam(s, endOfDay) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return L.fromLocal(new Date(Date.UTC(y, m - 1, d + (endOfDay ? 1 : 0)))).toISOString();
}
const inList = (keys) => keys.map((k) => `'${String(k).replace(/'/g, "''")}'`).join(',') || "''";

app.post('/api/login', wrap(async (req, res) => {
  const { username, password } = req.body || {};
  const u = await db.get('SELECT * FROM users WHERE LOWER(username) = LOWER(?)', [String(username || '').trim()]);
  if (!u || !u.active || !bcrypt.compareSync(String(password || ''), u.password_hash)) {
    return res.status(401).json({ error: 'Wrong username or password' });
  }
  const token = jwt.sign({ id: u.id }, SECRET, { expiresIn: '30d' });
  await features.attEvent(u.id, 'login', { req });
  res.json({ token, user: { id: u.id, name: u.name, username: u.username, role: u.role, phone: u.phone, must_change_password: !!u.must_change_password } });
}));

app.get('/api/health', wrap(async (req, res) => {
  await db.get('SELECT 1 AS ok');
  res.json({ ok: true, database: db.kind });
}));
app.use('/api', (req, res, next) => (req.path === '/login' || req.path === '/health') ? next() : auth(req, res, next));


app.get('/api/me', (req, res) => res.json(req.user));
app.post('/api/me/password', wrap(async (req, res) => {
  const { current, password } = req.body || {};
  const u = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!bcrypt.compareSync(String(current || ''), u.password_hash)) return res.status(400).json({ error: 'Current password is wrong' });
  if (!password || password.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters' });
  await db.run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', [bcrypt.hashSync(password, 10), u.id]);
  res.json({ ok: true });
}));
app.put('/api/me/phone', wrap(async (req, res) => {
  await db.run('UPDATE users SET phone = ? WHERE id = ?', [String(req.body.phone || '').trim() || null, req.user.id]);
  res.json({ ok: true });
}));

app.get('/api/meta', wrap(async (req, res) => {
  const k = setting('kommuno');
  res.json({
    company: setting('company'), statuses: setting('statuses'), rules: setting('rules'),
    sources: setting('sources'), products: setting('products'), productCategories: setting('productCategories'),
    breakReasons: setting('breakReasons'), paymentModes: setting('paymentModes'), targets: setting('targets'),
    users: await db.all('SELECT id, name, role, active FROM users ORDER BY name'),
    kommunoEnabled: !!(k.enabled && k.url), me: req.user, database: db.kind,
  });
}));

// ---------- leads ----------
function leadFilters(req) {
  const q = req.query, where = [], params = {};
  if (!isMgr(req.user)) { where.push('l.assigned_to = @me'); params.me = req.user.id; }
  else if (q.assigned === 'none') where.push('l.assigned_to IS NULL');
  else if (q.assigned) { where.push('l.assigned_to = @assigned'); params.assigned = Number(q.assigned); }
  if (q.status) {
    const list = String(q.status).split(',');
    where.push(`l.status IN (${list.map((_, i) => '@st' + i).join(',')})`);
    list.forEach((s, i) => (params['st' + i] = s));
  }
  if (q.group) {
    const keys = setting('statuses').filter((s) => s.group === q.group).map((s) => s.key);
    where.push(`l.status IN (${inList(keys)})`);
  }
  if (q.source) { where.push('l.source = @source'); params.source = q.source; }
  if (q.product) { where.push('l.product = @product'); params.product = q.product; }
  if (q.priority) { where.push('l.priority = @priority'); params.priority = q.priority; }
  if (q.premium === '1') where.push('l.premium = 1');
  if (q.premium === '0') where.push('l.premium = 0');
  for (const f of ['city', 'state', 'campaign', 'company']) {
    if (q[f]) { where.push(`LOWER(COALESCE(l.${f}, '')) = @f_${f}`); params['f_' + f] = String(q[f]).toLowerCase() === 'unknown' ? '' : String(q[f]).toLowerCase(); }
  }
  if (q.not_contacted) {
    where.push("COALESCE(l.last_contacted_at, l.created_at) < @ncd");
    params.ncd = new Date(Date.now() - Number(q.not_contacted) * 86400000).toISOString();
  }
  if (q.no_activity) { where.push('l.updated_at < @nad'); params.nad = new Date(Date.now() - Number(q.no_activity) * 86400000).toISOString(); }
  if (q.contacted_from) { where.push('l.last_contacted_at >= @cf'); params.cf = parseDateParam(q.contacted_from); }
  if (q.contacted_to) { where.push('l.last_contacted_at < @ct'); params.ct = parseDateParam(q.contacted_to, true); }
  if (q.q) {
    // comma-separated terms: every term must match
    String(q.q).split(',').map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 5).forEach((term, i) => {
      const digits = term.replace(/\D/g, '');
      where.push(`(LOWER(l.name) LIKE @q${i} OR LOWER(COALESCE(l.city, '')) LIKE @q${i} OR LOWER(COALESCE(l.state, '')) LIKE @q${i} OR LOWER(COALESCE(l.email, '')) LIKE @q${i}
        OR LOWER(COALESCE(l.company, '')) LIKE @q${i} OR LOWER(COALESCE(l.source, '')) LIKE @q${i} OR LOWER(COALESCE(l.product, '')) LIKE @q${i} OR LOWER(COALESCE(l.campaign, '')) LIKE @q${i}
        OR LOWER(COALESCE(l.notes, '')) LIKE @q${i} OR LOWER(l.status) LIKE @q${i} OR LOWER(COALESCE(u.name, '')) LIKE @q${i}${digits.length >= 3 ? ` OR l.phone_key LIKE @qd${i} OR l.alt_phone LIKE @qd${i}` : ''})`);
      params['q' + i] = `%${term}%`; if (digits.length >= 3) params['qd' + i] = `%${digits}%`;
      const st = setting('statuses').filter((x) => x.label.toLowerCase().includes(term)).map((x) => x.key);
      if (st.length) where[where.length - 1] = where[where.length - 1].replace(/\)$/, ` OR l.status IN (${inList(st)}))`);
    });
  }
  if (q.followup) {
    const [ts, te] = dayRange(0); const now = new Date().toISOString();
    if (q.followup === 'overdue') { where.push('l.next_followup_at < @now'); params.now = now; }
    if (q.followup === 'today') { where.push('l.next_followup_at >= @ts AND l.next_followup_at < @te'); Object.assign(params, { ts, te }); }
    if (q.followup === 'upcoming') { where.push('l.next_followup_at >= @te'); params.te = te; }
    if (q.followup === 'none') where.push('l.next_followup_at IS NULL');
  }
  if (q.from) { where.push('l.created_at >= @from'); params.from = parseDateParam(q.from); }
  if (q.to) { where.push('l.created_at < @to'); params.to = parseDateParam(q.to, true); }
  return { where: where.length ? 'WHERE ' + where.join(' AND ') : '', params };
}

const SORTS = {
  recent: 'l.updated_at DESC', created: 'l.created_at DESC', followup: "COALESCE(l.next_followup_at, '9999') ASC, l.id DESC",
  name: 'LOWER(l.name) ASC', attempts: 'l.attempts DESC',
};

app.get('/api/leads', wrap(async (req, res) => {
  const { where, params } = leadFilters(req);
  const limit = Math.min(Number(req.query.limit) || 50, 500);
  const page = Math.max(Number(req.query.page) || 1, 1);
  const total = (await db.get(`SELECT COUNT(*) AS c FROM leads l LEFT JOIN users u ON u.id = l.assigned_to ${where}`, params)).c;
  const rows = await db.all(`SELECT l.*, u.name AS assigned_name FROM leads l LEFT JOIN users u ON u.id = l.assigned_to ${where}
    ORDER BY ${SORTS[req.query.sort] || SORTS.recent} LIMIT ${limit} OFFSET ${(page - 1) * limit}`, params);
  res.json({ total, page, limit, rows });
}));

app.get('/api/leads/export.csv', wrap(async (req, res) => {
  const { where, params } = leadFilters(req);
  const rows = await db.all(`SELECT l.*, u.name AS assigned_name FROM leads l LEFT JOIN users u ON u.id = l.assigned_to ${where} ORDER BY l.id DESC`, params);
  const st = Object.fromEntries(setting('statuses').map((s) => [s.key, s.label]));
  const cols = ['id', 'name', 'phone', 'alt_phone', 'email', 'city', 'source', 'product', 'budget', 'status', 'priority', 'assigned_name', 'next_followup_at', 'followup_note', 'attempts', 'total_calls', 'last_contacted_at', 'notes', 'created_at'];
  const esc = (v) => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const csv = [cols.join(',')].concat(rows.map((r) => cols.map((c) => esc(c === 'status' ? st[r.status] || r.status : r[c])).join(','))).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="leads.csv"');
  res.send('﻿' + csv);
}));

app.post('/api/leads', wrap(async (req, res) => {
  const data = { ...req.body };
  if (!isMgr(req.user)) data.assigned_to = req.user.id;
  const r = await L.createLead(data, req.user.id);
  if (r.duplicate) return res.status(409).json({ error: `This number already exists (${r.lead.name || 'lead #' + r.lead.id})`, lead_id: r.lead.id });
  if (data.status && data.status !== 'new') await L.applyStatus(r.lead.id, data.status, { followupAt: data.next_followup_at, userId: req.user.id });
  if (r.lead.premium) getgabs.push(r.lead.id, req.user.id).catch(() => {});
  res.json(await L.getLead(r.lead.id));
}));

app.post('/api/leads/import', mgr, wrap(async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  let created = 0, duplicates = 0; const errors = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      const r = await db.tx((t) => L.make(t).createLead({ ...row, source: row.source || req.body.source, assigned_to: row.assigned_to || req.body.assigned_to || null }, req.user.id, { note: 'Imported from file' }));
      r.duplicate ? duplicates++ : created++;
    } catch (e) { errors.push(`Row ${(req.body.offset || 0) + i + 2}: ${e.message}`); }
  }
  res.json({ created, duplicates, errors: errors.slice(0, 50) });
}));

app.post('/api/leads/bulk', mgr, wrap(async (req, res) => {
  const ids = (req.body.ids || []).map(Number).filter(Boolean);
  const { action, value } = req.body;
  if (action === 'delete' && req.user.role !== 'admin') throw L.httpError(403, 'Only admins can delete leads');
  let skipped = 0;
  await db.tx(async (t) => {
    const T = L.make(t);
    for (const id of ids) {
      const lead = await T.getLead(id); if (!lead) continue;
      if (action === 'assign') {
        if (lead.assigned_to && req.user.role !== 'admin') { skipped++; continue; }
        await T.assignLead(lead, value || null, req.user);
      } else if (action === 'premium') {
        await T.setPremium(lead, !!value, req.user.id);
      } else if (action === 'status') {
        await T.applyStatus(id, value, { userId: req.user.id, note: 'Bulk update', followupAt: req.body.followup_at });
      } else if (action === 'delete') {
        await t.run('DELETE FROM leads WHERE id = ?', [id]);
      }
    }
  });
  res.json({ ok: true, count: ids.length - skipped, skipped, message: skipped ? `${skipped} lead(s) already have an executive — only admin can change them` : undefined });
}));

app.get('/api/leads/:id', wrap(async (req, res) => {
  const lead = await loadLead(req);
  const [activities, calls, followups, sales, shares] = await Promise.all([
    db.all('SELECT a.*, u.name AS user_name FROM activities a LEFT JOIN users u ON u.id = a.user_id WHERE a.lead_id = ? ORDER BY a.id DESC LIMIT 200', [lead.id]),
    db.all('SELECT c.*, u.name AS user_name FROM calls c LEFT JOIN users u ON u.id = c.user_id WHERE c.lead_id = ? ORDER BY c.id DESC LIMIT 100', [lead.id]),
    db.all('SELECT f.*, u.name AS user_name FROM followups f LEFT JOIN users u ON u.id = f.user_id WHERE f.lead_id = ? ORDER BY f.due_at DESC LIMIT 50', [lead.id]),
    db.all('SELECT s.*, u.name AS user_name FROM sales s LEFT JOIN users u ON u.id = s.user_id WHERE s.lead_id = ? ORDER BY s.sold_at DESC', [lead.id]),
    db.all('SELECT sh.id, sh.token, sh.product_ids, sh.views, sh.last_viewed_at, sh.created_at, u.name AS user_name FROM shares sh LEFT JOIN users u ON u.id = sh.user_id WHERE sh.lead_id = ? ORDER BY sh.id DESC LIMIT 30', [lead.id]),
  ]);
  const owner = lead.assigned_to ? await db.get('SELECT name, phone, presence FROM users WHERE id = ?', [lead.assigned_to]) : null;
  res.json({ lead, owner, activities, calls, followups, sales, shares, can_reassign: req.user.role === 'admin' || (isMgr(req.user) && !lead.assigned_to) });
}));

app.put('/api/leads/:id', wrap(async (req, res) => {
  const lead = await loadLead(req);
  const changes = [];
  const set = {};
  for (const f of L.LEAD_FIELDS) {
    if (req.body[f] !== undefined && (req.body[f] || null) !== (lead[f] || null)) { set[f] = req.body[f] || null; changes.push(f); }
  }
  if (set.phone !== undefined) {
    if (phoneKey(set.phone).length < 6) throw L.httpError(400, 'Invalid phone number');
    const dup = await L.findByPhone(set.phone);
    if (dup && dup.id !== lead.id) throw L.httpError(409, `This number already belongs to lead #${dup.id} (${dup.name || 'no name'})`);
    set.phone_key = phoneKey(set.phone);
  }
  if (set.name === null) set.name = '';
  if (set.priority === null) set.priority = 'normal';
  if (req.body.assigned_to !== undefined && Number(req.body.assigned_to || 0) !== (lead.assigned_to || 0)) {
    await L.assignLead(lead, req.body.assigned_to, req.user); // throws unless allowed (owner lock)
  }
  if (Object.keys(set).length) {
    set.updated_at = L.nowIso();
    await db.run(`UPDATE leads SET ${Object.keys(set).map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`, { ...set, id: lead.id });
    if (changes.length) await L.logActivity(lead.id, req.user.id, 'edit', 'Updated: ' + changes.join(', '));
  }
  res.json(await L.getLead(lead.id));
}));

app.delete('/api/leads/:id', admin, wrap(async (req, res) => {
  const lead = await loadLead(req);
  await db.run('DELETE FROM leads WHERE id = ?', [lead.id]);
  res.json({ ok: true });
}));

app.post('/api/leads/:id/status', wrap(async (req, res) => {
  const lead = await loadLead(req);
  const updated = await db.tx((t) => L.make(t).applyStatus(lead.id, req.body.status, { followupAt: req.body.followup_at || null, note: req.body.note, userId: req.user.id }));
  res.json(updated);
}));

app.post('/api/leads/:id/note', wrap(async (req, res) => {
  const lead = await loadLead(req);
  if (!String(req.body.note || '').trim()) throw L.httpError(400, 'Note is empty');
  await L.logActivity(lead.id, req.user.id, 'note', String(req.body.note).trim());
  await db.run('UPDATE leads SET updated_at = ? WHERE id = ?', [L.nowIso(), lead.id]);
  res.json({ ok: true });
}));

app.post('/api/leads/:id/followup', wrap(async (req, res) => {
  const lead = await loadLead(req);
  if (!req.body.due_at) throw L.httpError(400, 'Pick a date & time');
  const due = await L.scheduleFollowup(lead, req.body.due_at, req.body.note, req.user.id, false);
  await L.logActivity(lead.id, req.user.id, 'followup', 'Follow-up set' + (req.body.note ? ': ' + req.body.note : ''), { meta: { due_at: due } });
  res.json(await L.getLead(lead.id));
}));
app.delete('/api/leads/:id/followup', wrap(async (req, res) => {
  const lead = await loadLead(req);
  await L.clearFollowup(lead.id);
  await L.logActivity(lead.id, req.user.id, 'followup', 'Follow-up cleared');
  res.json(await L.getLead(lead.id));
}));

app.post('/api/leads/:id/call', wrap(async (req, res) => {
  const lead = await loadLead(req);
  const user = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  const r = await kommuno.clickToCall({ lead, user });
  if (r.mode === 'phone' && !r.callId) {
    await db.run('INSERT INTO calls(lead_id, user_id, direction, customer_number, agent_number, status, source) VALUES(?,?,?,?,?,?,?)',
      [lead.id, user.id, 'outbound', lead.phone, user.phone, 'dialed', 'manual']);
    await L.logActivity(lead.id, user.id, 'call', 'Dialed from phone');
  }
  res.json({ ...r, tel: 'tel:' + lead.phone.replace(/[^\d+]/g, '') });
}));

// ---------- call queue (auto-dialer style) ----------
app.get('/api/queue/next', wrap(async (req, res) => {
  const skip = String(req.query.skip || '').split(',').map(Number).filter(Boolean);
  const open = inList(setting('statuses').filter((s) => s.group === 'open').map((s) => s.key));
  const params = { now: new Date().toISOString() };
  let who = '';
  if (!isMgr(req.user) || req.query.mine === '1') { who = 'AND l.assigned_to = @me'; params.me = req.user.id; }
  const skipSql = skip.length ? `AND l.id NOT IN (${skip.join(',')})` : '';
  const due = await db.all(`SELECT l.*, u.name AS assigned_name FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
    WHERE l.status IN (${open}) AND l.next_followup_at IS NOT NULL AND l.next_followup_at <= @now ${who} ${skipSql}
    ORDER BY CASE l.priority WHEN 'hot' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, l.next_followup_at ASC`, params);
  res.json({ next: due[0] || null, remaining: due.length });
}));

// ---------- follow-ups ----------
app.get('/api/followups', wrap(async (req, res) => {
  const range = req.query.range || 'today';
  const [ts, te] = dayRange(0); const now = new Date().toISOString();
  const where = ['f.done = 0'], params = {};
  if (!isMgr(req.user) || req.query.mine === '1') { where.push('l.assigned_to = @me'); params.me = req.user.id; }
  else if (req.query.user) { where.push('l.assigned_to = @u'); params.u = Number(req.query.user); }
  if (range === 'overdue') { where.push('f.due_at < @now'); params.now = now; }
  if (range === 'today') { where.push('f.due_at >= @ts AND f.due_at < @te'); Object.assign(params, { ts, te }); }
  if (range === 'upcoming') { where.push('f.due_at >= @te'); params.te = te; }
  if (range === 'done') { where[0] = 'f.done = 1'; where.push('f.done_at >= @ts'); params.ts = ts; }
  const rows = await db.all(`SELECT f.*, l.name, l.phone, l.status, l.priority, l.attempts, l.product, u.name AS assigned_name
    FROM followups f JOIN leads l ON l.id = f.lead_id LEFT JOIN users u ON u.id = l.assigned_to
    WHERE ${where.join(' AND ')} ORDER BY f.due_at ${range === 'done' ? 'DESC' : 'ASC'} LIMIT 500`, params);
  res.json(rows);
}));

app.get('/api/followups/due', wrap(async (req, res) => {
  const ahead = (setting('rules').reminderLeadMinutes || 0) * 60000;
  const rows = await db.all(`SELECT f.id, f.lead_id, f.due_at, f.note, f.auto, l.name, l.phone, l.status FROM followups f JOIN leads l ON l.id = f.lead_id
    WHERE f.done = 0 AND l.assigned_to = ? AND f.due_at <= ? ORDER BY f.due_at ASC LIMIT 50`,
  [req.user.id, new Date(Date.now() + ahead).toISOString()]);
  const [ts, te] = dayRange(0);
  const counts = await db.get(`SELECT
      SUM(CASE WHEN f.due_at < @now THEN 1 ELSE 0 END) AS overdue,
      SUM(CASE WHEN f.due_at >= @ts AND f.due_at < @te THEN 1 ELSE 0 END) AS today
    FROM followups f JOIN leads l ON l.id = f.lead_id WHERE f.done = 0 AND l.assigned_to = @me`,
  { now: new Date().toISOString(), ts, te, me: req.user.id });
  res.json({ due: rows, overdue: counts?.overdue || 0, today: counts?.today || 0 });
}));

// ---------- calls ----------
app.get('/api/calls', wrap(async (req, res) => {
  const where = [], params = {};
  if (!isMgr(req.user)) { where.push('(c.user_id = @me OR l.assigned_to = @me)'); params.me = req.user.id; }
  else if (req.query.user) { where.push('c.user_id = @u'); params.u = Number(req.query.user); }
  if (req.query.status) { where.push('c.status = @st'); params.st = req.query.status; }
  if (req.query.direction) { where.push('c.direction = @dir'); params.dir = req.query.direction; }
  if (req.query.from) { where.push('c.created_at >= @from'); params.from = parseDateParam(req.query.from); }
  if (req.query.to) { where.push('c.created_at < @to'); params.to = parseDateParam(req.query.to, true); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const page = Math.max(Number(req.query.page) || 1, 1);
  const total = (await db.get(`SELECT COUNT(*) AS c FROM calls c LEFT JOIN leads l ON l.id = c.lead_id ${w}`, params)).c;
  const rows = await db.all(`SELECT c.id, c.lead_id, c.direction, c.customer_number, c.agent_number, c.status, c.duration, c.recording_url, c.source, c.created_at,
      l.name AS lead_name, u.name AS user_name FROM calls c LEFT JOIN leads l ON l.id = c.lead_id LEFT JOIN users u ON u.id = c.user_id ${w}
      ORDER BY c.id DESC LIMIT 50 OFFSET ${(page - 1) * 50}`, params);
  res.json({ total, page, rows });
}));

// ---------- dashboard ----------
app.get('/api/dashboard', wrap(async (req, res) => {
  const [ts, te] = dayRange(0);
  const now = new Date().toISOString();
  const mine = !isMgr(req.user) || req.query.mine === '1';
  const uid = Number(req.user.id);
  const scope = mine ? 'AND l.assigned_to = ' + uid : '';
  const actScope = mine ? 'AND a.user_id = ' + uid : '';
  const st = setting('statuses');
  const won = inList(st.filter((s) => s.group === 'won').map((s) => s.key));
  const openKeys = inList(st.filter((s) => s.group === 'open').map((s) => s.key));
  const unans = inList(st.filter((s) => s.unanswered).map((s) => s.key));
  const monthStart = (() => { const l = L.toLocal(new Date()); l.setUTCDate(1); l.setUTCHours(0, 0, 0, 0); return L.fromLocal(l).toISOString(); })();
  const one = async (sql, p) => ((await db.get(sql, p || {}))?.c) || 0;
  const [overdue, dueToday, newLeads, openLeads, leadsToday, callsToday, connectedToday, convertedMonth] = await Promise.all([
    one(`SELECT COUNT(*) AS c FROM followups f JOIN leads l ON l.id = f.lead_id WHERE f.done = 0 AND f.due_at < @now ${scope}`, { now }),
    one(`SELECT COUNT(*) AS c FROM followups f JOIN leads l ON l.id = f.lead_id WHERE f.done = 0 AND f.due_at >= @ts AND f.due_at < @te ${scope}`, { ts, te }),
    one(`SELECT COUNT(*) AS c FROM leads l WHERE l.status = 'new' ${scope}`),
    one(`SELECT COUNT(*) AS c FROM leads l WHERE l.status IN (${openKeys}) ${scope}`),
    one(`SELECT COUNT(*) AS c FROM leads l WHERE l.created_at >= @ts ${scope}`, { ts }),
    one(`SELECT COUNT(*) AS c FROM activities a WHERE a.type = 'status' AND a.created_at >= @ts ${actScope}`, { ts }),
    one(`SELECT COUNT(*) AS c FROM activities a WHERE a.type = 'status' AND a.created_at >= @ts ${actScope} AND a.status NOT IN (${unans})`, { ts }),
    one(`SELECT COUNT(*) AS c FROM activities a WHERE a.type = 'status' AND a.status IN (${won}) AND a.created_at >= @m ${actScope}`, { m: monthStart }),
  ]);
  const cards = { overdue, dueToday, newLeads, openLeads, leadsToday, callsToday, connectedToday, convertedMonth };
  const byStatus = await db.all(`SELECT l.status, COUNT(*) AS c FROM leads l WHERE 1 = 1 ${scope} GROUP BY l.status`);
  const leaderboard = isMgr(req.user) ? await db.all(`SELECT u.id, u.name,
      SUM(CASE WHEN a.type = 'status' THEN 1 ELSE 0 END) AS calls,
      SUM(CASE WHEN a.type = 'status' AND a.status IN (${won}) THEN 1 ELSE 0 END) AS won
    FROM users u LEFT JOIN activities a ON a.user_id = u.id AND a.created_at >= @ts
    WHERE u.active = 1 GROUP BY u.id, u.name ORDER BY calls DESC`, { ts }) : [];
  const recent = await db.all(`SELECT a.*, u.name AS user_name, l.name AS lead_name, l.phone FROM activities a JOIN leads l ON l.id = a.lead_id
    LEFT JOIN users u ON u.id = a.user_id WHERE a.type IN ('status', 'note', 'call') ${scope} ORDER BY a.id DESC LIMIT 15`);
  res.json({ cards, byStatus, leaderboard, recent });
}));

// ---------- reports ----------
app.get('/api/reports', mgr, wrap(async (req, res) => {
  const from = parseDateParam(req.query.from) || dayRange(-6)[0];
  const to = parseDateParam(req.query.to, true) || dayRange(0)[1];
  const st = setting('statuses');
  const won = inList(st.filter((s) => s.group === 'won').map((s) => s.key));
  const unans = inList(st.filter((s) => s.unanswered).map((s) => s.key));
  const p = { from, to };
  const agents = await db.all(`SELECT u.id, u.name, u.role,
      SUM(CASE WHEN a.type = 'status' THEN 1 ELSE 0 END) AS dispositions,
      SUM(CASE WHEN a.type = 'status' AND a.status NOT IN (${unans}) THEN 1 ELSE 0 END) AS connected,
      SUM(CASE WHEN a.type = 'status' AND a.status IN (${won}) THEN 1 ELSE 0 END) AS converted,
      SUM(CASE WHEN a.type = 'note' THEN 1 ELSE 0 END) AS notes,
      COUNT(DISTINCT CASE WHEN a.type = 'status' THEN a.lead_id END) AS leads_worked
    FROM users u LEFT JOIN activities a ON a.user_id = u.id AND a.created_at >= @from AND a.created_at < @to
    GROUP BY u.id, u.name, u.role ORDER BY dispositions DESC`, p);
  const ivr = await db.all(`SELECT user_id, COUNT(*) AS total, SUM(CASE WHEN status = 'answered' THEN 1 ELSE 0 END) AS answered, SUM(duration) AS talk
    FROM calls WHERE created_at >= @from AND created_at < @to GROUP BY user_id`, p);
  const ivrMap = Object.fromEntries(ivr.map((r) => [r.user_id, r]));
  const pending = await db.all(`SELECT l.assigned_to AS uid, SUM(CASE WHEN f.due_at < @now THEN 1 ELSE 0 END) AS overdue, COUNT(*) AS open
    FROM followups f JOIN leads l ON l.id = f.lead_id WHERE f.done = 0 GROUP BY l.assigned_to`, { now: new Date().toISOString() });
  const pMap = Object.fromEntries(pending.map((r) => [r.uid, r]));
  agents.forEach((a) => {
    for (const k of ['dispositions', 'connected', 'converted', 'notes', 'leads_worked']) a[k] = Number(a[k] || 0);
    a.ivr_calls = ivrMap[a.id]?.total || 0; a.ivr_answered = ivrMap[a.id]?.answered || 0; a.talk_seconds = ivrMap[a.id]?.talk || 0;
    a.overdue = pMap[a.id]?.overdue || 0; a.open_followups = pMap[a.id]?.open || 0;
  });
  const dispositions = await db.all(`SELECT status, COUNT(*) AS c FROM activities WHERE type = 'status' AND created_at >= @from AND created_at < @to GROUP BY status ORDER BY c DESC`, p);
  const sources = await db.all(`SELECT COALESCE(source, '(none)') AS source, COUNT(*) AS c,
      SUM(CASE WHEN status IN (${won}) THEN 1 ELSE 0 END) AS won FROM leads WHERE created_at >= @from AND created_at < @to GROUP BY COALESCE(source, '(none)') ORDER BY c DESC`, p);
  const off = Math.round(Number(setting('company').timezoneOffsetMinutes ?? 330));
  const dayExpr = isPg
    ? `to_char((created_at::timestamptz AT TIME ZONE 'UTC') + interval '${off} minutes', 'YYYY-MM-DD')`
    : `date(datetime(created_at, '${off >= 0 ? '+' : ''}${off} minutes'))`;
  const daily = await db.all(`SELECT ${dayExpr} AS d,
      SUM(CASE WHEN type = 'status' THEN 1 ELSE 0 END) AS calls,
      SUM(CASE WHEN type = 'status' AND status IN (${won}) THEN 1 ELSE 0 END) AS won
    FROM activities WHERE created_at >= @from AND created_at < @to GROUP BY ${dayExpr} ORDER BY d`, p);
  const newLeads = (await db.get('SELECT COUNT(*) AS c FROM leads WHERE created_at >= @from AND created_at < @to', p)).c;
  res.json({ from, to, agents: agents.filter((a) => a.dispositions || a.ivr_calls || a.open_followups), dispositions, sources, daily, newLeads });
}));

// ---------- users ----------
app.get('/api/users', mgr, wrap(async (req, res) => {
  res.json(await db.all(`SELECT u.id, u.name, u.username, u.role, u.phone, u.active, u.created_at, u.presence, u.presence_reason, u.presence_since, u.last_login_at,
    (SELECT COUNT(*) FROM leads l WHERE l.assigned_to = u.id) AS leads FROM users u ORDER BY u.active DESC, u.name`));
}));
app.post('/api/users', mgr, wrap(async (req, res) => {
  const { name, username, password, role = 'agent', phone } = req.body || {};
  if (!name || !username || !password) throw L.httpError(400, 'Name, username and password are required');
  if (password.length < 6) throw L.httpError(400, 'Password must be at least 6 characters');
  if (!['admin', 'manager', 'agent'].includes(role)) throw L.httpError(400, 'Invalid role');
  if (role === 'admin' && req.user.role !== 'admin') throw L.httpError(403, 'Only admins can create admins');
  if (await db.get('SELECT 1 AS x FROM users WHERE LOWER(username) = LOWER(?)', [username.trim()])) throw L.httpError(409, 'Username already taken');
  const id = await db.insert('INSERT INTO users(name, username, password_hash, role, phone) VALUES(?,?,?,?,?)',
    [name.trim(), username.trim(), bcrypt.hashSync(password, 10), role, phone || null]);
  res.json({ id });
}));
app.put('/api/users/:id', mgr, wrap(async (req, res) => {
  const u = await db.get('SELECT * FROM users WHERE id = ?', [Number(req.params.id)]);
  if (!u) throw L.httpError(404, 'User not found');
  if ((u.role === 'admin' || req.body.role === 'admin') && req.user.role !== 'admin') throw L.httpError(403, 'Only admins can change admins');
  const set = {};
  for (const f of ['name', 'phone', 'role']) if (req.body[f] !== undefined) set[f] = req.body[f] || null;
  if (set.name === null) delete set.name;
  if (set.role === null) delete set.role;
  if (req.body.active !== undefined) set.active = req.body.active ? 1 : 0;
  if (u.id === req.user.id && (set.active === 0 || (set.role && set.role !== u.role))) throw L.httpError(400, "You can't deactivate or change the role of your own account");
  if (req.body.password) {
    if (req.body.password.length < 6) throw L.httpError(400, 'Password must be at least 6 characters');
    set.password_hash = bcrypt.hashSync(req.body.password, 10);
  }
  if (Object.keys(set).length) await db.run(`UPDATE users SET ${Object.keys(set).map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`, { ...set, id: u.id });
  if (set.active === 0 && req.body.reassign_to) {
    await db.run('UPDATE leads SET assigned_to = ? WHERE assigned_to = ?', [Number(req.body.reassign_to), u.id]);
  }
  res.json({ ok: true });
}));

// ---------- settings ----------
const EDITABLE = ['company', 'statuses', 'rules', 'sources', 'products', 'kommuno', 'getgabs', 'targets', 'breakReasons', 'paymentModes', 'productCategories'];
app.get('/api/settings', admin, (req, res) => {
  const out = {}; for (const k of EDITABLE) out[k] = setting(k);
  const base = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  out.webhookUrl = `${base}/webhook/kommuno/${out.kommuno.webhookToken}`;
  out.ownerLookupUrl = `${base}/webhook/kommuno/${out.kommuno.webhookToken}/owner?phone=`;
  out.getgabsWebhookUrl = `${base}/webhook/getgabs/${out.getgabs.webhookToken}`;
  out.database = db.kind;
  res.json(out);
});
app.put('/api/settings/:key', admin, wrap(async (req, res) => {
  const key = req.params.key;
  if (!EDITABLE.includes(key)) throw L.httpError(400, 'Unknown setting');
  const val = req.body.value;
  if (key === 'statuses') {
    if (!Array.isArray(val) || !val.length) throw L.httpError(400, 'Statuses list is empty');
    const keys = new Set();
    for (const s of val) {
      if (!s.key || !s.label) throw L.httpError(400, 'Every status needs a key and a label');
      if (keys.has(s.key)) throw L.httpError(400, 'Duplicate status key: ' + s.key);
      keys.add(s.key);
    }
    if (!keys.has('new')) throw L.httpError(400, 'The "new" status is required');
  }
  if (key === 'getgabs') {
    try { JSON.parse(val.fieldMap || '{}'); } catch { throw L.httpError(400, 'Field mapping must be valid JSON'); }
    if (!val.webhookToken) val.webhookToken = crypto.randomBytes(12).toString('hex');
  }
  if (key === 'kommuno') {
    try { JSON.parse(val.fieldMap || '{}'); } catch { throw L.httpError(400, 'Field mapping must be valid JSON'); }
    if (!val.webhookToken) val.webhookToken = crypto.randomBytes(12).toString('hex');
  }
  await saveSetting(key, val);
  res.json({ ok: true });
}));
app.get('/api/webhook-logs', admin, wrap(async (req, res) => {
  const src = req.query.source;
  res.json(await db.all(`SELECT * FROM webhook_logs ${src ? 'WHERE source LIKE @s' : ''} ORDER BY id DESC LIMIT 50`, { s: (src || '') + '%' }));
}));

// Full backup: SQLite -> the .db file; PostgreSQL -> JSON of every table
app.get('/api/backup', admin, wrap(async (req, res) => {
  const day = new Date().toISOString().slice(0, 10);
  if (!isPg) {
    const f = path.join(DATA_DIR, `backup-${Date.now()}.db`);
    await db.backupFile(f);
    return res.download(f, `renewfy-crm-backup-${day}.db`, () => fs.unlink(f, () => {}));
  }
  const out = { exported_at: new Date().toISOString(), database: 'PostgreSQL', tables: {} };
  for (const t of TABLES) out.tables[t] = await db.all(`SELECT * FROM ${t} ORDER BY ${t === 'settings' ? 'key' : 'id'}`);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="renewfy-crm-backup-${day}.json"`);
  res.send(JSON.stringify(out));
}));

// ---------- Kommuno webhook (no login; protected by secret token in URL) ----------
app.all('/webhook/kommuno/:token', wrap(async (req, res) => {
  const k = setting('kommuno');
  if (req.params.token !== k.webhookToken) return res.status(403).json({ error: 'bad token' });
  const payload = { ...(req.query || {}), ...(typeof req.body === 'object' ? req.body : {}) };
  let result;
  try { result = await kommuno.handleWebhook(payload); } catch (e) { result = { ok: false, error: e.message }; }
  await db.run('INSERT INTO webhook_logs(method, body, result, source) VALUES(?,?,?,?)', [req.method, JSON.stringify(payload).slice(0, 8000), JSON.stringify(result), 'kommuno']);
  const max = await db.get('SELECT MAX(id) AS m FROM webhook_logs');
  if (max?.m > 600) await db.run('DELETE FROM webhook_logs WHERE id < ?', [max.m - 500]);
  res.json(result);
}));

features(app);
dashboards(app);

// IVR sticky-agent routing: Kommuno can ask "who owns this caller?" and connect that executive directly
app.get('/webhook/kommuno/:token/owner', wrap(async (req, res) => {
  if (req.params.token !== setting('kommuno').webhookToken) return res.status(403).json({ error: 'bad token' });
  const phone = req.query.phone || req.query.caller || req.query.CallFrom || req.query.from || '';
  const r = await kommuno.ownerFor(phone);
  if (req.query.format === 'text') return res.type('text/plain').send(r.agent_number || '');
  res.json(r);
}));

// ---------- GetGabs webhook: WhatsApp enquiries -> Premium leads ----------
app.all('/webhook/getgabs/:token', wrap(async (req, res) => {
  if (req.params.token !== setting('getgabs').webhookToken) return res.status(403).json({ error: 'bad token' });
  const payload = { ...(req.query || {}), ...(typeof req.body === 'object' ? req.body : {}) };
  let result;
  try { result = await getgabs.handleInbound(payload); } catch (e) { result = { ok: false, error: e.message }; }
  await db.run('INSERT INTO webhook_logs(method, body, result, source) VALUES(?,?,?,?)', [req.method, JSON.stringify(payload).slice(0, 8000), JSON.stringify(result), 'getgabs-in']);
  res.json(result);
}));

// ---------- static web app ----------
app.use(express.static(path.join(__dirname, '..', 'public'), {
  setHeaders: (res, p) => { if (/\.(html|js|css|webmanifest)$/.test(p)) res.setHeader('Cache-Control', 'no-cache'); },
}));
app.get(/^\/(?!api|webhook|m\/|s\/).*/, (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Server error: ' + err.message });
});

// ---------- start ----------
(async () => {
  try {
    await init();
  } catch (e) {
    console.error('\nCould not connect to the database: ' + e.message);
    console.error(isPg ? 'Check DATABASE_URL in your .env file (copy it again from Neon / Supabase).' : 'Check that the data folder is writable.');
    process.exit(1);
  }
  // Login-token secret: env var, else stored in the database (so logins survive restarts on any host)
  if (!SECRET) {
    const row = await db.get("SELECT value FROM settings WHERE key = '_jwt_secret'");
    if (row) SECRET = JSON.parse(row.value);
    else { SECRET = crypto.randomBytes(32).toString('hex'); await saveSetting('_jwt_secret', SECRET); }
  }
  setInterval(() => features.autoLogout().catch((e) => console.error('auto-logout:', e.message)), 5 * 60000);
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log(`Renewfy CRM running on http://localhost:${PORT}`));
})();
