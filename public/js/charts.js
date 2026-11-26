/* Lightweight SVG charts (no external library) */
(() => {
'use strict';
const C = window.CRM;
const esc = C.esc;
C.PALETTE = ['#2563eb', '#16a34a', '#f59e0b', '#7c3aed', '#db2777', '#0891b2', '#64748b', '#ea580c', '#0d9488', '#9333ea', '#dc2626', '#84cc16', '#0ea5e9', '#a16207'];
const color = (i) => C.PALETTE[i % C.PALETTE.length];

// Donut with centre number
C.donut = (segs, { center = '', sub = '', size = 150, thick = 20 } = {}) => {
  const total = segs.reduce((a, s) => a + (s.value || 0), 0);
  const r = (size - thick) / 2, cx = size / 2, circ = 2 * Math.PI * r;
  let off = 0;
  const arcs = total ? segs.filter((s) => s.value > 0).map((s, i) => {
    const len = (s.value / total) * circ;
    const gap = segs.length > 1 ? Math.min(2, len / 3) : 0;
    const a = `<circle r="${r}" cx="${cx}" cy="${cx}" fill="none" stroke="${s.color || color(i)}" stroke-width="${thick}" stroke-dasharray="${Math.max(0, len - gap)} ${circ}" stroke-dashoffset="${-off}" transform="rotate(-90 ${cx} ${cx})"><title>${esc(s.label)}: ${s.value}</title></circle>`;
    off += len; return a;
  }).join('') : `<circle r="${r}" cx="${cx}" cy="${cx}" fill="none" stroke="#eef0f3" stroke-width="${thick}"/>`;
  return `<svg class="donut" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${arcs}
    <text x="50%" y="${sub ? '47%' : '53%'}" text-anchor="middle" class="dn-c">${esc(center)}</text>${sub ? `<text x="50%" y="63%" text-anchor="middle" class="dn-s">${esc(sub)}</text>` : ''}</svg>`;
};
// Legend rows: label ........ count (pct)
C.legend = (segs, { total, link, max = 12 } = {}) => {
  const t = total ?? segs.reduce((a, s) => a + (s.value || 0), 0);
  const rows = segs.slice(0, max);
  return `<div class="legend">${rows.map((s, i) => {
    const inner = `<span class="dot" style="background:${s.color || color(i)}"></span><span class="grow ellipsis">${esc(s.label)}</span><b>${C.num(s.value)}</b><span class="muted small" style="width:54px;text-align:right">${t ? Math.round((s.value / t) * 1000) / 10 : 0}%</span>`;
    return link && s.href ? `<a class="lg-row" href="${s.href}">${inner}</a>` : `<div class="lg-row">${inner}</div>`;
  }).join('')}${segs.length > max ? `<div class="small muted" style="padding:4px 0">+ ${segs.length - max} more</div>` : ''}</div>`;
};
C.donutBlock = (segs, opts = {}) => `<div class="donut-block">${C.donut(segs, opts)}${C.legend(segs, opts)}</div>`;

// Multi-series line chart with clickable legend (toggle series)
C.lineChart = (el, { labels, series, height = 220, fmt = C.num, area = true, xfmt }) => {
  const hidden = new Set(series.filter((s) => s.hidden).map((s) => s.name));
  const draw = () => {
    const W = Math.max(320, el.clientWidth || 600), H = height, pl = 38, pr = 10, pt = 12, pb = 26;
    const vis = series.filter((s) => !hidden.has(s.name));
    const max = Math.max(1, ...vis.flatMap((s) => s.values));
    const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; })();
    const n = labels.length;
    const x = (i) => pl + (n <= 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (n - 1));
    const y = (v) => pt + (H - pt - pb) * (1 - v / nice);
    const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => `<line x1="${pl}" x2="${W - pr}" y1="${y(nice * f)}" y2="${y(nice * f)}" class="grid"/><text x="${pl - 6}" y="${y(nice * f) + 4}" text-anchor="end" class="ax">${fmt(Math.round(nice * f))}</text>`).join('');
    const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - pl) / 70))));
    const xl = labels.map((l, i) => (i % step === 0 || i === n - 1 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" class="ax">${esc(xfmt ? xfmt(l) : l)}</text>` : '')).join('');
    const lines = series.map((s, si) => {
      if (hidden.has(s.name)) return '';
      const c = s.color || color(si);
      const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
      const ar = area && si === 0 ? `<polygon points="${pl},${y(0)} ${pts} ${x(n - 1)},${y(0)}" fill="${c}" opacity=".08"/>` : '';
      const dots = n <= 62 ? s.values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${n > 31 ? 2 : 3}" fill="${c}"><title>${esc(xfmt ? xfmt(labels[i]) : labels[i])} · ${esc(s.name)}: ${fmt(v)}</title></circle>`).join('') : '';
      return `${ar}<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2.2" stroke-linejoin="round"/>${dots}`;
    }).join('');
    el.innerHTML = `<div class="lc-legend">${series.map((s, si) => `<button class="lc-key ${hidden.has(s.name) ? 'off' : ''}" data-s="${esc(s.name)}"><span class="dot" style="background:${s.color || color(si)}"></span>${esc(s.name)}</button>`).join('')}</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" class="lc">${grid}${xl}${lines}</svg>`;
    C.$$('.lc-key', el).forEach((b) => (b.onclick = () => { hidden.has(b.dataset.s) ? hidden.delete(b.dataset.s) : hidden.add(b.dataset.s); draw(); }));
  };
  draw();
  if (!el._ro && window.ResizeObserver) { let w = el.clientWidth; el._ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 20) { w = el.clientWidth; draw(); } }); el._ro.observe(el); }
};

