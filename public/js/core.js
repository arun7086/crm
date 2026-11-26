/* Renewfy CRM — core: helpers, API, modals, login, app shell, router, reminders, attendance, live calls */
(() => {
'use strict';
const C = (window.CRM = { PAGES: {} });

// ---------------- state ----------------
const S = (C.S = {
  token: localStorage.getItem('crm_token'), me: null, meta: null,
  notified: new Set(JSON.parse(sessionStorage.getItem('crm_notified') || '[]')),
  seenCalls: new Set(JSON.parse(sessionStorage.getItem('crm_seen_calls') || '[]')),
  queueSkip: [], timers: [], presence: null,
});

// ---------------- icons ----------------
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  leads: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  calls: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  team: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a7 7 0 0 1 16 0v1"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  more: '<circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/>',
  wa: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  skip: '<path d="m5 4 10 8-10 8zM19 5v14"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  status: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  sys: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a7 7 0 0 1 16 0v1"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54z"/>',
  star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"/>',
  rupee: '<path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 0 0 0-10"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  history: '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
  coffee: '<path d="M18 8h1a4 4 0 0 1 0 8h-1M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8zM6 1v3M10 1v3M14 1v3"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>', trash: '<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
};
const ic = (C.ic = (n, size) => `<svg viewBox="0 0 24 24" ${size ? `style="width:${size}px;height:${size}px"` : ''} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[n] || ''}</svg>`);

// ---------------- helpers ----------------
const $ = (C.$ = (s, el = document) => el.querySelector(s));
const $$ = (C.$$ = (s, el = document) => [...el.querySelectorAll(s)]);
const esc = (C.esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
C.isMgr = () => S.me && (S.me.role === 'admin' || S.me.role === 'manager');
C.isAdmin = () => S.me && S.me.role === 'admin';
C.debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const API_BASE = localStorage.getItem('crm_api_base') || '';

C.api = async function api(path, opts = {}) {
  const o = { method: opts.method || (opts.body !== undefined || opts.file ? 'POST' : 'GET'), headers: { ...(opts.headers || {}) } };
  if (S.token) o.headers.Authorization = 'Bearer ' + S.token;
  if (opts.file) { o.body = opts.file; o.headers['Content-Type'] = opts.file.type || 'application/octet-stream'; o.headers['X-File-Name'] = encodeURIComponent(opts.file.name || 'file'); }
  else if (opts.body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opts.body); }
  let res;
  try { res = await fetch(API_BASE + path, o); } catch { throw new Error('No internet connection / server not reachable'); }
  if (res.status === 401 && path !== '/api/login') { C.logout(true); throw new Error('Session expired'); }
  if (opts.raw) return res;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Request failed (' + res.status + ')'); e.data = data; e.status = res.status; throw e; }
  return data;
};
C.download = async (path, fallbackName) => {
  try {
    const r = await C.api(path, { raw: true });
    if (!r.ok) throw new Error('Download failed');
    const fn = ((r.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/) || [])[1] || fallbackName;
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = fn; a.click();
  } catch (e) { C.fail(e); }
};

C.toast = (msg, type = '') => {
  const el = document.createElement('div');
  el.className = 'toast ' + type; el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), type === 'err' ? 5500 : 3200);
};
C.fail = (e) => C.toast(e.message || String(e), 'err');

C.modal = ({ title, body, footer = '', wide = false, onOpen }) => {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide === 'xl' ? 'xl' : wide ? 'wide' : ''}"><div class="modal-h"><h2>${title}</h2><button class="icon-btn" data-close>${ic('x')}</button></div>
    <div class="modal-b">${body}</div>${footer ? `<div class="modal-f">${footer}</div>` : ''}</div>`;
  const close = () => bg.remove();
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) close(); });
  document.body.appendChild(bg);
  const m = { el: bg, close };
  onOpen && onOpen(m);
  return m;
};
C.confirm = (text, okLabel = 'Yes, continue', danger = false) => new Promise((resolve) => {
  const m = C.modal({ title: 'Please confirm', body: `<p>${text}</p>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cf-ok">${okLabel}</button>` });
  $('#cf-ok', m.el).onclick = () => { m.close(); resolve(true); };
  m.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === m.el) resolve(false); });
});

