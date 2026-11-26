// Feature routes: attendance (login / break / logout), products + photos/videos, WhatsApp share links,
// sales, communication history, phone lookup, live incoming-call popups.
const crypto = require('crypto');
const express = require('express');
const { db, setting, phoneKey } = require('./db');
const L = require('./logic');
const getgabs = require('./getgabs');
const { wrap, isMgr, mgr, admin, resolveRange, userScope, localDay } = require('./common');

const token = (n = 12) => crypto.randomBytes(n).toString('base64url');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const baseUrl = (req) => (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

// ======================= ATTENDANCE =======================
async function attEvent(userId, type, { reason, remark, req, at } = {}) {
  const ts = at || L.nowIso();
  await db.run('INSERT INTO attendance(user_id, type, reason, remark, at, ip, device) VALUES(?,?,?,?,?,?,?)',
    [userId, type, reason || null, remark || null, ts, req ? String(req.ip || '').slice(0, 60) : null, req ? String(req.get('user-agent') || '').slice(0, 200) : null]);
  const presence = type === 'logout' || type === 'auto_logout' ? 'offline' : type === 'break_start' ? 'break' : 'online';
  await db.run('UPDATE users SET presence = ?, presence_reason = ?, presence_since = ?, last_seen_at = ?' + (type === 'login' ? ', last_login_at = ?' : '') + ' WHERE id = ?',
    type === 'login' ? [presence, null, ts, ts, ts, userId] : [presence, type === 'break_start' ? reason : null, ts, ts, userId]);
}

// Close sessions of people who closed the app without logging out (recorded at the time they were last active)
async function autoLogout(idleMinutes = Number(process.env.AUTO_LOGOUT_MINUTES || 45)) {
  const cutoff = new Date(Date.now() - idleMinutes * 60000).toISOString();
  const idle = await db.all("SELECT id, last_seen_at FROM users WHERE presence <> 'offline' AND (last_seen_at IS NULL OR last_seen_at < ?)", [cutoff]);
  for (const u of idle) await attEvent(u.id, 'auto_logout', { remark: 'App closed / inactive', at: u.last_seen_at || cutoff });
  return idle.length;
}

// Build per-user, per-day sessions from raw events
function summarise(events, now = new Date()) {
  const days = {};
  const byUser = {};
  for (const e of events) (byUser[e.user_id] = byUser[e.user_id] || []).push(e);
  for (const [uid, list] of Object.entries(byUser)) {
    list.sort((a, b) => (a.at < b.at ? -1 : 1));
    let loginAt = null, breakAt = null, breakInfo = null;
    const dayOf = (iso) => localDay(iso);
    const get = (d) => (days[uid + '|' + d] = days[uid + '|' + d] || { user_id: Number(uid), day: d, first_login: null, last_logout: null, logins: 0, breaks: [], work_minutes: 0, break_minutes: 0, online_now: false, on_break_now: false });
    const addWork = (from, to) => { if (from && to > from) get(dayOf(from)).work_minutes += (new Date(to) - new Date(from)) / 60000; };
    for (const e of list) {
      const d = get(dayOf(e.at));
      if (e.type === 'login') {
        if (loginAt && !breakAt) addWork(loginAt, e.at);
        d.logins++; if (!d.first_login) d.first_login = e.at; loginAt = e.at; breakAt = null;
      } else if (e.type === 'break_start') {
        if (loginAt && !breakAt) addWork(loginAt, e.at);
        breakAt = e.at; breakInfo = { reason: e.reason, remark: e.remark, start: e.at, end: null, minutes: null };
        d.breaks.push(breakInfo);
      } else if (e.type === 'break_end') {
        if (breakInfo && !breakInfo.end) { breakInfo.end = e.at; breakInfo.minutes = Math.round((new Date(e.at) - new Date(breakInfo.start)) / 60000); get(dayOf(breakInfo.start)).break_minutes += breakInfo.minutes; }
        breakAt = null; breakInfo = null; loginAt = e.at;
      } else if (e.type === 'logout' || e.type === 'auto_logout') {
        if (breakInfo && !breakInfo.end) { breakInfo.end = e.at; breakInfo.minutes = Math.round((new Date(e.at) - new Date(breakInfo.start)) / 60000); get(dayOf(breakInfo.start)).break_minutes += breakInfo.minutes; }
        else if (loginAt) addWork(loginAt, e.at);
        d.last_logout = e.at; loginAt = null; breakAt = null; breakInfo = null;
      }
    }
    // still logged in: count up to now, but only for today
    const nowIso = now.toISOString();
    if (loginAt || breakInfo) {
      const today = get(dayOf(nowIso));
      if (breakInfo && !breakInfo.end) { today.on_break_now = true; today.online_now = true; breakInfo.minutes = Math.round((now - new Date(breakInfo.start)) / 60000); get(dayOf(breakInfo.start)).break_minutes += breakInfo.minutes; }
      else if (loginAt && dayOf(loginAt) === dayOf(nowIso)) { addWork(loginAt, nowIso); today.online_now = true; }
    }
  }
  return Object.values(days).map((d) => ({ ...d, work_minutes: Math.round(d.work_minutes), break_count: d.breaks.length }))
    .sort((a, b) => (a.day === b.day ? a.user_id - b.user_id : a.day < b.day ? 1 : -1));
}

// ======================= SHARE PAGE (public) =======================
function sharePage({ products, mediaBy, exec, company, lead }) {
  const wa = String(company.whatsappNumber || '').replace(/\D/g, '');
  const cards = products.map((p) => {
    const media = mediaBy[p.id] || [];
    const imgs = media.filter((m) => m.kind === 'image');
    const vids = media.filter((m) => m.kind === 'video');
    let links = []; try { links = JSON.parse(p.video_links || '[]'); } catch {}
    const yt = (u) => { const m = String(u).match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/); return m ? m[1] : null; };
    return `<section class="p">
      ${imgs.length ? `<div class="gal">${imgs.map((m) => `<img loading="lazy" src="/m/${m.token}" alt="${esc(p.name)}">`).join('')}</div>` : ''}
      <div class="b"><div class="cat">${esc(p.category)}</div><h2>${esc(p.name)}${p.model ? ` <span>${esc(p.model)}</span>` : ''}</h2>
      <div class="price">${money(p.price)}${p.mrp && p.mrp > p.price ? ` <s>${money(p.mrp)}</s>` : ''}</div>
      <table>${[['Processor', p.processor], ['RAM', p.ram], ['SSD', p.ssd], ['Screen', p.screen], ['Graphics', p.graphics], ['Condition', p.condition_grade], ['Warranty', p.warranty]]
        .filter(([, v]) => v).map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('')}</table>
      ${p.description ? `<p class="d">${esc(p.description)}</p>` : ''}
      ${vids.map((m) => `<video controls preload="metadata" playsinline src="/m/${m.token}"></video>`).join('')}
      ${links.map((u) => yt(u) ? `<div class="yt"><iframe src="https://www.youtube.com/embed/${yt(u)}" allowfullscreen loading="lazy"></iframe></div>` : `<a class="vl" href="${esc(u)}" target="_blank" rel="noopener">▶ Watch video</a>`).join('')}
      ${wa ? `<a class="ask" href="https://wa.me/${wa}?text=${encodeURIComponent(`Hi, I am interested in ${p.name}${p.model ? ' (' + p.model + ')' : ''} — ${money(p.price)}`)}">Ask about this on WhatsApp</a>` : ''}
      </div></section>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(company.name || 'Renewfy')} — products for you</title><meta name="robots" content="noindex">
<style>*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f6f8;color:#111827}
header{background:#0f766e;color:#fff;padding:18px 16px}header h1{margin:0;font-size:20px}header p{margin:4px 0 0;opacity:.85;font-size:14px}
main{max-width:760px;margin:0 auto;padding:14px}.p{background:#fff;border-radius:14px;overflow:hidden;margin-bottom:16px;box-shadow:0 2px 10px rgba(0,0,0,.06)}
.gal{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;background:#000}.gal img{width:100%;flex:none;scroll-snap-align:start;max-height:420px;object-fit:contain;background:#fff}
.b{padding:14px 16px}.cat{font-size:12px;color:#0f766e;font-weight:700;text-transform:uppercase;letter-spacing:.04em}h2{margin:2px 0 6px;font-size:19px}h2 span{color:#6b7280;font-weight:500;font-size:15px}
.price{font-size:24px;font-weight:800;color:#0f766e;margin-bottom:8px}.price s{font-size:15px;color:#9ca3af;font-weight:500}
table{width:100%;border-collapse:collapse;margin:4px 0 10px}td{padding:7px 0;border-bottom:1px solid #f0f0f0}td:first-child{color:#6b7280;width:38%}
.d{color:#374151;white-space:pre-wrap}video{width:100%;border-radius:10px;margin:8px 0;background:#000}.yt{position:relative;padding-top:56.25%;margin:8px 0}.yt iframe{position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:10px}
.vl{display:inline-block;margin:6px 0}.ask{display:block;text-align:center;background:#25d366;color:#fff;text-decoration:none;font-weight:700;padding:12px;border-radius:10px;margin-top:10px}
footer{text-align:center;color:#6b7280;font-size:13px;padding:10px 16px 30px}</style></head><body>
<header><h1>${esc(company.name || 'Renewfy')}</h1><p>${lead?.name ? 'Hi ' + esc(lead.name) + ', here' : 'Here'} are the ${products.length > 1 ? products.length + ' laptops' : 'laptop'} you asked about${exec ? ' — shared by ' + esc(exec) : ''}</p></header>
<main>${cards || '<p>These products are no longer available. Please contact us.</p>'}</main>
<footer>${esc(company.name || 'Renewfy')}${company.website ? ` · <a href="${esc(company.website)}">${esc(company.website.replace(/^https?:\/\//, ''))}</a>` : ''}${company.address ? '<br>' + esc(company.address) : ''}</footer></body></html>`;
}

module.exports = function register(app) {
  // ---------- ATTENDANCE ----------
  app.get('/api/attendance/me', wrap(async (req, res) => {
    const u = await db.get('SELECT presence, presence_reason, presence_since, last_login_at FROM users WHERE id = ?', [req.user.id]);
    const since = new Date(Date.now() - 2 * 86400000).toISOString();
    const ev = await db.all('SELECT * FROM attendance WHERE user_id = ? AND at >= ? ORDER BY at', [req.user.id, since]);
    const today = summarise(ev).find((d) => d.day === localDay(new Date().toISOString())) || null;
    res.json({ ...u, today, reasons: setting('breakReasons') });
  }));
  app.post('/api/attendance/break', wrap(async (req, res) => {
    const reason = String(req.body.reason || '').trim();
    const remark = String(req.body.remark || '').trim();
    if (!reason) throw L.httpError(400, 'Please choose the reason for your break');
    if (/^other$/i.test(reason) && !remark) throw L.httpError(400, 'Please write the reason for your break');
    const u = await db.get('SELECT presence FROM users WHERE id = ?', [req.user.id]);
    if (u.presence === 'break') throw L.httpError(400, 'You are already on a break');
    await attEvent(req.user.id, 'break_start', { reason, remark, req });
    res.json({ ok: true });
  }));
  app.post('/api/attendance/resume', wrap(async (req, res) => {
    const u = await db.get('SELECT presence FROM users WHERE id = ?', [req.user.id]);
    if (u.presence === 'break') await attEvent(req.user.id, 'break_end', { req });
    else if (u.presence === 'offline') await attEvent(req.user.id, 'login', { req });
    res.json({ ok: true });
  }));
  app.post('/api/attendance/logout', wrap(async (req, res) => {
    await attEvent(req.user.id, 'logout', { req });
    res.json({ ok: true });
  }));
  app.get('/api/attendance', mgr, wrap(async (req, res) => {
    const r = resolveRange(req.query, 'today');
    const params = [r.from, r.to];
    let sql = 'SELECT a.*, u.name AS user_name FROM attendance a JOIN users u ON u.id = a.user_id WHERE a.at >= ? AND a.at < ?';
    if (req.query.user) { sql += ' AND a.user_id = ?'; params.push(Number(req.query.user)); }
    // include the event before the range per user so sessions that started earlier are counted correctly
    const events = await db.all(sql + ' ORDER BY a.at', params);
    const users = await db.all('SELECT id, name, role, presence, presence_reason, presence_since, last_login_at, active FROM users ORDER BY name');
    const days = summarise(events);
    const names = Object.fromEntries(users.map((u) => [u.id, u.name]));
    days.forEach((d) => (d.user_name = names[d.user_id]));
    const totals = {};
    for (const d of days) {
      const t = (totals[d.user_id] = totals[d.user_id] || { user_id: d.user_id, user_name: d.user_name, days: 0, logins: 0, breaks: 0, break_minutes: 0, work_minutes: 0, reasons: {} });
      t.days++; t.logins += d.logins; t.breaks += d.break_count; t.break_minutes += d.break_minutes; t.work_minutes += d.work_minutes;
      d.breaks.forEach((b) => (t.reasons[b.reason] = (t.reasons[b.reason] || 0) + 1));
    }
    res.json({ range: r, users, days, totals: Object.values(totals), events: events.slice(-500).reverse() });
  }));

  // ---------- PRODUCTS ----------
  const PFIELDS = ['category', 'name', 'model', 'price', 'mrp', 'processor', 'ram', 'ssd', 'screen', 'graphics', 'condition_grade', 'warranty', 'stock', 'description', 'video_links', 'active'];
  function cleanProduct(b) {
    const p = {};
    for (const f of PFIELDS) if (b[f] !== undefined) p[f] = b[f] === '' ? null : b[f];
    if (p.video_links !== undefined) {
      const list = Array.isArray(p.video_links) ? p.video_links : String(p.video_links || '').split(/\s*[\n,]\s*/);
      p.video_links = JSON.stringify(list.map((x) => String(x).trim()).filter((x) => /^https?:\/\//.test(x)));
    }
    for (const f of ['price', 'mrp']) if (p[f] != null) p[f] = Number(String(p[f]).replace(/[^\d.]/g, '')) || null;
    if (p.stock != null) p.stock = parseInt(p.stock, 10);
    if (p.active !== undefined) p.active = p.active === false || p.active === 0 || p.active === '0' ? 0 : 1;
    return p;
  }
  function validateProduct(p, partial) {
    const req = { category: 'Type (Windows / MacBook)', name: 'Product name / model', price: 'Price', processor: 'Processor', ram: 'RAM', ssd: 'SSD' };
    for (const [f, label] of Object.entries(req)) {
      if ((!partial || p[f] !== undefined) && (p[f] == null || String(p[f]).trim() === '' || (f === 'price' && !(p[f] > 0)))) throw L.httpError(400, `${label} is required`);
    }
  }
  async function withMedia(rows) {
    if (!rows.length) return rows;
    const media = await db.all(`SELECT id, product_id, token, kind, mime, name, size FROM media WHERE product_id IN (${rows.map((r) => Number(r.id)).join(',')}) ORDER BY sort, id`);
    const by = {};
    media.forEach((m) => (by[m.product_id] = by[m.product_id] || []).push(m));
    return rows.map((r) => ({ ...r, media: by[r.id] || [], video_links: (() => { try { return JSON.parse(r.video_links || '[]'); } catch { return []; } })() }));
  }
  app.get('/api/products', wrap(async (req, res) => {
    const where = [], p = {};
    if (req.query.category) { where.push('category = @cat'); p.cat = req.query.category; }
    if (req.query.active !== 'all') where.push('active = 1');
    if (req.query.q) { where.push('(LOWER(name) LIKE @q OR LOWER(model) LIKE @q OR LOWER(processor) LIKE @q OR LOWER(ram) LIKE @q OR LOWER(ssd) LIKE @q)'); p.q = `%${String(req.query.q).toLowerCase()}%`; }
    const rows = await db.all(`SELECT * FROM products ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY category, LOWER(name)`, p);
    res.json(await withMedia(rows));
  }));
  app.post('/api/products', mgr, wrap(async (req, res) => {
    const p = cleanProduct(req.body); validateProduct(p);
    const cols = Object.keys(p);
    const id = await db.insert(`INSERT INTO products(${cols.join(', ')}, created_by) VALUES(${cols.map((c) => '@' + c).join(', ')}, @created_by)`, { ...p, created_by: req.user.id });
    res.json((await withMedia([await db.get('SELECT * FROM products WHERE id = ?', [id])]))[0]);
  }));
  app.put('/api/products/:id', mgr, wrap(async (req, res) => {
    const p = cleanProduct(req.body); validateProduct(p, true);
    if (Object.keys(p).length) {
      p.updated_at = L.nowIso();
      await db.run(`UPDATE products SET ${Object.keys(p).map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`, { ...p, id: Number(req.params.id) });
    }
    res.json((await withMedia([await db.get('SELECT * FROM products WHERE id = ?', [Number(req.params.id)])]))[0]);
  }));
  app.delete('/api/products/:id', admin, wrap(async (req, res) => {
    await db.run('DELETE FROM media WHERE product_id = ?', [Number(req.params.id)]);
    await db.run('DELETE FROM products WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  }));
  // upload one photo or video (raw body). Headers: Content-Type, X-File-Name
  app.post('/api/products/:id/media', mgr, express.raw({ type: () => true, limit: process.env.MAX_UPLOAD_MB ? process.env.MAX_UPLOAD_MB + 'mb' : '40mb' }), wrap(async (req, res) => {
    const prod = await db.get('SELECT id FROM products WHERE id = ?', [Number(req.params.id)]);
    if (!prod) throw L.httpError(404, 'Product not found');
    const mime = String(req.get('content-type') || 'application/octet-stream').split(';')[0];
    if (!/^(image|video)\//.test(mime)) throw L.httpError(400, 'Only photos and videos can be uploaded');
    if (!req.body || !req.body.length) throw L.httpError(400, 'Empty file');
    const n = await db.get('SELECT COUNT(*) AS c FROM media WHERE product_id = ?', [prod.id]);
    const id = await db.insert('INSERT INTO media(product_id, token, kind, mime, name, size, data, sort) VALUES(?,?,?,?,?,?,?,?)',
      [prod.id, token(), mime.startsWith('video') ? 'video' : 'image', mime, decodeURIComponent(String(req.get('x-file-name') || 'file')).slice(0, 120), req.body.length, req.body, n.c]);
    res.json(await db.get('SELECT id, product_id, token, kind, mime, name, size FROM media WHERE id = ?', [id]));
  }));
  app.delete('/api/media/:id', mgr, wrap(async (req, res) => {
    await db.run('DELETE FROM media WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  }));
  // public media file (photo / video) — supports video seeking
  app.get('/m/:token', wrap(async (req, res) => {
    const m = await db.get('SELECT mime, data, size FROM media WHERE token = ?', [req.params.token]);
    if (!m) return res.status(404).send('Not found');
    const buf = Buffer.isBuffer(m.data) ? m.data : Buffer.from(m.data);
    res.setHeader('Content-Type', m.mime || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.setHeader('Accept-Ranges', 'bytes');
    const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
    if (range) {
      const start = range[1] ? parseInt(range[1], 10) : 0;
      const end = range[2] ? Math.min(parseInt(range[2], 10), buf.length - 1) : buf.length - 1;
      if (start >= buf.length) return res.status(416).end();
      res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${buf.length}`);
      res.setHeader('Content-Length', end - start + 1);
      return res.end(buf.subarray(start, end + 1));
    }
    res.setHeader('Content-Length', buf.length);
    res.end(buf);
  }));

  // ---------- SHARE PRODUCTS (one click → WhatsApp) ----------
  app.post('/api/leads/:id/share', wrap(async (req, res) => {
    const lead = await L.getLead(Number(req.params.id));
    if (!lead || (!isMgr(req.user) && lead.assigned_to !== req.user.id)) throw L.httpError(404, 'Lead not found');
    const ids = (req.body.product_ids || []).map(Number).filter(Boolean);
    if (!ids.length) throw L.httpError(400, 'Choose at least one product');
    const products = await db.all(`SELECT * FROM products WHERE id IN (${ids.join(',')}) AND active = 1 ORDER BY category, LOWER(name)`);
    if (!products.length) throw L.httpError(400, 'Those products are not available');
    const tk = token(9);
    const url = `${baseUrl(req)}/s/${tk}`;
    const company = setting('company');
    const lines = [`Hi${lead.name ? ' ' + lead.name.split(' ')[0] : ''}, greetings from ${company.name || 'Renewfy'}! Here ${products.length > 1 ? 'are the laptops' : 'is the laptop'} you asked about:`, ''];
    products.slice(0, 15).forEach((p, i) => {
      lines.push(`*${products.length > 1 ? i + 1 + '. ' : ''}${p.name}${p.model ? ' (' + p.model + ')' : ''}*`);
      lines.push(`Price: ${money(p.price)}`);
      lines.push(`Processor: ${p.processor} | RAM: ${p.ram} | SSD: ${p.ssd}`);
      lines.push('');
    });
    if (products.length > 15) lines.push(`+ ${products.length - 15} more in the link below`, '');
    lines.push(`Photos & videos: ${url}`);
    if (req.body.note) lines.push('', String(req.body.note).slice(0, 500));
    lines.push('', `— ${req.user.name}, ${company.name || 'Renewfy'}`);
    const text = lines.join('\n');
    await db.run('INSERT INTO shares(token, lead_id, user_id, product_ids, message) VALUES(?,?,?,?,?)', [tk, lead.id, req.user.id, JSON.stringify(products.map((p) => p.id)), text]);
    await L.logActivity(lead.id, req.user.id, 'share', `Shared on WhatsApp: ${products.map((p) => p.name + ' (' + money(p.price) + ')').join(', ')}`, { meta: { url } });
    await db.run('UPDATE leads SET updated_at = ? WHERE id = ?', [L.nowIso(), lead.id]);
    let d = phoneKey(lead.phone); if (d.length === 10) d = '91' + d;
    res.json({ url, text, wa: `https://wa.me/${d}?text=${encodeURIComponent(text)}` });
  }));
  app.get('/s/:token', wrap(async (req, res) => {
    const s = await db.get('SELECT * FROM shares WHERE token = ?', [req.params.token]);
    if (!s) return res.status(404).send('This link has expired.');
    await db.run('UPDATE shares SET views = views + 1, last_viewed_at = ? WHERE id = ?', [L.nowIso(), s.id]);
    const ids = JSON.parse(s.product_ids || '[]').map(Number).filter(Boolean);
    const products = ids.length ? await db.all(`SELECT * FROM products WHERE id IN (${ids.join(',')}) AND active = 1 ORDER BY category, LOWER(name)`) : [];
    const media = products.length ? await db.all(`SELECT product_id, token, kind FROM media WHERE product_id IN (${products.map((p) => p.id).join(',')}) ORDER BY sort, id`) : [];
    const mediaBy = {}; media.forEach((m) => (mediaBy[m.product_id] = mediaBy[m.product_id] || []).push(m));
    const exec = s.user_id ? (await db.get('SELECT name FROM users WHERE id = ?', [s.user_id]))?.name : null;
    const lead = s.lead_id ? await db.get('SELECT name FROM leads WHERE id = ?', [s.lead_id]) : null;
    if (s.views === 0 && s.lead_id) await L.logActivity(s.lead_id, null, 'share', 'Customer opened the product link');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(sharePage({ products, mediaBy, exec, company: setting('company'), lead }));
  }));

  // ---------- SALES ----------
  app.post('/api/leads/:id/sales', wrap(async (req, res) => {
    const lead = await L.getLead(Number(req.params.id));
    if (!lead || (!isMgr(req.user) && lead.assigned_to !== req.user.id)) throw L.httpError(404, 'Lead not found');
    const b = req.body || {};
    const product = b.product_id ? await db.get('SELECT * FROM products WHERE id = ?', [Number(b.product_id)]) : null;
    const amount = Number(String(b.amount ?? '').replace(/[^\d.]/g, ''));
    if (!(amount > 0)) throw L.httpError(400, 'Sale amount is required');
    const name = (b.product_name || product?.name || lead.product || '').trim();
    if (!name) throw L.httpError(400, 'Choose the product sold');
    const soldAt = b.sold_at ? new Date(b.sold_at).toISOString() : L.nowIso();
    const sellerId = isMgr(req.user) && b.user_id ? Number(b.user_id) : (lead.assigned_to || req.user.id);
    const id = await db.insert(`INSERT INTO sales(lead_id, user_id, product_id, product_name, category, quantity, amount, payment_mode, payment_status, invoice_no, serial_no, notes, sold_at, created_by)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [lead.id, sellerId, product?.id || null, name, b.category || product?.category || null, Math.max(1, parseInt(b.quantity, 10) || 1),
      amount, b.payment_mode || null, ['paid', 'partial', 'pending'].includes(b.payment_status) ? b.payment_status : 'paid', b.invoice_no || null, b.serial_no || null, b.notes || null, soldAt, req.user.id]);
    await L.logActivity(lead.id, req.user.id, 'sale', `Sale recorded: ${name} — ${money(amount)}${b.payment_mode ? ' via ' + b.payment_mode : ''}${b.payment_status && b.payment_status !== 'paid' ? ' (' + b.payment_status + ')' : ''}`);
    const wonKey = setting('statuses').find((s) => s.group === 'won')?.key;
    if (b.mark_converted !== false && wonKey && lead.status !== wonKey) {
      await db.tx((t) => L.make(t).applyStatus(lead.id, wonKey, { userId: req.user.id, note: `Sold ${name}` }));
    }
    res.json({ id });
  }));
  function salesWhere(req) {
    const r = resolveRange(req.query, '30d');
    const w = ['s.sold_at >= @from', 's.sold_at < @to'], p = { from: r.from, to: r.to };
    const us = userScope(req, 's.user_id'); Object.assign(p, us.params);
    if (req.query.mode) { w.push('s.payment_mode = @mode'); p.mode = req.query.mode; }
    if (req.query.category) { w.push('s.category = @cat'); p.cat = req.query.category; }
    if (req.query.pstatus) { w.push('s.payment_status = @ps'); p.ps = req.query.pstatus; }
    if (req.query.source) { w.push('l.source = @src'); p.src = req.query.source; }
    if (req.query.q) { w.push('(LOWER(s.product_name) LIKE @q OR LOWER(l.name) LIKE @q OR l.phone_key LIKE @qd OR LOWER(s.invoice_no) LIKE @q)'); p.q = `%${String(req.query.q).toLowerCase()}%`; p.qd = `%${String(req.query.q).replace(/\D/g, '') || '~'}%`; }
    return { r, sql: 'WHERE ' + w.join(' AND ') + us.sql, p };
  }
  const SALES_SELECT = `SELECT s.*, l.name AS lead_name, l.phone, l.source, l.city, u.name AS user_name FROM sales s LEFT JOIN leads l ON l.id = s.lead_id LEFT JOIN users u ON u.id = s.user_id`;
  app.get('/api/sales', wrap(async (req, res) => {
    const { r, sql, p } = salesWhere(req);
    const rows = await db.all(`${SALES_SELECT} ${sql} ORDER BY s.sold_at DESC LIMIT 1000`, p);
    res.json({ range: r, rows });
  }));
  app.get('/api/sales/export.csv', wrap(async (req, res) => {
    const { sql, p } = salesWhere(req);
    const rows = await db.all(`${SALES_SELECT} ${sql} ORDER BY s.sold_at DESC`, p);
    const cols = ['sold_at', 'invoice_no', 'lead_name', 'phone', 'product_name', 'category', 'quantity', 'amount', 'payment_mode', 'payment_status', 'serial_no', 'user_name', 'source', 'city', 'notes'];
    const e = (v) => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sales.csv"');
    res.send('﻿' + [cols.join(',')].concat(rows.map((x) => cols.map((c) => e(x[c])).join(','))).join('\n'));
  }));
  app.put('/api/sales/:id', mgr, wrap(async (req, res) => {
    const b = req.body || {}, set = {};
    for (const f of ['product_name', 'category', 'quantity', 'amount', 'payment_mode', 'payment_status', 'invoice_no', 'serial_no', 'notes', 'user_id']) if (b[f] !== undefined) set[f] = b[f] === '' ? null : b[f];
    if (b.sold_at) set.sold_at = new Date(b.sold_at).toISOString();
    if (set.amount !== undefined && !(Number(set.amount) > 0)) throw L.httpError(400, 'Sale amount is required');
    if (Object.keys(set).length) await db.run(`UPDATE sales SET ${Object.keys(set).map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`, { ...set, id: Number(req.params.id) });
    res.json({ ok: true });
  }));
  app.delete('/api/sales/:id', admin, wrap(async (req, res) => {
    await db.run('DELETE FROM sales WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  }));

  // ---------- PREMIUM ----------
  app.post('/api/leads/:id/premium', wrap(async (req, res) => {
    const lead = await L.getLead(Number(req.params.id));
    if (!lead || (!isMgr(req.user) && lead.assigned_to !== req.user.id)) throw L.httpError(404, 'Lead not found');
    const on = !!req.body.on;
    await L.setPremium(lead, on, req.user.id);
    let push = null;
    if (on) push = await getgabs.push(lead.id, req.user.id);
    res.json({ lead: await L.getLead(lead.id), push });
  }));
  app.post('/api/leads/:id/getgabs', wrap(async (req, res) => {
    const lead = await L.getLead(Number(req.params.id));
    if (!lead || (!isMgr(req.user) && lead.assigned_to !== req.user.id)) throw L.httpError(404, 'Lead not found');
    res.json(await getgabs.push(lead.id, req.user.id));
  }));

  // ---------- PHONE LOOKUP (everyone) — shows who owns a customer ----------
  app.get('/api/lookup', wrap(async (req, res) => {
    const k = phoneKey(req.query.phone);
    if (k.length < 6) return res.json({ found: false });
    const lead = await L.findByPhone(k);
    if (!lead) return res.json({ found: false });
    const full = await L.getLead(lead.id);
    const mine = isMgr(req.user) || full.assigned_to === req.user.id;
    res.json({
      found: true, can_open: mine, lead_id: full.id, name: full.name, phone: mine ? full.phone : full.phone.replace(/\d(?=\d{4})/g, '•'),
      status: full.status, premium: !!full.premium, owner_name: full.assigned_name || null, owner_since: full.owner_since,
      last_contacted_at: full.last_contacted_at, product: full.product, city: full.city,
    });
  }));

  // ---------- LIVE INCOMING CALLS (popup for every agent) ----------
  app.get('/api/live/incoming', wrap(async (req, res) => {
    const since = new Date(Date.now() - 120000).toISOString();
    const rows = await db.all(`SELECT c.id, c.customer_number, c.status, c.created_at, c.lead_id, l.name AS lead_name, l.status AS lead_status, l.premium,
        o.name AS owner_name, l.assigned_to, a.name AS agent_name
      FROM calls c LEFT JOIN leads l ON l.id = c.lead_id LEFT JOIN users o ON o.id = l.assigned_to LEFT JOIN users a ON a.id = c.user_id
      WHERE c.direction = 'inbound' AND c.created_at >= ? ORDER BY c.id DESC LIMIT 10`, [since]);
    res.json(rows.map((r) => ({ ...r, mine: r.assigned_to === req.user.id, can_open: isMgr(req.user) || r.assigned_to === req.user.id })));
  }));

  // ---------- COMMUNICATION HISTORY ----------
  app.get('/api/history', wrap(async (req, res) => {
    const r = resolveRange(req.query, '7d');
    const type = req.query.type || 'all';
    const page = Math.max(1, Number(req.query.page) || 1), per = 50, lim = page * per;
    const mgrUser = isMgr(req.user);
    const uFilter = !mgrUser ? Number(req.user.id) : req.query.user ? Number(req.query.user) : null;
    const q = String(req.query.q || '').trim().toLowerCase(), qd = q.replace(/\D/g, '');
    const out = [];
    const leadQ = q ? ` AND (LOWER(l.name) LIKE @q${qd.length >= 3 ? ' OR l.phone_key LIKE @qd' : ''})` : '';
    const p = { from: r.from, to: r.to, q: `%${q}%`, qd: `%${qd}%`, u: uFilter, lim };
    if (type === 'all' || type === 'calls') {
      const own = uFilter ? (mgrUser ? ' AND c.user_id = @u' : ' AND (c.user_id = @u OR l.assigned_to = @u)') : '';
      const cq = q ? ` AND (LOWER(l.name) LIKE @q${qd.length >= 3 ? ' OR c.customer_number LIKE @qd' : ''})` : '';
      (await db.all(`SELECT c.*, l.name AS lead_name, l.phone AS lead_phone, u.name AS user_name, o.name AS owner_name FROM calls c LEFT JOIN leads l ON l.id = c.lead_id
        LEFT JOIN users u ON u.id = c.user_id LEFT JOIN users o ON o.id = l.assigned_to
        WHERE c.created_at >= @from AND c.created_at < @to${own}${cq} ORDER BY c.created_at DESC LIMIT ${lim}`, p))
        .forEach((c) => out.push({ kind: 'call', at: c.created_at, id: 'c' + c.id, lead_id: c.lead_id, lead_name: c.lead_name, phone: c.customer_number || c.lead_phone,
          title: c.direction === 'inbound' ? 'Incoming call' : 'Outgoing call', outcome: c.status, duration: c.duration, recording: c.recording_url,
          session: c.provider_call_id, agent: c.user_name, owner: c.owner_name, source: c.source }));
    }
    const actTypes = { notes: ['note'], remarks: ['status'], whatsapp: ['whatsapp', 'share'], other: ['system', 'assign', 'followup', 'edit', 'premium'], all: ['note', 'status', 'whatsapp', 'share', 'system', 'assign', 'followup', 'edit', 'premium', 'sale'] }[type];
    if (actTypes) {
      const own = uFilter ? (mgrUser ? ' AND a.user_id = @u' : ' AND (a.user_id = @u OR l.assigned_to = @u)') : '';
      (await db.all(`SELECT a.*, l.name AS lead_name, l.phone, u.name AS user_name FROM activities a JOIN leads l ON l.id = a.lead_id LEFT JOIN users u ON u.id = a.user_id
        WHERE a.created_at >= @from AND a.created_at < @to AND a.type IN (${actTypes.map((t) => `'${t}'`).join(',')})${own}${leadQ} ORDER BY a.created_at DESC LIMIT ${lim}`, p))
        .forEach((a) => out.push({ kind: a.type, at: a.created_at, id: 'a' + a.id, lead_id: a.lead_id, lead_name: a.lead_name, phone: a.phone, status: a.status, note: a.note, agent: a.user_name || 'System' }));
    }
    if (type === 'payments') {
      const own = uFilter ? ' AND s.user_id = @u' : '';
      (await db.all(`SELECT s.*, l.name AS lead_name, l.phone, u.name AS user_name FROM sales s LEFT JOIN leads l ON l.id = s.lead_id LEFT JOIN users u ON u.id = s.user_id
        WHERE s.sold_at >= @from AND s.sold_at < @to${own}${leadQ} ORDER BY s.sold_at DESC LIMIT ${lim}`, p))
        .forEach((s) => out.push({ kind: 'payment', at: s.sold_at, id: 's' + s.id, lead_id: s.lead_id, lead_name: s.lead_name, phone: s.phone, note: `${s.product_name} — ${money(s.amount)}${s.payment_mode ? ' via ' + s.payment_mode : ''} (${s.payment_status})`, agent: s.user_name, amount: s.amount }));
    }
    out.sort((a, b) => (a.at < b.at ? 1 : -1));
    // phones of other executives' customers are masked for sales executives
    if (!mgrUser) out.forEach((o) => { if (o.phone && o.owner && o.agent !== req.user.name && o.owner !== req.user.name) o.phone = String(o.phone).replace(/\d(?=\d{4})/g, '•'); });
    res.json({ range: r, page, rows: out.slice((page - 1) * per, page * per), more: out.length > page * per });
  }));
};
module.exports.attEvent = attEvent;
module.exports.autoLogout = autoLogout;
module.exports.summarise = summarise;
