// Core CRM logic: lead creation, status changes, automatic follow-ups, assignment.
// make(q) returns the functions bound to a database handle (normal or inside a transaction).
const { db, setting, phoneKey } = require('./db');

const nowIso = () => new Date().toISOString();

// ---------- time helpers (business hours in company timezone) ----------
const tzOff = () => Number(setting('company').timezoneOffsetMinutes ?? 330);
const toLocal = (d) => new Date(d.getTime() + tzOff() * 60000);
const fromLocal = (l) => new Date(l.getTime() - tzOff() * 60000);
const hm = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + (m || 0); };

function alignToWorkHours(date) {
  const r = setting('rules');
  const start = hm(r.workStart), end = hm(r.workEnd);
  const days = r.workDays && r.workDays.length ? r.workDays : [0, 1, 2, 3, 4, 5, 6];
  const l = toLocal(date);
  for (let i = 0; i < 14; i++) {
    const mins = l.getUTCHours() * 60 + l.getUTCMinutes();
    if (!days.includes(l.getUTCDay())) { l.setUTCDate(l.getUTCDate() + 1); l.setUTCHours(Math.floor(start / 60), start % 60, 0, 0); continue; }
    if (mins < start) { l.setUTCHours(Math.floor(start / 60), start % 60, 0, 0); return fromLocal(l); }
    if (mins >= end) { l.setUTCDate(l.getUTCDate() + 1); l.setUTCHours(Math.floor(start / 60), start % 60, 0, 0); continue; }
    return fromLocal(l);
  }
  return date;
}
function nextDayAt(time) {
  const t = hm(time);
  const l = toLocal(new Date());
  l.setUTCDate(l.getUTCDate() + 1);
  l.setUTCHours(Math.floor(t / 60), t % 60, 0, 0);
  return alignToWorkHours(fromLocal(l));
}
const statusDef = (key) => setting('statuses').find((s) => s.key === key);
function httpError(code, msg) { const e = new Error(msg); e.status = code; return e; }

const LEAD_FIELDS = ['name', 'phone', 'alt_phone', 'email', 'company', 'city', 'state', 'source', 'campaign', 'product', 'budget', 'priority', 'notes'];
let assignSeq = 0;

