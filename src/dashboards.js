// Dashboard APIs. Every endpoint accepts:
//   ?range=today|yesterday|7d|week|30d|month|lastmonth|90d|all|custom&from=YYYY-MM-DD&to=YYYY-MM-DD
//   &user=<id> &source= &product= &campaign= &premium=1
// Sales executives always see only their own numbers.
const { db, setting } = require('./db');
const { wrap, isMgr, resolveRange, leadScope, userScope, groups, pct, change, localDay, localHour, localMidnight } = require('./common');

const DAY = 86400000;
const inR = (iso, from, to) => iso && iso >= from && iso < to;
const countBy = (rows, f) => { const m = {}; rows.forEach((r) => { const k = f(r); m[k] = (m[k] || 0) + 1; }); return m; };
const toList = (m, total) => Object.entries(m).map(([k, c]) => ({ key: k, c, pct: pct(c, total) })).sort((a, b) => b.c - a.c);
function daysBetween(from, to, max = 400) {
  const out = []; let t = new Date(from).getTime();
  const end = new Date(to).getTime();
  while (t < end && out.length < max) { out.push(localDay(new Date(t).toISOString())); t += DAY; }
  return [...new Set(out)];
}

async function scopedLeads(req, cols = 'l.id, l.status, l.source, l.campaign, l.product, l.city, l.state, l.priority, l.premium, l.assigned_to, l.created_at, l.updated_at, l.status_changed_at, l.last_contacted_at, l.total_calls, l.attempts, l.name, l.email, l.company, l.phone') {
  const s = leadScope(req);
  return db.all(`SELECT ${cols} FROM leads l WHERE 1 = 1${s.sql}`, s.params);
}
async function usersList(req) {
  const all = await db.all('SELECT id, name, role, active, presence, presence_reason, presence_since, last_login_at, phone FROM users ORDER BY name');
  if (!isMgr(req.user)) return all.filter((u) => u.id === req.user.id);
  if (req.query.user && req.query.user !== 'none') return all.filter((u) => u.id === Number(req.query.user));
  return all.filter((u) => u.active || u.role === 'agent');
}

