// v2 feature tests. Usage: node e2e2.js http://localhost:PORT  (run on a fresh database)
const http = require('http');
const B = process.argv[2];
let T = '', fails = 0, passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails++; console.log('  FAIL: ' + m); } };
async function api(path, { method, body, token = T, raw, headers } = {}) {
  const isBuf = Buffer.isBuffer(body);
  const r = await fetch(B + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(isBuf ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(headers || {}) }, body: body ? (isBuf ? body : JSON.stringify(body)) : undefined });
  if (raw) return r;
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ...(Array.isArray(j) ? { list: j } : j) };
}
const login = async (u, p) => (await api('/api/login', { body: { username: u, password: p }, token: '' })).token;

(async () => {
  // mock GetGabs API
  let got = null;
  const mock = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { got = { url: q.url, auth: q.headers.authorization, body: b }; r.setHeader('Content-Type', 'application/json'); r.end('{"status":"success"}'); }); }).listen(3999);

  T = await login('admin', 'admin123');
  const mk = async (name, username, role = 'agent', phone) => (await api('/api/users', { body: { name, username, password: 'pass123', role, phone } })).id;
  const priya = await mk('Priya', 'priya', 'agent', '9876500001');
  const rahul = await mk('Rahul', 'rahul', 'agent', '9876500002');
  const mgrId = await mk('Meena', 'meena', 'manager');
  const PT = await login('priya', 'pass123'), RT = await login('rahul', 'pass123'), MT = await login('meena', 'pass123');

  // ---- owner lock ----
  let r = await api('/api/leads', { body: { name: 'Amit', phone: '9810011111', assigned_to: priya, company: 'Amit Traders', state: 'Delhi', campaign: 'Diwali Sale' } });
  const amit = r.id; ok(r.assigned_to === priya && r.company === 'Amit Traders' && r.owner_since, 'lead created with owner + new fields');
  ok((await api(`/api/leads/${amit}`, { method: 'PUT', body: { assigned_to: rahul }, token: MT })).status === 403, 'manager cannot change existing owner');
  ok((await api(`/api/leads/${amit}`, { method: 'PUT', body: { assigned_to: rahul }, token: PT })).status === 403, 'executive cannot change owner');
  r = await api('/api/leads/bulk', { body: { ids: [amit], action: 'assign', value: rahul }, token: MT });
  ok(r.skipped === 1, 'manager bulk-assign skips owned lead');
  r = await api(`/api/leads/${amit}`, { method: 'PUT', body: { assigned_to: rahul } });
  ok(r.assigned_to === rahul, 'admin can change owner');
  await api(`/api/leads/${amit}`, { method: 'PUT', body: { assigned_to: priya } });
  const un = (await api('/api/leads', { body: { name: 'Unassigned', phone: '9810022222', assigned_to: '' } })).id;
  // (auto-assign gives it to someone; make one truly unassigned via admin)
  await api(`/api/leads/${un}`, { method: 'PUT', body: { assigned_to: null } });
  r = await api(`/api/leads/${un}`, { method: 'PUT', body: { assigned_to: rahul }, token: MT });
  ok(r.assigned_to === rahul, 'manager can assign an unassigned lead');

  // ---- Kommuno repeat caller keeps owner ----
  const s = await api('/api/settings');
  const kt = s.kommuno.webhookToken;
  r = await (await fetch(`${B}/webhook/kommuno/${kt}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caller_number: '09810011111', agent_number: '9876500002', call_type: 'inbound', call_status: 'answered', duration: 40, call_id: 'x1' }) })).json();
  ok(r.ok && !r.created_lead && r.lead_id === amit && r.owner?.name === 'Priya', 'repeat caller -> same lead, owner Priya: ' + JSON.stringify(r.owner));
  ok((await api(`/api/leads/${amit}`)).lead.assigned_to === priya, 'owner unchanged after another agent picked up');
  r = await (await fetch(`${B}/webhook/kommuno/${kt}/owner?phone=9810011111`)).json();
  ok(r.found && r.owner_name === 'Priya' && r.agent_number === '9876500001', 'IVR owner lookup: ' + JSON.stringify(r));
  ok((await (await fetch(`${B}/webhook/kommuno/${kt}/owner?phone=9810011111&format=text`)).text()) === '9876500001', 'owner lookup plain text');
  r = await api('/api/live/incoming', { token: RT });
  ok(r.list.length >= 1 && r.list[0].owner_name === 'Priya' && r.list[0].can_open === false, 'live incoming popup shows owner to other agent');
  r = await api('/api/lookup?phone=9810011111', { token: RT });
  ok(r.found && r.owner_name === 'Priya' && !r.can_open && r.phone.includes('•'), 'phone lookup for non-owner shows owner, masks number');

  // ---- Premium + GetGabs ----
  const g = s.getgabs;
  await api('/api/settings/getgabs', { method: 'PUT', body: { value: { ...g, enabled: true, url: 'http://localhost:3999/api/contact?x={{phone}}', apiKey: 'SECRET1', successContains: 'success' } } });
  r = await api(`/api/leads/${amit}/premium`, { body: { on: true }, token: PT });
  ok(r.lead.premium === 1 && r.push?.ok, 'mark premium + pushed to GetGabs: ' + JSON.stringify(r.push));
  ok(got && got.auth === 'Bearer SECRET1' && JSON.parse(got.body).phone === '919810011111' && JSON.parse(got.body).attributes.owner === 'Priya', 'GetGabs received phone/owner: ' + (got && got.body));
  const gt = g.webhookToken;
  // Meta format, new number
  r = await (await fetch(`${B}/webhook/getgabs/${gt}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: '919999900001', profile: { name: 'Neha WA' } }], messages: [{ from: '919999900001', type: 'text', text: { body: 'MacBook price?' } }] } }] }] }) })).json();
  ok(r.ok && r.created_lead && r.premium, 'WhatsApp (Meta format) creates premium lead');
  const neha = r.lead_id;
  // flat format, same number -> no duplicate
  r = await (await fetch(`${B}/webhook/getgabs/${gt}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: '+91 99999 00001', name: 'Neha', message: 'Still waiting' }) })).json();
  ok(r.ok && !r.created_lead && r.lead_id === neha, 'second WhatsApp message -> same lead, no duplicate');
  r = await (await fetch(`${B}/webhook/getgabs/${gt}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ wa_id: '9810011111', text: 'hi' }) })).json();
  ok(r.lead_id === amit && r.owner === 'Priya', 'WhatsApp from existing IVR customer keeps owner');
  ok((await (await fetch(`${B}/webhook/getgabs/bad`, { method: 'POST' })).status) === 403, 'bad GetGabs token rejected');

  // ---- Products ----
  ok((await api('/api/products', { body: { category: 'MacBook', name: 'MacBook Pro', price: 45000, processor: 'i5', ram: '8GB' } })).status === 400, 'SSD is mandatory');
  ok((await api('/api/products', { body: { category: 'MacBook', name: 'MacBook Pro', processor: 'i5', ram: '8GB', ssd: '256GB' } })).status === 400, 'price is mandatory');
  ok((await api('/api/products', { body: { category: 'Windows', name: 'x', price: 1, processor: 'i5', ram: '8', ssd: '256' }, token: PT })).status === 403, 'executive cannot add products');
  const p1 = await api('/api/products', { body: { category: 'MacBook', name: 'Apple MacBook Pro 13', model: 'A2141', price: '₹48,999', processor: 'Intel Core i7 (9th Gen)', ram: '16GB', ssd: '512GB', screen: '16" Retina', video_links: 'https://youtu.be/dQw4w9WgXcQ' } });
  ok(p1.id && p1.price === 48999 && p1.video_links.length === 1, 'product created (price parsed)');
  const p2 = await api('/api/products', { body: { category: 'Windows', name: 'Dell Latitude 7490', price: 21999, processor: 'i5 8th Gen', ram: '8GB', ssd: '256GB' } });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  r = await api(`/api/products/${p1.id}/media`, { body: png, headers: { 'Content-Type': 'image/png', 'X-File-Name': 'front.png' } });
  ok(r.token && r.kind === 'image', 'photo uploaded');
  const vid = Buffer.alloc(5000, 7);
  const v = await api(`/api/products/${p1.id}/media`, { body: vid, headers: { 'Content-Type': 'video/mp4', 'X-File-Name': 'demo.mp4' } });
  ok(v.kind === 'video', 'video uploaded');
  let mr = await fetch(`${B}/m/${r.token}`); ok(mr.status === 200 && (await mr.arrayBuffer()).byteLength === png.length, 'public photo served');
  mr = await fetch(`${B}/m/${v.token}`, { headers: { Range: 'bytes=0-99' } }); ok(mr.status === 206 && (await mr.arrayBuffer()).byteLength === 100, 'video range request (seeking)');
  ok((await api('/api/products?category=MacBook', { token: PT })).list.length === 1, 'executive can view catalog, filter by category');

  // ---- Share to WhatsApp ----
  r = await api(`/api/leads/${amit}/share`, { body: { product_ids: [p1.id, p2.id] }, token: PT });
  ok(r.wa.startsWith('https://wa.me/919810011111?text=') && r.text.includes('A2141') && r.text.includes('₹48,999') && r.text.includes('SSD: 512GB'), 'share builds WhatsApp message with price/processor/RAM/SSD');
  const page = await (await fetch(r.url)).text();
  ok(page.includes('Apple MacBook Pro 13') && page.includes('/m/') && page.includes('<video') && page.includes('youtube.com/embed'), 'public share page with photos & videos');
  ok((await api(`/api/leads/${amit}/share`, { body: { product_ids: [p1.id] }, token: RT })).status === 404, 'other executive cannot share on Priya\'s lead');

  // ---- Sales ----
  r = await api(`/api/leads/${amit}/sales`, { body: { product_id: p1.id, amount: 47500, payment_mode: 'UPI', invoice_no: 'INV-1' }, token: PT });
  ok(r.id, 'sale recorded');
  const ld = await api(`/api/leads/${amit}`);
  ok(ld.lead.status === 'converted' && ld.sales.length === 1 && ld.sales[0].product_name === 'Apple MacBook Pro 13' && ld.shares.length === 1, 'lead converted, sale + share on lead');
  await api(`/api/leads/${neha}/sales`, { body: { product_name: 'Dell Latitude 7490', category: 'Windows', amount: 21000, payment_mode: 'Cash', payment_status: 'partial' } });
  r = await api('/api/sales?range=today'); ok(r.rows.length === 2, 'sales list');
  r = await api('/api/sales?range=today', { token: PT }); ok(r.rows.length === 1, 'executive sees own sales only');
  const csv = await (await api('/api/sales/export.csv?range=today', { raw: true })).text(); ok(csv.includes('INV-1'), 'sales CSV export');

  // ---- Attendance ----
  ok((await api('/api/attendance/break', { body: {}, token: PT })).status === 400, 'break needs a reason');
  ok((await api('/api/attendance/break', { body: { reason: 'Other' }, token: PT })).status === 400, '"Other" needs a written remark');
  ok((await api('/api/attendance/break', { body: { reason: 'Tea / Coffee', remark: 'quick tea' }, token: PT })).ok, 'break started');
  ok((await api('/api/attendance/break', { body: { reason: 'Meeting' }, token: PT })).status === 400, 'cannot start two breaks');
  r = await api('/api/attendance/me', { token: PT }); ok(r.presence === 'break' && r.presence_reason === 'Tea / Coffee', 'presence on break');
  await api('/api/attendance/resume', { body: {}, token: PT });
  await api('/api/attendance/break', { body: { reason: 'Meeting', remark: 'team huddle' }, token: PT });
  await api('/api/attendance/resume', { body: {}, token: PT });
  await api('/api/attendance/logout', { body: {}, token: PT });
  r = await api('/api/attendance?range=today');
  const pd = r.days.find((d) => d.user_name === 'Priya');
  ok(pd && pd.logins >= 1 && pd.break_count === 2 && pd.breaks[0].reason === 'Tea / Coffee' && pd.last_logout, 'attendance report: logins, 2 breaks with reasons, logout');
  ok((await api('/api/attendance', { token: PT })).status === 403, 'executive cannot view everyone\'s attendance');
  // using the app again after logout counts as a new login
  await api('/api/meta', { token: PT });
  r = await api('/api/attendance?range=today&user=' + priya);
  ok(r.days[0].logins >= 2, 'activity after logout = new login: ' + r.days[0].logins);

  // ---- Leads filters ----
  r = await api('/api/leads?premium=1&all=1'); ok(r.total === 2, 'filter premium: ' + r.total);
  r = await api('/api/leads?q=priya, delhi'); ok(r.total === 1 && r.rows[0].id === amit, 'comma search (owner name + state): ' + r.total);
  r = await api('/api/leads?q=converted'); ok(r.rows.some((x) => x.id === amit), 'search by status label');
  r = await api('/api/leads?state=delhi'); ok(r.total === 1, 'filter state');
  r = await api('/api/leads?campaign=diwali sale'); ok(r.total === 1, 'filter campaign');

  // ---- History ----
  r = await api('/api/history?range=today'); ok(r.rows.some((x) => x.kind === 'call') && r.rows.some((x) => x.kind === 'share') && r.rows.some((x) => x.kind === 'whatsapp'), 'history: calls, shares, WhatsApp');
  r = await api('/api/history?range=today&type=payments'); ok(r.rows.length === 2 && r.rows[0].kind === 'payment', 'history: payments');
  r = await api('/api/history?range=today&type=calls', { token: RT }); ok(r.rows.length >= 1, 'executive history (own calls)');

  // ---- Dashboards (every range) ----
  for (const range of ['today', 'yesterday', '7d', 'week', '30d', 'month', 'lastmonth', 'all']) {
    const d = await api('/api/dash/team?range=' + range); ok(d.users && d.range.key === range, 'team dashboard ' + range);
  }
  r = await api('/api/dash/team?range=custom&from=2026-01-01&to=2026-12-31'); ok(r.range.key === 'custom' && r.range.days >= 365, 'team dashboard custom range: ' + r.range.days + ' days');
  const pr = r.users.find((u) => u.name === 'Priya');
  ok(pr && pr.sales_amount === 47500 && pr.shares === 1 && pr.attendance.breaks === 2, 'team row for Priya: sales/shares/breaks ' + JSON.stringify(pr && pr.attendance));
  r = await api('/api/dash/team?range=today', { token: PT }); ok(r.users.length === 1 && r.users[0].name === 'Priya', 'executive sees only own team row');
  r = await api('/api/dash/sales?range=30d'); ok(r.cards.total.v >= 3 && r.goal.salesAmount === 68500 && r.trend.labels.length === 30 && r.performers.length, 'sales dashboard: ' + JSON.stringify(r.cards.total) + ' goal ' + r.goal.salesAmount);
  r = await api('/api/dash/sales?range=30d&premium=1'); ok(r.cards.total.v === 2, 'sales dashboard premium filter');
  r = await api('/api/dash/overall'); ok(r.cards.total >= 3 && r.monthly.labels.length === 12 && r.quality.total >= 3 && r.byState.length, 'overall dashboard');
  r = await api('/api/dash/disposition'); ok(r.groups.open && r.groups.won.c === 2 && r.groups.invalid, 'disposition dashboard');
  r = await api('/api/dash/calls?range=today'); ok(r.cards.total >= 1 && r.hours.length === 24, 'calls dashboard');
  r = await api('/api/dash/campaigns'); ok(r.sources.some((x) => x.key === 'WhatsApp') && r.campaigns.some((x) => x.key.includes('Diwali')), 'campaign dashboard');
  r = await api('/api/dash/saleshistory?range=today'); ok(r.cards.revenue.v === 68500 && r.byExecutive.length === 2 && r.byPayment.length === 2 && r.cards.pending.n === 1, 'sales history dashboard');

  console.log(`\n${passes} passed, ${fails} failed`);
  mock.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
