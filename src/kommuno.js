// Kommuno IVR integration: click-to-call (outbound) + webhook (call events / call logs)
const { db, setting, phoneKey } = require('./db');
const logic = require('./logic');

function fill(tpl, vars) {
  return String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] ?? ''));
}

function withCountry(num, cc) {
  const k = phoneKey(num);
  return cc ? cc + k : k;
}

// Trigger a click-to-call through Kommuno: Kommuno rings the agent, then connects the customer
async function clickToCall({ lead, user }) {
  const k = setting('kommuno');
  if (!k.enabled || !k.url) return { ok: false, mode: 'phone', message: 'Kommuno not enabled — using phone dialer' };
  if (!user.phone) return { ok: false, mode: 'phone', message: 'Your agent phone number is not set (Team page). Using phone dialer.' };

  const vars = {
    agent: phoneKey(user.phone), agent_full: withCountry(user.phone, k.countryCode),
    customer: phoneKey(lead.phone), customer_full: withCountry(lead.phone, k.countryCode),
    did: k.did, api_key: k.apiKey, lead_id: lead.id, agent_name: user.name, customer_name: lead.name,
  };
  const enc = Object.fromEntries(Object.entries(vars).map(([a, b]) => [a, encodeURIComponent(b ?? '')]));
  const url = fill(k.url, enc);
  let headers = {};
  try { headers = JSON.parse(fill(k.headers || '{}', vars)); } catch { throw logic.httpError(400, 'Kommuno headers are not valid JSON (Settings → Kommuno)'); }
  const init = { method: (k.method || 'POST').toUpperCase(), headers };
  if (init.method !== 'GET' && k.body) init.body = fill(k.body, vars);

  const callId = await db.insert(`INSERT INTO calls(lead_id, user_id, direction, customer_number, agent_number, status, source)
    VALUES(?,?,?,?,?,?,?)`, [lead.id, user.id, 'outbound', lead.phone, user.phone, 'initiated', 'kommuno']);

  let text = '', status = 0;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    clearTimeout(t);
    status = res.status; text = (await res.text()).slice(0, 2000);
  } catch (e) {
    await db.run('UPDATE calls SET status=?, raw=? WHERE id=?', ['failed', JSON.stringify({ error: e.message }), callId]);
    return { ok: false, mode: 'phone', message: 'Could not reach Kommuno: ' + e.message, callId };
  }
  const ok = status >= 200 && status < 300 && (!k.successContains || text.includes(k.successContains));
  let providerId = null;
  try {
    const j = JSON.parse(text);
    providerId = j.call_id || j.callId || j.uuid || j.id || j.data?.call_id || j.data?.uuid || j.data?.id || null;
  } catch {}
  await db.run('UPDATE calls SET status=?, provider_call_id=?, raw=? WHERE id=?',
    [ok ? 'initiated' : 'failed', providerId ? String(providerId) : null, JSON.stringify({ http: status, response: text }), callId]);
  await logic.logActivity(lead.id, user.id, 'call', ok ? 'Call started via Kommuno IVR' : `Kommuno call failed (HTTP ${status})`);
  return { ok, mode: 'kommuno', message: ok ? 'Kommuno is calling your phone — pick up to connect the customer.' : `Kommuno returned HTTP ${status}: ${text.slice(0, 200)}`, callId };
}

// ---------- Webhook ----------
const CANDIDATES = {
  customer: ['customer_number', 'customerNumber', 'customer', 'caller', 'caller_number', 'callerNumber', 'caller_id', 'callerid', 'CallerID', 'cli', 'CLI', 'from', 'From', 'CallFrom', 'msisdn', 'mobile', 'phone', 'customer_no'],
  agent: ['agent_number', 'agentNumber', 'agent', 'agent_no', 'answered_by', 'AgentNumber', 'to_agent', 'extension', 'destination', 'CallTo', 'to'],
  did: ['did', 'DID', 'did_number', 'virtual_number', 'called_number', 'dialed_number', 'DialWhomNumber'],
  direction: ['direction', 'call_direction', 'callType', 'call_type', 'Direction', 'type'],
  status: ['status', 'call_status', 'callStatus', 'Status', 'disposition', 'hangup_cause', 'DialCallStatus', 'event'],
  duration: ['duration', 'call_duration', 'billsec', 'talk_time', 'talktime', 'Duration', 'conversation_duration', 'answered_duration', 'DialCallDuration'],
  recording: ['recording_url', 'recordingUrl', 'recording', 'RecordingUrl', 'record_url', 'call_recording', 'recording_path', 'file_url'],
  call_id: ['call_id', 'callId', 'CallSid', 'uuid', 'call_uuid', 'unique_id', 'uniqueid', 'id'],
  lead_id: ['ref_id', 'lead_id', 'custom_field', 'reference'],
};

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, prefix + k + '.', out);
    else { out[prefix + k] = v; if (!(k in out)) out[k] = v; }
  }
  return out;
}

function pick(flat, field, map) {
  if (map[field]) return flat[map[field]];
  for (const c of CANDIDATES[field]) if (flat[c] !== undefined && flat[c] !== '') return flat[c];
  return undefined;
}

function normStatus(s) {
  const v = String(s || '').toLowerCase();
  if (!v) return 'completed';
  if (/(answer|complete|connected|success|bridged)/.test(v) && !/no.?answer|not.?answer|unanswer/.test(v)) return 'answered';
  if (/busy/.test(v)) return 'busy';
  if (/(no.?answer|not.?answer|unanswer|ring|missed|noans|cancel)/.test(v)) return 'missed';
  if (/(fail|congestion|invalid|switch|unreach|reject)/.test(v)) return 'failed';
  return v.slice(0, 30);
}

