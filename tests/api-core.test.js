// End-to-end API test. Usage: node e2e.js http://localhost:PORT
const B = process.argv[2];
let T = '', fails = 0, passes = 0;
const ok = (cond, msg) => { if (cond) passes++; else { fails++; console.log('  FAIL: ' + msg); } };
async function api(path, { method, body, token = T, raw } = {}) {
  const r = await fetch(B + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (raw) return r;
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ...((Array.isArray(j) ? { list: j } : j)) };
}
(async () => {
  const h = await api('/api/health');
  console.log('health', JSON.stringify(h));
  let r = await api('/api/login', { body: { username: 'ADMIN', password: 'admin123' } });
  ok(r.token, 'login case-insensitive'); T = r.token;
  ok((await api('/api/login', { body: { username: 'admin', password: 'x' } })).status === 401, 'wrong password rejected');

  for (const [n, u, ph] of [['Priya Sharma', 'priya', '9876500001'], ['Rahul Verma', 'rahul', '9876500002'], ['Sahil Khan', 'sahil', '9876500003']]) {
    r = await api('/api/users', { body: { name: n, username: u, password: 'pass123', phone: ph } });
    ok(r.id, 'create user ' + u);
  }
  ok((await api('/api/users', { body: { name: 'x', username: 'PRIYA', password: 'pass123' } })).status === 409, 'duplicate username blocked');

  const rows = Array.from({ length: 30 }, (_, i) => ({ name: 'Lead ' + i, phone: '98' + String(10000000 + i * 7919).padStart(8, '0'), city: i % 2 ? 'Delhi' : 'Lucknow', source: 'Google Ads', product: 'Laptop' }));
  rows.push({ name: 'Dup', phone: rows[0].phone });
  r = await api('/api/leads/import', { body: { rows } });
  ok(r.created === 30 && r.duplicates === 1, 'import 30 + 1 duplicate: ' + JSON.stringify(r));
  const users = (await api('/api/users')).list;
  const counts = users.filter((u) => u.role === 'agent').map((u) => u.leads);
  ok(counts.every((c) => c === 10), 'round-robin 10/10/10: ' + counts);

  r = await api('/api/leads', { body: { name: 'Amit Kumar', phone: '+91 98100 11111', source: 'Website', priority: 'hot' } });
  ok(r.id && r.status === 'new' && r.next_followup_at, 'create lead');
  const amit = r.id;
  ok((await api('/api/leads', { body: { name: 'x', phone: '9810011111' } })).status === 409, 'duplicate phone blocked');

  r = await api(`/api/leads/${amit}/status`, { body: { status: 'ringing' } });
  ok(r.status === 'ringing' && r.attempts === 1 && r.next_followup_at, 'ringing -> auto retry');
  ok((await api(`/api/leads/${amit}/status`, { body: { status: 'follow_up' } })).status === 400, 'follow_up requires date');
  r = await api(`/api/leads/${amit}/status`, { body: { status: 'interested', note: 'wants i5' } });
  ok(r.status === 'interested' && r.attempts === 0, 'interested resets attempts');
  for (let i = 0; i < 6; i++) r = await api(`/api/leads/${amit}/status`, { body: { status: 'switch_off' } });
  ok(r.status === 'lost' && !r.next_followup_at, 'auto-closed after 6 tries: ' + r.status);

  r = await api(`/api/leads/${amit}/note`, { body: { note: 'Called from shop' } }); ok(r.ok, 'add note');
  r = await api(`/api/leads/${amit}/followup`, { body: { due_at: new Date(Date.now() - 60000).toISOString(), note: 'call now' } });
  ok(r.next_followup_at, 'manual follow-up');
  r = await api(`/api/leads/${amit}`, { method: 'PUT', body: { city: 'Noida', name: 'Amit K' } });
  ok(r.city === 'Noida' && r.name === 'Amit K', 'edit lead');
  const det = await api(`/api/leads/${amit}`);
  ok(det.activities.length >= 10 && det.followups.length > 0, 'lead detail: ' + det.activities.length + ' activities');

  r = await api('/api/leads?q=amit'); ok(r.total === 1, 'search by name (case-insensitive): ' + r.total);
  r = await api('/api/leads?q=98100 11111'); ok(r.total === 1, 'search by phone: ' + r.total);
  r = await api('/api/leads?group=open&sort=name'); ok(r.total === 30, 'filter open leads: ' + r.total);
  r = await api('/api/leads?status=new&followup=overdue'); ok(r.total >= 0, 'filter overdue');
  r = await api('/api/leads/export.csv', { raw: true }); const csv = await r.text(); ok(csv.split('\n').length === 32, 'export csv rows: ' + csv.split('\n').length);

  const ids = (await api('/api/leads?limit=3&sort=created')).rows.map((x) => x.id);
  r = await api('/api/leads/bulk', { body: { ids, action: 'assign', value: users.find((u) => u.username === 'priya').id } }); ok(r.ok, 'bulk assign');
  r = await api('/api/leads/bulk', { body: { ids, action: 'status', value: 'busy' } }); ok(r.ok, 'bulk status');

  // agent permissions
  const AT = (await api('/api/login', { body: { username: 'priya', password: 'pass123' } })).token;
  r = await api('/api/leads?limit=100', { token: AT });
  ok(r.total >= 13 && r.rows.every((x) => x.assigned_name === 'Priya Sharma'), 'agent sees only own leads: ' + r.total);
  const other = (await api('/api/leads?limit=100')).rows.find((x) => x.assigned_name !== 'Priya Sharma');
  ok((await api(`/api/leads/${other.id}`, { token: AT })).status === 404, 'agent blocked from other lead');
  ok((await api('/api/users', { token: AT })).status === 403, 'agent blocked from team');
  r = await api('/api/queue/next', { token: AT }); ok(r.next && r.remaining > 0, 'agent call queue: ' + r.remaining);
  r = await api('/api/followups/due', { token: AT }); ok(Array.isArray(r.due) && typeof r.overdue === 'number', 'reminders: overdue=' + r.overdue);
  r = await api('/api/followups?range=overdue', { token: AT }); ok(Array.isArray(r.list), 'followups list');

  // Kommuno webhook
  const s = await api('/api/settings');
  const tok = s.kommuno.webhookToken;
  r = await (await fetch(`${B}/webhook/kommuno/${tok}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caller_number: '09123456789', agent_number: '9876500001', call_type: 'inbound', call_status: 'missed', call_id: 'k1' }) })).json();
  ok(r.ok && r.created_lead, 'webhook creates inbound lead');
  r = await (await fetch(`${B}/webhook/kommuno/${tok}?CallFrom=09123456789&DialCallStatus=completed&DialCallDuration=45&RecordingUrl=https://x/r.mp3&direction=incoming`)).json();
  ok(r.ok && r.matched.status === 'answered' && !r.created_lead, 'webhook GET answered matches lead');
  ok((await fetch(`${B}/webhook/kommuno/bad`, { method: 'POST' })).status === 403, 'bad webhook token');
  r = await api('/api/webhook-logs'); ok(r.list.length === 2, 'webhook logs');
  r = await api('/api/calls'); ok(r.total >= 2, 'call logs: ' + r.total);

  // settings
  const rules = s.rules; rules.maxAttempts = 5;
  ok((await api('/api/settings/rules', { method: 'PUT', body: { value: rules } })).ok, 'save settings');
  ok((await api('/api/meta')).rules.maxAttempts === 5, 'settings persisted');

  r = await api('/api/dashboard'); ok(r.cards && r.cards.convertedMonth >= 0 && r.byStatus.length, 'dashboard: ' + JSON.stringify(r.cards));
  r = await api('/api/reports'); ok(r.agents && r.daily.length >= 1 && r.newLeads === 32, 'reports: daily=' + JSON.stringify(r.daily) + ' new=' + r.newLeads);
  r = await api('/api/backup', { raw: true }); ok(r.status === 200, 'backup download ' + r.headers.get('content-disposition'));

  r = await api(`/api/users/${users.find((u) => u.username === 'sahil').id}`, { method: 'PUT', body: { active: false, reassign_to: users.find((u) => u.username === 'rahul').id } });
  ok(r.ok, 'deactivate + reassign');
  ok((await api('/api/login', { body: { username: 'sahil', password: 'pass123' } })).status === 401, 'deactivated user cannot log in');
  ok((await api(`/api/leads/${amit}`, { method: 'DELETE' })).ok, 'delete lead');

  console.log(`\n${passes} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