function make(q) {
  const L = {};

  L.logActivity = (leadId, userId, type, note, extra = {}) =>
    q.run('INSERT INTO activities(lead_id, user_id, type, status, note, meta) VALUES(?,?,?,?,?,?)',
      [leadId, userId || null, type, extra.status || null, note || null, extra.meta ? JSON.stringify(extra.meta) : null]);

  L.getLead = (id) => q.get('SELECT l.*, u.name AS assigned_name FROM leads l LEFT JOIN users u ON u.id = l.assigned_to WHERE l.id = ?', [Number(id)]);

  L.findByPhone = async (phone) => {
    const k = phoneKey(phone);
    if (k.length < 6) return null;
    return (await q.get('SELECT * FROM leads WHERE phone_key = ? ORDER BY id DESC LIMIT 1', [k])) || null;
  };

  L.pickAgent = async () => {
    const a = await q.get(`SELECT id FROM users WHERE active = 1 AND role = 'agent' ORDER BY COALESCE(last_assigned_at, '') ASC, id ASC LIMIT 1`);
    if (!a) return null;
    await q.run('UPDATE users SET last_assigned_at = ? WHERE id = ?', [nowIso() + '#' + String(++assignSeq).padStart(9, '0'), a.id]);
    return a.id;
  };

  L.closeOpenFollowups = (leadId) => q.run('UPDATE followups SET done = 1, done_at = ? WHERE lead_id = ? AND done = 0', [nowIso(), leadId]);

  L.scheduleFollowup = async (lead, dueAt, note, userId, auto) => {
    await L.closeOpenFollowups(lead.id);
    const due = new Date(dueAt).toISOString();
    await q.run('INSERT INTO followups(lead_id, user_id, due_at, note, auto) VALUES(?,?,?,?,?)',
      [lead.id, lead.assigned_to || userId || null, due, note || null, auto ? 1 : 0]);
    await q.run('UPDATE leads SET next_followup_at = ?, followup_note = ?, updated_at = ? WHERE id = ?', [due, note || null, nowIso(), lead.id]);
    return due;
  };

  L.clearFollowup = async (leadId) => {
    await L.closeOpenFollowups(leadId);
    await q.run('UPDATE leads SET next_followup_at = NULL, followup_note = NULL, updated_at = ? WHERE id = ?', [nowIso(), leadId]);
  };

  L.createLead = async (data, userId, opts = {}) => {
    const phone = String(data.phone || '').trim();
    if (phoneKey(phone).length < 6) throw httpError(400, 'A valid phone number is required');
    const existing = await L.findByPhone(phone);
    if (existing && !opts.allowDuplicate) return { lead: existing, duplicate: true };

    let assigned = data.assigned_to ? Number(data.assigned_to) : null;
    if (!assigned && setting('rules').autoAssign) assigned = await L.pickAgent();
    const status = data.status && statusDef(data.status) ? data.status : 'new';

    const ts = nowIso();
    const premium = data.premium === true || data.premium === 1 || data.premium === '1' || String(data.premium).toLowerCase() === 'yes' ? 1 : 0;
    const id = await q.insert(`INSERT INTO leads(name, phone, phone_key, alt_phone, email, company, city, state, source, campaign, product, budget,
        status, priority, assigned_to, notes, created_by, premium, premium_at, status_changed_at, owner_since) VALUES(@name, @phone, @phone_key, @alt_phone, @email,
        @company, @city, @state, @source, @campaign, @product, @budget, @status, @priority, @assigned_to, @notes, @created_by, @premium, @premium_at, @ts, @owner_since)`, {
      name: String(data.name || '').trim(), phone, phone_key: phoneKey(phone),
      alt_phone: data.alt_phone || null, email: data.email || null, company: data.company || null, city: data.city || null, state: data.state || null,
      source: data.source || null, campaign: data.campaign || null, product: data.product || null, budget: data.budget || null,
      status, priority: ['hot', 'normal', 'low'].includes(data.priority) ? data.priority : (/^hot$/i.test(data.priority) ? 'hot' : /^cold$/i.test(data.priority) ? 'low' : 'normal'),
      assigned_to: assigned, notes: data.notes || null, created_by: userId || null,
      premium, premium_at: premium ? ts : null, ts, owner_since: assigned ? ts : null,
    });
    const lead = { id, assigned_to: assigned };
    await L.logActivity(id, userId, 'system', opts.note || `Lead created${data.source ? ' from ' + data.source : ''}`);
    if (assigned) {
      const u = await q.get('SELECT name FROM users WHERE id = ?', [assigned]);
      await L.logActivity(id, userId, 'assign', `Assigned to ${u?.name}`);
    }
    if (data.next_followup_at) await L.scheduleFollowup(lead, data.next_followup_at, data.followup_note, userId, false);
    else if (status === 'new') await L.scheduleFollowup(lead, alignToWorkHours(new Date()), 'New lead — first call', userId, true);
    return { lead: await L.getLead(id), duplicate: false };
  };

  // The heart of the auto follow-up system
  L.applyStatus = async (leadId, newStatus, { followupAt, note, userId, fromIvr } = {}) => {
    const lead = await L.getLead(leadId);
    if (!lead) throw httpError(404, 'Lead not found');
    const def = statusDef(newStatus);
    if (!def) throw httpError(400, 'Unknown status');
    if (def.requireDate && !followupAt) throw httpError(400, `Please choose a follow-up date & time for "${def.label}"`);

    const rules = setting('rules');
    let attempts = lead.attempts;
    if (def.unanswered) attempts += 1;
    else if (def.resetsAttempts || def.group !== 'open') attempts = 0;

    let finalStatus = newStatus, finalDef = def, autoClosed = false;
    if (def.unanswered && rules.maxAttempts > 0 && attempts >= rules.maxAttempts && !followupAt) {
      finalStatus = rules.maxAttemptsStatus || 'lost';
      finalDef = statusDef(finalStatus) || def;
      autoClosed = true;
    }

    const ts = nowIso();
    await q.run(`UPDATE leads SET status = ?, attempts = ?, last_contacted_at = ?, last_call_status = ?, total_calls = total_calls + ?, updated_at = ?,
      status_changed_at = CASE WHEN status = ? THEN status_changed_at ELSE ? END WHERE id = ?`,
      [finalStatus, attempts, ts, newStatus, fromIvr ? 0 : 1, ts, finalStatus, ts, leadId]);
    await L.logActivity(leadId, userId, 'status', note || null, { status: newStatus, meta: { from: lead.status, to: finalStatus, attempts } });

    let due = null, auto = false, fuNote = note || null;
    if (followupAt) due = new Date(followupAt);
    else if (finalDef.group === 'open' && !autoClosed) {
      if (def.retryMinutes) {
        due = alignToWorkHours(new Date(Date.now() + def.retryMinutes * 60000));
        auto = true; fuNote = `Auto retry #${attempts + 1} (${def.label})`;
      } else if (def.nextDayAt) {
        due = nextDayAt(def.nextDayAt); auto = true; fuNote = note || `Auto follow-up (${def.label})`;
      }
    }
    if (due && finalDef.group === 'open') {
      await L.scheduleFollowup(lead, due, fuNote, userId, auto);
      await L.logActivity(leadId, userId, 'followup', `${auto ? 'Auto follow-up' : 'Follow-up'} set`, { meta: { due_at: due.toISOString() } });
    } else {
      await L.clearFollowup(leadId);
    }
    if (autoClosed) await L.logActivity(leadId, null, 'system', `Auto-closed as "${finalDef.label}" after ${attempts} unanswered attempts`);
    return L.getLead(leadId);
  };

  // Owner lock: once a lead has an executive, only an admin can move it to someone else.
  L.assignLead = async (lead, uid, actor) => {
    uid = uid ? Number(uid) : null;
    if ((lead.assigned_to || null) === uid) return lead;
    if (actor.role === 'agent') throw httpError(403, 'Only admin can change the executive of a lead');
    if (lead.assigned_to && actor.role !== 'admin') {
      throw httpError(403, `This customer is already handled by ${lead.assigned_name || 'another executive'}. Only admin can change it.`);
    }
    const ts = nowIso();
    await q.run('UPDATE leads SET assigned_to = ?, owner_since = ?, updated_at = ? WHERE id = ?', [uid, uid ? ts : null, ts, lead.id]);
    await q.run('UPDATE followups SET user_id = ? WHERE lead_id = ? AND done = 0', [uid, lead.id]);
    const u = uid ? await q.get('SELECT name FROM users WHERE id = ?', [uid]) : null;
    await L.logActivity(lead.id, actor.id, 'assign', u ? `Assigned to ${u.name}${lead.assigned_name ? ' (was ' + lead.assigned_name + ')' : ''}` : 'Unassigned');
    return L.getLead(lead.id);
  };

  L.setPremium = async (lead, on, actorId, why) => {
    const v = on ? 1 : 0;
    if ((lead.premium || 0) === v) return lead;
    const ts = nowIso();
    await q.run('UPDATE leads SET premium = ?, premium_at = ?, updated_at = ? WHERE id = ?', [v, v ? ts : null, ts, lead.id]);
    await L.logActivity(lead.id, actorId, 'premium', v ? 'Marked as Premium lead' + (why ? ' — ' + why : '') : 'Premium removed');
    return L.getLead(lead.id);
  };

  return L;
}

module.exports = {
  ...make(db), make, statusDef, alignToWorkHours, httpError, nowIso, LEAD_FIELDS, toLocal, fromLocal,
};
