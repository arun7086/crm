// Shared helpers for route modules
const { setting } = require('./db');
const L = require('./logic');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const isMgr = (u) => u.role === 'admin' || u.role === 'manager';
function mgr(req, res, next) { if (!isMgr(req.user)) return res.status(403).json({ error: 'Only managers/admins can do this' }); next(); }
function admin(req, res, next) { if (req.user.role !== 'admin') return res.status(403).json({ error: 'Only admins can do this' }); next(); }
const inList = (keys) => keys.map((k) => `'${String(k).replace(/'/g, "''")}'`).join(',') || "''";

// Company-timezone helpers
function localMidnight(offsetDays = 0) {
  const l = L.toLocal(new Date());
  l.setUTCHours(0, 0, 0, 0); l.setUTCDate(l.getUTCDate() + offsetDays);
  return L.fromLocal(l);
}
function dayRange(offsetDays = 0) {
  const s = localMidnight(offsetDays);
  return [s.toISOString(), new Date(s.getTime() + 86400000).toISOString()];
}
function parseDateParam(s, endOfDay) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  return L.fromLocal(new Date(Date.UTC(y, m - 1, d + (endOfDay ? 1 : 0)))).toISOString();
}
const localDay = (iso) => L.toLocal(new Date(iso)).toISOString().slice(0, 10);
const localHour = (iso) => L.toLocal(new Date(iso)).getUTCHours();

// Date range from ?range=today|yesterday|7d|week|30d|month|lastmonth|90d|all|custom&from=YYYY-MM-DD&to=YYYY-MM-DD
const LABELS = { today: 'Today', yesterday: 'Yesterday', '7d': 'Last 7 days', week: 'This week', '30d': 'Last 30 days', month: 'This month', lastmonth: 'Last month', '90d': 'Last 90 days', all: 'All time', custom: 'Custom' };
function resolveRange(q, def = '30d') {
  const r = q.range || def;
  let from, to = localMidnight(1);
  const lm = L.toLocal(new Date());
  if (r === 'today') from = localMidnight(0);
  else if (r === 'yesterday') { from = localMidnight(-1); to = localMidnight(0); }
  else if (r === '7d') from = localMidnight(-6);
  else if (r === 'week') { const dow = (lm.getUTCDay() + 6) % 7; from = localMidnight(-dow); }
  else if (r === '30d') from = localMidnight(-29);
  else if (r === '90d') from = localMidnight(-89);
  else if (r === 'month') from = localMidnight(-(lm.getUTCDate() - 1));
  else if (r === 'lastmonth') {
    const first = localMidnight(-(lm.getUTCDate() - 1));
    to = first;
    const p = L.toLocal(new Date(first.getTime() - 86400000));
    from = localMidnight(-(lm.getUTCDate() - 1) - p.getUTCDate());
  } else if (r === 'all') from = new Date('2000-01-01T00:00:00Z');
  else if (r === 'custom') {
    from = new Date(parseDateParam(q.from) || localMidnight(-29).toISOString());
    to = new Date(parseDateParam(q.to || q.from, true) || localMidnight(1).toISOString());
    if (to <= from) to = new Date(from.getTime() + 86400000);
  } else from = localMidnight(-29);
  const len = to - from;
  return {
    key: r, label: LABELS[r] || r, from: from.toISOString(), to: to.toISOString(),
    prevFrom: new Date(from.getTime() - len).toISOString(), prevTo: from.toISOString(),
    days: Math.max(1, Math.round(len / 86400000)),
  };
}

// Lead scope filters shared by dashboards: ?user=&source=&product=&premium=1&campaign=
function leadScope(req, alias = 'l') {
  const q = req.query, where = [], params = {};
  if (!isMgr(req.user)) { where.push(`${alias}.assigned_to = @scope_me`); params.scope_me = req.user.id; }
  else if (q.user === 'none') where.push(`${alias}.assigned_to IS NULL`);
  else if (q.user) { where.push(`${alias}.assigned_to = @scope_user`); params.scope_user = Number(q.user); }
  if (q.source) { where.push(`${alias}.source = @scope_source`); params.scope_source = q.source; }
  if (q.product) { where.push(`${alias}.product = @scope_product`); params.scope_product = q.product; }
  if (q.campaign) { where.push(`${alias}.campaign = @scope_campaign`); params.scope_campaign = q.campaign; }
  if (q.premium === '1') where.push(`${alias}.premium = 1`);
  return { sql: where.length ? ' AND ' + where.join(' AND ') : '', params };
}
// User filter for activity-based numbers (calls, dispositions, sales)
function userScope(req, col) {
  if (!isMgr(req.user)) return { sql: ` AND ${col} = @us_user`, params: { us_user: req.user.id } };
  if (req.query.user && req.query.user !== 'none') return { sql: ` AND ${col} = @us_user`, params: { us_user: Number(req.query.user) } };
  return { sql: '', params: {} };
}

const groups = () => {
  const st = setting('statuses');
  const by = (g) => st.filter((s) => (s.group || 'open') === g).map((s) => s.key);
  return { st, open: by('open'), won: by('won'), closed: by('closed'), invalid: by('invalid'), unanswered: st.filter((s) => s.unanswered).map((s) => s.key) };
};
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const change = (cur, prev) => (prev ? Math.round(((cur - prev) / prev) * 1000) / 10 : (cur ? 100 : 0));

module.exports = { wrap, isMgr, mgr, admin, inList, dayRange, parseDateParam, resolveRange, leadScope, userScope, groups, pct, change, localDay, localHour, localMidnight };