// ---------------- dates & formats ----------------
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
C.fmtTime = (d) => { d = new Date(d); let h = d.getHours(); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return `${pad(h)}:${pad(d.getMinutes())} ${ap}`; };
C.fmtDate = (d) => { d = new Date(d); return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
C.fmtDT = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso), now = new Date();
  const tmr = new Date(now); tmr.setDate(now.getDate() + 1);
  const yst = new Date(now); yst.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Today, ' + C.fmtTime(d);
  if (d.toDateString() === tmr.toDateString()) return 'Tomorrow, ' + C.fmtTime(d);
  if (d.toDateString() === yst.toDateString()) return 'Yesterday, ' + C.fmtTime(d);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : ''}, ${C.fmtTime(d)}`;
};
C.rel = (iso) => {
  if (!iso) return '';
  const diff = new Date(iso) - Date.now(), a = Math.abs(diff) / 60000;
  if (a < 1) return 'now';
  const s = a < 60 ? Math.round(a) + 'm' : a < 1440 ? Math.round(a / 60) + 'h' : Math.round(a / 1440) + 'd';
  return diff < 0 ? s + ' ago' : 'in ' + s;
};
C.dueHtml = (iso) => {
  if (!iso) return '<span class="muted">—</span>';
  const diff = new Date(iso) - Date.now();
  const cls = diff < 0 ? 'due-over' : diff < 3600000 ? 'due-soon' : '';
  return `<span class="${cls}" title="${esc(C.fmtDT(iso))}">${diff < 0 ? 'Overdue · ' : ''}${esc(C.fmtDT(iso))}</span>`;
};
C.toInputLocal = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
C.ymd = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
C.dur = (s) => { s = Math.round(Number(s) || 0); if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`; return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`; };
C.mins = (m) => { m = Math.round(Number(m) || 0); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
C.money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
C.num = (n) => Number(n || 0).toLocaleString('en-IN');
C.changeHtml = (ch, label = 'vs previous period') => {
  if (ch == null) return '';
  const up = ch >= 0;
  return `<span class="chg ${up ? 'up' : 'down'}">${up ? '↑' : '↓'} ${Math.abs(ch)}% <span class="muted">${label}</span></span>`;
};

// statuses & chips
C.stDef = (k) => (S.meta?.statuses || []).find((s) => s.key === k) || { key: k, label: k || '—', color: '#6b7280', group: 'open' };
C.chip = (k) => { const s = C.stDef(k); return `<span class="chip" style="background:${s.color}1a;color:${s.color}"><span class="dot" style="background:${s.color}"></span>${esc(s.label)}</span>`; };
C.priChip = (p) => (p === 'hot' ? '<span class="chip pri-hot">Hot</span>' : p === 'low' ? '<span class="chip pri-cold">Cold</span>' : '');
C.premChip = (p) => (p ? `<span class="chip prem">${ic('star', 11)} Premium</span>` : '');
C.initials = (n) => (String(n || '?').trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join('') || '?').toUpperCase();
C.GROUPS = { open: { label: 'In progress', color: '#7c3aed' }, won: { label: 'Converted', color: '#16a34a' }, closed: { label: 'Lost', color: '#64748b' }, invalid: { label: 'Invalid', color: '#9ca3af' } };
C.userOpts = (sel, { includeNone = false, noneLabel = 'Unassigned', all = false } = {}) =>
  (includeNone ? `<option value="">${noneLabel}</option>` : '') +
  (S.meta?.users || []).filter((u) => all || u.active).map((u) => `<option value="${u.id}" ${String(sel) === String(u.id) ? 'selected' : ''}>${esc(u.name)}${u.role !== 'agent' ? ' (' + u.role + ')' : ''}</option>`).join('');
C.opts = (list, sel, blank) => (blank !== undefined ? `<option value="">${blank}</option>` : '') + (list || []).map((v) => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
C.statusOpts = (sel, blank) => (blank !== undefined ? `<option value="">${blank}</option>` : '') +
  ['open', 'won', 'closed', 'invalid'].map((g) => {
    const list = (S.meta?.statuses || []).filter((s) => (s.group || 'open') === g);
    return list.length ? `<optgroup label="${C.GROUPS[g].label}">${list.map((s) => `<option value="${s.key}" ${s.key === sel ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</optgroup>` : '';
  }).join('');
