/* ChargeSpot - system administrator pages and actions. */
(function (root) {
  const CS = root.CS;
  const U = CS.util, svc = CS.svc, ui = CS.ui, db = CS.db;
  const { html, raw, fmtMoney, fmtKwh, fmtTime, fmtDate, fmtDateTime, fmtDuration, MIN, DAY } = U;
  const P = (CS.pages = CS.pages || {});
  const A = (CS.actions = CS.actions || {});
  const state = (CS.state = CS.state || {});
  const R = svc.RULES, ST = svc.STATUS;
  const notFound = (m) => html`<div class="card empty"><b>${m}</b><a class="btn mt" href="#/admin">Back to dashboard</a></div>`;
  const head = (title, sub, extra) => html`<div class="page-head"><div><h1>${title}</h1>${sub ? html`<div class="muted">${sub}</div>` : ''}</div>${extra || ''}</div>`;

  /* =====================================================  DASHBOARD  ===================================================== */
  P.adminDash = () => {
    const d = svc.dashboardStats(), tr = svc.trends(14), util = svc.utilization(7).slice(0, 5);
    const sess = db.get().sessions.filter((s) => s.status === 'Active');
    const parts = [{ label: ST.AVAILABLE, value: d.byStatus[ST.AVAILABLE], color: '#2fbf71' }, { label: ST.OCCUPIED, value: d.byStatus[ST.OCCUPIED], color: '#3d77e0' }, { label: ST.RESERVED, value: d.byStatus[ST.RESERVED], color: '#f0b429' }, { label: ST.OOS, value: d.byStatus[ST.OOS], color: '#e5534b' }];
    return html`
      ${head('Administrative dashboard', 'Live overview of the ChargeSpot network', html`<a class="btn" href="#/admin/reports">Reports</a>`)}
      <div class="grid g4 mb">
        <div class="card kpi dark"><div class="label">Active stations</div><div class="value">${d.activeStations}</div><div class="sub">${d.chargers} chargers in total</div></div>
        <div class="card kpi"><div class="label">Sessions today</div><div class="value">${d.sessionsToday}</div><div class="sub">${d.activeSessions} charging now - ${fmtKwh(d.kwhToday)}</div></div>
        <div class="card kpi volt"><div class="label">Revenue today</div><div class="value">${fmtMoney(d.revenueToday)}</div><div class="sub">${fmtMoney(d.revenueMonth)} in the last 30 days</div></div>
        <div class="card kpi"><div class="label">Occupancy now</div><div class="value">${d.occupancyPct}%</div><div class="sub">${d.upcoming} upcoming reservations</div></div>
      </div>
      <div class="grid g2 mb">
        <div class="card"><div class="card-head"><h2>Charger status</h2><a href="#/admin/simulator" class="small">Open IoT simulator</a></div>
          <div class="row" style="gap:1.4rem">${ui.donut(parts)}<div class="stack small">${parts.map((p) => html`<div><span class="chip ${p.label.replace(/\s+/g, '').toLowerCase()}">${p.label}</span> <b>${p.value}</b></div>`)}</div></div></div>
        <div class="card"><div class="card-head"><h2>Busiest stations (7 days)</h2></div>${util.map((u) => ui.hbar(u.station.name, u.rate * 4, u.rate.toFixed(1) + '%')) }<p class="small muted">Share of time chargers spent delivering energy (scaled for readability).</p></div>
      </div>
      <div class="card mb"><div class="card-head"><h2>Reservation and cancellation trends (14 days)</h2></div>
        ${ui.barChart(tr, [{ key: 'created', label: 'Reservations made', color: '#0b7a6e' }, { key: 'cancelled', label: 'Cancelled', color: '#e5534b' }, { key: 'noShow', label: 'No-shows', color: '#f0b429' }], { title: 'Reservations per day' })}</div>
      <div class="grid g2">
        <div class="card"><div class="card-head"><h2>Flagged and out-of-service chargers</h2>${d.flagged.length ? html`<span class="chip outofservice">${d.flagged.length} need attention</span>` : ''}</div>
          ${d.flagged.length ? html`<div class="table-wrap"><table><thead><tr><th>Charger</th><th>Issue</th><th></th></tr></thead><tbody>${d.flagged.map((c) => html`<tr><td><b>${svc.station(c.stationId).name}</b><div class="small muted">${c.label} - ${c.connector}</div></td><td>${c.outOfService ? html`${ui.chip(ST.OOS)}<div class="small">${c.oosReason}</div>` : ''}${c.flagged ? html`<div class="small">Flag: ${c.flagReason}</div>` : ''}</td>
            <td class="right">${c.outOfService ? html`<button class="btn sm" data-action="chService" data-id="${c.id}" data-out="0">Return to service</button>` : ''} ${c.flagged ? html`<button class="btn light sm" data-action="chResolve" data-id="${c.id}">Resolve flag</button>` : ''}</td></tr>`)}</tbody></table></div>` : html`<div class="empty"><b>All clear</b>No flagged or out-of-service chargers.</div>`}</div>
        <div class="card"><div class="card-head"><h2>Live charging sessions</h2></div>
          ${sess.length ? html`<div class="table-wrap"><table><thead><tr><th>Charger</th><th>Driver</th><th class="num">Energy</th></tr></thead><tbody>${sess.map((s) => { const c = svc.charger(s.chargerId), u = db.get().users.find((x) => x.id === s.userId), p = svc.sessionProgress(s); return html`<tr><td>${svc.station(c.stationId).name}<div class="small muted">${c.label}</div></td><td>${u.name}</td><td class="num">${fmtKwh(p.kwh)}<div class="small muted">${fmtMoney(p.cost)}</div></td></tr>`; })}</tbody></table></div>` : html`<div class="empty"><b>No active sessions</b>Sessions appear here while drivers are charging.</div>`}</div>
      </div>`;
  };
  A.chService = async (el) => {
    if (el.dataset.out === '1') { openOffline(el.dataset.id); return; }
    svc.setChargerService(el.dataset.id, false); ui.toast('Charger returned to service.', 'ok'); CS.render();
  };
  A.chResolve = (el) => { svc.resolveFlag(el.dataset.id); ui.toast('Flag resolved.', 'ok'); CS.render(); };
  function openOffline(id) {
    const c = svc.charger(id);
    ui.openModal(html`<h2 id="modalTitle">Take ${c.label} out of service</h2><p class="muted">Upcoming reservations on this charger will be cancelled and fully refunded, and any active session ends.</p>
      <form data-form="offline" novalidate><input type="hidden" name="id" value="${id}">${ui.field({ label: 'Reason', name: 'reason', attrs: 'required maxlength="80" placeholder="e.g. Scheduled maintenance"' })}
      <div class="actions"><button type="button" class="btn light" data-action="closeModal">Cancel</button><button class="btn danger" type="submit">Set Out of Service</button></div></form>`);
  }
  A.offline = (form) => { const o = ui.readForm(form); svc.setChargerService(o.id, true, o.reason); ui.closeModal(); ui.toast('Charger is now out of service.', 'ok'); CS.render(); };

  /* =====================================================  STATIONS  ===================================================== */
  P.adminStations = () => {
    const sts = db.get().stations.filter((s) => s.status !== 'Archived');
    return html`
      ${head('Charging stations', 'Create, update and remove stations', html`<button class="btn volt" data-action="stationOpen">Add station</button>`)}
      <div class="card"><div class="table-wrap"><table><thead><tr><th>Station</th><th>Location</th><th>Status</th><th class="num">Chargers</th><th class="num">Available now</th><th></th></tr></thead><tbody>
        ${sts.map((s) => { const chs = svc.stationChargers(s.id), free = chs.filter((c) => svc.chargerStatus(c).status === ST.AVAILABLE).length;
          return html`<tr><td><a href="#/admin/stations/${s.id}"><b>${s.name}</b></a></td><td>${s.address}, ${s.city}<div class="small muted">${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}</div></td><td>${ui.chip(s.status)}</td><td class="num">${chs.length}</td><td class="num">${free}</td>
          <td class="right"><a class="btn sm" href="#/admin/stations/${s.id}">Manage chargers</a> <button class="btn light sm" data-action="stationOpen" data-id="${s.id}">Edit</button> <button class="btn light sm" data-action="stationToggle" data-id="${s.id}">${s.status === 'Active' ? 'Deactivate' : 'Activate'}</button> <button class="btn danger ghost sm" data-action="stationDelete" data-id="${s.id}">Delete</button></td></tr>`; })}
      </tbody></table></div></div>
      <p class="small muted mt">Deleted stations and chargers are archived, not erased: their reservations, sessions and payments remain in the <a href="#/admin/records">historical records</a>.</p>`;
  };
  A.stationOpen = (el) => {
    const s = el.dataset.id ? svc.station(el.dataset.id) : null;
    ui.openModal(html`<h2 id="modalTitle">${s ? 'Edit station' : 'Add a station'}</h2><form data-form="station" novalidate><input type="hidden" name="id" value="${s ? s.id : ''}"><div class="form-grid">
      ${ui.field({ label: 'Station name', name: 'name', value: s && s.name, attrs: 'required maxlength="60"', full: true })}
      ${ui.field({ label: 'Address', name: 'address', value: s && s.address, attrs: 'required' })}${ui.field({ label: 'City', name: 'city', value: s ? s.city : 'Riyadh', attrs: 'required' })}
      ${ui.field({ label: 'Latitude', name: 'lat', type: 'number', value: s ? s.lat : '', attrs: 'step="any" required placeholder="24.7136"' })}${ui.field({ label: 'Longitude', name: 'lng', type: 'number', value: s ? s.lng : '', attrs: 'step="any" required placeholder="46.6753"' })}</div>
      <div class="actions"><button type="button" class="btn light" data-action="closeModal">Cancel</button><button class="btn" type="submit">${s ? 'Save changes' : 'Create station'}</button></div></form>`);
  };
  A.station = (form) => {
    const o = ui.readForm(form);
    if (o.id) { svc.updateStation(o.id, o); ui.toast('Station updated.', 'ok'); }
    else { const s = svc.createStation(o); ui.toast('Station created. Add its chargers next.', 'ok'); ui.closeModal(); CS.go('/admin/stations/' + s.id); return; }
    ui.closeModal(); CS.render();
  };
  A.stationToggle = (el) => { const s = svc.station(el.dataset.id); svc.setStationStatus(s.id, s.status === 'Active' ? 'Inactive' : 'Active'); ui.toast('Station ' + (s.status === 'Active' ? 'activated' : 'deactivated') + '.', 'ok'); CS.render(); };
  A.stationDelete = async (el) => {
    const s = svc.station(el.dataset.id);
    if (!(await ui.confirm({ title: 'Delete ' + s.name + '?', message: 'The station and its chargers will be removed from the app. History is kept in the records.', confirmText: 'Delete station', danger: true }))) return;
    svc.archiveStation(s.id); ui.toast('Station deleted.', 'ok'); CS.render();
  };

  P.adminStation = (id) => {
    const s = svc.station(id); if (!s || s.status === 'Archived') return notFound('Station not found.');
    const chs = svc.stationChargers(id);
    return html`
      <div class="crumbs"><a href="#/admin/stations">Stations</a> / ${s.name}</div>
      ${head(s.name, s.address + ', ' + s.city, html`<div class="row">${ui.chip(s.status)}<button class="btn light" data-action="stationOpen" data-id="${s.id}">Edit station</button><button class="btn volt" data-action="chargerOpen" data-sid="${s.id}">Add charger</button></div>`)}
      <div class="card"><div class="table-wrap"><table><thead><tr><th>Charger</th><th>Connector</th><th class="num">Power</th><th class="num">Price / kWh</th><th>Live status</th><th></th></tr></thead><tbody>
        ${chs.length ? chs.map((c) => { const live = svc.chargerStatus(c);
          return html`<tr><td><b>${c.label}</b>${c.flagged ? html`<div class="small" style="color:var(--bad)">Flagged: ${c.flagReason}</div>` : ''}</td><td>${ui.badgeConn(c.connector)} ${ui.badgeCurrent(c.currentType)}</td><td class="num">${c.powerKw} kW</td><td class="num">${fmtMoney(c.pricePerKwh)}</td>
          <td>${ui.chip(live.status)}${c.outOfService ? html`<div class="small muted">${c.oosReason}</div>` : ''}</td>
          <td class="right"><button class="btn light sm" data-action="chargerOpen" data-id="${c.id}">Edit</button>
            ${c.outOfService ? html`<button class="btn sm" data-action="chService" data-id="${c.id}" data-out="0">Return to service</button>` : html`<button class="btn light sm" data-action="chService" data-id="${c.id}" data-out="1">Take offline</button>`}
            ${c.flagged ? html`<button class="btn light sm" data-action="chResolve" data-id="${c.id}">Resolve flag</button>` : html`<button class="btn light sm" data-action="chFlag" data-id="${c.id}">Flag</button>`}
            <button class="btn danger ghost sm" data-action="chargerDelete" data-id="${c.id}">Delete</button></td></tr>`; })
          : html`<tr><td colspan="6"><div class="empty"><b>No chargers yet</b>Add the first charger port for this station.</div></td></tr>`}
      </tbody></table></div></div>`;
  };
  A.chargerConn = (el) => { const f = el.closest('form'); if (f && R.CONNECTOR_CURRENT[el.value]) f.elements.currentType.value = R.CONNECTOR_CURRENT[el.value]; };
  A.chargerOpen = (el) => {
    const c = el.dataset.id ? svc.charger(el.dataset.id) : null, sid = c ? c.stationId : el.dataset.sid;
    const n = svc.stationChargers(sid).length + 1;
    ui.openModal(html`<h2 id="modalTitle">${c ? 'Edit ' + c.label : 'Add a charger port'}</h2><form data-form="charger" novalidate><input type="hidden" name="id" value="${c ? c.id : ''}"><input type="hidden" name="stationId" value="${sid}"><div class="form-grid">
      ${ui.field({ label: 'Label', name: 'label', value: c ? c.label : 'Charger ' + n, attrs: 'required maxlength="30"' })}
      ${ui.field({ label: 'Connector type', name: 'connector', value: c ? c.connector : 'Connector 1', options: R.CONNECTORS, attrs: 'data-change="chargerConn"' })}
      ${ui.field({ label: 'Current', name: 'currentType', value: c ? c.currentType : 'DC', options: [['DC', 'DC (fast)'], ['AC', 'AC']] })}
      ${ui.field({ label: 'Power (kW)', name: 'powerKw', type: 'number', value: c ? c.powerKw : 60, attrs: 'min="1" max="400" step="any" required' })}
      ${ui.field({ label: 'Price per kWh (SAR)', name: 'pricePerKwh', type: 'number', value: c ? c.pricePerKwh : 0.7, attrs: 'min="0.01" max="10" step="0.01" required' })}</div>
      <div class="actions"><button type="button" class="btn light" data-action="closeModal">Cancel</button><button class="btn" type="submit">${c ? 'Save changes' : 'Add charger'}</button></div></form>`);
  };
  A.charger = (form) => { const o = ui.readForm(form); if (o.id) svc.updateCharger(o.id, o); else svc.createCharger(o.stationId, o); ui.closeModal(); ui.toast('Charger saved.', 'ok'); CS.render(); };
  A.chargerDelete = async (el) => {
    const c = svc.charger(el.dataset.id);
    if (!(await ui.confirm({ title: 'Delete ' + c.label + '?', message: 'It will disappear from the app. History is kept in the records.', confirmText: 'Delete charger', danger: true }))) return;
    svc.archiveCharger(c.id); ui.toast('Charger deleted.', 'ok'); CS.render();
  };
  A.chFlag = (el) => {
    ui.openModal(html`<h2 id="modalTitle">Flag charger for review</h2><form data-form="flag" novalidate><input type="hidden" name="id" value="${el.dataset.id}">${ui.field({ label: 'Reason', name: 'reason', attrs: 'required maxlength="80" placeholder="e.g. Drivers report a loose cable"' })}<div class="actions"><button type="button" class="btn light" data-action="closeModal">Cancel</button><button class="btn" type="submit">Flag charger</button></div></form>`);
  };
  A.flag = (form) => { const o = ui.readForm(form); svc.flagCharger(o.id, o.reason); ui.closeModal(); ui.toast('Charger flagged.', 'ok'); CS.render(); };

  /* =====================================================  RESERVATIONS  ===================================================== */
  P.adminReservations = () => {
    const f = state.admRes || (state.admRes = { status: '', q: '' });
    let list = svc.listReservations();
    if (f.status) list = list.filter((d) => d.reservation.status === f.status);
    if (f.q) { const q = f.q.toLowerCase(); list = list.filter((d) => (d.reservation.code + ' ' + (d.user ? d.user.name + ' ' + d.user.email : '') + ' ' + (d.station ? d.station.name : '')).toLowerCase().includes(q)); }
    const shown = list.slice(0, 150);
    return html`
      ${head('Reservations', 'All driver bookings, newest first')}
      <form class="card mb" data-live="admRes" onsubmit="return false"><div class="filters" style="grid-template-columns:2fr 1fr">
        ${ui.field({ label: 'Search code, driver or station', name: 'q', type: 'search', value: f.q })}
        ${ui.field({ label: 'Status', name: 'status', value: f.status, options: [['', 'All statuses'], 'Confirmed', 'CheckedIn', 'Completed', 'Cancelled', 'No-show'] })}</div></form>
      <div id="admResTable">${admResTable(shown, list.length)}</div>`;
  };
  function admResTable(shown, total) {
    return html`<div class="card"><div class="table-wrap"><table><thead><tr><th>Code</th><th>Driver</th><th>Station / charger</th><th>Time</th><th>Status</th><th></th></tr></thead><tbody>
      ${shown.length ? shown.map((d) => html`<tr><td><b>${d.reservation.code}</b></td><td>${d.user ? d.user.name : '-'}</td><td>${d.station ? d.station.name : '-'}<div class="small muted">${d.charger ? d.charger.label : ''}</div></td><td>${fmtDate(d.reservation.start)}<div class="small muted">${fmtTime(d.reservation.start)}-${fmtTime(d.reservation.end)}</div></td><td>${ui.chip(d.reservation.status)}</td>
        <td class="right">${d.reservation.status === 'Confirmed' ? html`<button class="btn danger ghost sm" data-action="admCancel" data-id="${d.reservation.id}">Cancel</button>` : ''}</td></tr>`) : html`<tr><td colspan="6"><div class="empty">No reservations match.</div></td></tr>`}
    </tbody></table></div></div>${total > shown.length ? html`<p class="small muted mt">Showing the newest ${shown.length} of ${total}. Use the filters to narrow the list.</p>` : ''}`;
  }
  CS.live.admRes = (form) => {
    const o = ui.readForm(form); state.admRes = { q: o.q, status: o.status };
    let list = svc.listReservations();
    if (o.status) list = list.filter((d) => d.reservation.status === o.status);
    if (o.q) { const q = o.q.toLowerCase(); list = list.filter((d) => (d.reservation.code + ' ' + (d.user ? d.user.name + ' ' + d.user.email : '') + ' ' + (d.station ? d.station.name : '')).toLowerCase().includes(q)); }
    document.getElementById('admResTable').innerHTML = admResTable(list.slice(0, 150), list.length).toString();
  };
  A.admCancel = async (el) => {
    if (!(await ui.confirm({ title: 'Cancel this reservation?', message: 'The driver will receive a full refund of the booking fee.', confirmText: 'Cancel reservation', danger: true }))) return;
    svc.adminCancelReservation(el.dataset.id); ui.toast('Reservation cancelled and refunded.', 'ok'); CS.render();
  };

  /* =====================================================  USERS  ===================================================== */
  P.adminUsers = () => {
    const rows = svc.listUsers();
    return html`${head('User accounts', rows.length + ' registered drivers')}
      <div class="card"><div class="table-wrap"><table><thead><tr><th>Driver</th><th>Contact</th><th>Status</th><th class="num">Vehicles</th><th class="num">Bookings</th><th class="num">No-shows</th><th class="num">Net spend</th><th></th></tr></thead><tbody>
        ${rows.map((x) => html`<tr><td><b>${x.user.name}</b><div class="small muted">Joined ${fmtDate(x.user.createdAt)}</div></td><td>${x.user.email}<div class="small muted">${x.user.phone}</div></td><td>${ui.chip(x.user.status)}</td><td class="num">${x.vehicles}</td><td class="num">${x.reservations}</td><td class="num">${x.noShows}</td><td class="num">${fmtMoney(x.spent)}</td>
          <td class="right">${x.user.status === 'Active' ? html`<button class="btn danger ghost sm" data-action="userStatus" data-id="${x.user.id}" data-to="Suspended">Suspend</button>` : html`<button class="btn sm" data-action="userStatus" data-id="${x.user.id}" data-to="Active">Reactivate</button>`}</td></tr>`)}
      </tbody></table></div></div>
      <p class="small muted mt">Suspending an account blocks sign-in and cancels the driver's upcoming reservations with a refund.</p>`;
  };
  A.userStatus = async (el) => {
    if (el.dataset.to === 'Suspended' && !(await ui.confirm({ title: 'Suspend this driver?', message: 'They will be signed out of the app on their next action and their upcoming reservations will be cancelled and refunded.', confirmText: 'Suspend', danger: true }))) return;
    svc.setUserStatus(el.dataset.id, el.dataset.to); ui.toast('Account ' + el.dataset.to.toLowerCase() + '.', 'ok'); CS.render();
  };

  /* =====================================================  REPORTS  ===================================================== */
  P.adminReports = () => {
    const period = state.repPeriod || 'daily', win = state.repWin || 7;
    const rep = svc.usageReport(period), util = svc.utilization(win);
    const T = rep.totals, titles = { daily: 'Daily (last 14 days)', weekly: 'Weekly (last 8 weeks)', monthly: 'Monthly (last 6 months)' };
    return html`
      ${head('Usage and revenue reports', titles[period], html`<div class="row"><div class="seg" role="group" aria-label="Report period">${['daily', 'weekly', 'monthly'].map((p) => html`<button data-action="repPeriod" data-p="${p}" aria-pressed="${period === p}">${p[0].toUpperCase() + p.slice(1)}</button>`)}</div><button class="btn light" data-action="repCsv">Export CSV</button></div>`)}
      <div class="grid g4 mb"><div class="card kpi"><div class="label">Sessions</div><div class="value">${T.sessions}</div></div><div class="card kpi"><div class="label">Energy delivered</div><div class="value">${fmtKwh(T.kwh)}</div></div><div class="card kpi volt"><div class="label">Net revenue</div><div class="value">${fmtMoney(T.revenue)}</div></div><div class="card kpi"><div class="label">Reservations / cancelled</div><div class="value">${T.reservations} / ${T.cancellations}</div></div></div>
      <div class="card mb"><div class="card-head"><h2>Net revenue per period (SAR)</h2></div>${ui.barChart(rep.rows, [{ key: 'revenue', label: 'Net revenue (SAR)', color: '#0b7a6e' }], { title: 'Net revenue', fmt: (v) => Math.round(v) })}</div>
      <div class="card mb"><div class="table-wrap"><table><thead><tr><th>Period</th><th class="num">Sessions</th><th class="num">Energy</th><th class="num">Charging</th><th class="num">Booking fees</th><th class="num">Refunds</th><th class="num">Net revenue</th><th class="num">Reservations</th><th class="num">Cancelled</th></tr></thead><tbody>
        ${rep.rows.map((r) => html`<tr><td>${r.label}</td><td class="num">${r.sessions}</td><td class="num">${fmtKwh(r.kwh)}</td><td class="num">${fmtMoney(r.charging)}</td><td class="num">${fmtMoney(r.fees)}</td><td class="num">${fmtMoney(r.refunds)}</td><td class="num"><b>${fmtMoney(r.revenue)}</b></td><td class="num">${r.reservations}</td><td class="num">${r.cancellations}</td></tr>`)}</tbody>
        <tfoot><tr><td>Total</td><td class="num">${T.sessions}</td><td class="num">${fmtKwh(T.kwh)}</td><td class="num">${fmtMoney(T.charging)}</td><td class="num">${fmtMoney(T.fees)}</td><td class="num">${fmtMoney(T.refunds)}</td><td class="num">${fmtMoney(T.revenue)}</td><td class="num">${T.reservations}</td><td class="num">${T.cancellations}</td></tr></tfoot></table></div></div>
      <div class="card"><div class="card-head"><h2>Station and charger utilization</h2><div class="seg" role="group" aria-label="Utilization window">${[7, 30].map((w) => html`<button data-action="repWin" data-w="${w}" aria-pressed="${win === w}">Last ${w} days</button>`)}</div></div>
        <p class="small muted">Utilization = time spent delivering energy as a share of all hours in the window.</p>
        ${util.map((u) => html`<details ${u.rate > 0 ? raw('open') : ''} style="margin:.4rem 0"><summary style="cursor:pointer;font-weight:700">${u.station.name} - ${u.rate.toFixed(1)}% - ${u.sessions} sessions - ${fmtKwh(u.kwh)}</summary>
          <div style="padding:.4rem 0 .6rem 1rem">${u.chargers.map((c) => ui.hbar(c.charger.label + ' (' + c.charger.connector + ' ' + c.charger.powerKw + 'kW)', c.rate * 3, c.rate.toFixed(1) + '%'))}</div></details>`)}</div>`;
  };
  A.repPeriod = (el) => { state.repPeriod = el.dataset.p; CS.render(); };
  A.repWin = (el) => { state.repWin = Number(el.dataset.w); CS.render(); };
  A.repCsv = () => {
    const p = state.repPeriod || 'daily', rep = svc.usageReport(p);
    ui.csv('chargespot-' + p + '-report.csv', [['Period', 'Sessions', 'kWh', 'Charging SAR', 'Booking fees SAR', 'Refunds SAR', 'Net revenue SAR', 'Reservations', 'Cancellations'],
      ...rep.rows.map((r) => [r.label, r.sessions, r.kwh, r.charging, r.fees, r.refunds, r.revenue, r.reservations, r.cancellations])]);
  };

  /* =====================================================  IOT SIMULATOR & CLOCK  ===================================================== */
  const EVENT_LABEL = { PLUG_IN: 'Plug in', PLUG_OUT: 'Plug out', FAULT: 'Fault', RESTORE: 'Restore' };
  P.adminSim = () => {
    const off = db.get().clockOffset;
    const feed = db.get().audit.filter((a) => a.action === 'sensor').slice(-14).reverse();
    const stations = db.get().stations.filter((s) => s.status === 'Active');
    return html`
      ${head('IoT sensor simulator and demo clock', 'Simulates charger hardware so you can demonstrate real-time status updates')}
      <div class="grid g2 mb">
        <div class="card"><h2>Demo clock</h2><p class="muted small">Reservations, no-show release and automatic session end depend on time. Move the clock to see them happen without waiting.</p>
          <div class="kpi" style="padding:0"><div class="label">System time</div><div class="value" style="font-size:1.5rem">${fmtDateTime(svc.now())}</div><div class="sub">${off ? 'Demo clock is ' + fmtDuration(Math.abs(off)) + ' ahead of real time' : 'Running in real time'}</div></div>
          <div class="row mt"><button class="btn light sm" data-action="clock" data-min="15">+15 min</button><button class="btn light sm" data-action="clock" data-min="60">+1 hour</button><button class="btn light sm" data-action="clock" data-min="360">+6 hours</button><button class="btn light sm" data-action="clock" data-min="1440">+1 day</button><button class="btn ghost sm" data-action="clockReset" ${off ? '' : raw('disabled')}>Back to real time</button></div></div>
        <div class="card"><h2>Sensor events</h2><p class="muted small">Plug in / plug out toggle occupancy. A fault sets the charger Out of Service, flags it and refunds affected bookings.</p>
          <div class="row"><button class="btn" data-action="simRandom">Send a random event</button><label class="row" style="margin:0"><input type="checkbox" data-change="simAuto" ${state.simAuto ? raw('checked') : ''}> Automatic events every 6 s</label></div>
          <h3 class="mt">Latest sensor messages</h3><div class="feed" aria-live="polite">${feed.length ? feed.map((a) => html`<div><time>${fmtTime(a.at)}</time>${a.detail}</div>`) : html`<div class="muted">No sensor events yet.</div>`}</div></div>
      </div>
      ${stations.map((s) => html`<div class="card"><div class="card-head"><h3>${s.name}</h3></div><div class="table-wrap"><table><thead><tr><th>Charger</th><th>Status</th><th>Send sensor event</th></tr></thead><tbody>
        ${svc.stationChargers(s.id).map((c) => { const live = svc.chargerStatus(c); return html`<tr><td>${c.label}<div class="small muted">${c.connector} ${c.powerKw} kW</div></td><td>${ui.chip(live.status)}</td><td>${svc.SENSOR_EVENTS.map((e) => html`<button class="btn light sm" data-action="sensor" data-id="${c.id}" data-type="${e}">${EVENT_LABEL[e]}</button> `)}</td></tr>`; })}</tbody></table></div></div>`)}`;
  };
  A.sensor = (el) => { const msg = svc.sensorEvent(el.dataset.id, el.dataset.type); ui.toast(msg, 'ok'); CS.render(); };
  A.simRandom = () => { const r = svc.randomSensorEvent(); ui.toast(r ? r.charger.label + ': ' + r.msg : 'Nothing happened this time - try again.', r ? 'ok' : ''); CS.render(); };
  A.simAuto = (el) => { state.simAuto = el.checked; CS.syncAutoSim(); };
  A.clock = (el) => { svc.advanceClock(Number(el.dataset.min)); ui.toast('Clock moved forward.', 'ok'); CS.render(); };
  A.clockReset = () => { svc.resetClock(); ui.toast('Clock is back to real time.', 'ok'); CS.render(); };

  /* =====================================================  HISTORICAL RECORDS  ===================================================== */
  P.adminRecords = () => {
    const f = state.rec || (state.rec = { entity: '', q: '' });
    const arch = { stations: db.get().stations.filter((s) => s.status === 'Archived'), chargers: db.get().chargers.filter((c) => c.archived && svc.station(c.stationId).status !== 'Archived') };
    return html`${head('Historical records', 'Audit trail of station, charger, reservation and account changes')}
      <form class="card mb" data-live="rec" onsubmit="return false"><div class="filters" style="grid-template-columns:2fr 1fr">${ui.field({ label: 'Search the log', name: 'q', type: 'search', value: f.q })}${ui.field({ label: 'Record type', name: 'entity', value: f.entity, options: [['', 'Everything'], ['station', 'Stations'], ['charger', 'Chargers'], ['reservation', 'Reservations'], ['session', 'Sessions'], ['user', 'Accounts']] })}</div></form>
      <div id="recTable">${recTable()}</div>
      <div class="card mt"><h2>Archived (deleted) stations and chargers</h2>${arch.stations.length + arch.chargers.length ? html`<ul>${arch.stations.map((s) => html`<li>Station <b>${s.name}</b> - removed ${fmtDate(s.updatedAt)}</li>`)}${arch.chargers.map((c) => html`<li>Charger <b>${svc.station(c.stationId).name} / ${c.label}</b></li>`)}</ul>` : html`<p class="muted">Nothing has been deleted yet.</p>`}</div>`;
  };
  function recTable() {
    const f = state.rec; const q = (f.q || '').toLowerCase();
    const list = svc.records().filter((a) => (!f.entity || a.entity === f.entity) && (!q || (a.detail + ' ' + a.actor + ' ' + a.action).toLowerCase().includes(q)));
    return html`<div class="card"><div class="table-wrap"><table><thead><tr><th>When</th><th>Who</th><th>Type</th><th>Action</th><th>Details</th></tr></thead><tbody>
      ${list.slice(0, 200).map((a) => html`<tr><td class="small">${fmtDateTime(a.at)}</td><td class="small">${a.actor}</td><td><span class="badge">${a.entity}</span></td><td>${a.action}</td><td>${a.detail}</td></tr>`)}</tbody></table></div></div>
      <p class="small muted mt">${list.length > 200 ? 'Showing the newest 200 of ' + list.length + ' matching entries.' : list.length + ' entries.'}</p>`;
  }
  CS.live.rec = (form) => { const o = ui.readForm(form); state.rec = { q: o.q, entity: o.entity }; document.getElementById('recTable').innerHTML = recTable().toString(); };

  /* =====================================================  BACKUP & RECOVERY  ===================================================== */
  P.adminBackup = () => {
    const snaps = db.snapshots();
    return html`${head('Backup and recovery', 'Protect the platform data and restore it if something goes wrong')}
      <div class="grid g2 mb">
        <div class="card"><h2>Export a backup file</h2><p class="muted">Downloads every station, charger, reservation, session, payment and account as one JSON file.</p><button class="btn" data-action="backupDownload">Download backup</button></div>
        <div class="card"><h2>Restore from a file</h2><p class="muted">The file is validated first. A snapshot of the current data is saved automatically before restoring.</p><label class="btn light" style="margin:0" for="restoreFile">Choose backup file</label><input id="restoreFile" class="sr-only" type="file" accept=".json,application/json" data-change="importBackup"></div>
      </div>
      <div class="card"><div class="card-head"><h2>Snapshots in this browser</h2><button class="btn sm" data-action="snapCreate">Create snapshot now</button></div>
        ${snaps.length ? html`<div class="table-wrap"><table><thead><tr><th>Created</th><th>Label</th><th class="num">Size</th><th></th></tr></thead><tbody>${snaps.map((s) => html`<tr><td>${fmtDateTime(s.at)}</td><td>${s.label}</td><td class="num">${(s.size / 1024).toFixed(0)} KB</td><td class="right"><button class="btn light sm" data-action="snapRestore" data-id="${s.id}">Restore</button> <button class="btn danger ghost sm" data-action="snapDelete" data-id="${s.id}">Delete</button></td></tr>`)}</tbody></table></div>` : html`<div class="empty"><b>No snapshots yet</b>Create one before making big changes. The latest 5 are kept.</div>`}</div>
      <div class="card mt"><h2>Reset demo data</h2><p class="muted">Deletes everything and recreates the sample network and accounts (use before a presentation).</p><button class="btn danger ghost" data-action="resetDemo">Reset to demo data</button></div>`;
  };
  A.backupDownload = () => { ui.download('chargespot-backup-' + U.dateKey(Date.now()) + '.json', db.exportJSON(), 'application/json'); ui.toast('Backup downloaded.', 'ok'); };
  A.importBackup = async (el) => {
    const file = el.files && el.files[0]; if (!file) return;
    if (file.size > 20 * 1024 * 1024) { ui.toast('That file is too large to be a ChargeSpot backup.', 'error'); return; }
    const text = await file.text();
    try {
      if (!(await ui.confirm({ title: 'Restore this backup?', message: 'Current data will be replaced by "' + file.name + '". A snapshot of the current data is saved first.', confirmText: 'Restore', danger: true }))) { el.value = ''; return; }
      db.importJSON(text); svc.restoreSession(); ui.toast('Backup restored.', 'ok'); CS.go('/admin');
    } catch (e) { ui.toast(e.message, 'error'); el.value = ''; }
  };
  A.snapCreate = () => { db.createSnapshot('Manual snapshot'); ui.toast('Snapshot saved.', 'ok'); CS.render(); };
  A.snapRestore = async (el) => { if (await ui.confirm({ title: 'Restore this snapshot?', message: 'Current data is replaced (and saved as a snapshot first).', confirmText: 'Restore', danger: true })) { db.restoreSnapshot(el.dataset.id); svc.restoreSession(); ui.toast('Snapshot restored.', 'ok'); CS.go('/admin'); } };
  A.snapDelete = (el) => { db.deleteSnapshot(el.dataset.id); CS.render(); };
  A.resetDemo = async () => { if (await ui.confirm({ title: 'Reset all data?', message: 'Everything is deleted and replaced with fresh demo data. You will be signed out.', confirmText: 'Reset', danger: true })) { await svc.resetDemo(); ui.toast('Demo data restored. Please sign in again.', 'ok'); CS.go('/login'); } };
  void raw;
})(window);
