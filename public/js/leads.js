/* Leads list · lead page · call outcome · follow-ups · share products on WhatsApp · record sale · call queue · Action Center */
(() => {
'use strict';
const C = window.CRM, S = C.S, esc = C.esc, ic = C.ic, $ = C.$, $$ = C.$$;

// ===================== LEADS LIST =====================
const QUICK = [
  ['Open', { group: 'open' }], ['New', { status: 'new' }], ['Overdue', { followup: 'overdue', group: 'open' }], ['Due today', { followup: 'today', group: 'open' }],
  ['Not contacted 3d', { not_contacted: '3', group: 'open' }], ['Premium', { premium: '1', group: 'open' }], ['Hot', { priority: 'hot', group: 'open' }],
  ['Interested', { status: 'interested' }], ['Not answered', { status: 'ringing,busy,switch_off,not_reachable' }],
  ['Converted', { group: 'won' }], ['Lost', { group: 'closed' }], ['Invalid', { group: 'invalid' }], ['All', { all: '1' }],
];
const FILTER_KEYS = ['q', 'status', 'group', 'assigned', 'source', 'product', 'campaign', 'city', 'state', 'priority', 'premium', 'followup', 'not_contacted', 'no_activity', 'from', 'to', 'contacted_from', 'contacted_to', 'sort', 'all'];

C.PAGES.leads = async (_, q) => {
  const F = {}; FILTER_KEYS.forEach((k) => q.get(k) && (F[k] = q.get(k)));
  if (!F.status && !F.group && !F.all && !F.q) F.group = 'open';
  F.sort = F.sort || 'followup';
  let page = 1, per = Number(sessionStorage.getItem('leads_per') || 50);
  const selected = new Set();
  C.setTitle('Leads', `${C.isMgr() ? `<button class="btn" id="exp-btn" title="Export">${ic('download')}<span>Export</span></button>` : ''}<button class="btn" id="flt-btn">${ic('filter')}<span>Filters</span></button><button class="btn primary" id="add-lead">${ic('plus')}<span>Add lead</span></button>`);
  C.view().innerHTML = `
    <div class="small muted" id="l-sub" style="margin:-4px 0 10px"></div>
    <div class="searchbar card"><input type="search" id="f-q" placeholder="Search customer, phone, company, source, product, status, city, state, executive…" value="${esc(F.q || '')}"><button class="btn primary" id="f-go">${ic('search')}Search</button></div>
    <div class="small muted" style="margin:6px 2px 10px">Use commas to combine: <i>macbook, delhi, priya</i> — every word must match.</div>
    <div class="pills" id="quick">${QUICK.map(([l], i) => `<button class="pill" data-qi="${i}">${l}</button>`).join('')}</div>
    <div class="card filters hide" id="fpanel" style="margin-top:10px"></div>
    <div id="sel-bar"></div>
    <div class="card" style="margin-top:12px;padding:0" id="lead-list"></div>`;

  const panel = () => {
    $('#fpanel').innerHTML = `<div class="form-grid g4f">
      <label class="f">Status<select data-k="status">${C.statusOpts(F.status, 'Any status')}</select></label>
      <label class="f">Stage<select data-k="group"><option value="">Any stage</option>${Object.entries(C.GROUPS).map(([k, g]) => `<option value="${k}" ${F.group === k ? 'selected' : ''}>${g.label}</option>`).join('')}</select></label>
      ${C.isMgr() ? `<label class="f">Executive<select data-k="assigned"><option value="">All executives</option><option value="none" ${F.assigned === 'none' ? 'selected' : ''}>Unassigned</option>${C.userOpts(F.assigned, { all: true })}</select></label>` : ''}
      <label class="f">Source<select data-k="source">${C.opts(S.meta.sources, F.source, 'Any source')}</select></label>
      <label class="f">Product<select data-k="product">${C.opts(S.meta.products, F.product, 'Any product')}</select></label>
      <label class="f">Hot / Warm / Cold<select data-k="priority"><option value="">Any</option><option value="hot" ${F.priority === 'hot' ? 'selected' : ''}>Hot</option><option value="normal" ${F.priority === 'normal' ? 'selected' : ''}>Warm</option><option value="low" ${F.priority === 'low' ? 'selected' : ''}>Cold</option></select></label>
      <label class="f">Premium<select data-k="premium"><option value="">Any</option><option value="1" ${F.premium === '1' ? 'selected' : ''}>Premium only</option><option value="0" ${F.premium === '0' ? 'selected' : ''}>Not premium</option></select></label>
      <label class="f">Follow-up<select data-k="followup"><option value="">Any</option>${[['overdue', 'Overdue'], ['today', 'Due today'], ['upcoming', 'Upcoming'], ['none', 'No follow-up set']].map(([k, l]) => `<option value="${k}" ${F.followup === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="f">Not contacted for<select data-k="not_contacted"><option value="">Any</option>${[1, 3, 7, 15, 30, 60].map((d) => `<option value="${d}" ${F.not_contacted == d ? 'selected' : ''}>${d}+ days</option>`).join('')}</select></label>
      <label class="f">Campaign<input type="text" data-k="campaign" value="${esc(F.campaign || '')}"></label>
      <label class="f">City<input type="text" data-k="city" value="${esc(F.city || '')}"></label>
      <label class="f">State<input type="text" data-k="state" value="${esc(F.state || '')}"></label>
      <label class="f">Created from<input type="date" data-k="from" value="${esc(F.from || '')}"></label>
      <label class="f">Created to<input type="date" data-k="to" value="${esc(F.to || '')}"></label>
      <label class="f">Last contacted from<input type="date" data-k="contacted_from" value="${esc(F.contacted_from || '')}"></label>
      <label class="f">Last contacted to<input type="date" data-k="contacted_to" value="${esc(F.contacted_to || '')}"></label>
      <label class="f">Sort by<select data-k="sort">${[['followup', 'Next follow-up'], ['recent', 'Last communication'], ['created', 'Newest first'], ['name', 'Name'], ['attempts', 'Most attempts']].map(([k, l]) => `<option value="${k}" ${F.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div><div class="row" style="margin-top:12px"><button class="btn primary" id="fp-apply">Apply filters</button><button class="btn" id="fp-reset">Reset</button><span class="grow"></span><span class="small muted" id="fp-count"></span></div>`;
    $('#fp-apply').onclick = () => { $$('[data-k]', $('#fpanel')).forEach((el) => { if (el.value) F[el.dataset.k] = el.value; else delete F[el.dataset.k]; }); if (F.status) delete F.group; page = 1; load(); };
    $('#fp-reset').onclick = () => { Object.keys(F).forEach((k) => delete F[k]); F.group = 'open'; F.sort = 'followup'; page = 1; panel(); load(); };
  };
  panel();
  $('#flt-btn').onclick = () => $('#fpanel').classList.toggle('hide');
  const active = FILTER_KEYS.filter((k) => !['q', 'sort', 'group', 'all'].includes(k) && F[k]).length;
  if (active) $('#fpanel').classList.remove('hide');

  const params = () => { const p = new URLSearchParams(); FILTER_KEYS.forEach((k) => F[k] && p.set(k, F[k])); return p; };
  function syncUrl() {
    history.replaceState(null, '', '#/leads?' + params().toString());
    $$('#quick .pill').forEach((b) => {
      const [, v] = QUICK[b.dataset.qi];
      const keys = ['status', 'group', 'followup', 'priority', 'premium', 'not_contacted', 'all'];
      b.classList.toggle('active', keys.every((k) => (v[k] || '') === (F[k] || '')));
    });
  }
  async function load() {
    syncUrl();
    const box = $('#lead-list');
    const p = params(); p.set('page', page); p.set('limit', per);
    let d;
    try { d = await C.api('/api/leads?' + p.toString()); } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
    const pages = Math.max(1, Math.ceil(d.total / per));
    $('#l-sub').textContent = `${C.num(d.total)} leads · ${C.isMgr() ? (F.assigned ? 'filtered by executive' : 'all team leads') : 'your leads'} · page ${d.page} of ${pages}`;
    if (!d.rows.length) { box.innerHTML = `<div class="empty">No leads match these filters.</div>`; renderSel(); return; }
    const actions = (l) => `<div class="act-icons">
      <button class="ai call" data-act="call" data-id="${l.id}" title="Call">${ic('phone', 15)}</button>
      <button class="ai sched" data-act="fu" data-id="${l.id}" title="Schedule follow-up">${ic('cal', 15)}</button>
      <button class="ai out" data-act="outcome" data-id="${l.id}" title="Log call outcome">${ic('check', 15)}</button>
      <button class="ai note" data-act="note" data-id="${l.id}" title="Add note">${ic('note', 15)}</button>
      <button class="ai wa" data-act="wa" data-id="${l.id}" title="WhatsApp">${ic('wa', 15)}</button>
      <button class="ai share" data-act="share" data-id="${l.id}" title="Send product photos & prices">${ic('image', 15)}</button>
      <a class="ai open" href="#/lead/${l.id}" title="Open">${ic('edit', 15)}</a>
      ${C.isAdmin() ? `<button class="ai del" data-act="del" data-id="${l.id}" title="Delete">${ic('trash', 15)}</button>` : ''}</div>`;
    box.innerHTML = `
      <div class="table-wrap lead-table"><table class="t"><thead><tr>
        ${C.isMgr() ? '<th style="width:30px"><input type="checkbox" id="sel-all"></th>' : ''}
        <th>Actions</th><th>Last communication</th><th>Created</th><th>Customer</th><th>Status</th><th>Executive</th><th>Next follow-up</th><th>Source</th><th>Product</th><th>City / State</th><th>Tries</th></tr></thead><tbody>
        ${d.rows.map((l) => `<tr data-id="${l.id}">
          ${C.isMgr() ? `<td><input type="checkbox" class="sel" value="${l.id}" ${selected.has(l.id) ? 'checked' : ''}></td>` : ''}
          <td>${actions(l)}</td>
          <td class="small nowrap">${l.last_contacted_at ? `<b>${esc(C.fmtDate(l.last_contacted_at))}</b><div class="muted">${esc(C.fmtTime(l.last_contacted_at))}</div>` : '<span class="muted">Never</span>'}</td>
          <td class="small nowrap"><b>${esc(C.fmtDate(l.created_at))}</b><div class="muted">${esc(C.fmtTime(l.created_at))}</div></td>
          <td class="click-open"><div class="bold">${esc(l.name || 'Name not defined yet')} ${C.priChip(l.priority)} ${C.premChip(l.premium)}</div><div class="small muted">${esc(l.phone)}${l.company ? ' · ' + esc(l.company) : ''}</div></td>
          <td>${C.chip(l.status)}</td>
          <td class="small">${l.assigned_name ? `<span class="owner-tag">${ic('lock', 11)} ${esc(l.assigned_name)}</span>` : '<span class="muted">Unassigned</span>'}</td>
          <td class="small">${C.dueHtml(l.next_followup_at)}${l.followup_note ? `<div class="muted ellipsis" style="max-width:180px">${esc(l.followup_note)}</div>` : ''}</td>
          <td class="small">${esc(l.source || '—')}${l.campaign ? `<div class="muted">${esc(l.campaign)}</div>` : ''}</td>
          <td class="small">${esc(l.product || '—')}</td><td class="small">${esc([l.city, l.state].filter(Boolean).join(', ') || '—')}</td><td>${l.attempts || 0}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="lead-cards">${d.rows.map((l) => `<div class="list-item" data-id="${l.id}">
          <div class="avatar">${esc(C.initials(l.name))}</div>
          <div class="grow"><div class="row between"><b class="ellipsis">${esc(l.name || 'Name not defined yet')}</b>${C.chip(l.status)}</div>
          <div class="small muted row between"><span>${esc(l.phone)}${l.assigned_name && C.isMgr() ? ' · ' + esc(l.assigned_name) : ''}</span><span>${C.priChip(l.priority)}${C.premChip(l.premium)}</span></div>
          ${l.next_followup_at ? `<div class="small">${C.dueHtml(l.next_followup_at)}</div>` : ''}${actions(l)}</div></div>`).join('')}</div>
      <div class="pager small"><span class="row"><span class="muted">Rows</span><select id="per" style="width:auto;min-height:32px;padding:3px 8px">${[25, 50, 100, 200].map((n) => `<option ${n === per ? 'selected' : ''}>${n}</option>`).join('')}</select></span>
        <span class="muted">${(d.page - 1) * per + 1}–${Math.min(d.page * per, d.total)} of ${C.num(d.total)}</span>
        <span class="row"><button class="btn sm" id="pg-prev" ${d.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn sm" id="pg-next" ${d.page >= pages ? 'disabled' : ''}>Next</button></span></div>`;
    const byId = Object.fromEntries(d.rows.map((l) => [l.id, l]));
    $$('[data-id]', box).forEach((r) => r.tagName !== 'BUTTON' && (r.onclick = (e) => { if (e.target.closest('input,a,button,.act-icons')) return; location.hash = '#/lead/' + r.dataset.id; }));
    $$('[data-act]', box).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); rowAction(b.dataset.act, byId[b.dataset.id], load); }));
    $('#pg-prev').onclick = () => { page--; load(); };
    $('#pg-next').onclick = () => { page++; load(); };
    $('#per').onchange = (e) => { per = Number(e.target.value); sessionStorage.setItem('leads_per', per); page = 1; load(); };
    $$('.sel', box).forEach((c) => (c.onchange = () => { c.checked ? selected.add(+c.value) : selected.delete(+c.value); renderSel(); }));
    const all = $('#sel-all', box);
    if (all) all.onchange = () => { $$('.sel', box).forEach((c) => { c.checked = all.checked; all.checked ? selected.add(+c.value) : selected.delete(+c.value); }); renderSel(); };
    renderSel();
  }
  function renderSel() {
    const bar = $('#sel-bar');
    if (!selected.size) { bar.innerHTML = ''; return; }
    bar.innerHTML = `<div class="sel-bar row wrap"><b>${selected.size} selected</b>
      <select id="b-assign" style="width:auto"><option value="">Assign to…</option>${C.userOpts('', {})}${C.isAdmin() ? '<option value="0">— Unassign —</option>' : ''}</select>
      <select id="b-status" style="width:auto">${C.statusOpts('', 'Change status…')}</select>
      <select id="b-prem" style="width:auto"><option value="">Premium…</option><option value="1">Mark Premium</option><option value="0">Remove Premium</option></select>
      ${C.isAdmin() ? `<button class="btn sm danger" id="b-del">Delete</button>` : ''}<button class="btn sm" id="b-clear">Clear</button>
      ${!C.isAdmin() ? '<span class="small muted">Leads that already have an executive can only be moved by admin.</span>' : ''}</div>`;
    const bulk = async (body, okMsg) => { try { const r = await C.api('/api/leads/bulk', { body: { ids: [...selected], ...body } }); C.toast(r.message || okMsg, r.skipped ? '' : 'ok'); selected.clear(); load(); } catch (e) { C.fail(e); } };
    $('#b-clear').onclick = () => { selected.clear(); load(); };
    $('#b-assign').onchange = (e) => e.target.value !== '' && bulk({ action: 'assign', value: e.target.value === '0' ? null : e.target.value }, 'Assigned');
    $('#b-prem').onchange = (e) => e.target.value !== '' && bulk({ action: 'premium', value: e.target.value === '1' }, 'Updated');
    $('#b-status').onchange = async (e) => {
      const st = e.target.value; if (!st) return;
      let followup_at;
      if (C.stDef(st).requireDate) { const v = prompt('Follow-up date & time (YYYY-MM-DD HH:MM)', C.toInputLocal(Date.now() + 86400000).replace('T', ' ')); if (!v) return; followup_at = new Date(v.replace(' ', 'T')).toISOString(); }
      bulk({ action: 'status', value: st, followup_at }, 'Status updated');
    };
    const del = $('#b-del');
    if (del) del.onclick = async () => { if (await C.confirm(`Delete ${selected.size} leads permanently? This cannot be undone.`, 'Delete', true)) bulk({ action: 'delete' }, 'Deleted'); };
  }
  const go = () => { F.q = $('#f-q').value.trim(); if (!F.q) delete F.q; else { delete F.group; } page = 1; load(); };
  $('#f-go').onclick = go;
  $('#f-q').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  $('#f-q').oninput = C.debounce(() => { if (!$('#f-q').value.trim() && F.q) go(); }, 400);
  $$('#quick .pill').forEach((b) => (b.onclick = () => {
    const [, v] = QUICK[b.dataset.qi];
    ['status', 'group', 'followup', 'priority', 'premium', 'not_contacted', 'all', 'no_activity'].forEach((k) => delete F[k]);
    Object.assign(F, v); page = 1; panel(); load();
  }));
  $('#add-lead').onclick = () => C.leadFormModal(null, (l) => (location.hash = '#/lead/' + l.id));
  const exp = $('#exp-btn'); if (exp) exp.onclick = () => C.download('/api/leads/export.csv?' + params().toString(), `leads-${C.ymd(new Date())}.csv`);
  await load();
};

async function rowAction(act, l, reload) {
  if (act === 'call') return C.startCall(l, { after: () => C.outcomeModal(l, null, { onDone: reload }) });
  if (act === 'fu') return C.followupModal(l, reload);
  if (act === 'outcome') return C.outcomeModal(l, null, { onDone: reload });
  if (act === 'note') return noteModal(l, reload);
  if (act === 'wa') return C.openWhatsApp(C.waLink(l.phone));
  if (act === 'share') return C.shareModal(l, reload);
  if (act === 'del') { if (await C.confirm(`Delete ${esc(l.name || l.phone)} and all history?`, 'Delete', true)) { try { await C.api('/api/leads/' + l.id, { method: 'DELETE' }); C.toast('Deleted'); reload(); } catch (e) { C.fail(e); } } }
}
function noteModal(l, done) {
  const m = C.modal({ title: 'Add note — ' + esc(l.name || l.phone), body: `<textarea id="nt" placeholder="What did the customer say?" style="min-height:110px"></textarea>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="nt-save">Save note</button>` });
  setTimeout(() => $('#nt', m.el).focus(), 50);
  $('#nt-save', m.el).onclick = async () => { const v = $('#nt', m.el).value.trim(); if (!v) return; try { await C.api(`/api/leads/${l.id}/note`, { body: { note: v } }); m.close(); C.toast('Note saved', 'ok'); done && done(); } catch (e) { C.fail(e); } };
}

// ===================== ADD / EDIT LEAD =====================
C.leadFormModal = (lead, onSaved) => {
  const isNew = !lead || !lead.id;
  const l = lead || { priority: 'normal' };
  const lockOwner = !isNew && l.assigned_to && !C.isAdmin();
  const m = C.modal({ title: isNew ? 'Add new lead' : 'Edit lead', wide: true, body: `<form id="lead-form" class="form-grid">
      <label class="f">Customer name<input type="text" name="name" value="${esc(l.name)}" placeholder="Full name"></label>
      <label class="f">Mobile number *<input type="tel" name="phone" value="${esc(l.phone)}" required placeholder="10-digit mobile"></label>
      <label class="f">Alternate number<input type="tel" name="alt_phone" value="${esc(l.alt_phone)}"></label>
      <label class="f">Email<input type="email" name="email" value="${esc(l.email)}"></label>
      <label class="f">Company name<input type="text" name="company" value="${esc(l.company)}"></label>
      <label class="f">City<input type="text" name="city" value="${esc(l.city)}"></label>
      <label class="f">State<input type="text" name="state" value="${esc(l.state)}" list="states"></label>
      <label class="f">Source<select name="source">${C.opts(S.meta.sources, l.source, '—')}</select></label>
      <label class="f">Campaign<input type="text" name="campaign" value="${esc(l.campaign)}" placeholder="e.g. Diwali Sale"></label>
      <label class="f">Interested in<select name="product">${C.opts(S.meta.products, l.product, '—')}</select></label>
      <label class="f">Budget<input type="text" name="budget" value="${esc(l.budget)}" placeholder="e.g. 25,000"></label>
      <label class="f">Hot / Warm / Cold<select name="priority"><option value="normal">Warm</option><option value="hot" ${l.priority === 'hot' ? 'selected' : ''}>Hot</option><option value="low" ${l.priority === 'low' ? 'selected' : ''}>Cold</option></select></label>
      ${C.isMgr() ? `<label class="f">Executive ${lockOwner ? `<span class="small">${ic('lock', 11)} only admin can change</span>` : ''}<select name="assigned_to" ${lockOwner ? 'disabled' : ''}>${C.userOpts(l.assigned_to, { includeNone: true, noneLabel: isNew ? 'Auto (share equally)' : 'Unassigned' })}</select></label>` : ''}
      ${isNew ? `<label class="check" style="align-self:end"><input type="checkbox" name="premium" value="1"> ${ic('star', 14)} Premium lead (send to GetGabs)</label>` : ''}
      <label class="f full">Notes<textarea name="notes">${esc(l.notes)}</textarea></label>
      <datalist id="states">${['Delhi', 'Uttar Pradesh', 'Haryana', 'Punjab', 'Uttarakhand', 'Rajasthan', 'Maharashtra', 'Karnataka', 'Tamil Nadu', 'Telangana', 'Gujarat', 'West Bengal', 'Bihar', 'Madhya Pradesh'].map((s) => `<option>${s}</option>`).join('')}</datalist>
    </form>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="lf-save">${isNew ? 'Add lead' : 'Save changes'}</button>` });
  $('#lf-save', m.el).onclick = async () => {
    const f = $('#lead-form', m.el);
    if (!f.reportValidity()) return;
    const body = Object.fromEntries(new FormData(f));
    if (lockOwner) delete body.assigned_to;
    if (isNew) body.premium = !!f.premium?.checked;
    try {
      const r = isNew ? await C.api('/api/leads', { body }) : await C.api('/api/leads/' + l.id, { method: 'PUT', body });
      m.close(); C.toast(isNew ? 'Lead added' : 'Lead updated', 'ok'); onSaved && onSaved(r);
    } catch (e) {
      if (e.status === 409 && e.data?.lead_id) {
        if (await C.confirm(esc(e.message) + '. No duplicate was created. Open the existing lead?', 'Open lead')) { m.close(); location.hash = '#/lead/' + e.data.lead_id; }
      } else C.fail(e);
    }
  };
};

// ===================== CALLING =====================
C.startCall = async (lead, { after } = {}) => {
  try {
    const r = await C.api(`/api/leads/${lead.id}/call`, { body: {} });
    if (r.mode === 'kommuno' && r.ok) C.toast(r.message, 'ok');
    else { if (r.mode === 'kommuno' || (S.meta.kommunoEnabled && r.message)) C.toast(r.message, 'err'); window.location.href = r.tel; }
  } catch (e) { if (e.status === 404) return C.fail(e); window.location.href = 'tel:' + lead.phone; }
  setTimeout(() => (after ? after() : C.outcomeModal(lead, null, { onDone: () => C.route() })), 1200);
};

// ===================== CALL OUTCOME =====================
C.outcomeModal = (lead, preset, { onDone, title } = {}) => {
  let sel = preset;
  const now = new Date();
  const at = (h, mm, addDays = 0) => { const d = new Date(); d.setDate(d.getDate() + addDays); d.setHours(h, mm, 0, 0); return d; };
  const quick = [['+30 min', new Date(Date.now() + 30 * 60000)], ['+1 hour', new Date(Date.now() + 3600000)], ['+2 hours', new Date(Date.now() + 7200000)],
    ...(now.getHours() < 17 ? [['Today 6 PM', at(18, 0)]] : []), ['Tomorrow 11 AM', at(11, 0, 1)], ['Tomorrow 4 PM', at(16, 0, 1)], ['In 2 days', at(11, 0, 2)], ['Next week', at(11, 0, 7)]];
  const grid = ['open', 'won', 'closed', 'invalid'].map((g) => {
    const list = S.meta.statuses.filter((s) => (s.group || 'open') === g && s.key !== 'new');
    return list.length ? `<div class="dg-h">${C.GROUPS[g].label}</div><div class="dispo-grid">${list.map((s) => `<button type="button" class="dispo ${s.key === sel ? 'sel' : ''}" data-k="${s.key}" style="--c:${s.color}"><span class="dot"></span>${esc(s.label)}</button>`).join('')}</div>` : '';
  }).join('');
  const m = C.modal({ title: title || `Call outcome — ${esc(lead.name || lead.phone || '')}`, wide: true, body: `<div id="oc-grid">${grid}</div><div id="oc-rest" class="col" style="margin-top:14px"></div>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="oc-save" disabled>Save outcome</button>` });
  const rest = $('#oc-rest', m.el);
  function draw() {
    $$('.dispo', m.el).forEach((b) => b.classList.toggle('sel', b.dataset.k === sel));
    $('#oc-save', m.el).disabled = !sel;
    if (!sel) { rest.innerHTML = '<div class="muted small">Choose what happened on the call.</div>'; return; }
    const s = C.stDef(sel);
    let rule = '';
    if (s.group === 'won') rule = 'Lead will be marked as converted. Tip: use "Record sale" on the lead to save the product and amount.';
    else if (s.group === 'closed' || s.group === 'invalid') rule = 'Lead will be closed. No more follow-ups.';
    else if (s.requireDate) rule = '<b>Pick when to call back</b> — required for this status.';
    else if (s.retryMinutes) rule = `Automatic retry in <b>${s.retryMinutes >= 60 ? s.retryMinutes / 60 + ' hour(s)' : s.retryMinutes + ' min'}</b> (moved into working hours). After ${S.meta.rules.maxAttempts} unanswered attempts the lead is closed automatically.`;
    else if (s.nextDayAt) rule = `Automatic follow-up <b>next working day at ${esc(s.nextDayAt)}</b>. Pick a time below only to change it.`;
    else rule = 'No automatic follow-up. Pick a time below if you want a reminder.';
    const note = $('#oc-note', m.el)?.value || '';
    rest.innerHTML = `<div class="fu-box small">${rule}</div>
      ${s.group === 'open' ? `<label class="f">Follow-up date & time ${s.requireDate ? '*' : '(optional)'}<input type="datetime-local" id="oc-date"></label><div class="quick">${quick.map(([l], i) => `<button type="button" class="btn sm" data-qd="${i}">${l}</button>`).join('')}</div>` : ''}
      <label class="f">Note / what the customer said<textarea id="oc-note" placeholder="e.g. Wants i5 laptop under ₹25k, will visit Saturday">${esc(note)}</textarea></label>`;
    $$('[data-qd]', rest).forEach((b) => (b.onclick = () => ($('#oc-date', rest).value = C.toInputLocal(quick[b.dataset.qd][1]))));
  }
  $$('.dispo', m.el).forEach((b) => (b.onclick = () => { sel = b.dataset.k; draw(); }));
  draw();
  $('#oc-save', m.el).onclick = async () => {
    const dv = $('#oc-date', m.el)?.value;
    if (C.stDef(sel).requireDate && !dv) return C.toast('Please pick a follow-up date & time', 'err');
    const btn = $('#oc-save', m.el); btn.disabled = true;
    try {
      const r = await C.api(`/api/leads/${lead.id}/status`, { body: { status: sel, note: $('#oc-note', m.el)?.value || '', followup_at: dv ? new Date(dv).toISOString() : null } });
      m.close();
      C.toast(`Saved: ${C.stDef(sel).label}${r.next_followup_at ? ' · next follow-up ' + C.fmtDT(r.next_followup_at) : ''}`, 'ok');
      if (r.status !== sel) C.toast(`Lead auto-closed after ${r.attempts} unanswered attempts`);
      onDone && onDone(r);
    } catch (e) { btn.disabled = false; C.fail(e); }
  };
  return m;
};

C.followupModal = (l, onDone) => {
  const at = (h, mm, add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); d.setHours(h, mm, 0, 0); return d; };
  const quick = [['+1 hour', new Date(Date.now() + 3600000)], ['+3 hours', new Date(Date.now() + 3 * 3600000)], ['Tomorrow 11 AM', at(11, 0, 1)], ['Tomorrow 5 PM', at(17, 0, 1)], ['In 3 days', at(11, 0, 3)], ['Next week', at(11, 0, 7)]];
  const m = C.modal({ title: 'Schedule follow-up — ' + esc(l.name || l.phone), body: `<div class="col">
      <label class="f">Date & time<input type="datetime-local" id="fu-date" value="${C.toInputLocal(l.next_followup_at || at(11, 0, 1))}"></label>
      <div class="quick">${quick.map(([t], i) => `<button class="btn sm" data-q="${i}">${t}</button>`).join('')}</div>
      <label class="f">Reminder note<input type="text" id="fu-note" value="${esc(l.followup_note || '')}" placeholder="e.g. Share MacBook price"></label></div>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="fu-save">Save</button>` });
  $$('[data-q]', m.el).forEach((b) => (b.onclick = () => ($('#fu-date', m.el).value = C.toInputLocal(quick[b.dataset.q][1]))));
  $('#fu-save', m.el).onclick = async () => {
    const v = $('#fu-date', m.el).value; if (!v) return C.toast('Pick a date', 'err');
    try { await C.api(`/api/leads/${l.id}/followup`, { body: { due_at: new Date(v).toISOString(), note: $('#fu-note', m.el).value } }); m.close(); C.toast('Follow-up scheduled', 'ok'); onDone && onDone(); } catch (e) { C.fail(e); }
  };
};

// ===================== SEND PRODUCT PHOTOS / VIDEOS / PRICES ON WHATSAPP =====================
C.shareModal = async (lead, onDone) => {
  let products = [];
  try { products = await C.api('/api/products'); } catch (e) { return C.fail(e); }
  if (!products.length) return C.toast(C.isMgr() ? 'No products yet — add them in Products first' : 'No products in the catalog yet. Ask your manager to add them.', 'err');
  const picked = new Set();
  let cat = '', q = '';
  const cats = [...new Set(products.map((p) => p.category))];
  const m = C.modal({ title: `Send products to ${esc(lead.name || lead.phone)} on WhatsApp`, wide: 'xl', body: `
    <div class="row wrap"><input type="search" id="sp-q" class="grow" placeholder="Search model, processor, RAM, SSD…" style="min-width:200px">
      <div class="pills">${['', ...cats].map((c) => `<button class="pill ${c === '' ? 'active' : ''}" data-c="${esc(c)}">${c || 'All models'}</button>`).join('')}</div></div>
    <div class="row between" style="margin:10px 0 6px"><span class="small muted" id="sp-count"></span><button class="btn sm" id="sp-all">Select all shown</button></div>
    <div id="sp-list" class="sp-list"></div>
    <label class="f" style="margin-top:10px">Add a message (optional)<input type="text" id="sp-note" placeholder="e.g. Free delivery in Delhi NCR this week"></label>`,
    footer: `<span class="small muted grow">The customer gets prices, processor, RAM & SSD in the message, plus a link with all photos & videos.</span><button class="btn" data-close>Cancel</button><button class="btn wa" id="sp-send" disabled>${ic('wa')}Send on WhatsApp</button>` });
  const shown = () => products.filter((p) => (!cat || p.category === cat) && (!q || `${p.name} ${p.model || ''} ${p.processor} ${p.ram} ${p.ssd}`.toLowerCase().includes(q)));
  const draw = () => {
    const list = shown();
    $('#sp-list', m.el).innerHTML = list.map((p) => {
      const img = p.media.find((x) => x.kind === 'image');
      const vids = p.media.filter((x) => x.kind === 'video').length + (p.video_links || []).length;
      return `<label class="sp-item ${picked.has(p.id) ? 'on' : ''}"><input type="checkbox" data-p="${p.id}" ${picked.has(p.id) ? 'checked' : ''}>
        <div class="sp-thumb">${img ? `<img src="/m/${img.token}" alt="">` : ic('box', 26)}</div>
        <div class="grow"><div class="bold">${esc(p.name)}${p.model ? ` <span class="muted">${esc(p.model)}</span>` : ''}</div>
        <div class="small">${esc(p.processor)} · ${esc(p.ram)} RAM · ${esc(p.ssd)} SSD</div>
        <div class="small muted">${p.media.filter((x) => x.kind === 'image').length} photos · ${vids} videos · ${esc(p.category)}</div></div>
        <b class="price">${C.money(p.price)}</b></label>`;
    }).join('') || '<div class="empty">No products match.</div>';
    $('#sp-count', m.el).textContent = `${list.length} shown · ${picked.size} selected`;
    $('#sp-send', m.el).disabled = !picked.size;
    $('#sp-send', m.el).innerHTML = `${ic('wa')}Send ${picked.size || ''} on WhatsApp`;
    $$('[data-p]', m.el).forEach((c) => (c.onchange = () => { c.checked ? picked.add(+c.dataset.p) : picked.delete(+c.dataset.p); draw(); }));
  };
  $$('[data-c]', m.el).forEach((b) => (b.onclick = () => { cat = b.dataset.c; $$('[data-c]', m.el).forEach((x) => x.classList.toggle('active', x === b)); draw(); }));
  $('#sp-q', m.el).oninput = C.debounce(() => { q = $('#sp-q', m.el).value.trim().toLowerCase(); draw(); }, 200);
  $('#sp-all', m.el).onclick = () => { shown().forEach((p) => picked.add(p.id)); draw(); };
  $('#sp-send', m.el).onclick = async () => {
    try {
      const r = await C.api(`/api/leads/${lead.id}/share`, { body: { product_ids: [...picked], note: $('#sp-note', m.el).value } });
      m.close();
      C.openWhatsApp(r.wa);
      C.toast('WhatsApp opened with the products — press Send in WhatsApp', 'ok');
      onDone && onDone();
    } catch (e) { C.fail(e); }
  };
  draw();
};

// ===================== RECORD SALE =====================
C.saleModal = async (lead, onDone) => {
  let products = [];
  try { products = await C.api('/api/products'); } catch {}
  const m = C.modal({ title: 'Record sale — ' + esc(lead.name || lead.phone), wide: true, body: `<form id="sale-f" class="form-grid">
      <label class="f full">Product from catalog<select name="product_id"><option value="">— Not in catalog / type below —</option>${products.map((p) => `<option value="${p.id}" data-price="${p.price}" data-name="${esc(p.name)}" data-cat="${esc(p.category)}">${esc(p.name)}${p.model ? ' (' + esc(p.model) + ')' : ''} — ${C.money(p.price)}</option>`).join('')}</select></label>
      <label class="f">Product name *<input type="text" name="product_name" value="${esc(lead.product || '')}" required></label>
      <label class="f">Type<select name="category">${C.opts(S.meta.productCategories || ['Windows', 'MacBook'], '', '—')}</select></label>
      <label class="f">Sale amount (₹) *<input type="number" name="amount" min="1" required></label>
      <label class="f">Quantity<input type="number" name="quantity" value="1" min="1"></label>
      <label class="f">Payment mode<select name="payment_mode">${C.opts(S.meta.paymentModes || [], 'UPI', '—')}</select></label>
      <label class="f">Payment status<select name="payment_status"><option value="paid">Paid</option><option value="partial">Partly paid</option><option value="pending">Pending</option></select></label>
      <label class="f">Invoice no.<input type="text" name="invoice_no"></label>
      <label class="f">Serial no. (laptop)<input type="text" name="serial_no"></label>
      <label class="f">Sale date<input type="datetime-local" name="sold_at" value="${C.toInputLocal(new Date())}"></label>
      ${C.isMgr() ? `<label class="f">Sold by<select name="user_id">${C.userOpts(lead.assigned_to || S.me.id, {})}</select></label>` : ''}
      <label class="f full">Notes<input type="text" name="notes" placeholder="e.g. with charger + bag, 6 months warranty"></label>
      <label class="check full"><input type="checkbox" name="mark_converted" checked> Mark this lead as Converted / Sold</label>
    </form>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn green" id="sale-save">${ic('rupee')}Save sale</button>` });
  const f = $('#sale-f', m.el);
  f.product_id.onchange = () => {
    const o = f.product_id.selectedOptions[0];
    if (o && o.value) { f.product_name.value = o.dataset.name; f.amount.value = o.dataset.price; f.category.value = o.dataset.cat; }
  };
  $('#sale-save', m.el).onclick = async () => {
    if (!f.reportValidity()) return;
    const body = Object.fromEntries(new FormData(f));
    body.mark_converted = f.mark_converted.checked;
    if (body.sold_at) body.sold_at = new Date(body.sold_at).toISOString();
    try { await C.api(`/api/leads/${lead.id}/sales`, { body }); m.close(); C.toast('Sale saved 🎉', 'ok'); onDone && onDone(); } catch (e) { C.fail(e); }
  };
};

// ===================== LEAD PAGE =====================
C.PAGES.lead = async (id) => {
  const d = await C.api('/api/leads/' + id);
  const l = d.lead;
  C.setTitle(l.name || l.phone, `<button class="btn" id="ld-edit">${ic('edit')}<span>Edit</span></button>${C.isAdmin() ? `<button class="icon-btn" id="ld-del" title="Delete">${ic('trash')}</button>` : ''}`, true);
  const fuOver = l.next_followup_at && new Date(l.next_followup_at) < Date.now();
  const iconFor = { status: 'status', note: 'note', call: 'phone', followup: 'clock', assign: 'lock', system: 'sys', edit: 'edit', whatsapp: 'wa', share: 'image', sale: 'rupee', premium: 'star' };
  const tlColor = { whatsapp: '#25d366', share: '#0ea5e9', sale: '#16a34a', premium: '#ca8a04', assign: '#7c3aed' };
  const salesTotal = d.sales.reduce((a, s) => a + Number(s.amount || 0), 0);
  C.view().innerHTML = `
  <div class="split">
    <div>
      <div class="card">
        <div class="lead-head"><div class="avatar lg">${esc(C.initials(l.name))}</div>
          <div class="grow"><h1>${esc(l.name || 'Name not defined yet')}</h1>
            <div class="big-phone">${esc(l.phone)}</div>
            <div class="row wrap" style="margin-top:6px">${C.chip(l.status)}${C.priChip(l.priority)}${C.premChip(l.premium)}${l.source ? `<span class="chip">${esc(l.source)}</span>` : ''}${l.product ? `<span class="chip">${esc(l.product)}</span>` : ''}${l.campaign ? `<span class="chip">${esc(l.campaign)}</span>` : ''}</div>
          </div>
          <button class="prem-toggle ${l.premium ? 'on' : ''}" id="ld-prem" title="${l.premium ? 'Premium lead — click to remove' : 'Mark as Premium (sends to GetGabs)'}">${ic('star', 18)}<span>${l.premium ? 'Premium' : 'Mark Premium'}</span></button></div>
        <div class="owner-box">${ic('lock', 15)}<div class="grow">Executive: <b>${esc(d.owner?.name || 'Not assigned')}</b>${l.owner_since ? ` <span class="small muted">· handling since ${esc(C.fmtDT(l.owner_since))}</span>` : ''}
          <div class="small muted">${l.assigned_to ? 'This customer always goes to this executive. Only admin can change it.' : 'The first executive who talks to this customer becomes the owner.'}</div></div>
          ${d.can_reassign ? `<select id="ld-assign" style="width:auto;min-height:34px">${C.userOpts(l.assigned_to, { includeNone: true })}</select>` : ''}</div>
        <div class="actions-bar a5">
          <button class="btn primary lg" id="ld-call">${ic('phone')}Call</button>
          <a class="btn wa lg" href="${C.waLink(l.phone)}" target="_blank" rel="noopener">${ic('wa')}WhatsApp</a>
          <button class="btn lg" id="ld-share">${ic('image')}<span>Send photos & price</span></button>
          <button class="btn lg" id="ld-outcome">${ic('check')}Outcome</button>
          <button class="btn lg green-o" id="ld-sale">${ic('rupee')}Record sale</button>
        </div>
        <div class="fu-box ${fuOver ? 'over' : ''}" style="margin-top:14px">
          <div class="row between wrap"><div><div class="small muted">Next follow-up</div>
            <div class="bold">${l.next_followup_at ? C.dueHtml(l.next_followup_at) + ` <span class="muted small">(${C.rel(l.next_followup_at)})</span>` : 'Not scheduled'}</div>
            ${l.followup_note ? `<div class="small">${esc(l.followup_note)}</div>` : ''}</div>
            <div class="row"><button class="btn sm" id="ld-fu">${l.next_followup_at ? 'Change' : 'Schedule'}</button>${l.next_followup_at ? '<button class="btn sm" id="ld-fu-clear">Clear</button>' : ''}</div></div>
        </div>
      </div>
      <div class="card"><h2 style="margin-bottom:10px">Quick outcome</h2>
        ${['open', 'won', 'closed', 'invalid'].map((g) => { const list = S.meta.statuses.filter((s) => (s.group || 'open') === g && s.key !== 'new'); return list.length ? `<div class="dg-h">${C.GROUPS[g].label}</div><div class="dispo-grid">${list.map((s) => `<button class="dispo ${s.key === l.status ? 'sel' : ''}" data-k="${s.key}" style="--c:${s.color}"><span class="dot"></span>${esc(s.label)}</button>`).join('')}</div>` : ''; }).join('')}
      </div>
      <div class="card">
        <div class="tabs"><button class="active" data-tab="act">Activity (${d.activities.length})</button><button data-tab="calls">Calls (${d.calls.length})</button><button data-tab="fu">Follow-ups (${d.followups.length})</button><button data-tab="sales">Sales (${d.sales.length})</button><button data-tab="shares">Sent products (${d.shares.length})</button></div>
        <div data-pane="act">
          <div class="row" style="margin-bottom:8px"><input type="text" id="ld-note" placeholder="Add a note…" class="grow"><button class="btn primary" id="ld-note-btn">Add</button></div>
          <div class="timeline">${d.activities.map((a) => {
            let meta = {}; try { meta = JSON.parse(a.meta || '{}'); } catch {}
            const col = a.type === 'status' ? C.stDef(a.status).color : tlColor[a.type];
            const label = { followup: 'Follow-up', whatsapp: 'WhatsApp', share: 'Products sent', sale: 'Sale', premium: 'Premium', assign: 'Executive', system: 'System', edit: 'Edited', note: 'Note', call: 'Call' }[a.type] || a.type;
            return `<div class="tl"><div class="ic" ${col ? `style="background:${col}22;color:${col}"` : ''}>${ic(iconFor[a.type] || 'sys')}</div><div class="body">
              <div class="row wrap">${a.type === 'status' ? C.chip(a.status) : `<b class="small">${esc(label)}</b>`}
              ${a.type === 'status' && meta.to && meta.to !== a.status ? '→ ' + C.chip(meta.to) : ''}<span class="small muted">${esc(a.user_name || 'System')} · ${esc(C.fmtDT(a.created_at))}</span></div>
              ${a.note ? `<div style="margin-top:3px;white-space:pre-wrap">${esc(a.note)}</div>` : ''}
              ${meta.due_at ? `<div class="small muted">For ${esc(C.fmtDT(meta.due_at))}</div>` : ''}
              ${meta.url ? `<div class="small"><a href="${esc(meta.url)}" target="_blank" rel="noopener">Open product link</a></div>` : ''}
              ${meta.recording ? `<audio controls preload="none" src="${esc(meta.recording)}"></audio>` : ''}</div></div>`;
          }).join('') || '<div class="empty">No activity yet</div>'}</div>
        </div>
        <div data-pane="calls" class="hide">${d.calls.length ? `<div class="table-wrap"><table class="t"><tr><th>When</th><th>Type</th><th>Result</th><th>Duration</th><th>Executive</th></tr>
          ${d.calls.map((c) => `<tr><td class="small">${esc(C.fmtDT(c.created_at))}</td><td class="small">${c.direction === 'inbound' ? 'Incoming' : 'Outgoing'} · ${esc(c.source)}</td><td>${esc(c.status || '')}</td><td>${C.dur(c.duration)}</td><td class="small">${esc(c.user_name || '')}</td></tr>
            ${c.recording_url ? `<tr><td colspan="5"><audio controls preload="none" src="${esc(c.recording_url)}"></audio></td></tr>` : ''}`).join('')}</table></div>` : '<div class="empty">No calls logged yet</div>'}</div>
        <div data-pane="fu" class="hide">${d.followups.map((f) => `<div class="list-item" style="cursor:default"><div class="grow"><div class="bold small">${f.done ? esc(C.fmtDT(f.due_at)) : C.dueHtml(f.due_at)}</div><div class="small muted">${esc(f.note || '')} ${f.auto ? '· auto' : ''}</div></div>${f.done ? '<span class="chip">Done</span>' : '<span class="chip" style="background:#ede9fe;color:#6d28d9">Pending</span>'}</div>`).join('') || '<div class="empty">No follow-ups</div>'}</div>
        <div data-pane="sales" class="hide">${d.sales.length ? `<div class="table-wrap"><table class="t"><tr><th>Date</th><th>Product</th><th>Amount</th><th>Payment</th><th>By</th></tr>${d.sales.map((s) => `<tr><td class="small">${esc(C.fmtDT(s.sold_at))}</td><td>${esc(s.product_name)}${s.quantity > 1 ? ' × ' + s.quantity : ''}<div class="small muted">${esc([s.invoice_no && 'Inv ' + s.invoice_no, s.serial_no && 'S/N ' + s.serial_no].filter(Boolean).join(' · '))}</div></td><td><b>${C.money(s.amount)}</b></td><td class="small">${esc(s.payment_mode || '—')} ${C.payChip(s.payment_status)}</td><td class="small">${esc(s.user_name || '')}</td></tr>`).join('')}
          <tr><td colspan="2"><b>Total</b></td><td colspan="3"><b>${C.money(salesTotal)}</b></td></tr></table></div>` : '<div class="empty">No sales yet. Use "Record sale" when the customer buys.</div>'}</div>
        <div data-pane="shares" class="hide">${d.shares.map((s) => `<div class="list-item" style="cursor:default"><div class="grow"><div class="small"><b>${JSON.parse(s.product_ids || '[]').length} product(s)</b> sent by ${esc(s.user_name || '')} · ${esc(C.fmtDT(s.created_at))}</div>
          <div class="small ${s.views ? '' : 'muted'}">${s.views ? `Customer opened it ${s.views} time${s.views > 1 ? 's' : ''} · last ${esc(C.fmtDT(s.last_viewed_at))}` : 'Not opened yet'}</div></div><a class="btn sm" href="/s/${esc(s.token)}" target="_blank" rel="noopener">View</a></div>`).join('') || '<div class="empty">No products sent yet.</div>'}</div>
      </div>
    </div>
    <div>
      <div class="card"><div class="card-h"><h2>Details</h2><button class="btn sm" id="ld-edit2">${ic('edit')}Edit</button></div>
        <div class="kv">
          <span class="k">Mobile</span><span>${esc(l.phone)}</span>
          ${l.alt_phone ? `<span class="k">Alternate</span><span><a href="tel:${esc(l.alt_phone)}">${esc(l.alt_phone)}</a></span>` : ''}
          <span class="k">Email</span><span>${esc(l.email || '—')}</span>
          <span class="k">Company</span><span>${esc(l.company || '—')}</span>
          <span class="k">City</span><span>${esc(l.city || '—')}</span>
          <span class="k">State</span><span>${esc(l.state || '—')}</span>
          <span class="k">Source</span><span>${esc(l.source || '—')}</span>
          <span class="k">Campaign</span><span>${esc(l.campaign || '—')}</span>
          <span class="k">Interested in</span><span>${esc(l.product || '—')}</span>
          <span class="k">Budget</span><span>${esc(l.budget || '—')}</span>
          <span class="k">Unanswered tries</span><span>${l.attempts} / ${S.meta.rules.maxAttempts}</span>
          <span class="k">Total calls</span><span>${l.total_calls}</span>
          <span class="k">Last contacted</span><span>${l.last_contacted_at ? esc(C.fmtDT(l.last_contacted_at)) : 'Never'}</span>
          <span class="k">In this status</span><span>${esc(C.rel(l.status_changed_at || l.updated_at).replace(' ago', ''))}</span>
          <span class="k">Sales</span><span>${salesTotal ? `<b style="color:var(--green)">${C.money(salesTotal)}</b>` : '—'}</span>
          ${l.premium ? `<span class="k">GetGabs</span><span class="small">${esc(l.getgabs_status || 'not sent')} <button class="btn sm" id="ld-gg">Send again</button></span>` : ''}
          <span class="k">Created</span><span>${esc(C.fmtDT(l.created_at))}</span>
        </div>
        ${l.notes ? `<div class="notes small">${esc(l.notes)}</div>` : ''}
      </div>
    </div>
  </div>`;
  const reload = () => C.PAGES.lead(id);
  $('#ld-call').onclick = () => C.startCall(l, { after: () => C.outcomeModal(l, null, { onDone: reload }) });
  $('#ld-outcome').onclick = () => C.outcomeModal(l, null, { onDone: reload });
  $('#ld-share').onclick = () => C.shareModal(l, reload);
  $('#ld-sale').onclick = () => C.saleModal(l, reload);
  $$('.dispo-grid .dispo', C.view()).forEach((b) => (b.onclick = () => C.outcomeModal(l, b.dataset.k, { onDone: reload })));
  $('#ld-edit').onclick = $('#ld-edit2').onclick = () => C.leadFormModal(l, reload);
  $('#ld-prem').onclick = async () => {
    try {
      const r = await C.api(`/api/leads/${id}/premium`, { body: { on: !l.premium } });
      C.toast(!l.premium ? (r.push?.ok ? 'Marked Premium and sent to GetGabs' : 'Marked Premium' + (r.push && !r.push.skipped ? ' — GetGabs: ' + r.push.message : '')) : 'Premium removed', r.push && !r.push.ok && !r.push.skipped ? 'err' : 'ok');
      reload();
    } catch (e) { C.fail(e); }
  };
  const gg = $('#ld-gg'); if (gg) gg.onclick = async () => { try { const r = await C.api(`/api/leads/${id}/getgabs`, { body: {} }); C.toast(r.message, r.ok ? 'ok' : 'err'); reload(); } catch (e) { C.fail(e); } };
  const del = $('#ld-del');
  if (del) del.onclick = async () => { if (await C.confirm('Delete this lead and all its history?', 'Delete', true)) { try { await C.api('/api/leads/' + id, { method: 'DELETE' }); C.toast('Lead deleted'); location.hash = '#/leads'; } catch (e) { C.fail(e); } } };
  $('#ld-fu').onclick = () => C.followupModal(l, reload);
  const clr = $('#ld-fu-clear');
  if (clr) clr.onclick = async () => { try { await C.api(`/api/leads/${id}/followup`, { method: 'DELETE' }); reload(); } catch (e) { C.fail(e); } };
  const as = $('#ld-assign');
  if (as) as.onchange = async () => {
    if (l.assigned_to && !(await C.confirm(`Move this customer from ${esc(d.owner?.name || '')} to another executive?`, 'Yes, move'))) { as.value = l.assigned_to || ''; return; }
    try { await C.api('/api/leads/' + id, { method: 'PUT', body: { assigned_to: as.value || null } }); C.toast('Executive changed', 'ok'); reload(); } catch (e) { C.fail(e); as.value = l.assigned_to || ''; }
  };
  const addNote = async () => { const v = $('#ld-note').value.trim(); if (!v) return; try { await C.api(`/api/leads/${id}/note`, { body: { note: v } }); reload(); } catch (e) { C.fail(e); } };
  $('#ld-note-btn').onclick = addNote;
  $('#ld-note').onkeydown = (e) => { if (e.key === 'Enter') addNote(); };
  $$('.tabs button', C.view()).forEach((b) => (b.onclick = () => {
    $$('.tabs button', C.view()).forEach((x) => x.classList.toggle('active', x === b));
    $$('[data-pane]', C.view()).forEach((p) => p.classList.toggle('hide', p.dataset.pane !== b.dataset.tab));
  }));
};

// ===================== CALL QUEUE =====================
C.PAGES.queue = async () => {
  const mine = C.isMgr() ? (sessionStorage.getItem('q_mine') ?? '1') : '1';
  C.setTitle('Start calling', C.isMgr() ? `<select id="q-mine" style="width:auto"><option value="1">My leads</option><option value="0" ${mine === '0' ? 'selected' : ''}>Whole team</option></select>` : '');
  const sel = $('#q-mine'); if (sel) sel.onchange = () => { sessionStorage.setItem('q_mine', sel.value); S.queueSkip = []; C.PAGES.queue(); };
  const r = await C.api(`/api/queue/next?mine=${mine}&skip=${S.queueSkip.join(',')}`);
  if (!r.next) {
    C.view().innerHTML = `<div class="card queue-card empty"><div style="font-size:40px">🎉</div><h2>All caught up!</h2>
      <p>No follow-ups are due right now${S.queueSkip.length ? ` (you skipped ${S.queueSkip.length})` : ''}. New leads and automatic follow-ups appear here by themselves.</p>
      <div class="row" style="justify-content:center">${S.queueSkip.length ? '<button class="btn" id="q-reset">Show skipped leads</button>' : ''}<a class="btn primary" href="#/action?tab=upcoming">Upcoming follow-ups</a></div></div>`;
    const rs = $('#q-reset'); if (rs) rs.onclick = () => { S.queueSkip = []; C.PAGES.queue(); };
    return;
  }
  const l = r.next;
  const det = await C.api('/api/leads/' + l.id);
  const lastNotes = det.activities.filter((a) => a.note && ['note', 'status', 'whatsapp'].includes(a.type)).slice(0, 3);
  C.view().innerHTML = `<div class="queue-card">
    <div class="row between small muted" style="margin-bottom:8px"><span><b style="color:var(--text)">${r.remaining}</b> lead${r.remaining === 1 ? '' : 's'} waiting to be called</span><span>${S.queueSkip.length ? S.queueSkip.length + ' skipped' : ''}</span></div>
    <div class="card">
      <div class="lead-head"><div class="avatar lg">${esc(C.initials(l.name))}</div><div class="grow">
        <h1>${esc(l.name || 'Name not defined yet')}</h1><div class="big-phone">${esc(l.phone)}</div>
        <div class="row wrap" style="margin-top:6px">${C.chip(l.status)}${C.priChip(l.priority)}${C.premChip(l.premium)}${l.product ? `<span class="chip">${esc(l.product)}</span>` : ''}${l.source ? `<span class="chip">${esc(l.source)}</span>` : ''}</div></div></div>
      <div class="fu-box ${new Date(l.next_followup_at) < Date.now() - 60000 ? 'over' : ''}" style="margin-top:12px"><div class="small">Due ${C.dueHtml(l.next_followup_at)} · attempt ${l.attempts + 1}${l.city ? ' · ' + esc(l.city) : ''}${l.budget ? ' · Budget ' + esc(l.budget) : ''}</div>
        ${l.followup_note ? `<div class="bold">${esc(l.followup_note)}</div>` : ''}</div>
      ${lastNotes.length ? `<div style="margin-top:12px">${lastNotes.map((a) => `<div class="small" style="padding:4px 0;border-bottom:1px solid #f1f1f1">${a.status ? C.chip(a.status) + ' ' : ''}${esc(a.note)} <span class="muted">· ${C.rel(a.created_at)}</span></div>`).join('')}</div>` : ''}
      <div class="actions-bar a4">
        <button class="btn primary lg" id="q-call">${ic('phone')}Call now</button>
        <a class="btn wa lg" href="${C.waLink(l.phone)}" target="_blank" rel="noopener">${ic('wa')}WhatsApp</a>
        <button class="btn lg" id="q-share">${ic('image')}Photos</button>
        <button class="btn lg" id="q-skip">${ic('skip')}Skip</button>
      </div>
    </div>
    <div class="card"><h2 style="margin-bottom:10px">What happened?</h2>
      ${['open', 'won', 'closed', 'invalid'].map((g) => { const list = S.meta.statuses.filter((s) => (s.group || 'open') === g && s.key !== 'new'); return list.length ? `<div class="dg-h">${C.GROUPS[g].label}</div><div class="dispo-grid">${list.map((s) => `<button class="dispo" data-k="${s.key}" style="--c:${s.color}"><span class="dot"></span>${esc(s.label)}</button>`).join('')}</div>` : ''; }).join('')}
      <div class="row" style="margin-top:12px"><a href="#/lead/${l.id}" class="small">Open full lead details →</a></div>
    </div></div>`;
  const next = () => C.PAGES.queue();
  $('#q-call').onclick = () => C.startCall(l, { after: () => C.outcomeModal(l, null, { onDone: next, title: 'How did the call go?' }) });
  $('#q-skip').onclick = () => { S.queueSkip.push(l.id); next(); };
  $('#q-share').onclick = () => C.shareModal(l);
  $$('.dispo', C.view()).forEach((b) => (b.onclick = () => C.outcomeModal(l, b.dataset.k, { onDone: next })));
};

// ===================== ACTION CENTER (follow-ups) =====================
C.PAGES.followups = (id, q) => C.PAGES.action(id, q);
C.PAGES.action = async (_, q) => {
  let tab = q.get('tab') || 'overdue';
  C.setTitle('Action Center', `<a class="btn primary" href="#/queue">${ic('phone')}<span>Call due leads</span></a>`);
  const uSel = sessionStorage.getItem('ac_user') ?? (C.isMgr() ? '' : 'me');
  C.view().innerHTML = `<div id="ac-top"></div>
    <div class="row wrap" style="margin:14px 0 10px">${C.isMgr() ? `<select id="ac-user" style="width:auto"><option value="">All users</option><option value="me">Only me</option>${C.userOpts('', { all: false })}</select>` : ''}
      <div class="pills" id="ac-tabs">${[['overdue', 'Overdue'], ['today', 'Due today'], ['upcoming', 'Upcoming'], ['done', 'Done today']].map(([k, l]) => `<button class="pill" data-t="${k}">${l}</button>`).join('')}</div></div>
    <div class="grid g-perf"><div class="card" style="padding:6px 12px" id="ac-list"></div><div id="ac-side"></div></div>`;
  const usel = $('#ac-user'); if (usel) usel.value = uSel;
  const userParam = () => { const v = usel ? usel.value : 'me'; return v === 'me' ? '&mine=1' : v ? '&user=' + v : ''; };
  async function top() {
    const [ov, td, up, dn] = await Promise.all(['overdue', 'today', 'upcoming', 'done'].map((r) => C.api(`/api/followups?range=${r}${userParam()}`)));
    const pending = ov.length + td.length, done = dn.length;
    const pct = pending + done ? Math.round((done / (pending + done)) * 100) : 100;
    $('#ac-top').innerHTML = `<div class="card ac-head"><div class="row wrap" style="gap:18px">${C.ring(pct, { size: 86, label: 'DONE', color: pct >= 70 ? 'var(--green)' : pct >= 40 ? 'var(--amber)' : 'var(--red)' })}
      <div class="grow"><h2>Today's follow-ups</h2><div class="small"><b style="color:var(--green)">${pct}% done</b> · ${done} done · ${pending} still pending</div>
      <div class="small muted">Open each pending lead, call, and save the outcome — that marks the follow-up as done and moves your score up.</div>${C.progress(pct, 'var(--green)')}</div></div></div>
      <div class="grid g5" style="margin-top:12px">
        <div class="card stat amber"><div class="l">Due today</div><div class="n">${td.length}</div></div>
        <div class="card stat red"><div class="l">Overdue</div><div class="n">${ov.length}</div></div>
        <div class="card stat green"><div class="l">Done today</div><div class="n">${done}</div></div>
        <div class="card stat"><div class="l">Pending</div><div class="n">${pending}</div></div>
        <div class="card stat blue"><div class="l">Upcoming</div><div class="n">${up.length}</div></div></div>`;
    const byStatus = {}; ov.forEach((f) => (byStatus[f.status] = (byStatus[f.status] || 0) + 1));
    $('#ac-side').innerHTML = `<div class="card"><h2 style="margin-bottom:10px">Overdue by status</h2>${C.donutBlock(Object.entries(byStatus).sort((a, b) => b[1] - a[1]).map(([k, v]) => { const s = C.stDef(k); return { label: s.label, value: v, color: s.color }; }), { center: C.num(ov.length), sub: 'Overdue' })}</div>`;
  }
  async function load() {
    history.replaceState(null, '', '#/action?tab=' + tab);
    $$('#ac-tabs .pill').forEach((b) => b.classList.toggle('active', b.dataset.t === tab));
    const rows = await C.api(`/api/followups?range=${tab}${userParam()}`);
    $('#ac-list').innerHTML = rows.length ? rows.map((f) => `<div class="list-item" data-id="${f.lead_id}">
        <div class="avatar">${esc(C.initials(f.name))}</div>
        <div class="grow"><div class="row between wrap"><b>${esc(f.name || 'Name not defined yet')} ${C.priChip(f.priority)}</b>${C.chip(f.status)}</div>
          <div class="small">${tab === 'done' ? 'Done ' + esc(C.fmtDT(f.done_at)) : C.dueHtml(f.due_at)} <span class="muted">· ${esc(f.phone)}${f.assigned_name && C.isMgr() ? ' · ' + esc(f.assigned_name) : ''}</span></div>
          ${f.note ? `<div class="small muted ellipsis">${esc(f.note)}${f.auto ? ' (auto)' : ''}</div>` : ''}</div>
        ${tab !== 'done' ? `<button class="icon-btn" data-call='${esc(JSON.stringify({ id: f.lead_id, phone: f.phone, name: f.name }))}' style="color:var(--brand)" title="Call">${ic('phone')}</button>` : ''}</div>`).join('')
      : `<div class="empty">${tab === 'overdue' ? 'No overdue follow-ups. Great job! 👏' : 'Nothing here.'}</div>`;
    $$('#ac-list [data-id]').forEach((el) => (el.onclick = (e) => { if (e.target.closest('button')) return; location.hash = '#/lead/' + el.dataset.id; }));
    $$('#ac-list [data-call]').forEach((a) => (a.onclick = (e) => { e.stopPropagation(); const l = JSON.parse(a.dataset.call); C.startCall(l, { after: () => C.outcomeModal(l, null, { onDone: () => { load(); top(); } }) }); }));
  }
  $$('#ac-tabs .pill').forEach((b) => (b.onclick = () => { tab = b.dataset.t; load(); }));
  if (usel) usel.onchange = () => { sessionStorage.setItem('ac_user', usel.value); load(); top(); };
  await Promise.all([top(), load()]);
};
})();