C.waLink = (phone, text) => { let d = String(phone).replace(/\D/g, ''); if (d.length === 10) d = '91' + d; if (d.length === 11 && d[0] === '0') d = '91' + d.slice(1); return 'https://wa.me/' + d + (text ? '?text=' + encodeURIComponent(text) : ''); };

// ---------------- date range picker (used by dashboards, history, sales, activity log) ----------------
C.RANGES = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', '7 days'], ['week', 'This week'], ['30d', '30 days'], ['month', 'This month'], ['lastmonth', 'Last month'], ['all', 'All time'], ['custom', 'Custom']];
C.rangeQS = (f) => `range=${f.range}${f.range === 'custom' ? `&from=${f.from || ''}&to=${f.to || ''}` : ''}`;
C.rangePicker = (el, f, onChange, { exclude = [] } = {}) => {
  const draw = () => {
    el.innerHTML = `<div class="range"><div class="pills">${C.RANGES.filter(([k]) => !exclude.includes(k)).map(([k, l]) => `<button class="pill ${f.range === k ? 'active' : ''}" data-r="${k}">${l}</button>`).join('')}</div>
      ${f.range === 'custom' ? `<div class="row custom-range"><input type="date" data-f="from" value="${f.from || ''}"><span class="muted">to</span><input type="date" data-f="to" value="${f.to || ''}"><button class="btn sm primary" data-apply>Apply</button></div>` : ''}</div>`;
    $$('[data-r]', el).forEach((b) => (b.onclick = () => {
      f.range = b.dataset.r;
      if (f.range === 'custom') { f.from = f.from || C.ymd(Date.now() - 29 * 86400000); f.to = f.to || C.ymd(Date.now()); draw(); return; }
      draw(); onChange();
    }));
    const ap = $('[data-apply]', el);
    if (ap) ap.onclick = () => { f.from = $('[data-f="from"]', el).value; f.to = $('[data-f="to"]', el).value; if (!f.from || !f.to) return C.toast('Pick both dates', 'err'); onChange(); };
  };
  draw();
};

// ---------------- sound / notifications ----------------
let audioCtx;
C.beep = (times = 2) => {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const t = i * 0.25, o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.0001, audioCtx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.3, audioCtx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + t + 0.2);
      o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.22);
    }
  } catch {}
  try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch {}
};
const notify = (title, body, tag) => {
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification(title, { body, icon: '/icons/icon-192.png', tag }); } catch {}
  }
};

// ---------------- follow-up reminders ----------------
async function pollReminders() {
  if (!S.token) return;
  try {
    const r = await C.api('/api/followups/due');
    updateBadges(r.overdue);
    const fresh = r.due.filter((f) => !S.notified.has(f.id));
    if (fresh.length) {
      fresh.forEach((f) => S.notified.add(f.id));
      sessionStorage.setItem('crm_notified', JSON.stringify([...S.notified].slice(-500)));
      if (S.presence !== 'break') showReminders(fresh);
    }
  } catch {}
}
function showReminders(list) {
  const box = $('#reminders');
  C.beep();
  list.slice(0, 3).forEach((f) => {
    const over = new Date(f.due_at) < Date.now() - 60000;
    const el = document.createElement('div');
    el.className = 'reminder' + (over ? ' over' : '');
    el.innerHTML = `<div class="row between"><b>${ic('bell', 15)} Follow-up ${over ? 'overdue' : 'due'}</b><button class="icon-btn" data-x>${ic('x')}</button></div>
      <div class="bold" style="margin-top:6px">${esc(f.name || 'Unknown')} · ${esc(f.phone)}</div>
      <div class="small muted">${esc(C.fmtDT(f.due_at))}${f.note ? ' — ' + esc(f.note) : ''}</div>
      <div class="row" style="margin-top:10px"><button class="btn sm primary" data-open>${ic('phone')} Open & call</button><button class="btn sm" data-snooze>Snooze 15m</button></div>`;
    el.querySelector('[data-x]').onclick = () => el.remove();
    el.querySelector('[data-open]').onclick = () => { el.remove(); location.hash = '#/lead/' + f.lead_id; };
    el.querySelector('[data-snooze]').onclick = async () => {
      el.remove();
      try { await C.api(`/api/leads/${f.lead_id}/followup`, { body: { due_at: new Date(Date.now() + 15 * 60000).toISOString(), note: (f.note || 'Follow-up') + ' (snoozed)' } }); C.toast('Snoozed for 15 minutes'); } catch (e) { C.fail(e); }
    };
    box.appendChild(el);
    setTimeout(() => el.remove(), 60000);
    notify('Follow-up: ' + (f.name || f.phone), (f.note || '') + ' ' + C.fmtDT(f.due_at), 'fu' + f.id);
  });
  if (list.length > 3) {
    const el = document.createElement('div');
    el.className = 'reminder over';
    el.innerHTML = `<div class="row between"><b>+${list.length - 3} more follow-ups due</b><a href="#/action" class="btn sm">View all</a></div>`;
    el.querySelector('a').onclick = () => el.remove();
    box.appendChild(el); setTimeout(() => el.remove(), 60000);
  }
}
function updateBadges(n) { $$('[data-badge="fu"]').forEach((b) => { b.textContent = n > 99 ? '99+' : n; b.classList.toggle('hide', !n); }); }

