/* ChargeSpot - small UI toolkit: toasts, modals, form helpers, charts and the schematic station map. */
(function (root) {
  const CS = root.CS;
  const { html, raw, esc, fmtMoney, fmtKwh, clamp } = CS.util;
  const ui = (CS.ui = {});
  const $ = (sel, ctx) => (ctx || document).querySelector(sel);

  /* ---------- status chips ---------- */
  const LABELS = { CheckedIn: 'Charging', 'No-show': 'No-show', OutOfService: 'Out of Service' };
  ui.chip = (status) => {
    const cls = String(status).toLowerCase().replace(/\s+/g, '');
    return html`<span class="chip ${cls}">${LABELS[status] || status}</span>`;
  };
  ui.badgeConn = (c) => html`<span class="badge conn">${c}</span>`;
  ui.badgeCurrent = (t) => html`<span class="badge ${t.toLowerCase()}">${t}</span>`;

  /* ---------- toast ---------- */
  ui.toast = (msg, type) => {
    const box = $('#toasts'); if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    el.textContent = msg;
    while (box.children.length >= 3) box.firstChild.remove();
    box.appendChild(el);
    setTimeout(() => el.remove(), type === 'error' ? 6500 : 4200);
  };

  /* ---------- modal (focus-trapped, Esc closes) ---------- */
  let lastFocus = null;
  ui.openModal = (content, opts) => {
    ui.closeModal();
    opts = opts || {};
    lastFocus = document.activeElement;
    const back = document.createElement('div');
    back.className = 'modal-back'; back.id = 'modalBack';
    back.innerHTML = '<div class="modal ' + (opts.wide ? 'wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' + content.toString() + '</div>';
    back.addEventListener('mousedown', (e) => { if (e.target === back) ui.closeModal(); });
    document.body.appendChild(back);
    const first = back.querySelector('input:not([type=hidden]), select, textarea, button.btn');
    if (first) first.focus();
    return back;
  };
  ui.closeModal = () => { const m = $('#modalBack'); if (m) m.remove(); if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* ignore */ } } lastFocus = null; };
  ui.modalOpen = () => !!$('#modalBack');
  document.addEventListener('keydown', (e) => {
    const m = $('#modalBack'); if (!m) return;
    if (e.key === 'Escape') { ui.closeModal(); return; }
    if (e.key === 'Tab') {
      const f = Array.from(m.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select, textarea')).filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  });
  ui.confirm = ({ title, message, confirmText, danger }) => new Promise((resolve) => {
    const back = ui.openModal(html`<h2 id="modalTitle">${title}</h2><p>${message}</p>
      <div class="actions"><button class="btn light" data-x="no">Keep it</button><button class="btn ${danger ? 'danger' : ''}" data-x="yes">${confirmText || 'Confirm'}</button></div>`);
    back.addEventListener('click', (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      ui.closeModal(); resolve(b.dataset.x === 'yes');
    });
    const mo = new MutationObserver(() => { if (!document.getElementById('modalBack')) { mo.disconnect(); resolve(false); } });
    mo.observe(document.body, { childList: true });
  });

  /* ---------- forms ---------- */
  ui.field = ({ label, name, type, value, options, hint, attrs, full, id }) => {
    const fid = id || 'f_' + name + '_' + Math.random().toString(36).slice(2, 6);
    let control;
    if (options) {
      control = html`<select id="${fid}" name="${name}" ${raw(attrs || '')}>${options.map((o) => {
        const [v, l] = Array.isArray(o) ? o : [o, o];
        return html`<option value="${v}" ${String(v) === String(value) ? raw('selected') : ''}>${l}</option>`;
      })}</select>`;
    } else {
      control = html`<input id="${fid}" name="${name}" type="${type || 'text'}" value="${value == null ? '' : value}" ${raw(attrs || '')}>`;
    }
    return html`<div class="field ${full ? 'full' : ''}"><label for="${fid}">${label}</label>${control}${hint ? html`<div class="hint">${hint}</div>` : ''}</div>`;
  };
  ui.readForm = (form) => { const o = {}; new FormData(form).forEach((v, k) => { o[k] = v; }); return o; };
  ui.clearErrors = (form) => {
    form.querySelectorAll('.err').forEach((e) => e.remove());
    form.querySelectorAll('.invalid').forEach((e) => e.classList.remove('invalid'));
    const fe = form.querySelector('.formerr'); if (fe) fe.remove();
  };
  ui.showError = (form, err) => {
    ui.clearErrors(form);
    const msg = err && err.message ? err.message : 'Something went wrong.';
    const input = err && err.field ? form.querySelector('[name="' + err.field + '"]') : null;
    if (input) {
      const f = input.closest('.field'); if (f) { f.classList.add('invalid'); const d = document.createElement('div'); d.className = 'err'; d.setAttribute('role', 'alert'); d.textContent = msg; f.appendChild(d); }
      input.focus();
    } else {
      const d = document.createElement('div'); d.className = 'formerr'; d.setAttribute('role', 'alert'); d.textContent = msg; form.prepend(d);
      d.scrollIntoView({ block: 'nearest' });
    }
  };

  /* ---------- charts (inline SVG) ---------- */
  ui.barChart = (rows, series, o) => {
    o = o || {};
    const W = 680, H = o.height || 230, L = 38, B = 40, T = 10, R = 6;
    const max = Math.max(1, ...rows.flatMap((r) => series.map((s) => r[s.key] || 0)));
    const nice = max <= 5 ? 5 : Math.ceil(max / 5) * 5;
    const iw = W - L - R, ih = H - T - B, gw = iw / rows.length, bw = Math.min(26, (gw - 6) / series.length);
    let g = '', bars = '', labels = '';
    for (let i = 0; i <= 4; i++) {
      const y = T + ih - (ih * i) / 4;
      g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/>`;
      labels += `<text x="${L - 6}" y="${y + 4}" text-anchor="end">${o.fmt ? o.fmt((nice * i) / 4) : Math.round((nice * i) / 4)}</text>`;
    }
    rows.forEach((r, i) => {
      const x0 = L + i * gw + (gw - bw * series.length) / 2;
      series.forEach((s, k) => {
        const v = r[s.key] || 0, h = (v / nice) * ih;
        bars += `<rect x="${x0 + k * bw}" y="${T + ih - h}" width="${bw - 1}" height="${Math.max(h, v ? 1 : 0)}" rx="3" fill="${s.color}"><title>${esc(r.label)} - ${esc(s.label)}: ${o.fmt ? esc(o.fmt(v)) : v}</title></rect>`;
      });
      if (rows.length <= 8 || i % 2 === 0) labels += `<text x="${L + i * gw + gw / 2}" y="${H - B + 16}" text-anchor="middle">${esc(r.label.length > 14 ? r.label.slice(0, 14) : r.label)}</text>`;
    });
    const legend = series.map((s) => `<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${s.color}"></i> ${esc(s.label)}</span>`).join('');
    const sum = rows.map((r) => r.label + ': ' + series.map((s) => s.label + ' ' + (r[s.key] || 0)).join(', ')).join('; ');
    return raw(`<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc((o.title || 'Chart') + '. ' + sum)}"><g class="grid">${g}</g>${bars}${labels}</svg><div class="legend" style="margin-top:.3rem">${legend}</div></div>`);
  };
  ui.donut = (parts, centerText, centerSub) => {
    const total = parts.reduce((a, p) => a + p.value, 0) || 1, R = 52, C = 2 * Math.PI * R;
    let off = 0;
    const arcs = parts.map((p) => {
      const len = (p.value / total) * C, el = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${p.color}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}"><title>${esc(p.label)}: ${p.value}</title></circle>`;
      off += len; return el;
    }).join('');
    return raw(`<svg viewBox="0 0 140 140" width="150" height="150" role="img" aria-label="${esc(parts.map((p) => p.label + ' ' + p.value).join(', '))}" style="transform:rotate(-90deg)">${arcs}</svg>`);
  };
  ui.hbar = (name, pct, valueText, warn) => html`<div class="hbar"><div class="name" title="${name}">${name}</div><div class="bar ${warn ? 'warn' : ''}" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100" aria-label="${name}"><i style="width:${clamp(pct, 0, 100)}%"></i></div><div class="val">${valueText}</div></div>`;

  /* ---------- schematic map: to-scale pins, no external tiles or API keys ---------- */
  ui.stationMap = (items, selectedId, userLoc) => {
    const pts = items.map((x) => ({ lat: x.station.lat, lng: x.station.lng }));
    if (userLoc) pts.push(userLoc);
    if (!pts.length) return html`<div class="empty">No stations to show.</div>`;
    const minLat = Math.min(...pts.map((p) => p.lat)), maxLat = Math.max(...pts.map((p) => p.lat));
    const minLng = Math.min(...pts.map((p) => p.lng)), maxLng = Math.max(...pts.map((p) => p.lng));
    const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
    const spanX = Math.max((maxLng - minLng) * k, 0.02), spanY = Math.max(maxLat - minLat, 0.02);
    const W = 760, H = clamp(Math.round(W * (spanY / spanX)) + 90, 360, 560), pad = 46;
    const sc = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
    const ox = (W - spanX * sc) / 2, oy = (H - spanY * sc) / 2;
    const X = (lng) => ox + (lng - minLng) * k * sc, Y = (lat) => oy + (maxLat - lat) * sc;
    let grid = '';
    for (let x = 0; x <= W; x += 76) grid += `<line x1="${x}" y1="0" x2="${x}" y2="${H}"/>`;
    for (let y = 0; y <= H; y += 76) grid += `<line x1="0" y1="${y}" x2="${W}" y2="${y}"/>`;
    const pins = items.map((x) => {
      const cx = X(x.station.lng), cy = Y(x.station.lat), sel = x.station.id === selectedId;
      const col = x.availableNow > 0 ? '#1b9e5a' : '#d98a00';
      const label = `${x.station.name}: ${x.availableNow} of ${x.chargers.length} chargers available now`;
      return `<g class="pin" tabindex="0" role="button" data-action="mapSelect" data-id="${esc(x.station.id)}" aria-label="${esc(label)}" aria-pressed="${sel}">
        <circle class="ring" cx="${cx}" cy="${cy}" r="${sel ? 21 : 17}" fill="#fff" stroke="${sel ? '#0e2230' : col}" stroke-width="${sel ? 4 : 3}"/>
        <circle cx="${cx}" cy="${cy}" r="${sel ? 15 : 12}" fill="${col}"/>
        <text x="${cx}" y="${cy + 4.5}" text-anchor="middle" style="fill:#fff;font-weight:800;font-size:13px">${x.availableNow}</text>
        <text x="${cx}" y="${cy - 25}" text-anchor="middle" style="fill:#0e2230;font-weight:700;font-size:12px;paint-order:stroke;stroke:#e9f1ee;stroke-width:4px">${esc(x.station.name)}</text></g>`;
    }).join('');
    const me = userLoc ? `<g aria-label="Your location"><path d="M${X(userLoc.lng)} ${Y(userLoc.lat) - 11} l10 11 l-10 11 l-10 -11 z" fill="#1f56b8" stroke="#fff" stroke-width="3"/><text x="${X(userLoc.lng)}" y="${Y(userLoc.lat) + 28}" text-anchor="middle" style="fill:#1f56b8;font-weight:700;font-size:12px;paint-order:stroke;stroke:#e9f1ee;stroke-width:4px">You</text></g>` : '';
    return raw(`<div class="mapbox"><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Map of charging stations"><g stroke="#d3e1dc" stroke-width="1">${grid}</g>${me}${pins}</svg></div>
      <div class="legend" style="margin-top:.5rem"><span><i class="dot available"></i> Number = chargers free now</span><span><i class="dot reserved"></i> None free now</span><span>&#9670; Your location</span><span class="muted">Schematic map drawn to scale from station coordinates.</span></div>`);
  };

  ui.csv = (name, rows) => {
    const cell = (v) => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    ui.download(name, rows.map((r) => r.map(cell).join(',')).join('\n'), 'text/csv');
  };
  ui.download = (name, text, mime) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: (mime || 'text/plain') + ';charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  void fmtMoney; void fmtKwh;
})(window);
