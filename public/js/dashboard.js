/* Dashboard: Sales · Overall · Disposition · Team · Calls · Campaigns · Sales history */
(() => {
'use strict';
const C = window.CRM, S = C.S, esc = C.esc, ic = C.ic, $ = C.$, $$ = C.$$;

const TABS = [
  ['sales', 'Sales Dashboard', '30d'], ['overall', 'Overall Dashboard', 'all'], ['disposition', 'Disposition', 'all'],
  ['team', 'Team Dashboard', 'today'], ['calls', 'Calls', 'today'], ['campaigns', 'Campaigns / Ads', 'all'], ['saleshistory', 'Sales History', 'month'],
];
const loadF = (tab, def) => { try { return { range: def, ...JSON.parse(sessionStorage.getItem('dash_' + tab) || '{}') }; } catch { return { range: def }; } };
const saveF = (tab, f) => sessionStorage.setItem('dash_' + tab, JSON.stringify(f));
const qs = (f) => {
  const p = [C.rangeQS(f)];
  ['user', 'source', 'product', 'campaign'].forEach((k) => f[k] && p.push(`${k}=${encodeURIComponent(f[k])}`));
  if (f.premium) p.push('premium=1');
  return p.join('&');
};
const card = (title, body, extra = '') => `<div class="card"><div class="card-h"><h2>${title}</h2>${extra}</div>${body}</div>`;
const stat = (label, v, { cls = '', sub = '', href, change } = {}) => {
  const inner = `<div class="l">${label}</div><div class="n">${v}</div>${change !== undefined ? C.changeHtml(change) : ''}${sub ? `<div class="small muted">${sub}</div>` : ''}`;
  return href ? `<a class="card stat ${cls}" href="${href}">${inner}</a>` : `<div class="card stat ${cls}">${inner}</div>`;
};
const leadsLink = (o) => '#/leads?' + new URLSearchParams(o).toString();
const segsFrom = (list, labelFn = (k) => k, hrefFn) => list.map((x, i) => ({ label: labelFn(x.key), value: x.c, color: C.PALETTE[i % C.PALETTE.length], href: hrefFn ? hrefFn(x.key) : null }));
const statusSegs = (list) => list.map((x) => { const d = C.stDef(x.key); return { label: d.label, value: x.c, color: d.color, href: leadsLink({ status: x.key }) }; });

C.PAGES.dashboard = async (_, q) => {
  const tab = TABS.find((t) => t[0] === (q.get('tab') || sessionStorage.getItem('dash_tab') || 'sales')) || TABS[0];
  sessionStorage.setItem('dash_tab', tab[0]);
  const f = loadF(tab[0], tab[2]);
  C.setTitle('Dashboard', `<button class="btn" id="d-refresh">${ic('refresh')}<span>Refresh</span></button><button class="btn primary" id="d-add">${ic('plus')}<span>Add lead</span></button>`);
  C.view().innerHTML = `<div class="tabs dash-tabs">${TABS.map(([k, l]) => `<button class="${k === tab[0] ? 'active' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    <div class="filterbar card"><div id="d-range"></div>
      <div class="row wrap" style="margin-top:8px">
        ${C.isMgr() ? `<select id="d-user" style="width:auto"><option value="">All executives</option>${C.userOpts(f.user, { all: true })}</select>` : ''}
        <select id="d-source" style="width:auto">${C.opts(S.meta.sources, f.source, 'All sources')}</select>
        <select id="d-product" style="width:auto">${C.opts(S.meta.products, f.product, 'All products')}</select>
        <label class="check small"><input type="checkbox" id="d-prem" ${f.premium ? 'checked' : ''}> Premium leads only</label>
        <span class="grow"></span><span class="small muted" id="d-label"></span>
      </div></div>
    <div id="d-body"><div class="empty">Loading…</div></div>`;
  $$('.dash-tabs button').forEach((b) => (b.onclick = () => { location.hash = '#/dashboard?tab=' + b.dataset.t; }));
  const reload = () => { saveF(tab[0], f); render(); };
  C.rangePicker($('#d-range'), f, reload);
  [['#d-user', 'user'], ['#d-source', 'source'], ['#d-product', 'product']].forEach(([s, k]) => { const el = $(s); if (el) el.onchange = () => { f[k] = el.value; reload(); }; });
  $('#d-prem').onchange = (e) => { f.premium = e.target.checked; reload(); };
  $('#d-refresh').onclick = render;
  $('#d-add').onclick = () => C.leadFormModal(null, (l) => (location.hash = '#/lead/' + l.id));
  async function render() {
    const body = $('#d-body');
    body.style.opacity = .5;
    try {
      const d = await C.api(`/api/dash/${tab[0]}?${qs(f)}`);
      $('#d-label').textContent = `${d.range.label}: ${C.fmtDate(d.range.from)} – ${C.fmtDate(new Date(new Date(d.range.to) - 1))}`;
      body.innerHTML = '';
      RENDER[tab[0]](body, d, f);
    } catch (e) { body.innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
    body.style.opacity = 1;
  }
  await render();
};

const RENDER = {};

// ===================== SALES =====================
RENDER.sales = (el, d) => {
  const c = d.cards;
  const g = d.goal;
  el.innerHTML = `
  <div class="grid g6">
    ${stat('Total leads', C.num(c.total.v), { change: c.total.change, href: '#/leads?all=1' })}
    ${stat('New leads', C.num(c.new.v), { change: c.new.change, cls: 'blue', href: leadsLink({ status: 'new' }) })}
    ${stat('In progress', C.num(c.progress.v), { change: c.progress.change, cls: 'violet', href: leadsLink({ group: 'open' }) })}
    ${stat('Converted', C.num(c.converted.v), { change: c.converted.change, cls: 'green', href: leadsLink({ group: 'won' }) })}
    ${stat('Lost leads', C.num(c.lost.v), { change: c.lost.change, cls: 'red', href: leadsLink({ group: 'closed' }) })}
    ${stat('Invalid', C.num(c.invalid.v), { change: c.invalid.change, href: leadsLink({ group: 'invalid' }) })}
  </div>
  <div class="grid g-wide" style="margin-top:14px">
    <div class="card split2">
      <a href="${leadsLink({ group: 'open', not_contacted: 3 })}" class="mini"><div class="l">Not contacted · 3 days</div><div class="n">${C.num(d.notContacted3)}</div><div class="small link">Leads · View →</div></a>
      <a href="${leadsLink({ group: 'open', not_contacted: 30 })}" class="mini"><div class="l">Not contacted · 30 days</div><div class="n">${C.num(d.notContacted30)}</div><div class="small link">Leads · View →</div></a>
    </div>
    <div class="card split2">
      <div class="mini"><div class="l">Avg. conversion time</div><div class="n">${d.avgConversionDays == null ? '—' : d.avgConversionDays + ' days'}</div></div>
      <div class="mini"><div class="l">Conversion rate</div><div class="n">${d.conversionRate}%</div></div>
    </div>
    <div class="card goal">
      <div class="row"><span class="goal-ic">${ic('target', 20)}</span><div class="grow"><div class="bold">Monthly goal</div><div class="small muted">This calendar month${C.isMgr() ? '' : ' · your numbers'}</div></div></div>
      <div class="small" style="margin-top:8px">Sales <b>${C.money(g.salesAmount)}</b> of ${C.money(g.salesTarget)} · <b>${g.salesPct}%</b></div>${C.progress(g.salesPct, 'var(--green)')}
      <div class="small" style="margin-top:6px">Conversions <b>${g.conversions}</b> of ${g.conversionsTarget} · <b>${g.conversionsPct}%</b></div>${C.progress(g.conversionsPct)}
    </div>
  </div>
  <div class="grid g3" style="margin-top:14px">
    ${card('Leads by status', C.donutBlock(statusSegs(d.byStatus), { center: C.num(d.cards.total.v), sub: 'Total', link: true }))}
    <div class="card"><div class="card-h"><h2>Leads trend</h2></div><div id="d-trend"></div></div>
    ${card('Leads by source', C.donutBlock(segsFrom(d.bySource, (k) => k, (k) => leadsLink({ source: k === 'Unknown' ? '' : k })), { center: C.num(d.cards.total.v), sub: 'Total', link: true }))}
  </div>
  <div class="grid g-perf" style="margin-top:14px">
    ${card('Top performers', `<div class="table-wrap"><table class="t"><tr><th>Team member</th><th>New leads</th><th>Calls logged</th><th>Connected</th><th>Converted</th><th>Sales</th><th>Conversion %</th></tr>
      ${d.performers.map((p) => `<tr><td><div class="row"><span class="avatar sm">${esc(C.initials(p.name))}</span><b>${esc(p.name)}</b></div></td><td>${p.new_leads}</td><td>${p.calls}</td><td>${p.connected}</td><td>${p.converted}</td>
        <td class="bold" style="color:var(--blue)">${p.sales_amount ? C.money(p.sales_amount) : '—'}</td><td><div class="row">${C.progress(p.conversion)}<b class="small" style="width:46px;text-align:right">${p.conversion}%</b></div></td></tr>`).join('') || '<tr><td colspan="7" class="empty">No activity in this period</td></tr>'}</table></div>`)}
    ${card('Leads by product', `<div class="tiles">${d.byProduct.map((x, i) => `<a class="tile" href="${leadsLink({ product: x.key === 'Not set' ? '' : x.key })}"><i style="background:${C.PALETTE[i % C.PALETTE.length]}"></i><b>${C.num(x.c)}</b><span>${esc(x.key)}</span></a>`).join('') || '<div class="muted">No data</div>'}</div>`)}
  </div>
  <div class="card" style="margin-top:14px"><div class="card-h"><div><h2>Follow-ups</h2><div class="small muted">Today · Upcoming · Overdue — and what overdue follow-ups are waiting on</div></div><a href="#/action" class="small">View all →</a></div>
    <div class="grid g2">
      <div class="sub-card"><h3>Schedule</h3>${C.donutBlock([{ label: 'Due today', value: d.followups.today, color: '#2563eb', href: '#/action?tab=today' }, { label: 'Upcoming', value: d.followups.upcoming, color: '#16a34a', href: '#/action?tab=upcoming' }, { label: 'Overdue', value: d.followups.overdue, color: '#f59e0b', href: '#/action?tab=overdue' }], { center: C.num(d.followups.total), sub: 'Follow-ups', link: true })}</div>
      <div class="sub-card"><h3>Overdue · by lead status</h3>${C.donutBlock(statusSegs(d.followups.overdueByStatus), { center: C.num(d.followups.overdue), sub: 'Not taken', link: true })}</div>
    </div></div>`;
  C.lineChart($('#d-trend', el), { labels: d.trend.labels, series: d.trend.series.map((s, i) => ({ ...s, color: ['#2563eb', '#16a34a', '#dc2626'][i] })), xfmt: C.dayLabel, height: 210 });
};

// ===================== OVERALL =====================
RENDER.overall = (el, d) => {
  const c = d.cards, h = d.health, q = d.quality;
  const fields = { name: 'Name', phone: 'Mobile', email: 'Email', company: 'Company', city: 'City', state: 'State', source: 'Source', product: 'Product' };
  el.innerHTML = `
  <div class="grid g6">
    ${stat('Total leads', C.num(c.total), { href: '#/leads?all=1' })}
    ${stat('Hot', C.num(c.hot), { cls: 'red', href: leadsLink({ priority: 'hot', all: 1 }) })}
    ${stat('Warm', C.num(c.warm), { cls: 'amber', href: leadsLink({ priority: 'normal', all: 1 }) })}
    ${stat('Cold', C.num(c.cold), { cls: 'blue', href: leadsLink({ priority: 'low', all: 1 }) })}
    ${stat('Converted', C.num(c.converted), { cls: 'green', href: leadsLink({ group: 'won' }) })}
    ${stat('Premium', C.num(c.premium), { cls: 'gold', href: leadsLink({ premium: 1, all: 1 }) })}
  </div>
  <div class="grid g3" style="margin-top:14px">
    ${stat('Needs connection', C.num(h.needsConnection), { cls: 'orange', sub: 'New, not answered or call back — not converted yet', href: leadsLink({ status: 'new,ringing,busy,switch_off,not_reachable,callback' }) })}
    ${stat('No follow-up', C.num(h.noFollowup), { cls: 'orange', sub: 'Open leads with no activity in the last 7 days', href: leadsLink({ group: 'open', no_activity: 7 }) })}
    ${stat('Dormant', C.num(h.dormant), { sub: 'Called before, still open after 30+ days', href: leadsLink({ group: 'open', not_contacted: 30 }) })}
  </div>
  <div class="grid g3" style="margin-top:14px">
    <div class="card stat"><div class="l">Fully filled</div><div class="n" style="color:var(--blue)">${C.num(q.full)}</div><div class="small muted">${q.total ? Math.round((q.full / q.total) * 1000) / 10 : 0}% of leads have all key fields</div>${C.progress(q.total ? (q.full / q.total) * 100 : 0, 'var(--blue)')}</div>
    <div class="card stat"><div class="l">Information missing</div><div class="n" style="color:var(--amber)">${C.num(q.infoLess)}</div><div class="small muted">${Object.entries(q.missing).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${fields[k]} ${v}`).join(' · ') || 'Nothing missing'}</div>${C.progress(q.total ? (q.infoLess / q.total) * 100 : 0, 'var(--amber)')}</div>
    <div class="card stat"><div class="l">Average fill rate</div><div class="n" style="color:var(--blue)">${q.fillRate}%</div><div class="small muted">Across name, mobile, email, company, city, state, source & product</div>${C.progress(q.fillRate, 'var(--blue)')}</div>
  </div>
  <div class="grid g2" style="margin-top:14px">
    <div class="card"><div class="card-h"><div><h2>Monthly lead capture</h2><div class="small muted">Last 12 months · tap a name to show / hide it</div></div></div><div id="o-monthly"></div></div>
    <div class="card"><div class="card-h"><div><h2>Last 30 days</h2><div class="small muted">Daily new leads</div></div></div><div id="o-30"></div></div>
    <div class="card"><div class="card-h"><div><h2>Pipeline health by month</h2><div class="small muted">Where each month's leads stand today</div></div></div><div id="o-pipe"></div></div>
    ${card('Status distribution', C.donutBlock(statusSegs(d.byStatus), { center: C.num(c.total), sub: 'Total', link: true, max: 10 }))}
    ${card('Leads by state', C.barList(d.byState.map((x) => ({ label: x.key, value: x.c, sub: x.pct + '%', href: leadsLink({ state: x.key, all: 1 }) })), { link: true }))}
    ${card('Leads by city', C.barList(d.byCity.map((x) => ({ label: x.key, value: x.c, sub: x.pct + '%', href: leadsLink({ city: x.key, all: 1 }) })), { link: true }))}
    ${card('Lead sources', C.donutBlock(segsFrom(d.bySource, (k) => k, (k) => leadsLink({ source: k === 'Unknown' ? '' : k, all: 1 })), { center: C.num(c.total), sub: 'Total', link: true }))}
    ${card('Hot / Warm / Cold', C.donutBlock(d.byPriority.map((x) => ({ label: x.key[0].toUpperCase() + x.key.slice(1), value: x.c, color: { hot: '#dc2626', warm: '#f59e0b', cold: '#3b82f6' }[x.key] })), { center: C.num(c.total), sub: 'Leads' }))}
  </div>
  <div class="card" style="margin-top:14px"><h2 style="margin-bottom:10px">Quick actions</h2><div class="row wrap">
    <a class="btn" href="#/leads">View all leads</a><a class="btn" href="#" id="qa-add">Create a lead</a><a class="btn" href="#/history">Communication history</a>
    ${C.isMgr() ? '<a class="btn" href="#/import">Import leads</a><a class="btn" href="#/activity">Activity log</a>' : ''}${C.isAdmin() ? '<a class="btn" href="#/settings">Settings</a>' : ''}</div></div>`;
  const col = { 'All leads': '#2563eb', Hot: '#dc2626', Converted: '#16a34a', Lost: '#64748b', Invalid: '#a1a1aa', Premium: '#ca8a04', 'Needs connection': '#ea580c', 'In progress': '#7c3aed' };
  C.lineChart($('#o-monthly', el), { labels: d.monthly.labels, series: d.monthly.series.map((s) => ({ ...s, color: col[s.name], hidden: ['Lost', 'Invalid'].includes(s.name) })), xfmt: C.dayLabel });
  C.lineChart($('#o-30', el), { labels: d.last30.labels, series: d.last30.series.map((s) => ({ ...s, color: col[s.name] })), xfmt: C.dayLabel });
  C.lineChart($('#o-pipe', el), { labels: d.pipeline.labels, series: d.pipeline.series.map((s) => ({ ...s, color: col[s.name] })), xfmt: C.dayLabel, area: false });
  $('#qa-add', el).onclick = (e) => { e.preventDefault(); C.leadFormModal(null, (l) => (location.hash = '#/lead/' + l.id)); };
};

// ===================== DISPOSITION =====================
RENDER.disposition = (el, d) => {
  const G = d.groups, T = d.total;
  const top = (k, label, cls) => `<a class="card stat ${cls}" href="${leadsLink({ group: k })}"><div class="l"><span class="dot" style="background:${C.GROUPS[k].color}"></span> ${label}</div><div class="n">${C.num(G[k].c)}</div><div class="small muted">${G[k].pct}% of leads</div>
    ${k === 'open' ? `<div class="small"><b style="color:var(--green)">${G.open.c ? Math.round((G.open.within / G.open.c) * 1000) / 10 : 0}% within time</b> · <b style="color:var(--amber)">${G.open.c ? Math.round((G.open.overdue / G.open.c) * 1000) / 10 : 0}% overdue</b></div>` : ''}</a>`;
  const groupCard = (k) => {
    const g = G[k];
    const segs = g.statuses.filter((s) => s.c).map((s) => ({ label: s.label, value: s.c, color: s.color, href: leadsLink({ status: s.key }) }));
    return `<div class="card"><div class="card-h"><div><h2><span class="dot" style="background:${C.GROUPS[k].color}"></span> ${C.GROUPS[k].label}</h2><div class="small muted">${g.statuses.filter((s) => s.c).length} statuses · ${g.pct}% of leads</div></div><b class="big">${C.num(g.c)}</b></div>
      ${C.donutBlock(segs, { center: C.num(g.c), sub: C.GROUPS[k].label, link: true })}</div>`;
  };
  const o = G.open;
  el.innerHTML = `
  <div class="grid g5">
    <a class="card stat" href="#/leads?all=1"><div class="l">All leads</div><div class="n">${C.num(T)}</div><div class="small muted">Every status</div></a>
    ${top('open', 'In progress', '')}${top('won', 'Converted', 'green')}${top('closed', 'Lost', '')}${top('invalid', 'Invalid', '')}
  </div>
  <div class="card" style="margin-top:14px"><div class="card-h"><div><h2><span class="dot" style="background:${C.GROUPS.open.color}"></span> In progress</h2>
      <div class="small muted">${o.statuses.length} statuses · ${o.pct}% of leads · avg ${o.avgDays} days in current status · each status must change within its time limit</div></div><b class="big">${C.num(o.c)}</b></div>
    <div class="disp-wrap">
      ${C.donutBlock(o.statuses.filter((s) => s.c).map((s) => ({ label: s.label, value: s.c, color: s.color, href: leadsLink({ status: s.key }) })), { center: C.num(o.c), sub: 'In progress', link: true })}
      <div class="grow">
        <div class="grid g2"><div class="sub-card"><div class="n" style="color:var(--green)">${o.c ? Math.round((o.within / o.c) * 1000) / 10 : 0}%</div><div class="small muted">Still within time · ${o.within} leads</div></div>
          <div class="sub-card"><div class="n" style="color:var(--amber)">${o.c ? Math.round((o.overdue / o.c) * 1000) / 10 : 0}%</div><div class="small muted">Past change-by date · ${o.overdue} leads</div></div></div>
        <div class="split-bar"><i style="width:${o.c ? (o.within / o.c) * 100 : 0}%;background:var(--green)"></i><i style="width:${o.c ? (o.overdue / o.c) * 100 : 0}%;background:#f59e0b"></i></div>
        ${o.statuses.map((s) => `<a class="sla-row" href="${leadsLink({ status: s.key })}"><div class="row between wrap"><div><span class="dot" style="background:${s.color}"></span> <b>${esc(s.label)}</b> <span class="small muted">${s.c} · must change after ${s.slaDays} day${s.slaDays === 1 ? '' : 's'}</span></div>
          <div class="small"><b style="color:var(--green)">${s.c ? 100 - s.overduePct : 0}% within</b> · <b style="color:var(--amber)">${s.overduePct}% overdue</b></div></div>
          <div class="small muted">In this status ${s.avgDays} days on average</div>
          <div class="split-bar thin"><i style="width:${s.c ? 100 - s.overduePct : 0}%;background:var(--green)"></i><i style="width:${s.overduePct}%;background:#f59e0b"></i></div></a>`).join('')}
      </div></div></div>
  <div class="grid g3" style="margin-top:14px">${groupCard('won')}${groupCard('closed')}${groupCard('invalid')}</div>
  ${d.other.length ? `<div class="card" style="margin-top:14px"><h2>Other (removed statuses)</h2>${C.legend(d.other.map((x, i) => ({ label: x.key, value: x.c })))}</div>` : ''}`;
};

// ===================== TEAM =====================
RENDER.team = (el, d) => {
  const T = d.totals;
  const pres = (u) => u.presence === 'online' ? '<span class="pres on">On duty</span>' : u.presence === 'break' ? `<span class="pres brk">On break · ${esc(u.presence_reason || '')}</span>` : '<span class="pres off">Offline</span>';
  el.innerHTML = `
  <div class="grid g6">
    ${stat('Calls logged', C.num(T.dispositions), { sub: 'Call outcomes saved by the team' })}
    ${stat('IVR / phone calls', C.num(T.calls), { sub: `${C.num(T.inbound)} incoming · ${C.num(T.outbound)} outgoing` })}
    ${stat('Connected', C.num(T.connected), { cls: 'blue' })}
    ${stat('Converted', C.num(T.converted), { cls: 'green' })}
    ${stat('Sales', C.money(T.sales_amount), { cls: 'green', sub: `${T.sales_count} orders` })}
    ${stat('Overdue follow-ups', C.num(T.overdue), { cls: 'red', href: '#/action?tab=overdue' })}
  </div>
  <div class="card" style="margin-top:14px"><div class="card-h"><div><h2>Calls by executive</h2><div class="small muted">${esc(d.range.label)} · change the period above (Today, Yesterday, 7 days, 30 days, month or Custom)</div></div></div>
    <div class="table-wrap"><table class="t team-t"><thead><tr><th>Executive</th><th>Calls logged</th><th>IVR calls</th><th>Answered</th><th>Talk time</th><th>Connected</th><th>Converted</th><th>Sales</th><th>Photos sent</th><th>Overdue</th><th>Login</th><th>Breaks</th><th>Working</th><th>Trend</th></tr></thead><tbody>
      ${d.users.map((u) => `<tr class="click" data-u="${u.id}"><td><div class="row"><span class="avatar sm">${esc(C.initials(u.name))}</span><div><b>${esc(u.name)}</b><div>${pres(u)}</div></div></div></td>
        <td><b>${u.dispositions}</b></td><td>${u.calls} <span class="small muted">(${u.inbound} in · ${u.outbound} out)</span></td><td>${u.answered}</td><td>${C.dur(u.talk_seconds)}</td>
        <td>${u.connected}</td><td><b style="color:var(--green)">${u.converted}</b></td><td>${u.sales_amount ? C.money(u.sales_amount) : '—'}</td><td>${u.shares}</td>
        <td>${u.overdue ? `<b style="color:var(--red)">${u.overdue}</b>` : 0}</td>
        <td class="small">${u.attendance.first_login ? esc(C.fmtTime(u.attendance.first_login)) + (d.range.days > 1 ? `<div class="muted">${u.attendance.days_present} days</div>` : '') : '—'}</td>
        <td class="small">${u.attendance.breaks} <span class="muted">· ${C.mins(u.attendance.break_minutes)}</span></td><td class="small">${C.mins(u.attendance.work_minutes)}</td><td>${C.spark(u.daily)}</td></tr>`).join('') || '<tr><td colspan="14" class="empty">No team members</td></tr>'}
      </tbody><tfoot><tr><td><b>Total</b></td><td><b>${T.dispositions}</b></td><td><b>${T.calls}</b></td><td><b>${T.answered}</b></td><td><b>${C.dur(T.talk_seconds)}</b></td><td><b>${T.connected}</b></td><td><b>${T.converted}</b></td><td><b>${C.money(T.sales_amount)}</b></td><td><b>${T.shares}</b></td><td><b>${T.overdue}</b></td><td colspan="4"></td></tr></tfoot></table></div></div>
  <div id="team-cards">${d.users.map((u) => {
    const tot = u.mix.open + u.mix.won + u.mix.closed + u.mix.invalid;
    return `<div class="card team-card" id="tc-${u.id}"><div class="card-h"><div class="row"><span class="avatar">${esc(C.initials(u.name))}</span><div><h2>${esc(u.name)}</h2><div class="small muted">${esc(u.role === 'agent' ? 'Sales executive' : u.role)} · ${pres(u)}${u.last_login_at ? ` · last login ${esc(C.fmtDT(u.last_login_at))}` : ''}</div></div></div>
      <div style="text-align:right"><b class="big">${C.num(u.owned)}</b><div class="small muted">leads owned · ${u.new_leads} new in period</div></div></div>
      <div class="grid g4">
        <div class="sub-card violet-bg"><div class="small muted">Calls logged</div><div class="n">${u.dispositions}</div><div class="small">${u.connected} connected</div></div>
        <div class="sub-card green-bg"><div class="small muted">Converted</div><div class="n">${u.converted}</div><div class="small">${u.conversion}% of connected</div></div>
        <div class="sub-card amber-bg"><div class="small muted">Sales</div><div class="n">${C.money(u.sales_amount)}</div><div class="small">${u.sales_count} orders</div></div>
        <div class="sub-card blue-bg"><div class="small muted">Attendance</div><div class="n">${C.mins(u.attendance.work_minutes)}</div><div class="small">${u.attendance.logins} logins · ${u.attendance.breaks} breaks (${C.mins(u.attendance.break_minutes)})</div></div>
      </div>
      <div class="donut-block" style="margin-top:12px">${C.donut([{ label: 'In progress', value: u.mix.open, color: C.GROUPS.open.color }, { label: 'Converted', value: u.mix.won, color: C.GROUPS.won.color }, { label: 'Lost', value: u.mix.closed, color: C.GROUPS.closed.color }, { label: 'Invalid', value: u.mix.invalid, color: C.GROUPS.invalid.color }], { center: C.num(tot), sub: 'Mix', size: 130 })}
        ${C.legend([{ label: 'In progress', value: u.mix.open, color: C.GROUPS.open.color }, { label: 'Converted', value: u.mix.won, color: C.GROUPS.won.color }, { label: 'Lost', value: u.mix.closed, color: C.GROUPS.closed.color }, { label: 'Invalid', value: u.mix.invalid, color: C.GROUPS.invalid.color }])}</div>
      <div class="row wrap" style="margin-top:10px"><a class="btn sm" href="${leadsLink({ assigned: u.id, all: 1 })}">Open ${esc(u.name.split(' ')[0])}'s leads</a>${C.isMgr() ? `<a class="btn sm" href="#/activity?user=${u.id}">Login & breaks</a>` : ''}</div></div>`;
  }).join('')}</div>`;
  $$('tr[data-u]', el).forEach((r) => (r.onclick = () => $('#tc-' + r.dataset.u)?.scrollIntoView({ behavior: 'smooth' })));
};

// ===================== CALLS =====================
RENDER.calls = (el, d) => {
  const c = d.cards;
  el.innerHTML = `
  <div class="grid g6">
    ${stat('Total IVR / phone calls', C.num(c.total), { sub: `${C.num(c.inbound)} incoming · ${C.num(c.outbound)} outgoing` })}
    ${stat('Answered', C.num(c.answered), { cls: 'green', sub: c.total ? Math.round((c.answered / c.total) * 100) + '% answer rate' : '' })}
    ${stat('Missed / failed', C.num(c.missed), { cls: 'red' })}
    ${stat('Talk time', C.dur(c.talk_seconds), { sub: `Avg ${C.dur(c.avg_seconds)} per answered call` })}
    ${stat('Call outcomes logged', C.num(c.dispositions), { cls: 'blue', sub: `${C.num(c.connected)} connected` })}
    ${stat('Missed — not called back', C.num(c.not_called_back), { cls: 'orange' })}
  </div>
  <div class="grid g2" style="margin-top:14px">
    ${card('Calls by hour of day', C.vbars({ labels: d.hours.map((_, i) => i), values: d.hours.map((h) => h.out + h.disp), stacked: d.hours.map((h) => h.in), xfmt: (h) => (h % 12 || 12) + (h < 12 ? 'a' : 'p') }) + '<div class="small muted">Green = outgoing calls & outcomes · Orange = incoming</div>')}
    ${card('Calls per day', C.vbars({ labels: d.byDay.map((x) => x.d), values: d.byDay.map((x) => x.disp), stacked: d.byDay.map((x) => x.calls), xfmt: C.dayLabel }) + '<div class="small muted">Green = outcomes logged · Orange = IVR calls</div>')}
  </div>
  <div class="grid g-perf" style="margin-top:14px">
    ${card('By executive', `<div class="table-wrap"><table class="t"><tr><th>Executive</th><th>IVR calls</th><th>Incoming</th><th>Outgoing</th><th>Answered</th><th>Missed</th><th>Talk time</th><th>Outcomes logged</th><th>Connected</th></tr>
      ${d.agents.map((a) => `<tr><td><b>${esc(a.name)}</b></td><td>${a.calls}</td><td>${a.inbound}</td><td>${a.outbound}</td><td>${a.answered}</td><td>${a.missed}</td><td>${C.dur(a.talk)}</td><td><b>${a.dispositions}</b></td><td>${a.connected}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">No calls in this period</td></tr>'}</table></div>`)}
    ${card('Call outcomes', C.donutBlock(statusSegs(d.outcomes), { center: C.num(c.dispositions), sub: 'Outcomes', link: true }))}
  </div>
  <div class="card" style="margin-top:14px"><div class="card-h"><div><h2>Missed incoming calls — not called back yet</h2><div class="small muted">Call these customers first</div></div></div>
    ${d.notCalledBack.length ? `<div class="table-wrap"><table class="t"><tr><th>When</th><th>Customer</th><th>Executive (owner)</th><th></th></tr>${d.notCalledBack.map((m) => `<tr><td class="small">${esc(C.fmtDT(m.created_at))}</td>
      <td>${m.lead_id ? `<a href="#/lead/${m.lead_id}"><b>${esc(m.lead_name || m.customer_number)}</b></a>` : esc(m.customer_number)}<div class="small muted">${esc(m.customer_number || '')}</div></td><td>${esc(m.owner_name || '—')}</td>
      <td>${m.lead_id ? `<a class="btn sm primary" href="#/lead/${m.lead_id}">${ic('phone')}Call back</a>` : ''}</td></tr>`).join('')}</table></div>` : '<div class="empty">Every missed call has been called back. 👍</div>'}</div>`;
};

// ===================== CAMPAIGNS =====================
RENDER.campaigns = (el, d) => {
  const table = (rows, kind) => `<div class="table-wrap"><table class="t"><tr><th>${kind}</th><th>Leads</th><th>In progress</th><th>Converted</th><th>Lost</th><th>Invalid</th><th>Premium</th><th>Revenue</th><th>Conversion</th><th>Valid leads</th></tr>
    ${rows.map((x) => `<tr><td><b>${esc(x.key)}</b></td><td>${x.leads}</td><td>${x.open}</td><td><b style="color:var(--green)">${x.won}</b></td><td>${x.closed}</td><td>${x.invalid}</td><td>${x.premium}</td><td>${x.revenue ? C.money(x.revenue) : '—'}</td>
      <td><div class="row">${C.progress(x.conversion, 'var(--green)')}<b class="small" style="width:46px;text-align:right">${x.conversion}%</b></div></td><td>${x.validPct}%</td></tr>`).join('') || `<tr><td colspan="10" class="empty">No data</td></tr>`}</table></div>`;
  el.innerHTML = `
  <div class="grid g2">
    ${card('Leads by source', C.donutBlock(d.sources.map((x, i) => ({ label: x.key, value: x.leads, color: C.PALETTE[i % C.PALETTE.length], href: leadsLink({ source: x.key === 'Unknown' ? '' : x.key, all: 1 }) })), { center: C.num(d.total), sub: 'Leads', link: true }))}
    ${card('Revenue by source', C.barList(d.sources.filter((x) => x.revenue).map((x) => ({ label: x.key, value: x.revenue, sub: x.won + ' sales' })), { fmt: C.money, colorFn: () => 'var(--green)' }))}
  </div>
  ${card('Sources — performance', table(d.sources, 'Source'))}
  ${card('Campaigns', d.campaigns.length ? table(d.campaigns, 'Source · Campaign') : '<div class="muted">Add a "Campaign" name on leads (or in your import file) to compare campaigns, e.g. "Diwali Sale" or a Google Ads campaign ID.</div>')}`;
  $$('.card', el).forEach((c, i) => i > 1 && (c.style.marginTop = '14px'));
};

// ===================== SALES HISTORY =====================
RENDER.saleshistory = (el, d, f) => {
  const c = d.cards;
  el.innerHTML = `
  <div class="grid g5">
    ${stat('Revenue', C.money(c.revenue.v), { cls: 'green', change: c.revenue.change })}
    ${stat('Orders', C.num(c.orders.v), { change: c.orders.change })}
    ${stat('Units sold', C.num(c.units.v), { change: c.units.change })}
    ${stat('Average order', C.money(c.avg.v), { change: c.avg.change })}
    ${stat('Payment pending', C.money(c.pending.v), { cls: 'orange', sub: `${c.pending.n} orders partly paid / pending`, href: '#/sales?pstatus=pending' })}
  </div>
  <div class="grid g-perf" style="margin-top:14px">
    <div class="card"><div class="card-h"><h2>Revenue trend</h2><div class="row"><a class="btn sm" href="#/sales">All sales</a><button class="btn sm" id="sh-exp">${ic('download')}Export CSV</button></div></div><div id="sh-trend"></div></div>
    ${card('By category', C.donutBlock(d.byCategory.map((x, i) => ({ label: x.key, value: Math.round(x.revenue), color: C.PALETTE[i % C.PALETTE.length] })), { center: C.money(c.revenue.v).replace('₹', '₹ '), sub: 'Revenue' }))}
  </div>
  <div class="grid g3" style="margin-top:14px">
    ${card('By executive', C.barList(d.byExecutive.map((x) => ({ label: x.key, value: x.revenue, sub: `${x.orders} orders` })), { fmt: C.money, colorFn: () => 'var(--green)' }))}
    ${card('By payment mode', C.donutBlock(d.byPayment.map((x, i) => ({ label: x.key, value: Math.round(x.revenue), color: C.PALETTE[i % C.PALETTE.length] })), { center: C.num(c.orders.v), sub: 'Orders' }))}
    ${card('By lead source', C.barList(d.bySource.map((x) => ({ label: x.key, value: x.revenue, sub: `${x.orders} orders` })), { fmt: C.money }))}
  </div>
  <div class="grid g2" style="margin-top:14px">
    ${card('Top products', `<div class="table-wrap"><table class="t"><tr><th>Product</th><th>Orders</th><th>Units</th><th>Revenue</th><th>Share</th></tr>${d.byProduct.map((x) => `<tr><td><b>${esc(x.key)}</b></td><td>${x.orders}</td><td>${x.units}</td><td>${C.money(x.revenue)}</td><td>${x.pct}%</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No sales</td></tr>'}</table></div>`)}
    ${card('By city', C.barList(d.byCity.map((x) => ({ label: x.key, value: x.revenue, sub: `${x.orders} orders` })), { fmt: C.money }))}
  </div>
  ${card('Latest sales', `<div class="table-wrap"><table class="t"><tr><th>Date</th><th>Customer</th><th>Product</th><th>Amount</th><th>Payment</th><th>Executive</th><th>Invoice</th></tr>
    ${d.recent.map((s) => `<tr><td class="small">${esc(C.fmtDT(s.sold_at))}</td><td>${s.lead_id ? `<a href="#/lead/${s.lead_id}"><b>${esc(s.lead_name || s.phone || '—')}</b></a>` : '—'}<div class="small muted">${esc(s.city || '')}</div></td>
      <td>${esc(s.product_name)}${s.quantity > 1 ? ` × ${s.quantity}` : ''}<div class="small muted">${esc(s.category || '')}</div></td><td><b>${C.money(s.amount)}</b></td>
      <td class="small">${esc(s.payment_mode || '—')}<div>${payChip(s.payment_status)}</div></td><td>${esc(s.user_name || '—')}</td><td class="small">${esc(s.invoice_no || '—')}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No sales in this period. Record a sale from a lead\'s page.</td></tr>'}</table></div>`)}`;
  $$('#d-body > .card').forEach((x) => (x.style.marginTop = '14px'));
  C.lineChart($('#sh-trend', el), { labels: d.trend.labels, series: [{ name: 'Revenue (₹)', values: d.trend.revenue, color: '#16a34a' }, { name: 'Orders', values: d.trend.orders, color: '#2563eb', hidden: true }], xfmt: C.dayLabel, fmt: (v) => (v >= 100000 ? (v / 100000).toFixed(1) + 'L' : v >= 1000 ? Math.round(v / 1000) + 'k' : v) });
  $('#sh-exp', el).onclick = () => C.download(`/api/sales/export.csv?${qs(f)}`, 'sales.csv');
};
const payChip = (C.payChip = (s) => (s === 'paid' ? '<span class="chip" style="background:#dcfce7;color:#166534">Paid</span>' : s === 'partial' ? '<span class="chip" style="background:#fef3c7;color:#92400e">Partly paid</span>' : '<span class="chip" style="background:#fee2e2;color:#991b1b">Pending</span>'));
})();