// ---------------- live incoming calls: show who owns the caller ----------------
async function pollIncoming() {
  if (!S.token) return;
  try {
    const list = await C.api('/api/live/incoming');
    const fresh = list.filter((c) => !S.seenCalls.has(c.id));
    fresh.forEach((c) => S.seenCalls.add(c.id));
    sessionStorage.setItem('crm_seen_calls', JSON.stringify([...S.seenCalls].slice(-300)));
    fresh.slice(0, 2).forEach(showIncoming);
  } catch {}
}
function showIncoming(c) {
  const el = document.createElement('div');
  el.className = 'reminder incoming';
  const owner = c.owner_name ? (c.mine ? '<b style="color:var(--green)">Your customer</b>' : `Talking to: <b>${esc(c.owner_name)}</b>`) : '<b>New caller</b> — no executive yet';
  el.innerHTML = `<div class="row between"><b>${ic('phone', 15)} Incoming call ${c.status === 'answered' ? '(answered)' : ''}</b><button class="icon-btn" data-x>${ic('x')}</button></div>
    <div class="bold" style="margin-top:6px">${esc(c.lead_name || 'Unknown caller')} · ${esc(c.customer_number || '')} ${c.premium ? C.premChip(1) : ''}</div>
    <div class="small" style="margin-top:2px">${owner}${c.agent_name && c.agent_name !== c.owner_name ? ` · picked by ${esc(c.agent_name)}` : ''}</div>
    ${c.lead_status ? `<div style="margin-top:6px">${C.chip(c.lead_status)}</div>` : ''}
    ${c.owner_name && !c.mine ? `<div class="small muted" style="margin-top:6px">Tell the customer: "${esc(c.owner_name)} is handling your enquiry and will call you back."</div>` : ''}
    ${c.can_open && c.lead_id ? `<div class="row" style="margin-top:10px"><button class="btn sm primary" data-open>Open lead</button></div>` : ''}`;
  el.querySelector('[data-x]').onclick = () => el.remove();
  const o = el.querySelector('[data-open]'); if (o) o.onclick = () => { el.remove(); location.hash = '#/lead/' + c.lead_id; };
  $('#reminders').appendChild(el);
  C.beep(1);
  notify('Incoming call: ' + (c.lead_name || c.customer_number), c.owner_name ? 'Owner: ' + c.owner_name : 'New caller', 'call' + c.id);
  setTimeout(() => el.remove(), 90000);
}