module.exports = function register(app) {
  // ===================== SALES DASHBOARD =====================
  app.get('/api/dash/sales', wrap(async (req, res) => {
    const r = resolveRange(req.query, '30d');
    const G = groups();
    const grp = (k) => (G.won.includes(k) ? 'won' : G.closed.includes(k) ? 'closed' : G.invalid.includes(k) ? 'invalid' : 'open');
    const leads = await scopedLeads(req);
    const cur = leads.filter((l) => inR(l.created_at, r.from, r.to));
    const prev = leads.filter((l) => inR(l.created_at, r.prevFrom, r.prevTo));
    const tally = (list) => ({
      total: list.length, new: list.filter((l) => l.status === 'new').length,
      progress: list.filter((l) => grp(l.status) === 'open' && l.status !== 'new').length,
      converted: list.filter((l) => grp(l.status) === 'won').length,
      lost: list.filter((l) => grp(l.status) === 'closed').length,
      invalid: list.filter((l) => grp(l.status) === 'invalid').length,
    });
    const a = tally(cur), b = tally(prev);
    const cards = Object.fromEntries(Object.keys(a).map((k) => [k, { v: a[k], change: change(a[k], b[k]) }]));
    const now = Date.now();
    const open = leads.filter((l) => grp(l.status) === 'open');
    const lastTouch = (l) => new Date(l.last_contacted_at || l.created_at).getTime();
    const notContacted3 = open.filter((l) => now - lastTouch(l) > 3 * DAY).length;
    const notContacted30 = open.filter((l) => now - lastTouch(l) > 30 * DAY).length;
    const won = cur.filter((l) => grp(l.status) === 'won');
    const convDays = won.map((l) => (new Date(l.status_changed_at || l.updated_at) - new Date(l.created_at)) / DAY).filter((x) => x >= 0);
    const avgConversionDays = convDays.length ? Math.round((convDays.reduce((x, y) => x + y, 0) / convDays.length) * 10) / 10 : null;

    // targets: this calendar month
    const lm = new Date(); const monthStart = localMidnight(-(new Date(lm.getTime() + 330 * 60000).getUTCDate() - 1)).toISOString();
    const us = userScope(req, 's.user_id');
    const mSales = await db.get(`SELECT COUNT(*) AS n, COALESCE(SUM(s.amount), 0) AS amt FROM sales s WHERE s.sold_at >= @m${us.sql}`, { m: monthStart, ...us.params });
    const t = setting('targets');
    const usA = userScope(req, 'a.user_id');
    const ls = leadScope(req);
    const mConv = await db.get(`SELECT COUNT(DISTINCT a.lead_id) AS c FROM activities a JOIN leads l ON l.id = a.lead_id WHERE a.type = 'status' AND a.status IN (${G.won.map((k) => `'${k}'`).join(',') || "''"}) AND a.created_at >= @m${ls.sql}`, { m: monthStart, ...ls.params });
    const goal = {
      salesAmount: mSales.amt, salesTarget: t.monthlySales || 0, salesPct: pct(mSales.amt, t.monthlySales || 0), orders: mSales.n,
      conversions: mConv.c, conversionsTarget: t.monthlyConversions || 0, conversionsPct: pct(mConv.c, t.monthlyConversions || 0),
    };

    // trend: new leads by created day; converted/lost by status-change activity day
    const acts = await db.all(`SELECT a.status, a.created_at FROM activities a JOIN leads l ON l.id = a.lead_id WHERE a.type = 'status' AND a.created_at >= @from AND a.created_at < @to${ls.sql}`, { from: r.from, to: r.to, ...ls.params });
    const days = daysBetween(r.from, r.to, 400);
    const monthly = days.length > 62;
    const bucket = (iso) => (monthly ? localDay(iso).slice(0, 7) : localDay(iso));
    const labels = monthly ? [...new Set(days.map((d) => d.slice(0, 7)))] : days;
    const mk = () => Object.fromEntries(labels.map((d) => [d, 0]));
    const tn = mk(), tc = mk(), tl = mk();
    cur.forEach((l) => { const k = bucket(l.created_at); if (k in tn) tn[k]++; });
    acts.forEach((x) => { const k = bucket(x.created_at); if (G.won.includes(x.status) && k in tc) tc[k]++; if (G.closed.includes(x.status) && k in tl) tl[k]++; });
    const trend = { labels, monthly, series: [{ name: 'New leads', values: labels.map((d) => tn[d]) }, { name: 'Converted', values: labels.map((d) => tc[d]) }, { name: 'Lost', values: labels.map((d) => tl[d]) }] };

    // top performers
    const users = await usersList(req);
    const disp = await db.all(`SELECT a.user_id, a.status, a.lead_id FROM activities a JOIN leads l ON l.id = a.lead_id WHERE a.type = 'status' AND a.created_at >= @from AND a.created_at < @to${ls.sql}`, { from: r.from, to: r.to, ...ls.params });
    const sales = await db.all(`SELECT s.user_id, s.amount FROM sales s WHERE s.sold_at >= @from AND s.sold_at < @to${us.sql}`, { from: r.from, to: r.to, ...us.params });
    const perf = users.map((u) => {
      const mine = disp.filter((d) => d.user_id === u.id);
      const newLeads = cur.filter((l) => l.assigned_to === u.id).length;
      const converted = new Set(mine.filter((d) => G.won.includes(d.status)).map((d) => d.lead_id)).size;
      const sa = sales.filter((s) => s.user_id === u.id);
      return { id: u.id, name: u.name, new_leads: newLeads, calls: mine.length, connected: mine.filter((d) => !G.unanswered.includes(d.status)).length,
        converted, sales_count: sa.length, sales_amount: sa.reduce((x, y) => x + Number(y.amount || 0), 0), conversion: pct(converted, newLeads) };
    }).filter((p) => p.new_leads || p.calls || p.sales_count).sort((x, y) => y.sales_amount - x.sales_amount || y.converted - x.converted || y.calls - x.calls);

    // follow-ups
    const fus = await db.all(`SELECT f.due_at, l.status FROM followups f JOIN leads l ON l.id = f.lead_id WHERE f.done = 0${ls.sql}`, ls.params);
    const nowIso = new Date().toISOString(), tEnd = localMidnight(1).toISOString(), tStart = localMidnight(0).toISOString();
    const overdueF = fus.filter((f) => f.due_at < nowIso);
    const followups = {
      total: fus.length, overdue: overdueF.length, today: fus.filter((f) => f.due_at >= nowIso && f.due_at < tEnd).length,
      dueTodayAll: fus.filter((f) => f.due_at >= tStart && f.due_at < tEnd).length, upcoming: fus.filter((f) => f.due_at >= tEnd).length,
      overdueByStatus: toList(countBy(overdueF, (f) => f.status), overdueF.length),
    };
    res.json({
      range: r, cards, notContacted3, notContacted30, conversionRate: pct(a.converted, a.total), avgConversionDays, goal, trend,
      byStatus: toList(countBy(cur, (l) => l.status), cur.length), bySource: toList(countBy(cur, (l) => l.source || 'Unknown'), cur.length),
      byProduct: toList(countBy(cur, (l) => l.product || 'Not set'), cur.length), performers: perf, followups,
    });
  }));

  // ===================== OVERALL DASHBOARD =====================
  app.get('/api/dash/overall', wrap(async (req, res) => {
    const r = resolveRange(req.query, 'all');
    const G = groups();
    const grp = (k) => (G.won.includes(k) ? 'won' : G.closed.includes(k) ? 'closed' : G.invalid.includes(k) ? 'invalid' : 'open');
    const all = await scopedLeads(req);
    const leads = all.filter((l) => inR(l.created_at, r.from, r.to));
    const now = Date.now();
    const open = leads.filter((l) => grp(l.status) === 'open');
    const F = ['name', 'phone', 'email', 'company', 'city', 'state', 'source', 'product'];
    const filled = (l) => F.filter((f) => l[f] && String(l[f]).trim()).length;
    const full = leads.filter((l) => filled(l) === F.length).length;
    const fillAvg = leads.length ? pct(leads.reduce((x, l) => x + filled(l), 0), leads.length * F.length) : 0;
    const missing = Object.fromEntries(F.map((f) => [f, leads.filter((l) => !(l[f] && String(l[f]).trim())).length]));

    // monthly capture (last 12 months, independent of range)
    const months = []; { const d = new Date(); for (let i = 11; i >= 0; i--) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 15)); months.push(x.toISOString().slice(0, 7)); } }
    const mser = (pred) => months.map((m) => all.filter((l) => localDay(l.created_at).startsWith(m) && pred(l)).length);
    const last30 = daysBetween(localMidnight(-29).toISOString(), localMidnight(1).toISOString());
    const dser = (pred) => last30.map((d) => all.filter((l) => localDay(l.created_at) === d && pred(l)).length);
    const prioName = (p) => (p === 'hot' ? 'hot' : p === 'low' ? 'cold' : 'warm');
    res.json({
      range: r,
      cards: {
        total: leads.length, hot: leads.filter((l) => l.priority === 'hot').length, warm: leads.filter((l) => !l.priority || l.priority === 'normal').length,
        cold: leads.filter((l) => l.priority === 'low').length, converted: leads.filter((l) => grp(l.status) === 'won').length,
        premium: leads.filter((l) => l.premium).length, open: open.length,
      },
      health: {
        needsConnection: open.filter((l) => G.unanswered.includes(l.status) || l.status === 'callback' || l.status === 'new').length,
        noFollowup: open.filter((l) => now - new Date(l.updated_at).getTime() > 7 * DAY).length,
        dormant: open.filter((l) => now - new Date(l.created_at).getTime() > 30 * DAY && l.total_calls > 0).length,
      },
      quality: { full, infoLess: leads.length - full, fillRate: fillAvg, missing, total: leads.length },
      monthly: { labels: months, series: [
        { name: 'All leads', values: mser(() => true) }, { name: 'Hot', values: mser((l) => l.priority === 'hot') },
        { name: 'Converted', values: mser((l) => grp(l.status) === 'won') }, { name: 'Lost', values: mser((l) => grp(l.status) === 'closed') },
        { name: 'Invalid', values: mser((l) => grp(l.status) === 'invalid') }, { name: 'Premium', values: mser((l) => l.premium) }] },
      last30: { labels: last30, series: [{ name: 'All leads', values: dser(() => true) }, { name: 'Converted', values: dser((l) => grp(l.status) === 'won') }, { name: 'Hot', values: dser((l) => l.priority === 'hot') }] },
      pipeline: { labels: months, series: [
        { name: 'Needs connection', values: mser((l) => grp(l.status) === 'open' && (G.unanswered.includes(l.status) || l.status === 'new')) },
        { name: 'In progress', values: mser((l) => grp(l.status) === 'open') }, { name: 'Converted', values: mser((l) => grp(l.status) === 'won') }] },
      byPriority: toList(countBy(leads, (l) => prioName(l.priority)), leads.length),
      byStatus: toList(countBy(leads, (l) => l.status), leads.length),
      byState: toList(countBy(leads, (l) => (l.state || '').trim() || 'Unknown'), leads.length).slice(0, 12),
      byCity: toList(countBy(leads, (l) => (l.city || '').trim() || 'Unknown'), leads.length).slice(0, 12),
      bySource: toList(countBy(leads, (l) => l.source || 'Unknown'), leads.length),
    });
  }));

  // ===================== DISPOSITION =====================
  app.get('/api/dash/disposition', wrap(async (req, res) => {
    const r = resolveRange(req.query, 'all');
    const st = setting('statuses');
    const leads = (await scopedLeads(req, 'l.id, l.status, l.status_changed_at, l.updated_at, l.created_at')).filter((l) => inR(l.created_at, r.from, r.to));
    const now = Date.now();
    const total = leads.length;
    const out = {};
    for (const g of ['open', 'won', 'closed', 'invalid']) {
      const defs = st.filter((s) => (s.group || 'open') === g);
      const inG = leads.filter((l) => defs.some((d) => d.key === l.status));
      const statuses = defs.map((d) => {
        const ls = inG.filter((l) => l.status === d.key);
        const ages = ls.map((l) => (now - new Date(l.status_changed_at || l.updated_at).getTime()) / DAY);
        const sla = d.slaDays || (g === 'open' ? (d.retryMinutes ? 1 : d.requireDate ? 2 : 1) : null);
        const overdue = sla ? ages.filter((x) => x > sla).length : 0;
        return { key: d.key, label: d.label, color: d.color, c: ls.length, pct: pct(ls.length, inG.length), slaDays: sla,
          avgDays: ages.length ? Math.round((ages.reduce((x, y) => x + y, 0) / ages.length) * 10) / 10 : 0,
          overdue, within: ls.length - overdue, overduePct: pct(overdue, ls.length) };
      }).filter((s) => s.c > 0 || g === 'open');
      const od = statuses.reduce((x, s) => x + s.overdue, 0);
      out[g] = { c: inG.length, pct: pct(inG.length, total), statuses, overdue: od, within: inG.length - od,
        avgDays: statuses.length ? Math.round((statuses.reduce((x, s) => x + s.avgDays * s.c, 0) / Math.max(1, inG.length)) * 10) / 10 : 0 };
    }
    // statuses no longer configured
    const known = new Set(st.map((s) => s.key));
    const other = leads.filter((l) => !known.has(l.status));
    res.json({ range: r, total, groups: out, other: toList(countBy(other, (l) => l.status), other.length) });
  }));

  // ===================== TEAM DASHBOARD =====================
  app.get('/api/dash/team', wrap(async (req, res) => {
    const r = resolveRange(req.query, 'today');
    const G = groups();
    const grp = (k) => (G.won.includes(k) ? 'won' : G.closed.includes(k) ? 'closed' : G.invalid.includes(k) ? 'invalid' : 'open');
    const users = await usersList(req);
    const ids = users.map((u) => u.id);
    if (!ids.length) return res.json({ range: r, users: [], totals: {} });
    const idl = ids.join(',');
    const P = { from: r.from, to: r.to };
    const [owned, acts, calls, sales, fus, att] = await Promise.all([
      db.all(`SELECT assigned_to, status, created_at FROM leads WHERE assigned_to IN (${idl})`),
      db.all(`SELECT user_id, status, lead_id, type FROM activities WHERE user_id IN (${idl}) AND created_at >= @from AND created_at < @to AND type IN ('status', 'note', 'share')`, P),
      db.all(`SELECT user_id, direction, status, duration, source, created_at FROM calls WHERE user_id IN (${idl}) AND created_at >= @from AND created_at < @to`, P),
      db.all(`SELECT user_id, amount FROM sales WHERE user_id IN (${idl}) AND sold_at >= @from AND sold_at < @to`, P),
      db.all(`SELECT l.assigned_to, f.due_at FROM followups f JOIN leads l ON l.id = f.lead_id WHERE f.done = 0 AND l.assigned_to IN (${idl})`),
      db.all(`SELECT * FROM attendance WHERE user_id IN (${idl}) AND at >= @from AND at < @to ORDER BY at`, P),
    ]);
    const { summarise } = require('./features');
    const attDays = summarise(att);
    const nowIso = new Date().toISOString(), tEnd = localMidnight(1).toISOString();
    const days = daysBetween(r.from, r.to, 120);
    const rows = users.map((u) => {
      const own = owned.filter((l) => l.assigned_to === u.id);
      const a = acts.filter((x) => x.user_id === u.id);
      const st = a.filter((x) => x.type === 'status');
      const c = calls.filter((x) => x.user_id === u.id);
      const s = sales.filter((x) => x.user_id === u.id);
      const f = fus.filter((x) => x.assigned_to === u.id);
      const ad = attDays.filter((x) => x.user_id === u.id);
      const converted = new Set(st.filter((x) => G.won.includes(x.status)).map((x) => x.lead_id)).size;
      const connected = st.filter((x) => !G.unanswered.includes(x.status)).length;
      const byDay = Object.fromEntries(days.map((d) => [d, 0]));
      c.forEach((x) => { const d = localDay(x.created_at); if (d in byDay) byDay[d]++; });
      return {
        id: u.id, name: u.name, role: u.role, active: !!u.active, presence: u.presence, presence_reason: u.presence_reason, presence_since: u.presence_since, last_login_at: u.last_login_at,
        owned: own.length, new_leads: own.filter((l) => inR(l.created_at, r.from, r.to)).length,
        mix: { open: own.filter((l) => grp(l.status) === 'open').length, won: own.filter((l) => grp(l.status) === 'won').length, closed: own.filter((l) => grp(l.status) === 'closed').length, invalid: own.filter((l) => grp(l.status) === 'invalid').length },
        dispositions: st.length, connected, converted, notes: a.filter((x) => x.type === 'note').length, shares: a.filter((x) => x.type === 'share').length,
        calls: c.length, inbound: c.filter((x) => x.direction === 'inbound').length, outbound: c.filter((x) => x.direction !== 'inbound').length,
        answered: c.filter((x) => x.status === 'answered').length, missed: c.filter((x) => ['missed', 'busy', 'failed'].includes(x.status)).length,
        talk_seconds: c.reduce((x, y) => x + (Number(y.duration) || 0), 0),
        total_calls: c.length + st.filter(() => true).length - 0, // shown separately in UI
        sales_count: s.length, sales_amount: s.reduce((x, y) => x + Number(y.amount || 0), 0),
        conversion: pct(converted, Math.max(connected, 0)),
        overdue: f.filter((x) => x.due_at < nowIso).length, due_today: f.filter((x) => x.due_at >= nowIso && x.due_at < tEnd).length,
        attendance: {
          first_login: ad.length ? ad.map((d) => d.first_login).filter(Boolean).sort()[0] || null : null,
          last_logout: ad.length ? ad.map((d) => d.last_logout).filter(Boolean).sort().slice(-1)[0] || null : null,
          logins: ad.reduce((x, d) => x + d.logins, 0), breaks: ad.reduce((x, d) => x + d.break_count, 0),
          break_minutes: ad.reduce((x, d) => x + d.break_minutes, 0), work_minutes: ad.reduce((x, d) => x + d.work_minutes, 0),
          days_present: ad.filter((d) => d.logins).length,
        },
        daily: days.map((d) => byDay[d]),
      };
    }).sort((x, y) => (y.dispositions + y.calls) - (x.dispositions + x.calls));
    rows.forEach((x) => delete x.total_calls);
    const sum = (k) => rows.reduce((a, b) => a + (b[k] || 0), 0);
    const totals = Object.fromEntries(['owned', 'new_leads', 'dispositions', 'connected', 'converted', 'calls', 'inbound', 'outbound', 'answered', 'missed', 'talk_seconds', 'sales_count', 'sales_amount', 'overdue', 'due_today', 'shares'].map((k) => [k, sum(k)]));
    res.json({ range: r, days, users: rows, totals });
  }));

  // ===================== CALLS DASHBOARD =====================
  app.get('/api/dash/calls', wrap(async (req, res) => {
    const r = resolveRange(req.query, 'today');
    const G = groups();
    const us = userScope(req, 'c.user_id');
    const calls = await db.all(`SELECT c.id, c.user_id, c.direction, c.status, c.duration, c.source, c.created_at, c.customer_number, c.lead_id, u.name AS user_name, l.name AS lead_name, o.name AS owner_name
      FROM calls c LEFT JOIN users u ON u.id = c.user_id LEFT JOIN leads l ON l.id = c.lead_id LEFT JOIN users o ON o.id = l.assigned_to
      WHERE c.created_at >= @from AND c.created_at < @to${us.sql} ORDER BY c.created_at`, { from: r.from, to: r.to, ...us.params });
    const usA = userScope(req, 'a.user_id');
    const disp = await db.all(`SELECT a.user_id, a.status, a.created_at, u.name AS user_name FROM activities a LEFT JOIN users u ON u.id = a.user_id WHERE a.type = 'status' AND a.created_at >= @from AND a.created_at < @to${usA.sql}`, { from: r.from, to: r.to, ...usA.params });
    const ans = calls.filter((c) => c.status === 'answered');
    const talk = calls.reduce((x, c) => x + (Number(c.duration) || 0), 0);
    // missed incoming calls not yet called back
    const later = await db.all(`SELECT customer_number, created_at, direction, status FROM calls WHERE created_at >= @from ORDER BY created_at`, { from: r.from });
    const { phoneKey } = require('./db');
    const missedIn = calls.filter((c) => c.direction === 'inbound' && c.status !== 'answered');
    const notCalledBack = missedIn.filter((m) => !later.some((x) => x.created_at > m.created_at && phoneKey(x.customer_number) === phoneKey(m.customer_number) && (x.direction !== 'inbound' || x.status === 'answered')));
    const seen = new Set();
    const ncb = notCalledBack.reverse().filter((m) => { const k = phoneKey(m.customer_number); if (seen.has(k)) return false; seen.add(k); return true; });
    const hours = Array.from({ length: 24 }, () => ({ in: 0, out: 0, disp: 0 }));
    calls.forEach((c) => hours[localHour(c.created_at)][c.direction === 'inbound' ? 'in' : 'out']++);
    disp.forEach((d) => hours[localHour(d.created_at)].disp++);
    const days = daysBetween(r.from, r.to, 120);
    const byDay = days.map((d) => ({ d, calls: calls.filter((c) => localDay(c.created_at) === d).length, disp: disp.filter((x) => localDay(x.created_at) === d).length }));
    const agents = {};
    const A = (id, name) => (agents[id || 0] = agents[id || 0] || { id, name: name || 'Not assigned', calls: 0, inbound: 0, outbound: 0, answered: 0, missed: 0, talk: 0, dispositions: 0, connected: 0 });
    calls.forEach((c) => { const a = A(c.user_id, c.user_name); a.calls++; a[c.direction === 'inbound' ? 'inbound' : 'outbound']++; if (c.status === 'answered') a.answered++; if (['missed', 'busy', 'failed'].includes(c.status)) a.missed++; a.talk += Number(c.duration) || 0; });
    disp.forEach((d) => { const a = A(d.user_id, d.user_name); a.dispositions++; if (!G.unanswered.includes(d.status)) a.connected++; });
    res.json({
      range: r,
      cards: {
        total: calls.length, inbound: calls.filter((c) => c.direction === 'inbound').length, outbound: calls.filter((c) => c.direction !== 'inbound').length,
        answered: ans.length, missed: calls.filter((c) => ['missed', 'busy', 'failed'].includes(c.status)).length, talk_seconds: talk,
        avg_seconds: ans.length ? Math.round(ans.reduce((x, c) => x + (Number(c.duration) || 0), 0) / ans.length) : 0,
        dispositions: disp.length, connected: disp.filter((d) => !G.unanswered.includes(d.status)).length, not_called_back: ncb.length,
      },
      hours, byDay, agents: Object.values(agents).sort((a, b) => (b.calls + b.dispositions) - (a.calls + a.dispositions)),
      outcomes: toList(countBy(disp, (d) => d.status), disp.length), callStatus: toList(countBy(calls, (c) => c.status || 'unknown'), calls.length),
      notCalledBack: ncb.slice(0, 50),
    });
  }));

  // ===================== CAMPAIGNS / SOURCES =====================
  app.get('/api/dash/campaigns', wrap(async (req, res) => {
    const r = resolveRange(req.query, 'all');
    const G = groups();
    const grp = (k) => (G.won.includes(k) ? 'won' : G.closed.includes(k) ? 'closed' : G.invalid.includes(k) ? 'invalid' : 'open');
    const leads = (await scopedLeads(req)).filter((l) => inR(l.created_at, r.from, r.to));
    const ids = leads.map((l) => l.id);
    const sales = ids.length ? await db.all(`SELECT lead_id, amount FROM sales WHERE lead_id IN (${ids.join(',')})`) : [];
    const salesBy = {}; sales.forEach((s) => (salesBy[s.lead_id] = (salesBy[s.lead_id] || 0) + Number(s.amount || 0)));
    const build = (keyFn) => {
      const m = {};
      leads.forEach((l) => {
        const k = keyFn(l);
        const x = (m[k] = m[k] || { key: k, leads: 0, open: 0, won: 0, closed: 0, invalid: 0, premium: 0, revenue: 0, mix: {} });
        x.leads++; x[grp(l.status)]++; if (l.premium) x.premium++; x.revenue += salesBy[l.id] || 0; x.mix[l.status] = (x.mix[l.status] || 0) + 1;
      });
      return Object.values(m).map((x) => ({ ...x, conversion: pct(x.won, x.leads), validPct: pct(x.leads - x.invalid, x.leads) })).sort((a, b) => b.leads - a.leads);
    };
    res.json({ range: r, total: leads.length, sources: build((l) => l.source || 'Unknown'), campaigns: build((l) => (l.campaign ? `${l.source || 'Unknown'} · ${l.campaign}` : null) || '—').filter((c) => c.key !== '—') });
  }));

  // ===================== SALES HISTORY DASHBOARD =====================
  app.get('/api/dash/saleshistory', wrap(async (req, res) => {
    const r = resolveRange(req.query, 'month');
    const us = userScope(req, 's.user_id');
    const extra = []; const P = { ...us.params };
    if (req.query.source) { extra.push('l.source = @src'); P.src = req.query.source; }
    if (req.query.product) { extra.push('l.product = @prod'); P.prod = req.query.product; }
    const ex = (extra.length ? ' AND ' + extra.join(' AND ') : '') + us.sql;
    const q = (from, to) => db.all(`SELECT s.*, l.name AS lead_name, l.phone, l.source, l.city, u.name AS user_name FROM sales s LEFT JOIN leads l ON l.id = s.lead_id LEFT JOIN users u ON u.id = s.user_id
      WHERE s.sold_at >= @from AND s.sold_at < @to${ex} ORDER BY s.sold_at DESC`, { from, to, ...P });
    const [cur, prev] = await Promise.all([q(r.from, r.to), q(r.prevFrom, r.prevTo)]);
    const sum = (l) => l.reduce((x, s) => x + Number(s.amount || 0), 0);
    const units = (l) => l.reduce((x, s) => x + Number(s.quantity || 1), 0);
    const agg = (f) => {
      const m = {};
      cur.forEach((s) => { const k = f(s) || 'Not set'; const x = (m[k] = m[k] || { key: k, orders: 0, units: 0, revenue: 0 }); x.orders++; x.units += Number(s.quantity || 1); x.revenue += Number(s.amount || 0); });
      const tot = sum(cur);
      return Object.values(m).map((x) => ({ ...x, pct: pct(x.revenue, tot) })).sort((a, b) => b.revenue - a.revenue);
    };
    const days = daysBetween(r.from, r.to, 400);
    const monthly = days.length > 62;
    const labels = monthly ? [...new Set(days.map((d) => d.slice(0, 7)))] : days;
    const byLabel = Object.fromEntries(labels.map((d) => [d, { revenue: 0, orders: 0 }]));
    cur.forEach((s) => { const k = monthly ? localDay(s.sold_at).slice(0, 7) : localDay(s.sold_at); if (byLabel[k]) { byLabel[k].revenue += Number(s.amount || 0); byLabel[k].orders++; } });
    const t = setting('targets');
    res.json({
      range: r,
      cards: {
        revenue: { v: sum(cur), change: change(sum(cur), sum(prev)) }, orders: { v: cur.length, change: change(cur.length, prev.length) },
        units: { v: units(cur), change: change(units(cur), units(prev)) },
        avg: { v: cur.length ? Math.round(sum(cur) / cur.length) : 0, change: change(cur.length ? sum(cur) / cur.length : 0, prev.length ? sum(prev) / prev.length : 0) },
        pending: { v: cur.filter((s) => s.payment_status !== 'paid').reduce((x, s) => x + Number(s.amount || 0), 0), n: cur.filter((s) => s.payment_status !== 'paid').length },
      },
      target: t.monthlySales || 0,
      trend: { labels, monthly, revenue: labels.map((d) => byLabel[d].revenue), orders: labels.map((d) => byLabel[d].orders) },
      byCategory: agg((s) => s.category), byProduct: agg((s) => s.product_name).slice(0, 15), byExecutive: agg((s) => s.user_name),
      byPayment: agg((s) => s.payment_mode), byStatus: agg((s) => s.payment_status), bySource: agg((s) => s.source), byCity: agg((s) => s.city).slice(0, 10),
      recent: cur.slice(0, 25),
    });
  }));
};
