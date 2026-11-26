/* History · Sales · Products · Activity log (login/breaks) · Users · Settings · Import · Profile · More */
(() => {
'use strict';
const C = window.CRM, S = C.S, esc = C.esc, ic = C.ic, $ = C.$, $$ = C.$$;

// ===================== COMMUNICATION HISTORY =====================
const KIND = {
  call: ['Call', '#2563eb'], note: ['Note', '#d97706'], status: ['Remark', '#7c3aed'], whatsapp: ['WhatsApp', '#16a34a'], share: ['Products sent', '#0891b2'],
  payment: ['Payment', '#15803d'], sale: ['Sale', '#15803d'], system: ['New lead', '#64748b'], assign: ['Executive', '#7c3aed'], followup: ['Follow-up', '#9333ea'], edit: ['Edited', '#64748b'], premium: ['Premium', '#ca8a04'],
};
C.PAGES.calls = () => { location.hash = '#/history?type=calls'; };
C.PAGES.history = async (_, q) => {
  const f = { range: q.get('range') || '7d', type: q.get('type') || 'all', user: '', q: '', page: 1 };
  C.setTitle('Communication history');
  C.view().innerHTML = `<div class="small muted" id="h-sub" style="margin:-4px 0 10px">Calls, notes, remarks, payments, WhatsApp and product links — everything in one place</div>
    <div class="card filterbar"><div id="h-range"></div><div class="row wrap" style="margin-top:8px">
      <div class="pills" id="h-types">${[['all', 'All types'], ['calls', 'Calls'], ['notes', 'Notes'], ['remarks', 'Remarks'], ['payments', 'Payments'], ['whatsapp', 'WhatsApp'], ['other', 'Other']].map(([k, l]) => `<button class="pill ${f.type === k ? 'active' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
      ${C.isMgr() ? `<select id="h-user" style="width:auto"><option value="">All executives</option>${C.userOpts('', { all: true })}</select>` : ''}
      <input type="search" id="h-q" placeholder="Search name or phone" style="width:220px"></div></div>
    <div class="card" style="margin-top:12px;padding:0" id="h-list"></div>`;
  C.rangePicker($('#h-range'), f, () => { f.page = 1; load(); });
  $$('#h-types .pill').forEach((b) => (b.onclick = () => { f.type = b.dataset.t; f.page = 1; $$('#h-types .pill').forEach((x) => x.classList.toggle('active', x === b)); load(); }));
  const hu = $('#h-user'); if (hu) hu.onchange = () => { f.user = hu.value; f.page = 1; load(); };
  $('#h-q').oninput = C.debounce(() => { f.q = $('#h-q').value.trim(); f.page = 1; load(); }, 350);
  async function load() {
    const d = await C.api(`/api/history?${C.rangeQS(f)}&type=${f.type}&page=${f.page}${f.user ? '&user=' + f.user : ''}${f.q ? '&q=' + encodeURIComponent(f.q) : ''}`);
    $('#h-sub').textContent = `${d.range.label} · ${C.fmtDate(d.range.from)} – ${C.fmtDate(new Date(new Date(d.range.to) - 1))}`;
    $('#h-list').innerHTML = d.rows.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Type</th><th>Date</th><th>Session ID</th><th>Lead</th><th>Mobile</th><th>Outcome</th><th>Duration</th><th>Recording</th><th>Executive</th><th>Remarks</th></tr></thead><tbody>
      ${d.rows.map((r) => {
        const k = KIND[r.kind] || [r.kind, '#64748b'];
        const title = r.kind === 'call' ? r.title : r.kind === 'status' ? 'Remark' : k[0];
        return `<tr><td><span class="chip" style="background:${k[1]}18;color:${k[1]}">${esc(title)}</span></td><td class="small nowrap">${esc(C.fmtDate(r.at))}<div class="muted">${esc(C.fmtTime(r.at))}</div></td>
          <td class="small muted">${esc(r.session ? String(r.session).slice(0, 18) : '—')}</td>
          <td>${r.lead_id ? `<a href="#/lead/${r.lead_id}"><b>${esc(r.lead_name || 'Name not defined yet')}</b></a>` : '—'}</td><td class="small">${esc(r.phone || '—')}</td>
          <td>${r.kind === 'call' ? `<span class="chip" style="${r.outcome === 'answered' ? 'background:#dcfce7;color:#166534' : ['missed', 'failed', 'busy'].includes(r.outcome) ? 'background:#fee2e2;color:#991b1b' : ''}">${esc(r.outcome || '—')}</span>` : r.status ? C.chip(r.status) : r.amount ? `<b>${C.money(r.amount)}</b>` : '—'}</td>
          <td class="small">${r.kind === 'call' ? C.dur(r.duration) : '—'}</td>
          <td>${r.recording ? `<button class="play-btn" data-rec="${esc(r.recording)}">${ic('play', 14)}</button>` : '<span class="muted">—</span>'}</td>
          <td class="small">${esc(r.agent || '—')}${r.owner && r.owner !== r.agent ? `<div class="muted">owner: ${esc(r.owner)}</div>` : ''}</td>
          <td class="small remark">${esc(r.note || '—')}</td></tr>`;
      }).join('')}</tbody></table></div>
      <div class="pager small"><span class="muted">Page ${d.page}</span><span class="row"><button class="btn sm" id="h-prev" ${d.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn sm" id="h-next" ${d.more ? '' : 'disabled'}>Next</button></span></div>`
      : '<div class="empty">Nothing in this period.</div>';
    $$('[data-rec]').forEach((b) => (b.onclick = () => { const a = document.createElement('audio'); a.controls = true; a.autoplay = true; a.src = b.dataset.rec; b.replaceWith(a); }));
    const p = $('#h-prev'), n = $('#h-next');
    if (p) p.onclick = () => { f.page--; load(); };
    if (n) n.onclick = () => { f.page++; load(); };
  }
  await load();
};

// ===================== SALES LIST =====================
C.PAGES.sales = async (_, q) => {
  const f = { range: q.get('range') || 'month', q: '', mode: '', category: '', pstatus: q.get('pstatus') || '', user: '' };
  C.setTitle('Sales', `<a class="btn" href="#/dashboard?tab=saleshistory">${ic('chart')}<span>Sales dashboard</span></a><button class="btn" id="s-exp">${ic('download')}<span>Export</span></button>`);
  C.view().innerHTML = `<div class="card filterbar"><div id="s-range"></div><div class="row wrap" style="margin-top:8px">
      <input type="search" id="s-q" placeholder="Search customer, phone, product, invoice" style="width:260px">
      ${C.isMgr() ? `<select id="s-user" style="width:auto"><option value="">All executives</option>${C.userOpts('', { all: true })}</select>` : ''}
      <select id="s-cat" style="width:auto">${C.opts(S.meta.productCategories || [], '', 'All types')}</select>
      <select id="s-mode" style="width:auto">${C.opts(S.meta.paymentModes || [], '', 'All payment modes')}</select>
      <select id="s-ps" style="width:auto"><option value="">Any payment status</option><option value="paid">Paid</option><option value="partial">Partly paid</option><option value="pending">Pending</option></select></div></div>
    <div id="s-sum" class="grid g4" style="margin-top:12px"></div>
    <div class="card" style="margin-top:12px;padding:0" id="s-list"></div>`;
  $('#s-ps').value = f.pstatus;
  const qs = () => `${C.rangeQS(f)}${f.q ? '&q=' + encodeURIComponent(f.q) : ''}${f.user ? '&user=' + f.user : ''}${f.category ? '&category=' + encodeURIComponent(f.category) : ''}${f.mode ? '&mode=' + encodeURIComponent(f.mode) : ''}${f.pstatus ? '&pstatus=' + f.pstatus : ''}`;
  C.rangePicker($('#s-range'), f, load);
  [['#s-user', 'user'], ['#s-cat', 'category'], ['#s-mode', 'mode'], ['#s-ps', 'pstatus']].forEach(([s, k]) => { const el = $(s); if (el) el.onchange = () => { f[k] = el.value; load(); }; });
  $('#s-q').oninput = C.debounce(() => { f.q = $('#s-q').value.trim(); load(); }, 350);
  $('#s-exp').onclick = () => C.download('/api/sales/export.csv?' + qs(), 'sales.csv');
  async function load() {
    const d = await C.api('/api/sales?' + qs());
    const tot = d.rows.reduce((a, s) => a + Number(s.amount || 0), 0), pend = d.rows.filter((s) => s.payment_status !== 'paid');
    $('#s-sum').innerHTML = `<div class="card stat green"><div class="l">Revenue</div><div class="n">${C.money(tot)}</div></div><div class="card stat"><div class="l">Orders</div><div class="n">${d.rows.length}</div></div>
      <div class="card stat"><div class="l">Average order</div><div class="n">${C.money(d.rows.length ? tot / d.rows.length : 0)}</div></div><div class="card stat orange"><div class="l">Payment pending</div><div class="n">${C.money(pend.reduce((a, s) => a + Number(s.amount || 0), 0))}</div><div class="small muted">${pend.length} orders</div></div>`;
    $('#s-list').innerHTML = d.rows.length ? `<div class="table-wrap"><table class="t"><tr><th>Date</th><th>Customer</th><th>Product</th><th>Qty</th><th>Amount</th><th>Payment</th><th>Invoice / Serial</th><th>Executive</th><th>Source</th>${C.isMgr() ? '<th></th>' : ''}</tr>
      ${d.rows.map((s) => `<tr><td class="small nowrap">${esc(C.fmtDT(s.sold_at))}</td><td>${s.lead_id ? `<a href="#/lead/${s.lead_id}"><b>${esc(s.lead_name || '—')}</b></a>` : '—'}<div class="small muted">${esc(s.phone || '')}${s.city ? ' · ' + esc(s.city) : ''}</div></td>
        <td>${esc(s.product_name)}<div class="small muted">${esc(s.category || '')}</div></td><td>${s.quantity}</td><td><b>${C.money(s.amount)}</b></td><td class="small">${esc(s.payment_mode || '—')}<div>${C.payChip(s.payment_status)}</div></td>
        <td class="small">${esc(s.invoice_no || '—')}<div class="muted">${esc(s.serial_no || '')}</div></td><td class="small">${esc(s.user_name || '—')}</td><td class="small">${esc(s.source || '—')}</td>
        ${C.isMgr() ? `<td><button class="btn sm" data-ps="${s.id}">${s.payment_status === 'paid' ? 'Edit' : 'Mark paid'}</button></td>` : ''}</tr>`).join('')}</table></div>`
      : '<div class="empty">No sales in this period. Record a sale from a lead\'s page.</div>';
    $$('[data-ps]').forEach((b) => (b.onclick = () => editSale(d.rows.find((x) => x.id === Number(b.dataset.ps)), load)));
  }
  await load();
};
function editSale(s, done) {
  const m = C.modal({ title: 'Edit sale', body: `<div class="form-grid">
    <label class="f">Amount (₹)<input type="number" id="es-amt" value="${s.amount}"></label>
    <label class="f">Payment status<select id="es-ps"><option value="paid">Paid</option><option value="partial">Partly paid</option><option value="pending">Pending</option></select></label>
    <label class="f">Payment mode<select id="es-pm">${C.opts(S.meta.paymentModes || [], s.payment_mode, '—')}</select></label>
    <label class="f">Invoice no.<input type="text" id="es-inv" value="${esc(s.invoice_no || '')}"></label></div>`,
    footer: `${C.isAdmin() ? `<button class="btn danger" id="es-del">Delete</button><span class="grow"></span>` : ''}<button class="btn" data-close>Cancel</button><button class="btn primary" id="es-save">Save</button>` });
  $('#es-ps', m.el).value = 'paid';
  $('#es-save', m.el).onclick = async () => { try { await C.api('/api/sales/' + s.id, { method: 'PUT', body: { amount: $('#es-amt', m.el).value, payment_status: $('#es-ps', m.el).value, payment_mode: $('#es-pm', m.el).value, invoice_no: $('#es-inv', m.el).value } }); m.close(); C.toast('Sale updated', 'ok'); done(); } catch (e) { C.fail(e); } };
  const d = $('#es-del', m.el); if (d) d.onclick = async () => { if (await C.confirm('Delete this sale?', 'Delete', true)) { try { await C.api('/api/sales/' + s.id, { method: 'DELETE' }); m.close(); done(); } catch (e) { C.fail(e); } } };
}

// ===================== PRODUCTS =====================
C.PAGES.products = async () => {
  let cat = '', q = '';
  C.setTitle('Products', C.isMgr() ? `<button class="btn primary" id="p-add">${ic('plus')}<span>Add product</span></button>` : '');
  C.view().innerHTML = `<div class="small muted" style="margin:-4px 0 10px">Laptops with photos, videos and prices. Executives send them to customers on WhatsApp in one click from any lead.</div>
    <div class="row wrap"><input type="search" id="p-q" placeholder="Search model, processor, RAM, SSD…" class="grow" style="max-width:360px"><div class="pills" id="p-cats"></div><label class="check small"><input type="checkbox" id="p-inactive"> Show hidden</label></div>
    <div class="prod-grid" id="p-list" style="margin-top:12px"></div>`;
  const add = $('#p-add'); if (add) add.onclick = () => productModal(null, load);
  $('#p-q').oninput = C.debounce(() => { q = $('#p-q').value.trim(); load(); }, 300);
  $('#p-inactive').onchange = load;
  async function load() {
    const list = await C.api(`/api/products?active=${$('#p-inactive').checked ? 'all' : ''}${q ? '&q=' + encodeURIComponent(q) : ''}`);
    const cats = [...new Set([...(S.meta.productCategories || []), ...list.map((p) => p.category)])];
    $('#p-cats').innerHTML = ['', ...cats].map((c) => `<button class="pill ${c === cat ? 'active' : ''}" data-c="${esc(c)}">${c || 'All'} <span class="muted">${c ? list.filter((p) => p.category === c).length : list.length}</span></button>`).join('');
    $$('#p-cats .pill').forEach((b) => (b.onclick = () => { cat = b.dataset.c; load(); }));
    const shown = list.filter((p) => !cat || p.category === cat);
    $('#p-list').innerHTML = shown.map((p) => {
      const img = p.media.find((m) => m.kind === 'image');
      const nImg = p.media.filter((m) => m.kind === 'image').length, nVid = p.media.filter((m) => m.kind === 'video').length + p.video_links.length;
      return `<div class="card prod ${p.active ? '' : 'off'}" data-p="${p.id}"><div class="prod-img">${img ? `<img src="/m/${img.token}" alt="" loading="lazy">` : ic('box', 40)}<span class="prod-cat">${esc(p.category)}</span></div>
        <div class="prod-b"><b>${esc(p.name)}</b>${p.model ? ` <span class="muted small">${esc(p.model)}</span>` : ''}<div class="prod-price">${C.money(p.price)}${p.mrp && p.mrp > p.price ? ` <s>${C.money(p.mrp)}</s>` : ''}</div>
        <div class="small">${esc(p.processor)}</div><div class="small">${esc(p.ram)} RAM · ${esc(p.ssd)} SSD</div>
        <div class="small muted" style="margin-top:4px">${nImg} photos · ${nVid} videos${p.stock != null ? ' · stock ' + p.stock : ''}${p.active ? '' : ' · hidden'}</div></div></div>`;
    }).join('') || `<div class="card empty" style="grid-column:1/-1">No products yet.${C.isMgr() ? ' Click "Add product" to add your first laptop.' : ''}</div>`;
    $$('[data-p]').forEach((el) => (el.onclick = () => { const p = list.find((x) => x.id === Number(el.dataset.p)); C.isMgr() ? productModal(p, load) : productView(p); }));
  }
  await load();
};
function productView(p) {
  C.modal({ title: esc(p.name), wide: true, body: `<div class="gal-row">${p.media.map((m) => (m.kind === 'image' ? `<img src="/m/${m.token}">` : `<video controls src="/m/${m.token}"></video>`)).join('')}</div>
    <div class="prod-price">${C.money(p.price)}</div><div class="kv"><span class="k">Processor</span><span>${esc(p.processor)}</span><span class="k">RAM</span><span>${esc(p.ram)}</span><span class="k">SSD</span><span>${esc(p.ssd)}</span>
    ${p.screen ? `<span class="k">Screen</span><span>${esc(p.screen)}</span>` : ''}${p.graphics ? `<span class="k">Graphics</span><span>${esc(p.graphics)}</span>` : ''}${p.condition_grade ? `<span class="k">Condition</span><span>${esc(p.condition_grade)}</span>` : ''}${p.warranty ? `<span class="k">Warranty</span><span>${esc(p.warranty)}</span>` : ''}</div>
    ${p.description ? `<p class="small" style="white-space:pre-wrap">${esc(p.description)}</p>` : ''}${p.video_links.map((u) => `<div><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a></div>`).join('')}` });
}
function productModal(p, done) {
  const isNew = !p;
  p = p || { category: (S.meta.productCategories || ['Windows'])[0], active: 1, media: [], video_links: [] };
  const m = C.modal({ title: isNew ? 'Add product' : 'Edit product', wide: true, body: `<form id="pf" class="form-grid">
      <label class="f">Type *<select name="category">${C.opts([...new Set([...(S.meta.productCategories || ['Windows', 'MacBook']), p.category])], p.category)}</select></label>
      <label class="f">Product name *<input type="text" name="name" value="${esc(p.name || '')}" required placeholder="e.g. Apple MacBook Pro 13"></label>
      <label class="f">Model no.<input type="text" name="model" value="${esc(p.model || '')}" placeholder="e.g. A2141"></label>
      <label class="f">Price (₹) *<input type="number" name="price" value="${p.price || ''}" required min="1"></label>
      <label class="f">Processor *<input type="text" name="processor" value="${esc(p.processor || '')}" required placeholder="e.g. Intel Core i7 9th Gen"></label>
      <label class="f">RAM *<input type="text" name="ram" value="${esc(p.ram || '')}" required placeholder="e.g. 16GB"></label>
      <label class="f">SSD *<input type="text" name="ssd" value="${esc(p.ssd || '')}" required placeholder="e.g. 512GB"></label>
      <label class="f">MRP / old price (₹)<input type="number" name="mrp" value="${p.mrp || ''}"></label>
      <label class="f">Screen<input type="text" name="screen" value="${esc(p.screen || '')}" placeholder='e.g. 13.3" Retina'></label>
      <label class="f">Graphics<input type="text" name="graphics" value="${esc(p.graphics || '')}"></label>
      <label class="f">Condition / grade<input type="text" name="condition_grade" value="${esc(p.condition_grade || '')}" placeholder="e.g. Grade A, like new"></label>
      <label class="f">Warranty<input type="text" name="warranty" value="${esc(p.warranty || '')}" placeholder="e.g. 6 months"></label>
      <label class="f">Stock<input type="number" name="stock" value="${p.stock ?? ''}"></label>
      <label class="check" style="align-self:end"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Show to executives</label>
      <label class="f full">Description<textarea name="description">${esc(p.description || '')}</textarea></label>
      <label class="f full">Video links (YouTube / Google Drive — one per line)<textarea name="video_links" placeholder="https://youtu.be/...">${esc((p.video_links || []).join('\n'))}</textarea></label>
    </form>
    <div class="card media-box" style="margin-top:14px"><div class="card-h"><h3>Photos & videos</h3>${isNew ? '<span class="small muted">Save the product first, then add photos & videos</span>' : `<label class="btn sm primary">${ic('upload')}Upload<input type="file" id="pf-files" accept="image/*,video/*" multiple hidden></label>`}</div>
      <div id="pf-media" class="media-grid"></div><div class="small muted">Photos are resized automatically. Videos up to 40 MB — for longer videos use a YouTube link above.</div></div>`,
    footer: `${!isNew && C.isAdmin() ? `<button class="btn danger" id="pf-del">Delete</button><span class="grow"></span>` : ''}<button class="btn" data-close>Close</button><button class="btn primary" id="pf-save">${isNew ? 'Save product' : 'Save changes'}</button>` });
  const drawMedia = () => {
    $('#pf-media', m.el).innerHTML = (p.media || []).map((x) => `<div class="mthumb">${x.kind === 'image' ? `<img src="/m/${x.token}">` : `<video src="/m/${x.token}" muted></video><span class="vtag">${ic('play', 12)}</span>`}<button class="mdel" data-m="${x.id}" title="Remove">${ic('x', 12)}</button></div>`).join('') || '<div class="small muted">No photos or videos yet.</div>';
    $$('[data-m]', m.el).forEach((b) => (b.onclick = async () => { try { await C.api('/api/media/' + b.dataset.m, { method: 'DELETE' }); p.media = p.media.filter((x) => x.id !== Number(b.dataset.m)); drawMedia(); done(); } catch (e) { C.fail(e); } }));
  };
  drawMedia();
  const inp = $('#pf-files', m.el);
  if (inp) inp.onchange = async () => {
    for (const file of inp.files) {
      try {
        const up = file.type.startsWith('image/') ? await shrinkImage(file) : file;
        if (up.size > 40 * 1024 * 1024) { C.toast(`${file.name} is larger than 40 MB — use a YouTube link`, 'err'); continue; }
        C.toast('Uploading ' + file.name + '…');
        const r = await C.api(`/api/products/${p.id}/media`, { file: up });
        p.media.push(r); drawMedia();
      } catch (e) { C.fail(e); }
    }
    inp.value = ''; done();
  };
  $('#pf-save', m.el).onclick = async () => {
    const f = $('#pf', m.el); if (!f.reportValidity()) return;
    const body = Object.fromEntries(new FormData(f)); body.active = f.active.checked;
    try {
      const r = isNew ? await C.api('/api/products', { body }) : await C.api('/api/products/' + p.id, { method: 'PUT', body });
      C.toast('Product saved', 'ok'); done();
      if (isNew) { m.close(); productModal(r, done); } else m.close();
    } catch (e) { C.fail(e); }
  };
  const del = $('#pf-del', m.el); if (del) del.onclick = async () => { if (await C.confirm('Delete this product with all its photos and videos?', 'Delete', true)) { try { await C.api('/api/products/' + p.id, { method: 'DELETE' }); m.close(); done(); } catch (e) { C.fail(e); } } };
}
function shrinkImage(file, max = 1600) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      if (s === 1 && file.size < 600 * 1024) return resolve(file);
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => resolve(b ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file), 'image/jpeg', 0.85);
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
}