async function handleWebhook(payload) {
  const k = setting('kommuno');
  let map = {};
  try { map = JSON.parse(k.fieldMap || '{}'); } catch {}
  const flat = flatten(payload);

  const customer = pick(flat, 'customer', map);
  const agentNum = pick(flat, 'agent', map);
  const rawDir = String(pick(flat, 'direction', map) || '').toLowerCase();
  const direction = /in/.test(rawDir) && !/out/.test(rawDir) ? 'inbound' : (/out|c2c|click/.test(rawDir) ? 'outbound' : null);
  const status = normStatus(pick(flat, 'status', map));
  const duration = parseInt(pick(flat, 'duration', map), 10) || 0;
  const recording = pick(flat, 'recording', map) || null;
  const providerId = pick(flat, 'call_id', map);
  const refLead = parseInt(pick(flat, 'lead_id', map), 10);

  // Match an existing CRM call (from click-to-call) by provider id
  let call = providerId ? await db.get('SELECT * FROM calls WHERE provider_call_id=? ORDER BY id DESC LIMIT 1', [String(providerId)]) : null;

  // Identify agent
  let agent = null;
  if (agentNum && phoneKey(agentNum).length >= 6) {
    agent = (await db.all('SELECT * FROM users WHERE active=1 AND phone IS NOT NULL'))
      .find((u) => phoneKey(u.phone) === phoneKey(agentNum)) || null;
  }

  // Identify lead
  let lead = null;
  if (call?.lead_id) lead = await logic.getLead(call.lead_id);
  if (!lead && refLead) lead = await logic.getLead(refLead);
  if (!lead && customer) lead = await logic.findByPhone(customer);

  const dir = direction || (call ? call.direction : (lead ? 'outbound' : 'inbound'));

  // If no CRM call to update, look for a recent "initiated" call to the same customer (last 30 min)
  if (!call && lead) {
    call = await db.get(`SELECT * FROM calls WHERE lead_id=? AND status='initiated' AND created_at > ? ORDER BY id DESC LIMIT 1`,
      [lead.id, new Date(Date.now() - 30 * 60000).toISOString()]);
  }

  let createdLead = false;
  if (!lead && customer && phoneKey(customer).length >= 6 && dir === 'inbound') {
    const r = await logic.createLead({ name: '', phone: String(customer), source: 'IVR Inbound', assigned_to: agent?.id }, null,
      { note: 'Lead auto-created from incoming IVR call' });
    lead = r.lead; createdLead = true;
  }

  const raw = JSON.stringify(payload).slice(0, 8000);
  if (call) {
    await db.run(`UPDATE calls SET status=?, duration=?, recording_url=COALESCE(?, recording_url), provider_call_id=COALESCE(provider_call_id, ?),
      lead_id=COALESCE(lead_id, ?), raw=? WHERE id=?`,
      [status, duration, recording ? String(recording) : null, providerId ? String(providerId) : null, lead?.id || null, raw, call.id]);
  } else {
    const id = await db.insert(`INSERT INTO calls(lead_id, user_id, direction, customer_number, agent_number, status, duration, recording_url, provider_call_id, source, raw)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [lead?.id || null, agent?.id || lead?.assigned_to || null, dir, customer ? String(customer) : null,
      agentNum ? String(agentNum) : null, status, duration, recording ? String(recording) : null, providerId ? String(providerId) : null, 'kommuno', raw]);
    call = { id };
  }

  if (lead) {
    const ownerNote = !createdLead && dir === 'inbound' && lead.assigned_name
      ? ` — repeat caller, owner: ${lead.assigned_name}${agent && agent.id !== lead.assigned_to ? `, picked by ${agent.name}` : ''}` : '';
    const label = `${dir === 'inbound' ? 'Incoming' : 'Outgoing'} IVR call — ${status}${duration ? ` (${duration}s)` : ''}${ownerNote}`;
    await logic.logActivity(lead.id, agent?.id || null, 'call', label, { meta: { call_id: call.id, recording } });
    if (status === 'answered') {
      await db.run('UPDATE leads SET last_contacted_at=?, updated_at=? WHERE id=?', [logic.nowIso(), logic.nowIso(), lead.id]);
      if (lead.status === 'new') await logic.applyStatus(lead.id, 'contacted', { note: 'Auto: call answered on IVR', fromIvr: true });
    }
    if (dir === 'inbound' && status !== 'answered' && setting('rules').inboundMissedCreatesFollowup) {
      await logic.scheduleFollowup(lead, new Date(), 'Missed incoming call — call back now', null, true);
    }
  }
  const fresh = lead ? await logic.getLead(lead.id) : null;
  const owner = fresh?.assigned_to ? await db.get('SELECT name, phone FROM users WHERE id = ?', [fresh.assigned_to]) : null;
  return {
    ok: true, call_id: call.id, lead_id: lead?.id || null, created_lead: createdLead,
    owner: owner ? { name: owner.name, phone: owner.phone } : null,
    matched: { customer, agent: agentNum, direction: dir, status, duration },
  };
}

// For IVR "sticky agent" routing: who owns this caller?
async function ownerFor(phone) {
  const lead = await logic.findByPhone(phone);
  if (!lead) return { found: false };
  const full = await logic.getLead(lead.id);
  const u = full.assigned_to ? await db.get('SELECT id, name, phone, active, presence FROM users WHERE id = ?', [full.assigned_to]) : null;
  return {
    found: true, lead_id: full.id, customer_name: full.name || null, status: full.status,
    owner_name: u?.name || null, agent_number: u?.phone ? phoneKey(u.phone) : null,
    owner_available: !!(u && u.active && u.presence === 'online'),
  };
}

module.exports = { clickToCall, handleWebhook, ownerFor };
