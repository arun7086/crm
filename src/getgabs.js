// GetGabs (WhatsApp Business API) integration — both directions.
//  1. WhatsApp -> CRM : GetGabs calls our webhook when a customer messages Renewfy on WhatsApp.
//                       New number  -> new PREMIUM lead (source "WhatsApp").
//                       Known number -> same lead (no duplicate), marked Premium, message saved in history.
//  2. CRM -> GetGabs  : when a lead is marked Premium in the CRM, it is pushed to GetGabs
//                       (contact + "Premium Lead" tag + attributes) using the API link set in Settings.
const { db, setting, phoneKey } = require('./db');
const logic = require('./logic');

const fill = (tpl, vars, enc) => String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => enc(vars[k] ?? ''));
const jsonSafe = (v) => JSON.stringify(String(v)).slice(1, -1);

async function push(leadId, actorId) {
  const g = setting('getgabs');
  if (!g.enabled || !g.url) return { ok: false, skipped: true, message: 'GetGabs push is not enabled (Settings → GetGabs)' };
  const lead = await logic.getLead(leadId);
  if (!lead) return { ok: false, message: 'Lead not found' };
  const owner = lead.assigned_to ? await db.get('SELECT name, phone FROM users WHERE id = ?', [lead.assigned_to]) : null;
  const k = phoneKey(lead.phone);
  const vars = {
    lead_id: lead.id, name: lead.name || '', phone: k, phone_full: (g.countryCode || '') + k,
    owner: owner?.name || '', owner_phone: owner?.phone || '', product: lead.product || '', city: lead.city || '',
    state: lead.state || '', source: lead.source || '', status: lead.status || '', email: lead.email || '',
    company: lead.company || '', budget: lead.budget || '', api_key: g.apiKey || '',
  };
  const url = fill(g.url, vars, encodeURIComponent);
  let headers = {};
  try { headers = JSON.parse(fill(g.headers || '{}', vars, jsonSafe)); } catch { return { ok: false, message: 'GetGabs headers are not valid JSON (Settings → GetGabs)' }; }
  const init = { method: (g.method || 'POST').toUpperCase(), headers };
  if (init.method !== 'GET' && g.body) init.body = fill(g.body, vars, jsonSafe);

  let status = 0, text = '';
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    clearTimeout(t);
    status = res.status; text = (await res.text()).slice(0, 2000);
  } catch (e) { text = e.message; }
  const ok = status >= 200 && status < 300 && (!g.successContains || text.includes(g.successContains));
  const st = ok ? 'sent' : `failed${status ? ' (HTTP ' + status + ')' : ''}`;
  await db.run('UPDATE leads SET getgabs_status = ? WHERE id = ?', [st + ' ' + new Date().toISOString().slice(0, 16).replace('T', ' '), lead.id]);
  await logic.logActivity(lead.id, actorId || null, 'whatsapp', ok ? 'Premium lead sent to GetGabs' : `GetGabs push failed: ${text.slice(0, 150)}`);
  await db.run('INSERT INTO webhook_logs(method, body, result, source) VALUES(?,?,?,?)',
    [init.method, JSON.stringify({ url: url.replace(g.apiKey || '\u0000', '****'), body: init.body || null }).slice(0, 8000), JSON.stringify({ ok, status, response: text.slice(0, 1000) }), 'getgabs-out']);
  return { ok, status, message: ok ? 'Sent to GetGabs' : 'GetGabs returned: ' + (text.slice(0, 200) || 'no response') };
}

// --- inbound webhook ---
const CAND = {
  phone: ['wa_id', 'phone', 'mobile', 'phone_number', 'phoneNumber', 'customer_phone', 'customerPhone', 'contact_phone', 'from', 'sender', 'waId', 'number', 'msisdn', 'contact.phone', 'contact.wa_id', 'customer.phone', 'data.phone', 'data.wa_id', 'data.from'],
  name: ['name', 'profile_name', 'profileName', 'customer_name', 'customerName', 'contact_name', 'full_name', 'contact.name', 'customer.name', 'profile.name', 'data.name'],
  message: ['message', 'text', 'body', 'message_text', 'messageText', 'msg', 'text.body', 'message.text', 'message.body', 'data.message', 'data.text'],
  city: ['city', 'contact.city', 'attributes.city'],
  product: ['product', 'interest', 'attributes.product', 'tag', 'tags'],
};
function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, prefix + k + '.', out);
    else out[prefix + k] = Array.isArray(v) ? v.filter((x) => typeof x !== 'object').join(', ') : v;
  }
  return out;
}
function parse(payload) {
  let map = {};
  try { map = JSON.parse(setting('getgabs').fieldMap || '{}'); } catch {}
  // Meta / WhatsApp Cloud API standard format
  const v = payload?.entry?.[0]?.changes?.[0]?.value;
  if (v && (v.contacts || v.messages)) {
    const c = v.contacts?.[0] || {}, m = v.messages?.[0] || {};
    return {
      phone: c.wa_id || m.from, name: c.profile?.name,
      message: m.text?.body || m.button?.text || m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || (m.type ? `[${m.type}]` : ''),
    };
  }
  const flat = flatten(payload);
  const pick = (f) => {
    if (map[f] && flat[map[f]] !== undefined) return flat[map[f]];
    for (const c of CAND[f]) if (flat[c] !== undefined && flat[c] !== '') return flat[c];
    return undefined;
  };
  return { phone: pick('phone'), name: pick('name'), message: pick('message'), city: pick('city'), product: pick('product') };
}

async function handleInbound(payload) {
  const g = setting('getgabs');
  const d = parse(payload);
  if (!d.phone || phoneKey(d.phone).length < 6) return { ok: false, error: 'No customer phone number found in the message' };
  let lead = await logic.findByPhone(d.phone);
  let created = false;
  if (!lead) {
    const r = await logic.createLead({
      name: d.name || '', phone: String(d.phone), source: 'WhatsApp', city: d.city || null, product: d.product || null,
      premium: g.inboundPremium !== false ? 1 : 0,
    }, null, { note: 'Lead created from WhatsApp (GetGabs)' });
    lead = r.lead; created = true;
  } else {
    lead = await logic.getLead(lead.id);
    if (!lead.name && d.name) await db.run('UPDATE leads SET name = ? WHERE id = ?', [String(d.name).slice(0, 120), lead.id]);
    if (g.inboundPremium !== false && !lead.premium) await logic.setPremium(lead, true, null, 'customer messaged on WhatsApp');
  }
  if (d.message) await logic.logActivity(lead.id, null, 'whatsapp', 'WhatsApp from customer: ' + String(d.message).slice(0, 1000));
  await db.run('UPDATE leads SET updated_at = ? WHERE id = ?', [logic.nowIso(), lead.id]);
  const full = await logic.getLead(lead.id);
  return { ok: true, lead_id: full.id, created_lead: created, premium: !!full.premium, owner: full.assigned_name || null };
}

module.exports = { push, handleInbound, parse };