// ---------------- phone lookup (anyone) ----------------
C.lookupModal = () => {
  const m = C.modal({ title: 'Find customer by phone', body: `<div class="row"><input type="tel" id="lk-phone" class="grow" placeholder="Mobile number" autofocus><button class="btn primary" id="lk-go">${ic('search')}Find</button></div><div id="lk-res" style="margin-top:14px"></div>` });
  const go = async () => {
    const v = $('#lk-phone', m.el).value; const box = $('#lk-res', m.el);
    try {
      const r = await C.api('/api/lookup?phone=' + encodeURIComponent(v));
      if (!r.found) { box.innerHTML = `<div class="fu-box">Not in the CRM yet. ${C.isMgr() || true ? `<button class="btn sm" id="lk-add">${ic('plus')}Add as new lead</button>` : ''}</div>`; const a = $('#lk-add', m.el); if (a) a.onclick = () => { m.close(); C.leadFormModal({ phone: v }, (l) => (location.hash = '#/lead/' + l.id)); }; return; }
      box.innerHTML = `<div class="card" style="box-shadow:none"><div class="row between wrap"><b style="font-size:16px">${esc(r.name || 'Unknown')}</b>${C.chip(r.status)}</div>
        <div class="small muted">${esc(r.phone)}${r.city ? ' · ' + esc(r.city) : ''}${r.product ? ' · ' + esc(r.product) : ''}</div>
        <div class="owner-box" style="margin-top:10px">${ic('lock', 14)} Executive: <b>${esc(r.owner_name || 'Not assigned')}</b>${r.owner_since ? ` <span class="small muted">since ${esc(C.fmtDT(r.owner_since))}</span>` : ''}</div>
        <div class="small muted" style="margin-top:6px">Last contacted: ${r.last_contacted_at ? esc(C.fmtDT(r.last_contacted_at)) : 'never'}</div>
        ${r.can_open ? `<a class="btn primary" style="margin-top:10px" href="#/lead/${r.lead_id}">Open lead</a>` : `<div class="small" style="margin-top:8px">This customer belongs to ${esc(r.owner_name || 'another executive')}. Please inform them.</div>`}</div>`;
      $$('a', box).forEach((a) => (a.onclick = () => m.close()));
    } catch (e) { C.fail(e); }
  };
  $('#lk-go', m.el).onclick = go;
  $('#lk-phone', m.el).onkeydown = (e) => { if (e.key === 'Enter') go(); };
  setTimeout(() => $('#lk-phone', m.el).focus(), 50);
};

// ---------------- attendance: on duty / break / log out ----------------
async function refreshPresence() {
  try {
    const r = await C.api('/api/attendance/me');
    S.presence = r.presence; S.presenceInfo = r;
    drawPresence();
  } catch {}
}
function drawPresence() {
  const el = $('#presence'); if (!el) return;
  const r = S.presenceInfo || {};
  const onBreak = r.presence === 'break';
  const since = r.presence_since ? C.mins((Date.now() - new Date(r.presence_since)) / 60000) : '';
  el.innerHTML = `<button class="presence ${onBreak ? 'brk' : 'on'}" id="pres-btn">${onBreak ? ic('coffee', 15) : '<span class="live-dot"></span>'}<span>${onBreak ? `On break · ${esc(r.presence_reason || '')} · ${since}` : 'On duty'}</span></button>`;
  $('#pres-btn').onclick = () => onBreak ? resume() : breakModal();
  $('#break-banner')?.remove();
  if (onBreak) {
    const b = document.createElement('div'); b.id = 'break-banner';
    b.innerHTML = `<div>${ic('coffee', 18)} You are on a break <b>(${esc(r.presence_reason || '')})</b> since ${esc(C.fmtTime(r.presence_since))} — ${since}</div><button class="btn sm primary" id="bb-resume">I'm back — resume work</button>`;
    document.body.appendChild(b);
    $('#bb-resume').onclick = resume;
  }
}
async function resume() {
  try { await C.api('/api/attendance/resume', { body: {} }); C.toast('Welcome back! You are on duty.', 'ok'); await refreshPresence(); } catch (e) { C.fail(e); }
}
function breakModal() {
  const reasons = S.presenceInfo?.reasons || S.meta.breakReasons || ['Meeting', 'Tea / Coffee', 'Washroom', 'Lunch', 'Follow-up work', 'Other'];
  const t = S.presenceInfo?.today;
  const m = C.modal({ title: 'Take a break', body: `<p class="small muted" style="margin-top:0">Choose why you are taking a break. There is no time limit — your manager can see your breaks and reasons.</p>
      <div class="dispo-grid" id="br-grid">${reasons.map((r) => `<button type="button" class="dispo" data-r="${esc(r)}" style="--c:#0f766e"><span class="dot"></span>${esc(r)}</button>`).join('')}</div>
      <label class="f" style="margin-top:12px">Remark <span id="br-req" class="muted">(optional)</span><input type="text" id="br-remark" placeholder="e.g. Team meeting with manager"></label>
      ${t ? `<div class="small muted" style="margin-top:10px">Today: ${t.break_count} break${t.break_count === 1 ? '' : 's'} · ${C.mins(t.break_minutes)} on break · ${C.mins(t.work_minutes)} working</div>` : ''}`,
    footer: `<button class="btn danger" id="br-logout">${ic('logout')}Log out for the day</button><span class="grow"></span><button class="btn" data-close>Cancel</button><button class="btn primary" id="br-go" disabled>Start break</button>` });
  let sel = null;
  $$('#br-grid .dispo', m.el).forEach((b) => (b.onclick = () => { sel = b.dataset.r; $$('#br-grid .dispo', m.el).forEach((x) => x.classList.toggle('sel', x === b)); $('#br-go', m.el).disabled = false; $('#br-req', m.el).textContent = /^other$/i.test(sel) ? '(required)' : '(optional)'; }));
  $('#br-go', m.el).onclick = async () => {
    try { await C.api('/api/attendance/break', { body: { reason: sel, remark: $('#br-remark', m.el).value } }); m.close(); C.toast('Break started — tap "I\'m back" when you return'); await refreshPresence(); } catch (e) { C.fail(e); }
  };
  $('#br-logout', m.el).onclick = () => { m.close(); C.logout(); };
}