// ===================== ACTIVITY LOG (login / break / logout) =====================
C.PAGES.activity = async (_, q) => {
  if (!C.isMgr()) { location.hash = '#/me'; return; }
  const f = { range: q.get('range') || 'today', user: q.get('user') || '' };
  C.setTitle('Activity log');
  C.view().innerHTML = `<div class="small muted" style="margin:-4px 0 10px">When each person logged in, took breaks (with reason) and logged out. Breaks have no limit — they are only recorded.</div>
    <div class="card filterbar"><div id="a-range"></div><div class="row wrap" style="margin-top:8px"><select id="a-user" style="width:auto"><option value="">All users</option>${C.userOpts(f.user, { all: true })}</select></div></div>
    <div id="a-now" style="margin-top:12px"></div><div id="a-body" style="margin-top:12px"></div>`;
  C.rangePicker($('#a-range'), f, load);
  $('#a-user').onchange = (e) => { f.user = e.target.value; load(); };
  async function load() {
    const d = await C.api(`/api/attendance?${C.rangeQS(f)}${f.user ? '&user=' + f.user : ''}`);
    const pres = (u) => (u.presence === 'online' ? '<span class="pres on">On duty</span>' : u.presence === 'break' ? `<span class="pres brk">On break · ${esc(u.presence_reason || '')}</span>` : '<span class="pres off">Offline</span>');
    $('#a-now').innerHTML = `<div class="card"><h2 style="margin-bottom:10px">Right now</h2><div class="now-grid">${d.users.filter((u) => u.active).map((u) => `<div class="now-u"><span class="avatar sm">${esc(C.initials(u.name))}</span><div><b>${esc(u.name)}</b><div>${pres(u)}${u.presence_since && u.presence !== 'offline' ? ` <span class="small muted">since ${esc(C.fmtTime(u.presence_since))}</span>` : ''}</div></div></div>`).join('')}</div></div>`;
    const reasonsAll = {}; d.totals.forEach((t) => Object.entries(t.reasons).forEach(([k, v]) => (reasonsAll[k] = (reasonsAll[k] || 0) + v)));
    $('#a-body').innerHTML = `
      <div class="grid g-perf">
        <div class="card"><h2 style="margin-bottom:10px">Summary · ${esc(d.range.label)}</h2><div class="table-wrap"><table class="t"><tr><th>User</th><th>Days</th><th>Logins</th><th>Breaks</th><th>Break time</th><th>Working time</th><th>Break reasons</th></tr>
          ${d.totals.map((t) => `<tr><td><b>${esc(t.user_name)}</b></td><td>${t.days}</td><td>${t.logins}</td><td><b>${t.breaks}</b></td><td>${C.mins(t.break_minutes)}</td><td><b>${C.mins(t.work_minutes)}</b></td>
            <td class="small">${Object.entries(t.reasons).map(([k, v]) => `${esc(k)} × ${v}`).join(', ') || '—'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No logins in this period</td></tr>'}</table></div></div>
        <div class="card"><h2 style="margin-bottom:10px">Break reasons</h2>${C.donutBlock(Object.entries(reasonsAll).sort((a, b) => b[1] - a[1]).map(([k, v], i) => ({ label: k, value: v, color: C.PALETTE[i % C.PALETTE.length] })), { center: C.num(Object.values(reasonsAll).reduce((a, b) => a + b, 0)), sub: 'Breaks' })}</div>
      </div>
      <div class="card" style="margin-top:14px"><h2 style="margin-bottom:10px">Day by day</h2><div class="table-wrap"><table class="t"><tr><th>Date</th><th>User</th><th>First login</th><th>Last logout</th><th>Logins</th><th>Breaks (reason · remark · time)</th><th>Break time</th><th>Working</th></tr>
        ${d.days.map((x) => `<tr><td class="small nowrap">${esc(C.fmtDate(x.day + 'T12:00:00'))}</td><td><b>${esc(x.user_name)}</b>${x.online_now ? ` <span class="pres ${x.on_break_now ? 'brk' : 'on'}">${x.on_break_now ? 'On break' : 'Online'}</span>` : ''}</td>
          <td>${x.first_login ? esc(C.fmtTime(x.first_login)) : '—'}</td><td>${x.last_logout ? esc(C.fmtTime(x.last_logout)) : x.online_now ? '<span class="muted">still in</span>' : '—'}</td><td>${x.logins}</td>
          <td class="small">${x.breaks.map((b) => `<div class="brk-line"><b>${esc(b.reason || '')}</b>${b.remark ? ' · ' + esc(b.remark) : ''} <span class="muted">${esc(C.fmtTime(b.start))}–${b.end ? esc(C.fmtTime(b.end)) : 'now'} (${C.mins(b.minutes || 0)})</span></div>`).join('') || '—'}</td>
          <td>${C.mins(x.break_minutes)}</td><td><b>${C.mins(x.work_minutes)}</b></td></tr>`).join('') || '<tr><td colspan="8" class="empty">No activity</td></tr>'}</table></div></div>
      <div class="card" style="margin-top:14px"><h2 style="margin-bottom:10px">All events</h2><div class="table-wrap"><table class="t"><tr><th>Time</th><th>User</th><th>Event</th><th>Reason / remark</th><th>Device</th></tr>
        ${d.events.slice(0, 200).map((e) => `<tr><td class="small nowrap">${esc(C.fmtDT(e.at))}</td><td>${esc(e.user_name)}</td><td>${{ login: '<span class="chip" style="background:#dcfce7;color:#166534">Logged in</span>', logout: '<span class="chip">Logged out</span>', auto_logout: '<span class="chip">Auto log out (app closed)</span>', break_start: '<span class="chip" style="background:#fef3c7;color:#92400e">Break started</span>', break_end: '<span class="chip" style="background:#e0f2fe;color:#075985">Back from break</span>' }[e.type] || esc(e.type)}</td>
          <td class="small">${esc([e.reason, e.remark].filter(Boolean).join(' · ') || '—')}</td><td class="small muted ellipsis" style="max-width:220px">${esc(/Android/i.test(e.device || '') ? 'Android' : /iPhone|iPad/i.test(e.device || '') ? 'iPhone' : /Mac/i.test(e.device || '') ? 'Mac' : /Windows/i.test(e.device || '') ? 'Windows PC' : e.device ? 'Browser' : '—')}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No events</td></tr>'}</table></div></div>`;
  }
  await load();
};

// ===================== USERS =====================
C.PAGES.team = async () => {
  C.setTitle('Users', `<button class="btn primary" id="u-add">${ic('plus')}<span>Add member</span></button>`);
  const users = await C.api('/api/users');
  const pres = (u) => (!u.active ? '<span class="chip">Inactive</span>' : u.presence === 'online' ? '<span class="pres on">On duty</span>' : u.presence === 'break' ? `<span class="pres brk">On break · ${esc(u.presence_reason || '')}</span>` : '<span class="pres off">Offline</span>');
  C.view().innerHTML = `<div class="card" style="padding:0"><div class="table-wrap"><table class="t"><tr><th>Name</th><th>Username</th><th>Role</th><th>Phone (for IVR)</th><th>Leads</th><th>Status now</th><th>Last login</th><th></th></tr>
    ${users.map((u) => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.username)}</td><td>${esc(u.role === 'agent' ? 'Sales executive' : u.role[0].toUpperCase() + u.role.slice(1))}</td>
      <td>${esc(u.phone || '')}${!u.phone ? '<span class="small" style="color:var(--amber)">Not set</span>' : ''}</td><td>${u.leads}</td><td>${pres(u)}</td><td class="small">${u.last_login_at ? esc(C.fmtDT(u.last_login_at)) : '—'}</td>
      <td><button class="btn sm" data-edit="${u.id}">Edit</button></td></tr>`).join('')}</table></div></div>
    <p class="small muted" style="margin-top:10px">Sales executives see only their own leads. Managers see everything and can assign new leads. Once a customer has an executive, only an admin can move them to someone else. Set each person's phone number so Kommuno rings the right phone.</p>`;
  $('#u-add').onclick = () => userModal(null);
  $$('[data-edit]').forEach((b) => (b.onclick = () => userModal(users.find((u) => u.id === Number(b.dataset.edit)))));
  function userModal(u) {
    const m = C.modal({ title: u ? 'Edit ' + esc(u.name) : 'Add team member', body: `<div class="form-grid">
        <label class="f">Full name<input type="text" id="u-name" value="${esc(u?.name)}"></label>
        <label class="f">Username (for login)<input type="text" id="u-username" value="${esc(u?.username)}" ${u ? 'disabled' : ''} autocapitalize="none"></label>
        <label class="f">${u ? 'New password (leave blank to keep)' : 'Password'}<input type="text" id="u-pass" autocomplete="new-password"></label>
        <label class="f">Phone number (rings for IVR calls)<input type="tel" id="u-phone" value="${esc(u?.phone)}"></label>
        <label class="f">Role<select id="u-role"><option value="agent">Sales executive</option><option value="manager" ${u?.role === 'manager' ? 'selected' : ''}>Manager</option>${C.isAdmin() ? `<option value="admin" ${u?.role === 'admin' ? 'selected' : ''}>Admin</option>` : ''}</select></label>
        ${u ? `<label class="f">Status<select id="u-active"><option value="1">Active</option><option value="0" ${!u.active ? 'selected' : ''}>Inactive (cannot log in)</option></select></label>
          <label class="f full hide" id="u-move-wrap">Move this person's ${u.leads} leads to<select id="u-move"><option value="">Keep them assigned</option>${C.userOpts('', {})}</select></label>` : ''}
      </div>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="u-save">Save</button>` });
    const act = $('#u-active', m.el);
    if (act) act.onchange = () => $('#u-move-wrap', m.el).classList.toggle('hide', act.value === '1');
    $('#u-save', m.el).onclick = async () => {
      const body = { name: $('#u-name', m.el).value, phone: $('#u-phone', m.el).value, role: $('#u-role', m.el).value };
      const pw = $('#u-pass', m.el).value; if (pw) body.password = pw;
      try {
        if (u) { body.active = act.value === '1'; body.reassign_to = $('#u-move', m.el)?.value || null; await C.api('/api/users/' + u.id, { method: 'PUT', body }); }
        else { body.username = $('#u-username', m.el).value; await C.api('/api/users', { body }); }
        m.close(); C.toast('Saved', 'ok'); await C.refreshMeta(); C.PAGES.team();
      } catch (e) { C.fail(e); }
    };
  }
};

// ===================== IMPORT =====================
function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  text = text.replace(/^﻿/, '');
  const first = text.split('\n')[0];
  const delim = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((c) => c.trim())) rows.push(row); row = []; }
    else cur += ch;
  }
  row.push(cur); if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}
const IMPORT_FIELDS = [
  ['name', 'Customer name', /^(customer\s*)?name|full\s*name|customer$/i], ['phone', 'Mobile number *', /phone|mobile|number|contact|whatsapp|cell/i],
  ['alt_phone', 'Alternate number', /alt|alternate|second/i], ['email', 'Email', /e-?mail/i], ['company', 'Company', /company|business|firm|organi/i],
  ['city', 'City', /city|location|area/i], ['state', 'State', /state|region/i], ['source', 'Source', /source|channel/i], ['campaign', 'Campaign', /campaign/i],
  ['product', 'Interested in', /product|interest|requirement|model/i], ['budget', 'Budget', /budget|price/i], ['priority', 'Hot / Warm / Cold', /priority|hot|temperature|lead\s*type/i],
  ['premium', 'Premium (yes/no)', /premium/i], ['notes', 'Notes', /note|remark|comment|message/i],
];
C.PAGES.import = async () => {
  C.setTitle('Import leads');
  C.view().innerHTML = `<div class="card"><h2>1. Choose a CSV file</h2>
      <p class="muted small">Export from Excel / Google Sheets as <b>CSV</b>. First row must be the column names. Numbers already in the CRM are skipped (no duplicates), and they keep their executive.
      <a href="#" id="sample">Download sample CSV</a></p>
      <input type="file" id="imp-file" accept=".csv,.txt,text/csv"><p class="small muted">…or paste rows (with header) here:</p><textarea id="imp-paste" class="code" placeholder="name,phone,city&#10;Ravi Sharma,9876543210,Delhi"></textarea>
      <button class="btn" id="imp-parse" style="margin-top:8px">Read pasted data</button></div>
    <div id="imp-step2"></div>`;
  $('#sample').onclick = (e) => {
    e.preventDefault();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['name,phone,company,city,state,source,campaign,product,budget,priority,premium,notes\nRavi Sharma,9876543210,,Delhi,Delhi,Google Ads,Diwali Sale,Laptop,25000,Hot,yes,Wants i5\nNeha Verma,9123456780,Verma Coaching,Lucknow,Uttar Pradesh,Meta Ads,,MacBook,,Warm,no,\n'], { type: 'text/csv' }));
    a.download = 'sample-leads.csv'; a.click();
  };
  const go = (text) => { const rows = parseCSV(text); if (rows.length < 2) return C.toast('No data rows found', 'err'); step2(rows[0].map((h) => h.trim()), rows.slice(1)); };
  $('#imp-file').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => go(rd.result); rd.readAsText(f); };
  $('#imp-parse').onclick = () => go($('#imp-paste').value);
  function step2(headers, rows) {
    const map = {};
    IMPORT_FIELDS.forEach(([k, , re]) => { const i = headers.findIndex((h, idx) => re.test(h) && !Object.values(map).includes(idx)); if (i >= 0) map[k] = i; });
    $('#imp-step2').innerHTML = `<div class="card" style="margin-top:14px"><h2>2. Match columns <span class="muted small">(${rows.length} rows found)</span></h2>
      <div class="form-grid g4f" style="margin-top:10px">${IMPORT_FIELDS.map(([k, l]) => `<label class="f">${l}<select data-map="${k}"><option value="">— skip —</option>${headers.map((h, i) => `<option value="${i}" ${map[k] === i ? 'selected' : ''}>${esc(h || 'Column ' + (i + 1))}</option>`).join('')}</select></label>`).join('')}</div>
      <h2 style="margin-top:16px">3. Options</h2>
      <div class="form-grid" style="margin-top:10px">
        <label class="f">Assign new leads to<select id="imp-assign"><option value="">Auto — share equally (round-robin)</option>${C.userOpts('', {})}</select></label>
        <label class="f">Source (if not in file)<select id="imp-source">${C.opts(S.meta.sources, '', '—')}</select></label></div>
      <h2 style="margin-top:16px">Preview</h2><div class="table-wrap"><table class="t"><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.slice(0, 5).map((r) => `<tr>${r.map((c) => `<td class="small">${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>
      <button class="btn primary lg" id="imp-go" style="margin-top:14px">${ic('upload')}Import ${rows.length} leads</button><div id="imp-res"></div></div>`;
    $('#imp-go').onclick = async () => {
      const m = {}; $$('[data-map]').forEach((s) => { if (s.value !== '') m[s.dataset.map] = Number(s.value); });
      if (m.phone === undefined) return C.toast('Please choose which column has the mobile number', 'err');
      const data = rows.map((r) => Object.fromEntries(Object.entries(m).map(([k, i]) => [k, (r[i] || '').trim()]))).filter((r) => r.phone);
      $('#imp-go').disabled = true;
      try {
        let created = 0, dup = 0, errs = [];
        for (let i = 0; i < data.length; i += 50) {
          $('#imp-go').innerHTML = `${ic('upload')}Importing… ${Math.min(i, data.length)} / ${data.length}`;
          const r = await C.api('/api/leads/import', { body: { rows: data.slice(i, i + 50), offset: i, assigned_to: $('#imp-assign').value || null, source: $('#imp-source').value || null } });
          created += r.created; dup += r.duplicates; errs = errs.concat(r.errors);
        }
        $('#imp-go').innerHTML = `${ic('check')}Done`;
        $('#imp-res').innerHTML = `<div class="fu-box" style="margin-top:12px"><b>${created} leads imported</b>, ${dup} already in the CRM (skipped)${errs.length ? `, ${errs.length} errors:<div class="small">${errs.slice(0, 10).map(esc).join('<br>')}</div>` : ''}.
          <div style="margin-top:8px"><a class="btn sm primary" href="#/leads?status=new">View new leads</a></div></div>`;
        C.toast(`${created} leads imported`, 'ok');
      } catch (e) { C.fail(e); $('#imp-go').disabled = false; }
    };
  }
};

// ===================== SETTINGS =====================
C.PAGES.settings = async (_, q) => {
  C.setTitle('Settings');
  const s = await C.api('/api/settings');
  let tab = q.get('tab') || 'general';
  const TABS = [['general', 'General & follow-ups'], ['statuses', 'Call statuses'], ['lists', 'Lists & breaks'], ['kommuno', 'Kommuno IVR'], ['getgabs', 'GetGabs WhatsApp'], ['logs', 'Webhook log']];
  C.view().innerHTML = `<div class="tabs" id="set-tabs">${TABS.map(([k, l]) => `<button data-t="${k}">${l}</button>`).join('')}</div><div id="set-body"></div>`;
  const body = () => $('#set-body');
  const save = async (key, value) => { try { await C.api('/api/settings/' + key, { method: 'PUT', body: { value } }); s[key] = value; await C.refreshMeta(); C.toast('Settings saved', 'ok'); } catch (e) { C.fail(e); } };
  const T = {};
  T.general = () => {
    const r = s.rules, c = s.company, t = s.targets;
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    body().innerHTML = `<div class="card" style="margin-bottom:14px"><div class="small muted">Database</div><b>${esc(s.database === 'PostgreSQL' ? 'Cloud PostgreSQL database (connected)' : 'Local database file on this server')}</b></div>
      <div class="card"><h2 style="margin-bottom:12px">Company</h2><div class="form-grid">
      <label class="f">Company name<input type="text" id="g-name" value="${esc(c.name)}"></label>
      <label class="f">WhatsApp number for customers<input type="tel" id="g-wa" value="${esc(c.whatsappNumber || '')}" placeholder="e.g. 9198XXXXXXXX"></label>
      <label class="f">Website<input type="text" id="g-web" value="${esc(c.website || '')}" placeholder="https://renewfyindia.com"></label>
      <label class="f">Store address (shown on product pages)<input type="text" id="g-addr" value="${esc(c.address || '')}"></label>
      <label class="f">Timezone offset (minutes from UTC; India = 330)<input type="number" id="g-tz" value="${c.timezoneOffsetMinutes}"></label></div>
      <h2 style="margin:18px 0 12px">Monthly targets</h2><div class="form-grid">
      <label class="f">Sales target per month (₹)<input type="number" id="g-ts" value="${t.monthlySales || 0}"></label>
      <label class="f">Conversions target per month<input type="number" id="g-tc" value="${t.monthlyConversions || 0}"></label></div>
      <h2 style="margin:18px 0 12px">Working hours & automatic follow-ups</h2><div class="form-grid">
      <label class="f">Working hours start<input type="time" id="g-ws" value="${esc(r.workStart)}"></label>
      <label class="f">Working hours end<input type="time" id="g-we" value="${esc(r.workEnd)}"></label>
      <div class="full"><div class="small muted bold" style="margin-bottom:6px">Working days (automatic follow-ups only fall on these days)</div><div class="row wrap">${days.map((d, i) => `<label class="check"><input type="checkbox" class="g-day" value="${i}" ${r.workDays.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
      <label class="f">Unanswered attempts before auto-closing (0 = never)<input type="number" min="0" id="g-max" value="${r.maxAttempts}"></label>
      <label class="f">Status after max attempts<select id="g-maxst">${C.statusOpts(r.maxAttemptsStatus)}</select></label>
      <label class="f">Remind this many minutes before a follow-up<input type="number" min="0" id="g-rem" value="${r.reminderLeadMinutes}"></label>
      <div class="col full"><label class="check"><input type="checkbox" id="g-auto" ${r.autoAssign ? 'checked' : ''}> Auto-assign new leads to sales executives (share equally)</label>
      <label class="check"><input type="checkbox" id="g-miss" ${r.inboundMissedCreatesFollowup ? 'checked' : ''}> Missed incoming IVR call → "call back now" follow-up</label></div>
      </div><div class="row wrap" style="margin-top:14px"><button class="btn primary" id="g-save">Save</button><button class="btn" id="g-backup">${ic('download')}Download full backup</button></div></div>`;
    $('#g-backup').onclick = () => C.download('/api/backup', 'renewfy-crm-backup');
    $('#g-save').onclick = async () => {
      await save('company', { ...c, name: $('#g-name').value, whatsappNumber: $('#g-wa').value, website: $('#g-web').value, address: $('#g-addr').value, timezoneOffsetMinutes: Number($('#g-tz').value) });
      await save('targets', { monthlySales: Number($('#g-ts').value), monthlyConversions: Number($('#g-tc').value) });
      await save('rules', { ...r, workStart: $('#g-ws').value, workEnd: $('#g-we').value, workDays: $$('.g-day').filter((x) => x.checked).map((x) => Number(x.value)),
        maxAttempts: Number($('#g-max').value), maxAttemptsStatus: $('#g-maxst').value, reminderLeadMinutes: Number($('#g-rem').value), autoAssign: $('#g-auto').checked, inboundMissedCreatesFollowup: $('#g-miss').checked });
    };
  };
  T.statuses = () => {
    let list = structuredClone(s.statuses);
    const draw = () => {
      body().innerHTML = `<div class="card"><p class="small muted" style="margin-top:0"><b>Stage</b>: In progress / Converted / Lost / Invalid. <b>Auto retry</b> = minutes until the next automatic call attempt (counts as unanswered). <b>Next day at</b> = automatic follow-up next working day at this time. <b>Needs date</b> = executive must pick a callback time. <b>Change within</b> = days a lead may stay in this status before it shows as overdue on the Disposition dashboard.</p>
        <div class="status-row hdr-row small muted bold"><span>Color</span><span>Label</span><span>Key</span><span>Stage</span><span>Auto retry (min)</span><span>Next day at</span><span>Change within (days)</span><span>Needs date</span><span>Unanswered</span><span></span></div>
        ${list.map((x, i) => `<div class="status-row" data-i="${i}">
          <input type="color" data-f="color" value="${esc(x.color)}"><input type="text" data-f="label" value="${esc(x.label)}">
          <input type="text" data-f="key" value="${esc(x.key)}" ${x.key === 'new' ? 'disabled' : ''} class="code">
          <select data-f="group">${Object.entries(C.GROUPS).map(([k, g]) => `<option value="${k}" ${(x.group || 'open') === k ? 'selected' : ''}>${g.label}</option>`).join('')}</select>
          <input type="number" data-f="retryMinutes" value="${x.retryMinutes || ''}" placeholder="—"><input type="time" data-f="nextDayAt" value="${esc(x.nextDayAt || '')}">
          <input type="number" data-f="slaDays" value="${x.slaDays || ''}" placeholder="—" min="1">
          <label class="check"><input type="checkbox" data-f="requireDate" ${x.requireDate ? 'checked' : ''}></label><label class="check"><input type="checkbox" data-f="unanswered" ${x.unanswered ? 'checked' : ''}></label>
          ${x.key !== 'new' ? `<button class="icon-btn" data-del="${i}">${ic('x')}</button>` : '<span></span>'}</div>`).join('')}
        <div class="row" style="margin-top:12px"><button class="btn" id="st-add">${ic('plus')}Add status</button><button class="btn primary" id="st-save">Save statuses</button></div></div>`;
      $$('[data-del]').forEach((b) => (b.onclick = () => { collect(); list.splice(Number(b.dataset.del), 1); draw(); }));
      $('#st-add').onclick = () => { collect(); list.push({ key: 'status_' + Date.now().toString(36).slice(-4), label: 'New status', color: '#64748b', group: 'open', slaDays: 2 }); draw(); };
      $('#st-save').onclick = () => { collect(); save('statuses', list); };
    };
    const collect = () => {
      list = $$('.status-row[data-i]').map((row) => {
        const o = { ...list[row.dataset.i] };
        $$('[data-f]', row).forEach((el) => {
          const f = el.dataset.f;
          if (el.type === 'checkbox') { if (el.checked) o[f] = true; else delete o[f]; }
          else if (f === 'retryMinutes' || f === 'slaDays') { if (el.value) o[f] = Number(el.value); else delete o[f]; }
          else if (f === 'nextDayAt') { if (el.value) o[f] = el.value; else delete o[f]; }
          else o[f] = f === 'key' ? el.value.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_') : el.value;
        });
        if (o.unanswered) o.resetsAttempts = false; else if (o.group === 'open' && o.key !== 'new') o.resetsAttempts = true;
        return o;
      });
    };
    draw();
  };
  T.lists = () => {
    body().innerHTML = `<div class="grid g3"><div class="card"><h2>Lead sources</h2><p class="small muted">One per line</p><textarea id="l-src" style="min-height:220px">${esc(s.sources.join('\n'))}</textarea></div>
      <div class="card"><h2>Products / interests</h2><p class="small muted">One per line (used on leads)</p><textarea id="l-prod" style="min-height:220px">${esc(s.products.join('\n'))}</textarea></div>
      <div class="card"><h2>Product types</h2><p class="small muted">Catalog groups, e.g. Windows, MacBook</p><textarea id="l-cat" style="min-height:220px">${esc((s.productCategories || []).join('\n'))}</textarea></div>
      <div class="card"><h2>Break reasons</h2><p class="small muted">Executives must pick one when taking a break</p><textarea id="l-brk" style="min-height:220px">${esc((s.breakReasons || []).join('\n'))}</textarea></div>
      <div class="card"><h2>Payment modes</h2><p class="small muted">One per line</p><textarea id="l-pay" style="min-height:220px">${esc((s.paymentModes || []).join('\n'))}</textarea></div></div>
      <button class="btn primary" id="l-save" style="margin-top:14px">Save lists</button>`;
    const lines = (v) => v.split('\n').map((x) => x.trim()).filter(Boolean);
    $('#l-save').onclick = async () => {
      await save('sources', lines($('#l-src').value)); await save('products', lines($('#l-prod').value)); await save('productCategories', lines($('#l-cat').value));
      await save('breakReasons', lines($('#l-brk').value)); await save('paymentModes', lines($('#l-pay').value));
    };
  };
  T.kommuno = () => {
    const k = s.kommuno;
    body().innerHTML = `
      <div class="card"><h2>A. Call events from Kommuno → CRM (webhook)</h2>
        <p class="small muted">In your Kommuno panel, paste this URL wherever it asks for an API / webhook / "push URL" for call events (incoming, outgoing, missed, completed). Ask Kommuno support to enable it if you can't find it.</p>
        <div class="row"><input type="text" readonly value="${esc(s.webhookUrl)}" class="code grow" id="k-wh"><button class="btn" data-copy="#k-wh">Copy</button></div>
        <p class="small muted">Repeat callers always stay with the same executive; an unknown number calling in becomes a new lead. Check the <b>Webhook log</b> tab to see what Kommuno sends.</p>
        <label class="f">Field mapping override (JSON, optional) — e.g. {"customer":"cust_no","status":"disposition","recording":"rec_link"}<textarea id="k-map" class="code">${esc(k.fieldMap)}</textarea></label>
        <div class="small muted">Keys: customer, agent, direction, status, duration, recording, call_id, lead_id</div>
        <div class="row" style="margin-top:10px"><button class="btn" id="k-test">Send a test incoming call</button></div></div>
      <div class="card"><h2>B. Sticky executive routing (repeat callers → same executive)</h2>
        <p class="small muted">If Kommuno supports "dynamic routing" / "agent lookup URL", give them this link. Kommuno adds the caller's number at the end and gets back the owner's phone number, so the call rings that executive directly.</p>
        <div class="row"><input type="text" readonly value="${esc(s.ownerLookupUrl)}" class="code grow" id="k-own"><button class="btn" data-copy="#k-own">Copy</button></div>
        <div class="small muted">Returns JSON (owner_name, agent_number). Add <span class="code">&amp;format=text</span> to get only the phone number.</div></div>
      <div class="card"><h2>C. Click-to-call: CRM → Kommuno</h2>
        <p class="small muted">When an executive taps <b>Call</b>, Kommuno rings the executive first, then connects the customer. Placeholders: <span class="code">{{agent}} {{customer}} {{agent_full}} {{customer_full}} {{did}} {{api_key}} {{lead_id}} {{agent_name}} {{customer_name}}</span>. If this is off or fails, the phone's normal dialer opens.</p>
        <div class="form-grid">
          <label class="check full"><input type="checkbox" id="k-en" ${k.enabled ? 'checked' : ''}> <b>Enable Kommuno click-to-call</b></label>
          <label class="f">HTTP method<select id="k-method"><option>POST</option><option ${k.method === 'GET' ? 'selected' : ''}>GET</option></select></label>
          <label class="f">Country code (no +)<input type="text" id="k-cc" value="${esc(k.countryCode)}"></label>
          <label class="f full">API URL<input type="text" id="k-url" class="code" value="${esc(k.url)}" placeholder="https://…kommuno…/click2call?api_key={{api_key}}"></label>
          <label class="f">API key / token<input type="text" id="k-key" value="${esc(k.apiKey)}"></label>
          <label class="f">DID / virtual number<input type="text" id="k-did" value="${esc(k.did)}"></label>
          <label class="f full">Headers (JSON)<textarea id="k-headers" class="code">${esc(k.headers)}</textarea></label>
          <label class="f full">Request body (POST)<textarea id="k-body" class="code" style="min-height:120px">${esc(k.body)}</textarea></label>
          <label class="f full">Success check (optional) — response must contain<input type="text" id="k-succ" value="${esc(k.successContains)}"></label>
        </div><div class="row" style="margin-top:14px"><button class="btn primary" id="k-save">Save Kommuno settings</button></div></div>`;
    $$('[data-copy]').forEach((b) => (b.onclick = () => { navigator.clipboard?.writeText($(b.dataset.copy).value); C.toast('Copied'); }));
    $('#k-save').onclick = () => save('kommuno', { ...k, enabled: $('#k-en').checked, method: $('#k-method').value, countryCode: $('#k-cc').value, url: $('#k-url').value.trim(), apiKey: $('#k-key').value.trim(), did: $('#k-did').value.trim(), headers: $('#k-headers').value, body: $('#k-body').value, successContains: $('#k-succ').value, fieldMap: $('#k-map').value || '{}' });
    $('#k-test').onclick = async () => {
      try { const r = await fetch(s.webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caller_number: '9000000001', call_type: 'inbound', call_status: 'missed', duration: 0, call_id: 'test-' + Date.now() }) }).then((x) => x.json());
        C.toast(r.ok ? `Test OK — lead #${r.lead_id} ${r.created_lead ? 'created' : 'matched'}` : 'Test failed: ' + (r.error || ''), r.ok ? 'ok' : 'err'); } catch (e) { C.fail(e); }
    };
  };
  T.getgabs = () => {
    const g = s.getgabs;
    body().innerHTML = `
      <div class="card"><h2>A. WhatsApp → CRM: new WhatsApp enquiries become Premium leads</h2>
        <p class="small muted">In GetGabs, add this URL as a webhook for incoming messages (Settings / Developer / Webhooks — or ask the GetGabs team). A new number becomes a <b>Premium</b> lead with source "WhatsApp". A number already in the CRM is <b>not duplicated</b> — it keeps its executive, gets marked Premium, and the message is saved in its history.</p>
        <div class="row"><input type="text" readonly value="${esc(s.getgabsWebhookUrl)}" class="code grow" id="gg-wh"><button class="btn" data-copy="#gg-wh">Copy</button></div>
        <label class="check" style="margin-top:10px"><input type="checkbox" id="gg-prem" ${g.inboundPremium !== false ? 'checked' : ''}> Mark WhatsApp enquiries as Premium</label>
        <label class="f" style="margin-top:10px">Field mapping override (JSON, optional) — e.g. {"phone":"contact.mobile","name":"contact.full_name","message":"msg.text"}<textarea id="gg-map" class="code">${esc(g.fieldMap)}</textarea></label>
        <div class="small muted">Meta's standard WhatsApp format and the usual field names (phone / wa_id / from, name, message / text) are read automatically.</div>
        <div class="row" style="margin-top:10px"><button class="btn" id="gg-test">Send a test WhatsApp enquiry</button></div></div>
      <div class="card"><h2>B. CRM → GetGabs: send Premium leads to GetGabs</h2>
        <p class="small muted">When a lead is marked Premium (star button on the lead), the CRM sends it to GetGabs — e.g. to create/update the contact with a "Premium Lead" tag so your WhatsApp automation starts. Get the API URL and key from your GetGabs dashboard (Developer / API). Placeholders: <span class="code">{{phone}} {{phone_full}} {{name}} {{owner}} {{owner_phone}} {{product}} {{city}} {{state}} {{source}} {{status}} {{email}} {{company}} {{budget}} {{lead_id}} {{api_key}}</span></p>
        <div class="form-grid">
          <label class="check full"><input type="checkbox" id="gg-en" ${g.enabled ? 'checked' : ''}> <b>Enable sending Premium leads to GetGabs</b></label>
          <label class="f">HTTP method<select id="gg-method"><option>POST</option><option ${g.method === 'GET' ? 'selected' : ''}>GET</option><option ${g.method === 'PUT' ? 'selected' : ''}>PUT</option></select></label>
          <label class="f">Country code (no +)<input type="text" id="gg-cc" value="${esc(g.countryCode)}"></label>
          <label class="f full">API URL<input type="text" id="gg-url" class="code" value="${esc(g.url)}" placeholder="https://… (from GetGabs)"></label>
          <label class="f">API key<input type="text" id="gg-key" value="${esc(g.apiKey)}"></label>
          <label class="f">Success check (optional) — response must contain<input type="text" id="gg-succ" value="${esc(g.successContains)}"></label>
          <label class="f full">Headers (JSON)<textarea id="gg-headers" class="code">${esc(g.headers)}</textarea></label>
          <label class="f full">Request body<textarea id="gg-body" class="code" style="min-height:150px">${esc(g.body)}</textarea></label>
        </div><div class="row" style="margin-top:14px"><button class="btn primary" id="gg-save">Save GetGabs settings</button></div></div>`;
    $$('[data-copy]').forEach((b) => (b.onclick = () => { navigator.clipboard?.writeText($(b.dataset.copy).value); C.toast('Copied'); }));
    $('#gg-save').onclick = () => save('getgabs', { ...g, enabled: $('#gg-en').checked, inboundPremium: $('#gg-prem').checked, fieldMap: $('#gg-map').value || '{}', method: $('#gg-method').value, countryCode: $('#gg-cc').value, url: $('#gg-url').value.trim(), apiKey: $('#gg-key').value.trim(), successContains: $('#gg-succ').value, headers: $('#gg-headers').value, body: $('#gg-body').value });
    $('#gg-test').onclick = async () => {
      try { const r = await fetch(s.getgabsWebhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: '919000000002', name: 'Test WhatsApp', message: 'Hi, price of MacBook?' }) }).then((x) => x.json());
        C.toast(r.ok ? `Test OK — Premium lead #${r.lead_id} ${r.created_lead ? 'created' : 'updated'}` : 'Test failed: ' + (r.error || ''), r.ok ? 'ok' : 'err'); } catch (e) { C.fail(e); }
    };
  };
  T.logs = async () => {
    const src = sessionStorage.getItem('wl_src') || '';
    const logs = await C.api('/api/webhook-logs' + (src ? '?source=' + src : ''));
    body().innerHTML = `<div class="card"><div class="card-h"><h2>Last 50 webhook calls</h2><div class="row"><select id="lg-src" style="width:auto"><option value="">All</option><option value="kommuno">Kommuno</option><option value="getgabs-in">GetGabs incoming</option><option value="getgabs-out">GetGabs outgoing</option></select><button class="btn sm" id="lg-r">${ic('refresh')}Refresh</button></div></div>
      ${logs.map((l) => { let res = {}; try { res = JSON.parse(l.result || '{}'); } catch {} return `<details style="border-bottom:1px solid #f1f1f1;padding:8px 0"><summary class="small"><b>${esc(C.fmtDT(l.created_at))}</b> · <span class="chip">${esc(l.source || 'kommuno')}</span> ${res.ok === false ? '<span class="chip" style="background:#fee2e2;color:#991b1b">failed</span>' : ''} ${esc((res.matched || {}).status || '')} ${esc((res.matched || {}).customer || '')}</summary>
        <div class="small muted" style="margin-top:6px">Sent / received:</div><pre class="code pre">${esc((() => { try { return JSON.stringify(JSON.parse(l.body || '{}'), null, 2); } catch { return l.body; } })())}</pre>
        <div class="small muted">Result:</div><pre class="code pre">${esc(JSON.stringify(res, null, 2))}</pre></details>`; }).join('') || '<div class="empty">Nothing received yet.</div>'}</div>`;
    $('#lg-src').value = src;
    $('#lg-src').onchange = (e) => { sessionStorage.setItem('wl_src', e.target.value); T.logs(); };
    $('#lg-r').onclick = T.logs;
  };
  const show = (t) => { tab = t; history.replaceState(null, '', '#/settings?tab=' + t); $$('#set-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.t === t)); T[t](); };
  $$('#set-tabs button').forEach((b) => (b.onclick = () => show(b.dataset.t)));
  show(tab);
};

// ===================== PROFILE =====================
C.PAGES.me = async () => {
  C.setTitle('My profile');
  const [me, att] = await Promise.all([C.api('/api/me'), C.api('/api/attendance/me')]);
  const t = att.today;
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  C.view().innerHTML = `<div class="grid g2">
    <div class="card col"><h2>${esc(me.name)}</h2><div class="muted">${esc(me.username)} · ${esc(me.role === 'agent' ? 'Sales executive' : me.role)}</div>
      <label class="f">My phone number (Kommuno rings this phone for click-to-call)<input type="tel" id="me-phone" value="${esc(me.phone)}"></label>
      <button class="btn primary" id="me-save">Save phone</button><button class="btn" id="me-pw">Change password</button>
      <button class="btn danger" id="me-out">${ic('logout')}Log out for the day</button></div>
    <div class="card col"><h2>Today</h2>
      ${t ? `<div class="kv"><span class="k">First login</span><span>${t.first_login ? esc(C.fmtTime(t.first_login)) : '—'}</span><span class="k">Working time</span><span>${C.mins(t.work_minutes)}</span>
        <span class="k">Breaks</span><span>${t.break_count} · ${C.mins(t.break_minutes)}</span></div>
        ${t.breaks.map((b) => `<div class="small brk-line"><b>${esc(b.reason)}</b>${b.remark ? ' · ' + esc(b.remark) : ''} <span class="muted">${esc(C.fmtTime(b.start))}–${b.end ? esc(C.fmtTime(b.end)) : 'now'}</span></div>`).join('')}` : '<div class="muted">No activity recorded yet today.</div>'}
      <h2 style="margin-top:8px">Reminders</h2>
      <p class="small muted">The CRM checks every 30 seconds and pops up a reminder with a sound when a follow-up is due, and shows who owns a customer when they call in. Keep the app open during work hours.</p>
      ${notif === 'unsupported' ? '' : `<button class="btn" id="me-notif" ${notif === 'granted' ? 'disabled' : ''}>${ic('bell')}${notif === 'granted' ? 'Desktop notifications are on' : 'Turn on desktop notifications'}</button>`}
      <button class="btn" id="me-test">Test reminder sound</button></div></div>`;
  $('#me-save').onclick = async () => { try { await C.api('/api/me/phone', { method: 'PUT', body: { phone: $('#me-phone').value } }); C.toast('Saved', 'ok'); } catch (e) { C.fail(e); } };
  $('#me-pw').onclick = () => C.changePasswordModal(false);
  $('#me-out').onclick = () => C.logout();
  $('#me-test').onclick = () => C.beep();
  const n = $('#me-notif'); if (n) n.onclick = async () => { const p = await Notification.requestPermission(); C.toast(p === 'granted' ? 'Notifications on' : 'Permission not given'); C.PAGES.me(); };
};

// ===================== MORE (mobile) =====================
C.PAGES.more = async () => {
  C.setTitle('More');
  const items = C.NAV.filter((n) => !['dashboard', 'leads', 'queue', 'action'].includes(n.r) && (!n.mgr || C.isMgr()) && (!n.admin || C.isAdmin()));
  C.view().innerHTML = `<div class="card" style="padding:4px 14px">${items.map((n) => `<a class="list-item" href="#/${n.r}" style="color:inherit"><span class="avatar" style="width:34px;height:34px">${ic(n.icon, 18)}</span><b class="grow">${n.label}</b></a>`).join('')}
    <a class="list-item" href="#" id="more-lk" style="color:inherit"><span class="avatar" style="width:34px;height:34px">${ic('search', 18)}</span><b class="grow">Find customer by phone</b></a>
    <a class="list-item" href="#" id="more-out" style="color:var(--red)"><span class="avatar" style="width:34px;height:34px;background:#fee2e2;color:var(--red)">${ic('logout', 18)}</span><b>Log out</b></a></div>`;
  $('#more-lk').onclick = (e) => { e.preventDefault(); C.lookupModal(); };
  $('#more-out').onclick = (e) => { e.preventDefault(); C.logout(); };
};
})();