// Horizontal bars list
C.barList = (rows, { fmt = C.num, colorFn, link } = {}) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return `<div class="barlist">${rows.map((r, i) => {
    const inner = `<div class="bl-top"><span class="ellipsis bold">${esc(r.label)}</span><span class="small"><b>${fmt(r.value)}</b>${r.sub ? ` <span class="muted">· ${esc(r.sub)}</span>` : ''}</span></div>
      <div class="bar"><i style="width:${(r.value / max) * 100}%;background:${r.color || (colorFn ? colorFn(i) : 'var(--brand)')}"></i></div>`;
    return link && r.href ? `<a class="bl-row" href="${r.href}">${inner}</a>` : `<div class="bl-row">${inner}</div>`;
  }).join('') || '<div class="muted small">No data</div>'}</div>`;
};
// Vertical bars
C.vbars = ({ labels, values, fmt = C.num, color: col = 'var(--brand-2)', xfmt, stacked }) => {
  const max = Math.max(1, ...values.map((v, i) => v + (stacked ? stacked[i] : 0)));
  return `<div class="vbars">${labels.map((l, i) => `<div class="vb" title="${esc(xfmt ? xfmt(l) : l)}: ${fmt(values[i])}${stacked ? ' + ' + fmt(stacked[i]) : ''}">
      <b class="small">${values[i] || stacked?.[i] ? fmt(values[i] + (stacked ? stacked[i] : 0)) : ''}</b>
      ${stacked ? `<i style="height:${(stacked[i] / max) * 120}px;background:#f59e0b;border-radius:5px 5px 0 0"></i>` : ''}
      <i style="height:${(values[i] / max) * 120}px;background:${col};${stacked && stacked[i] ? 'border-radius:0' : ''}"></i><span>${esc(xfmt ? xfmt(l) : l)}</span></div>`).join('')}</div>`;
};
C.ring = (pct, { size = 64, color: c = 'var(--brand)', label = '' } = {}) => {
  const r = size / 2 - 6, circ = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct || 0));
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="ring"><circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="#eef0f3" stroke-width="6"/>
    <circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${c}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(v / 100) * circ} ${circ}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="${label ? '48%' : '56%'}" text-anchor="middle" class="rg-c">${Math.round(v)}%</text>${label ? `<text x="50%" y="68%" text-anchor="middle" class="rg-s">${esc(label)}</text>` : ''}</svg>`;
};
C.progress = (pct, col = 'var(--brand)') => `<div class="bar thin"><i style="width:${Math.min(100, pct || 0)}%;background:${col}"></i></div>`;
C.spark = (values, col = 'var(--brand)') => {
  if (!values || !values.length) return '';
  const W = 90, H = 24, max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${(i * W) / Math.max(1, values.length - 1)},${H - 2 - (v / max) * (H - 4)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.8"/></svg>`;
};
C.dayLabel = (d) => { if (/^\d{4}-\d{2}$/.test(d)) { const [y, m] = d.split('-'); return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1] + ' ' + y.slice(2); } const [, m, dd] = d.split('-'); return `${+dd} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]}`; };
})();