// ---------------- auth ----------------
C.logout = async (silent) => {
  if (!silent && S.token) { try { await C.api('/api/attendance/logout', { body: {} }); } catch {} }
  S.token = null; S.me = null; localStorage.removeItem('crm_token');
  S.timers.forEach(clearInterval); S.timers = [];
  $('#break-banner')?.remove();
  if (!silent) C.toast('Logged out');
  renderLogin();
};
function renderLogin() {
  $('#app').innerHTML = `<div class="login"><form class="card col" id="login-form" style="gap:14px">
      <div class="row"><img src="/icons/icon-192.png" alt=""><div><h1>Renewfy CRM</h1><div class="muted small">Sales team login</div></div></div>
      <label class="f">Username<input type="text" name="username" autocomplete="username" autocapitalize="none" required></label>
      <label class="f">Password<input type="password" name="password" autocomplete="current-password" required></label>
      <button class="btn primary lg block" type="submit">Log in</button>
      <div class="small muted">Your login time is recorded for attendance.</div>
    </form></div>`;
  $('#login-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await C.api('/api/login', { body: Object.fromEntries(new FormData(e.target)) });
      S.token = r.token; localStorage.setItem('crm_token', r.token);
      await boot();
      if (r.user.must_change_password) C.changePasswordModal(true);
    } catch (err) { C.fail(err); }
  };
}
C.changePasswordModal = (force) => {
  const m = C.modal({ title: force ? 'Set a new password' : 'Change password',
    body: `${force ? '<p class="muted">You are using the default password. Please set your own password now.</p>' : ''}
      <div class="col"><label class="f">Current password<input type="password" id="pw-cur"></label><label class="f">New password (min 6 characters)<input type="password" id="pw-new"></label></div>`,
    footer: `<button class="btn primary" id="pw-save">Save password</button>` });
  $('#pw-save', m.el).onclick = async () => {
    try { await C.api('/api/me/password', { body: { current: $('#pw-cur', m.el).value, password: $('#pw-new', m.el).value } }); m.close(); C.toast('Password changed', 'ok'); } catch (e) { C.fail(e); }
  };
};

// ---------------- shell ----------------
C.NAV = [
  { r: 'dashboard', label: 'Dashboard', icon: 'home' },
  { r: 'action', label: 'Action Center', icon: 'target', badge: 'fu' },
  { r: 'leads', label: 'Leads', icon: 'leads' },
  { r: 'queue', label: 'Start calling', icon: 'phone' },
  { r: 'history', label: 'History', icon: 'history' },
  { r: 'sales', label: 'Sales', icon: 'rupee' },
  { r: 'products', label: 'Products', icon: 'box' },
  { r: 'activity', label: 'Activity log', icon: 'clock', mgr: true },
  { r: 'team', label: 'Users', icon: 'team', mgr: true },
  { r: 'import', label: 'Import leads', icon: 'upload', mgr: true },
  { r: 'settings', label: 'Settings', icon: 'gear', admin: true },
  { r: 'me', label: 'My profile', icon: 'user' },
];
function renderShell() {
  const items = C.NAV.filter((n) => (!n.mgr || C.isMgr()) && (!n.admin || C.isAdmin()));
  const company = esc(S.meta.company?.name || 'Renewfy');
  $('#app').innerHTML = `<div class="layout">
    <aside class="sidebar"><div class="logo"><img src="/icons/icon-192.png" alt="">${company} CRM</div>
      <nav class="nav">${items.map((n) => `<a href="#/${n.r}" data-r="${n.r}">${ic(n.icon)}<span>${n.label}</span>${n.badge ? `<span class="badge hide" data-badge="${n.badge}"></span>` : ''}</a>`).join('')}</nav>
      <div class="me"><div class="bold" style="color:#fff">${esc(S.me.name)}</div><div class="small">${esc(S.me.role === 'agent' ? 'Sales executive' : S.me.role)}</div>
        <a href="#" id="logout-link" style="color:#9fd3cc;font-size:13px">Log out</a></div></aside>
    <main class="main"><div class="topbar"><button class="icon-btn hide" id="back-btn">${ic('back')}</button><h1 id="title"></h1>
      <div class="row" id="actions"></div>
      <button class="icon-btn" id="lookup-btn" title="Find customer by phone">${ic('search')}</button>
      <div id="presence"></div></div>
      <div class="content" id="view"></div></main>
    <nav class="bottomnav">
      <a href="#/dashboard" data-r="dashboard">${ic('home')}Home</a>
      <a href="#/leads" data-r="leads">${ic('leads')}Leads</a>
      <a href="#/queue" data-r="queue" class="call-btn">${ic('phone')}Call</a>
      <a href="#/action" data-r="action">${ic('target')}Actions<span class="badge hide" data-badge="fu"></span></a>
      <a href="#/more" data-r="more">${ic('more')}More</a>
    </nav></div>`;
  $('#logout-link').onclick = (e) => { e.preventDefault(); C.logout(); };
  $('#back-btn').onclick = () => (history.length > 1 ? history.back() : (location.hash = '#/leads'));
  $('#lookup-btn').onclick = C.lookupModal;
  drawPresence();
}
C.setTitle = (t, actions = '', back = false) => {
  $('#title').textContent = t; $('#actions').innerHTML = actions;
  $('#back-btn').classList.toggle('hide', !back);
  document.title = t + ' · ' + (S.meta.company?.name || 'Renewfy') + ' CRM';
};
C.view = () => $('#view');

// ---------------- router ----------------
C.parseHash = () => {
  const h = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const [path, qs] = h.split('?');
  const parts = path.split('/');
  return { route: parts[0], id: parts[1], q: new URLSearchParams(qs || '') };
};
async function route() {
  if (!S.me) return;
  const { route, id, q } = C.parseHash();
  $$('[data-r]').forEach((a) => a.classList.toggle('active', a.dataset.r === route || (route === 'lead' && a.dataset.r === 'leads') || (route === 'followups' && a.dataset.r === 'action')));
  const fn = C.PAGES[route] || C.PAGES.dashboard;
  C.view().innerHTML = '<div class="empty">Loading…</div>';
  window.scrollTo(0, 0);
  try { await fn(id, q); } catch (e) { C.view().innerHTML = `<div class="card empty">${esc(e.message)}</div>`; console.error(e); }
}
C.route = route;
C.refreshMeta = async () => { S.meta = await C.api('/api/meta'); S.me = S.meta.me; };
async function boot() {
  try { await C.refreshMeta(); } catch { return renderLogin(); }
  renderShell();
  await refreshPresence();
  route();
  pollReminders(); pollIncoming();
  S.timers.forEach(clearInterval);
  S.timers = [setInterval(pollReminders, 30000), setInterval(pollIncoming, 10000), setInterval(refreshPresence, 60000)];
}
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.token) { pollReminders(); pollIncoming(); refreshPresence(); } });

// Inside the Android app, open WhatsApp through its app link
const IN_APP = !!window.Capacitor || /; wv\)/.test(navigator.userAgent);
C.openWhatsApp = (url) => {
  if (IN_APP) { const m = url.match(/wa\.me\/(\d+)(?:\?text=(.*))?/); if (m) { location.href = `whatsapp://send?phone=${m[1]}${m[2] ? '&text=' + m[2] : ''}`; return; } }
  window.open(url, '_blank', 'noopener');
};
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="https://wa.me/"]');
  if (!a || !IN_APP) return;
  e.preventDefault(); C.openWhatsApp(a.getAttribute('href'));
}, true);

C.start = () => {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (S.token) boot(); else renderLogin();
};
})();
