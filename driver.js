/* ChargeSpot - driver-facing pages and actions. */
(function (root) {
  const CS = root.CS;
  const U = CS.util, svc = CS.svc, ui = CS.ui;
  const { html, raw, fmtMoney, fmtKwh, fmtTime, fmtDate, fmtDateTime, fmtRange, fmtDuration, MIN, HOUR, DAY, dateKey, parseDateKey } = U;
  const P = (CS.pages = CS.pages || {});
  const A = (CS.actions = CS.actions || {});
  const state = (CS.state = CS.state || {});
  const R = svc.RULES;

  const $ = (s, c) => (c || document).querySelector(s);
  const notFound = (msg) => html`<div class="card empty"><b>${msg || 'Page not found'}</b><a class="btn mt" href="#/">Back to search</a></div>`;
  const nextSlotTime = () => { const d = new Date(Math.ceil(svc.now() / (30 * MIN)) * 30 * MIN); return U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()); };
  const TIMES = Array.from({ length: 48 }, (_, i) => U.pad(Math.floor(i / 2)) + ':' + (i % 2 ? '30' : '00'));
  const cp = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* =====================================================  SEARCH  ===================================================== */
  const DEFAULT_LOC = { lat: 24.7136, lng: 46.6753, label: 'Riyadh city centre' };
  function initSearchState() {
    if (state.filters) return;
    state.filters = { q: '', maxKm: '', connector: '', current: '', maxPrice: '', availability: '', sort: 'distance', atDate: dateKey(svc.now()), atTime: nextSlotTime(), durationMin: 60 };
    state.view = 'list'; state.loc = DEFAULT_LOC; state.selected = null;
  }
  function atStart() {
    const f = state.filters; if (!f.atDate || !f.atTime) return null;
    const d = new Date(parseDateKey(f.atDate)); const [h, m] = f.atTime.split(':').map(Number); d.setHours(h, m, 0, 0); return d.getTime();
  }
  function runSearch() {
    const f = state.filters;
    return svc.search({ q: f.q, loc: state.loc, maxKm: Number(f.maxKm) || 0, connector: f.connector, current: f.current, maxPrice: Number(f.maxPrice) || 0, availability: f.availability, atStart: atStart(), durationMin: Number(f.durationMin), sort: f.sort });
  }
  function dotsFor(x) {
    return html`<div class="dots" role="img" aria-label="Charger status: ${x.chargers.map((c) => c.charger.label + ' ' + c.live.status).join(', ')}">${x.chargers.map((c) => html`<span class="dot ${c.live.status.replace(/\s+/g, '').toLowerCase()}" title="${c.charger.label} - ${c.live.status}"></span>`)}</div>`;
  }
  function stationCard(x, compact) {
    const st = x.station;
    return html`<article class="card result">
      <div>
        <h3><a href="#/station/${st.id}">${st.name}</a></h3>
        <div class="muted small">${st.address}, ${st.city}</div>
        <div class="meta">${x.connectors.map((c) => ui.badgeConn(c))}<span class="small">from <b>${fmtMoney(x.minPrice)}</b>/kWh</span><span class="small">up to <b>${x.maxPower} kW</b></span></div>
        ${dotsFor(x)}
      </div>
      <div class="right">
        ${x.distanceKm != null ? html`<div class="dist">${x.distanceKm.toFixed(1)} km</div>` : ''}
        <div class="small ${x.availableNow ? '' : 'muted'}"><b>${x.availableNow}</b> of ${x.chargers.length} available now</div>
        ${compact ? '' : html`<a class="btn sm mt" href="#/station/${st.id}">View chargers</a>`}
      </div></article>`;
  }
  function resultsHtml() {
    const items = runSearch();
    const f = state.filters;
    const head = html`<div class="row between mb"><div role="status" aria-live="polite"><b>${items.length}</b> station${items.length === 1 ? '' : 's'} found${f.availability === 'time' ? html` free on ${fmtDate(atStart())} at ${f.atTime}` : ''}
      <span class="muted small"> - distances from ${state.loc.label}</span></div>
      <div class="legend"><span><i class="dot available"></i> Available</span><span><i class="dot reserved"></i> Reserved</span><span><i class="dot occupied"></i> Occupied</span><span><i class="dot outofservice"></i> Out of service</span></div></div>`;
    if (!items.length) return html`${head}<div class="card empty"><b>No stations match these filters</b>Try a larger distance, another connector or remove the availability filter.<div class="mt"><button class="btn ghost" data-action="resetFilters">Reset filters</button></div></div>`;
    if (state.view === 'map') {
      if (!items.some((x) => x.station.id === state.selected)) state.selected = items[0].station.id;
      const sel = items.find((x) => x.station.id === state.selected);
      return html`${head}<div class="split"><div>${ui.stationMap(items, state.selected, state.loc)}</div><div>${stationCard(sel)}<p class="small muted mt">Select another pin to compare stations.</p></div></div>`;
    }
    return html`${head}<div class="list-cards">${items.map((x) => stationCard(x))}</div>`;
  }
  P.search = () => {
    initSearchState();
    const f = state.filters;
    return html`
      <section class="hero"><h1>Find a charger and book it before you arrive</h1><p>Search by distance, connector type, price and live availability, then reserve a time slot for a specific charger.</p></section>
      <form class="card" data-live="filters" aria-label="Search filters" onsubmit="return false">
        <div class="filters">
          ${ui.field({ label: 'Station or area', name: 'q', type: 'search', value: f.q, attrs: 'placeholder="e.g. KAFD, Olaya" autocomplete="off"' })}
          ${ui.field({ label: 'Distance', name: 'maxKm', value: f.maxKm, options: [['', 'Any distance'], ['5', 'Within 5 km'], ['10', 'Within 10 km'], ['20', 'Within 20 km'], ['50', 'Within 50 km']] })}
          ${ui.field({ label: 'Connector', name: 'connector', value: f.connector, options: [['', 'Any connector'], ...R.CONNECTORS] })}
          ${ui.field({ label: 'Current', name: 'current', value: f.current, options: [['', 'AC or DC'], ['AC', 'AC (slower)'], ['DC', 'DC (fast)']] })}
          ${ui.field({ label: 'Max price per kWh', name: 'maxPrice', value: f.maxPrice, options: [['', 'Any price'], ['0.4', 'Up to SAR 0.40'], ['0.6', 'Up to SAR 0.60'], ['0.8', 'Up to SAR 0.80'], ['1', 'Up to SAR 1.00']] })}
          ${ui.field({ label: 'Availability', name: 'availability', value: f.availability, options: [['', 'Show all'], ['now', 'Available now'], ['time', 'Free at a chosen time']] })}
        </div>
        <div class="filters mt ${f.availability === 'time' ? '' : 'hidden'}" id="timeFilters">
          ${ui.field({ label: 'Date', name: 'atDate', type: 'date', value: f.atDate, attrs: `min="${dateKey(svc.now())}" max="${dateKey(svc.now() + R.MAX_DAYS_AHEAD * DAY)}"` })}
          ${ui.field({ label: 'Start time', name: 'atTime', value: f.atTime, options: TIMES })}
          ${ui.field({ label: 'Duration', name: 'durationMin', value: f.durationMin, options: R.DURATIONS.map((d) => [d, d + ' min']) })}
        </div>
        <div class="row between mt">
          <div class="row">
            ${ui.field({ label: 'Sort by', name: 'sort', value: f.sort, options: [['distance', 'Nearest'], ['price', 'Cheapest'], ['power', 'Fastest'], ['availability', 'Most available']] })}
            <button type="button" class="btn light sm" data-action="useLocation" style="align-self:center;margin-top:.9rem">Use my location</button>
            <button type="button" class="btn ghost sm" data-action="resetFilters" style="align-self:center;margin-top:.9rem">Reset</button>
          </div>
          <div class="seg" role="group" aria-label="Result view"><button type="button" data-action="setView" data-view="list" aria-pressed="${state.view === 'list'}">List</button><button type="button" data-action="setView" data-view="map" aria-pressed="${state.view === 'map'}">Map</button></div>
        </div>
      </form>
      <div id="results" class="mt">${resultsHtml()}</div>`;
  };
  CS.live = CS.live || {};
  CS.live.filters = (form) => {
    const o = ui.readForm(form); Object.assign(state.filters, o);
    $('#timeFilters').classList.toggle('hidden', state.filters.availability !== 'time');
    $('#results').innerHTML = resultsHtml().toString();
  };
  CS.refresh = CS.refresh || {};
  CS.refresh.search = () => { const r = $('#results'); if (r) r.innerHTML = resultsHtml().toString(); };
  A.resetFilters = () => { state.filters = null; initSearchState(); CS.render(); };
  A.setView = (el) => { state.view = el.dataset.view; CS.render(); };
  A.mapSelect = (el) => { state.selected = el.dataset.id; $('#results').innerHTML = resultsHtml().toString(); };
  A.useLocation = () => {
    if (!navigator.geolocation) { ui.toast('Location is not available in this browser.', 'error'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { state.loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'your location' }; ui.toast('Distances now measured from your location.', 'ok'); CS.render(); },
      () => ui.toast('Could not read your location. Distances stay relative to Riyadh city centre.', 'error'), { timeout: 8000 });
  };

  /* =====================================================  STATION  ===================================================== */
  function timeline(c) {
    const base = Math.floor(svc.now() / (30 * MIN)) * 30 * MIN;
    const cells = Array.from({ length: 24 }, (_, i) => { const s = base + i * 30 * MIN; const busy = c.outOfService || svc.conflicts(c.id, s, s + 30 * MIN); return html`<i class="${busy ? 'busy' : ''}" title="${fmtTime(s)} - ${busy ? 'Booked / unavailable' : 'Free'}"></i>`; });
    return html`<div class="timeline" role="img" aria-label="Availability for the next 12 hours: green is free, red is booked">${cells}</div><div class="tl-scale"><span>Now</span><span>+3h</span><span>+6h</span><span>+9h</span><span>+12h</span></div>`;
  }
  P.station = (id) => {
    const st = svc.station(id);
    if (!st || st.status !== 'Active') return notFound('Station not found or no longer available.');
    const chs = svc.stationChargers(id).map((c) => ({ c, live: svc.chargerStatus(c), next: svc.nextReservation(c.id) }));
    const free = chs.filter((x) => x.live.status === 'Available').length;
    const dist = state.loc ? U.haversineKm(state.loc, st) : null;
    return html`
      <div class="crumbs"><a href="#/">Search</a> / ${st.name}</div>
      <div class="page-head"><div><h1>${st.name}</h1><div class="muted">${st.address}, ${st.city}${dist != null ? html` - ${dist.toFixed(1)} km from ${state.loc.label}` : ''}</div></div>
        <div class="kpi card"><div class="label">Available now</div><div class="value">${free}<span class="muted" style="font-size:1rem"> / ${chs.length}</span></div></div></div>
      <div class="list-cards">${chs.map(({ c, live, next }) => html`
        <article class="card charger">
          <div><h3>${c.label} ${ui.chip(live.status)}</h3>
            <div class="row small">${ui.badgeConn(c.connector)} ${ui.badgeCurrent(c.currentType)} <span><b>${c.powerKw} kW</b></span> <span><b>${fmtMoney(c.pricePerKwh)}</b> / kWh</span></div>
            ${c.outOfService ? html`<div class="small mt" style="color:var(--bad)">Out of service: ${c.oosReason}</div>` : next ? html`<div class="small muted mt">Next booking: ${fmtDate(next.start) === fmtDate(svc.now()) ? 'today' : fmtDate(next.start)} ${fmtTime(next.start)}-${fmtTime(next.end)}</div>` : html`<div class="small muted mt">No upcoming bookings.</div>`}</div>
          <div><div class="small muted">Next 12 hours</div>${timeline(c)}</div>
          <div>${c.outOfService ? html`<button class="btn" disabled>Unavailable</button>` : html`<a class="btn" href="#/reserve/${c.id}">Reserve</a>`}</div>
        </article>`)}</div>
      <p class="small muted mt">Status updates automatically from the charger sensors. ${svc.currentUser() ? '' : 'Sign in to reserve a charger.'}</p>`;
  };

  /* =====================================================  RESERVE / MODIFY  ===================================================== */
  function reserveCtx(chargerId, rid) {
    const r = state.reserve;
    if (r && r.chargerId === chargerId && r.rid === (rid || null)) return r;
    const vehicles = svc.myVehicles();
    const c = svc.charger(chargerId);
    let res = null; if (rid) res = svc.myReservations().map((d) => d.reservation).find((x) => x.id === rid);
    const compat = vehicles.filter((v) => v.connector === c.connector);
    state.reserve = { chargerId, rid: rid || null, date: res ? dateKey(res.start) : dateKey(svc.now()), duration: res ? res.durationMin : 60, start: res ? res.start : null, vehicleId: res ? res.vehicleId : (compat[0] && compat[0].id) || '' };
    return state.reserve;
  }
  function slotsHtml(ctx) {
    const slots = svc.availableSlots(ctx.chargerId, ctx.date, ctx.duration, ctx.rid || undefined);
    const any = slots.some((s) => s.free);
    if (!any) return html`<div class="notice warn">No free ${ctx.duration}-minute slots on ${fmtDate(parseDateKey(ctx.date))}. Try another date or a shorter duration.</div>`;
    return html`<div class="slots" role="group" aria-label="Available start times">${slots.map((s) => html`<button type="button" class="slot" data-action="pickSlot" data-start="${s.start}" aria-pressed="${ctx.start === s.start}" ${s.free ? '' : raw('disabled')} title="${s.free ? 'Free: ' + fmtTime(s.start) + ' to ' + fmtTime(s.end) : s.reason}">${fmtTime(s.start)}</button>`)}</div>`;
  }
  function summaryHtml(ctx) {
    const c = svc.charger(ctx.chargerId), st = svc.station(c.stationId), u = svc.currentUser();
    const v = svc.myVehicles().find((x) => x.id === ctx.vehicleId);
    let est = null;
    if (v) { const kwh = Math.min(c.powerKw * R.EFFICIENCY * ctx.duration / 60, v.batteryKwh * 0.8); est = { kwh, cost: kwh * c.pricePerKwh }; }
    const end = ctx.start ? ctx.start + ctx.duration * MIN : null;
    return html`<h3>Booking summary</h3>
      <dl class="kv"><dt>Station</dt><dd>${st.name}</dd><dt>Charger</dt><dd>${c.label} - ${c.connector} ${c.currentType} ${c.powerKw} kW</dd>
        <dt>Time</dt><dd>${ctx.start ? fmtRange(ctx.start, end) : html`<span class="muted">Choose a start time</span>`}</dd>
        <dt>Vehicle</dt><dd>${v ? v.model + ' (' + v.plate + ')' : html`<span class="muted">-</span>`}</dd>
        <dt>Booking fee</dt><dd>${ctx.rid ? 'Already paid' : fmtMoney(R.FEE)}</dd>
        <dt>Energy price</dt><dd>${fmtMoney(c.pricePerKwh)} / kWh</dd>
        <dt>Est. charging</dt><dd>${est ? html`up to ${fmtKwh(est.kwh)} = ~${fmtMoney(est.cost)}` : '-'}</dd>
        <dt>Pay with</dt><dd>${u && u.paymentMethod ? u.paymentMethod.brand + ' ending ' + u.paymentMethod.last4 : html`<a href="#/profile">Add a payment method</a>`}</dd></dl>
      <p class="small muted">The booking fee (${fmtMoney(R.FEE)}) is refunded if you cancel at least ${R.FREE_CANCEL_MIN} minutes before the start. Charging is billed by the energy actually delivered when the session ends.</p>`;
  }
  function reservePage(chargerId, rid) {
    const c = svc.charger(chargerId);
    if (!c || c.archived) return notFound('Charger not found.');
    const st = svc.station(c.stationId); if (!st || st.status !== 'Active') return notFound('This station is not available.');
    const ctx = reserveCtx(chargerId, rid);
    const vehicles = svc.myVehicles(), compat = vehicles.filter((v) => v.connector === c.connector), u = svc.currentUser();
    const title = rid ? 'Change reservation' : 'Reserve a charger';
    return html`
      <div class="crumbs"><a href="#/">Search</a> / <a href="#/station/${st.id}">${st.name}</a> / ${title}</div>
      <div class="page-head"><h1>${title}</h1></div>
      ${!u.paymentMethod && !rid ? html`<div class="notice warn mb">You need a saved payment method to book. <a href="#/profile">Add one in your profile</a>.</div>` : ''}
      ${!compat.length ? html`<div class="notice bad mb">None of your vehicles use a <b>${c.connector}</b> connector. <a href="#/profile">Add a compatible vehicle</a> or choose another charger at ${st.name}.</div>` : ''}
      <div class="split">
        <form class="card" data-form="reserve" data-live="reserve" novalidate>
          <div class="form-grid">
            ${ui.field({ label: 'Vehicle', name: 'vehicleId', value: ctx.vehicleId, options: compat.length ? compat.map((v) => [v.id, v.model + ' - ' + v.plate]) : [['', 'No compatible vehicle']] })}
            ${ui.field({ label: 'Date', name: 'date', type: 'date', value: ctx.date, attrs: `min="${dateKey(svc.now())}" max="${dateKey(svc.now() + R.MAX_DAYS_AHEAD * DAY)}" required` })}
            <div class="field full"><label id="durlbl">Duration</label><div class="radios" role="radiogroup" aria-labelledby="durlbl">${R.DURATIONS.map((d) => html`<label><input type="radio" name="duration" value="${d}" ${ctx.duration === d ? raw('checked') : ''}><span>${d} min</span></label>`)}</div></div>
          </div>
          <div class="field"><label id="slotlbl">Start time</label><div id="slotsArea" aria-labelledby="slotlbl">${slotsHtml(ctx)}</div><div class="hint">Greyed-out times are already booked, in the past, or clash with another booking of yours.</div></div>
          <div class="row"><button class="btn volt" type="submit" ${compat.length ? '' : raw('disabled')}>${rid ? 'Save changes' : 'Confirm and pay ' + fmtMoney(R.FEE)}</button><a class="btn light" href="#/${rid ? 'reservations' : 'station/' + st.id}">Cancel</a></div>
        </form>
        <aside class="card" id="summaryArea" aria-live="polite">${summaryHtml(ctx)}</aside>
      </div>`;
  }
  P.reserve = (id) => reservePage(id, null);
  P.modify = (rid) => {
    const d = svc.myReservations().find((x) => x.reservation.id === rid);
    if (!d || d.reservation.status !== 'Confirmed') return notFound('This reservation cannot be changed.');
    return reservePage(d.reservation.chargerId, rid);
  };
  CS.live.reserve = (form) => {
    const o = ui.readForm(form), ctx = state.reserve;
    ctx.vehicleId = o.vehicleId; ctx.date = o.date || ctx.date; ctx.duration = Number(o.duration) || 60;
    ctx.start = null; // changing anything resets the chosen slot so a stale time can never be submitted
    $('#slotsArea').innerHTML = slotsHtml(ctx).toString(); $('#summaryArea').innerHTML = summaryHtml(ctx).toString();
  };
  A.pickSlot = (el) => {
    const ctx = state.reserve; ctx.start = Number(el.dataset.start);
    $('#slotsArea').innerHTML = slotsHtml(ctx).toString(); $('#summaryArea').innerHTML = summaryHtml(ctx).toString();
  };
  A.reserve = async (form) => {
    const ctx = state.reserve;
    if (!ctx.start) throw new U.AppError('Pick a start time from the list above.', 'start');
    const payload = { chargerId: ctx.chargerId, vehicleId: ctx.vehicleId, start: ctx.start, durationMin: ctx.duration };
    if (ctx.rid) { svc.modifyReservation(ctx.rid, payload); ui.toast('Reservation updated.', 'ok'); const rid = ctx.rid; state.reserve = null; CS.go('/confirmation/' + rid); }
    else { const r = svc.createReservation(payload); state.reserve = null; ui.toast('Reservation confirmed - ' + r.code, 'ok'); CS.go('/confirmation/' + r.id); }
    void form;
  };

  /* =====================================================  CONFIRMATION / RECEIPT  ===================================================== */
  P.confirmation = (rid) => {
    const d = svc.myReservations().find((x) => x.reservation.id === rid);
    if (!d) return notFound('Reservation not found.');
    const r = d.reservation, u = svc.currentUser();
    return html`
      <div class="crumbs no-print"><a href="#/reservations">My reservations</a> / Confirmation</div>
      <div class="card" style="max-width:720px;margin:0 auto">
        <div class="row between"><h1 style="margin:0">Booking confirmation</h1>${ui.chip(r.status)}</div>
        <p class="muted">${r.status === 'Confirmed' ? 'Your charger is reserved. Show this code if you need support.' : 'This reservation is ' + (r.status === 'CheckedIn' ? 'in progress' : r.status.toLowerCase()) + '.'}</p>
        <div class="center mb"><span class="code" aria-label="Booking code ${r.code}">${r.code}</span></div>
        <dl class="kv">
          <dt>Driver</dt><dd>${u.name}</dd>
          <dt>Station</dt><dd>${d.station.name}<div class="small muted" style="font-weight:400">${d.station.address}, ${d.station.city}</div></dd>
          <dt>Charger</dt><dd>${d.charger.label} - ${d.charger.connector} ${d.charger.currentType}, ${d.charger.powerKw} kW</dd>
          <dt>Date and time</dt><dd>${fmtRange(r.start, r.end)} (${fmtDuration(r.end - r.start)})</dd>
          <dt>Vehicle</dt><dd>${d.vehicle.model} (${d.vehicle.plate})</dd>
          <dt>Energy price</dt><dd>${fmtMoney(d.charger.pricePerKwh)} / kWh</dd>
          <dt>Booking fee</dt><dd>${fmtMoney(r.fee)} paid with ${u.paymentMethod ? u.paymentMethod.brand + ' ending ' + u.paymentMethod.last4 : 'saved card'} on ${fmtDateTime(r.createdAt)}${r.feeRefunded ? ' (refunded)' : ''}</dd>
        </dl>
        <div class="notice mt">Check in from the <b>My reservations</b> page between ${R.EARLY_CHECKIN_MIN} minutes before and ${R.GRACE_MIN} minutes after your start time. If you do not check in by then, the charger is released to other drivers and the booking fee is not refunded.</div>
        <div class="row mt no-print"><button class="btn" data-action="print">Print / save as PDF</button><a class="btn light" href="#/reservations">My reservations</a></div>
      </div>`;
  };
  A.print = () => window.print();
  P.receipt = (sid) => {
    const u = svc.requireUser();
    const s = CS.db.get().sessions.find((x) => x.id === sid && x.userId === u.id);
    if (!s) return notFound('Receipt not found.');
    const d = svc.detail(CS.db.get().reservations.find((r) => r.id === s.reservationId));
    const pays = CS.db.get().payments.filter((p) => p.reservationId === s.reservationId);
    const fee = pays.filter((p) => p.type === 'booking_fee').reduce((a, p) => a + p.amount, 0), charged = pays.filter((p) => p.type === 'charging').reduce((a, p) => a + p.amount, 0), ref = pays.filter((p) => p.type === 'refund').reduce((a, p) => a + p.amount, 0);
    const prog = svc.sessionProgress(s);
    return html`
      <div class="crumbs no-print"><a href="#/reservations">My reservations</a> / Payment receipt</div>
      <div class="card" style="max-width:720px;margin:0 auto">
        <div class="row between"><h1 style="margin:0">Payment receipt</h1>${s.status === 'Completed' ? ui.chip('Paid') : ui.chip('Active')}</div>
        <p class="muted">Booking ${d.reservation.code} - ${d.station.name}, ${d.charger.label}</p>
        <dl class="kv"><dt>Session</dt><dd>${fmtDateTime(s.startedAt)} to ${s.endedAt ? fmtTime(s.endedAt) : 'in progress'} (${fmtDuration(prog.elapsedMs)})</dd><dt>Vehicle</dt><dd>${d.vehicle.model} (${d.vehicle.plate})</dd><dt>Ended</dt><dd>${s.endReason || 'In progress'}</dd></dl>
        <div class="table-wrap mt"><table><thead><tr><th>Item</th><th class="num">Amount</th></tr></thead><tbody>
          <tr><td>Booking fee</td><td class="num">${fmtMoney(fee)}</td></tr>
          <tr><td>Charging: ${fmtKwh(prog.kwh)} x ${fmtMoney(s.pricePerKwh)}/kWh</td><td class="num">${fmtMoney(prog.cost)}</td></tr>
          ${ref ? html`<tr><td>Refund</td><td class="num">- ${fmtMoney(ref)}</td></tr>` : ''}
        </tbody><tfoot><tr><td>Total paid</td><td class="num">${fmtMoney(fee + (s.status === 'Completed' ? charged : prog.cost) - ref)}</td></tr></tfoot></table></div>
        <p class="small muted mt">Paid with ${u.paymentMethod ? u.paymentMethod.brand + ' ending ' + u.paymentMethod.last4 : 'saved card'}.</p>
        <div class="row mt no-print"><button class="btn" data-action="print">Print / save as PDF</button><a class="btn light" href="#/reservations">Back</a></div>
      </div>`;
  };

  /* =====================================================  MY RESERVATIONS  ===================================================== */
  function until(ts) { const d = ts - svc.now(); if (d <= 0) return 'now'; return 'in ' + fmtDuration(d); }
  function resCard(d) {
    const r = d.reservation, now = svc.now();
    const canIn = r.status === 'Confirmed' && now >= r.start - R.EARLY_CHECKIN_MIN * MIN && now < r.start + R.GRACE_MIN * MIN;
    const canChange = r.status === 'Confirmed' && now <= r.start - R.FREE_CANCEL_MIN * MIN;
    const sess = d.session && d.session.status === 'Active' ? d.session : null;
    return html`<article class="card">
      <div class="row between"><div><h3>${d.station.name} - ${d.charger.label} ${ui.chip(r.status)}</h3><div class="muted small">${fmtRange(r.start, r.end)} - ${d.vehicle ? d.vehicle.model : ''} - code ${r.code}</div></div>
        <div class="small muted">${r.status === 'Confirmed' ? 'Starts ' + until(r.start) : ''}</div></div>
      ${r.status === 'Confirmed' && !canIn ? html`<p class="small muted mt">Check-in opens at ${fmtTime(r.start - R.EARLY_CHECKIN_MIN * MIN)}${canChange ? '' : '. Changes are closed (less than ' + R.FREE_CANCEL_MIN + ' minutes to start)'}.</p>` : ''}
      ${canIn ? html`<div class="notice warn mt">Check-in is open until <b>${fmtTime(r.start + R.GRACE_MIN * MIN)}</b>. After that your charger is released.</div>` : ''}
      <div class="row mt">
        ${canIn ? html`<button class="btn volt" data-action="checkInOpen" data-id="${r.id}">Check in and start charging</button>` : ''}
        ${sess ? html`<a class="btn volt" href="#/session/${sess.id}">Open live session</a>` : ''}
        ${canChange ? html`<a class="btn ghost sm" href="#/modify/${r.id}">Change</a>` : ''}
        ${r.status === 'Confirmed' ? html`<button class="btn danger ghost sm" data-action="cancelRes" data-id="${r.id}">Cancel</button>` : ''}
        ${d.session && d.session.status === 'Completed' ? html`<a class="btn ghost sm" href="#/receipt/${d.session.id}">Receipt</a>` : ''}
        <a class="btn light sm" href="#/confirmation/${r.id}">Details</a>
        ${r.status === 'Confirmed' && !canIn && CS.config.demoTools ? html`<button class="btn light sm" data-action="jumpTo" data-id="${r.id}" title="Moves the demo clock forward so you can try check-in">Demo: jump to start</button>` : ''}
      </div></article>`;
  }
  P.reservations = () => {
    const all = svc.myReservations();
    const tab = state.resTab || 'upcoming';
    const upcoming = all.filter((d) => ['Confirmed', 'CheckedIn'].includes(d.reservation.status)).sort((a, b) => a.reservation.start - b.reservation.start);
    const history = all.filter((d) => !['Confirmed', 'CheckedIn'].includes(d.reservation.status));
    const paid = svc.myPayments();
    const spent = paid.reduce((a, p) => (p.type === 'refund' ? a - p.amount : a + p.amount), 0);
    return html`
      <div class="page-head"><div><h1>My reservations</h1><div class="muted">Upcoming bookings, live sessions and your charging history.</div></div><a class="btn" href="#/">Find a charger</a></div>
      <div class="grid g3 mb"><div class="card kpi"><div class="label">Upcoming</div><div class="value">${upcoming.length}</div></div><div class="card kpi"><div class="label">Completed sessions</div><div class="value">${history.filter((d) => d.reservation.status === 'Completed').length}</div></div><div class="card kpi"><div class="label">Total spent</div><div class="value">${fmtMoney(spent)}</div></div></div>
      <div class="seg mb" role="group" aria-label="Reservation list"><button data-action="resTab" data-tab="upcoming" aria-pressed="${tab === 'upcoming'}">Upcoming and active (${upcoming.length})</button><button data-action="resTab" data-tab="history" aria-pressed="${tab === 'history'}">History (${history.length})</button></div>
      ${tab === 'upcoming'
        ? (upcoming.length ? html`<div class="list-cards">${upcoming.map(resCard)}</div>` : html`<div class="card empty"><b>No upcoming reservations</b>Find a station and reserve a time slot.<div class="mt"><a class="btn" href="#/">Find a charger</a></div></div>`)
        : (history.length ? html`<div class="card"><div class="table-wrap"><table><thead><tr><th>Date</th><th>Station / charger</th><th>Status</th><th class="num">Energy</th><th class="num">Charging cost</th><th></th></tr></thead><tbody>
            ${history.map((d) => html`<tr><td>${fmtDate(d.reservation.start)}<div class="small muted">${fmtTime(d.reservation.start)}-${fmtTime(d.reservation.end)}</div></td><td>${d.station.name}<div class="small muted">${d.charger.label} - ${d.reservation.code}</div></td><td>${ui.chip(d.reservation.status)}${d.reservation.cancelReason ? html`<div class="small muted">${d.reservation.cancelReason}</div>` : ''}</td>
              <td class="num">${d.session ? fmtKwh(d.session.kwh) : '-'}</td><td class="num">${d.session ? fmtMoney(d.session.cost) : '-'}</td><td>${d.session ? html`<a class="btn light sm" href="#/receipt/${d.session.id}">Receipt</a>` : html`<a class="btn light sm" href="#/confirmation/${d.reservation.id}">Details</a>`}</td></tr>`)}
            </tbody></table></div></div>` : html`<div class="card empty"><b>No history yet</b>Completed and cancelled reservations appear here.</div>`)}`;
  };
  A.resTab = (el) => { state.resTab = el.dataset.tab; CS.render(); };
  A.cancelRes = async (el) => {
    const d = svc.myReservations().find((x) => x.reservation.id === el.dataset.id); if (!d) return;
    const early = svc.now() <= d.reservation.start - R.FREE_CANCEL_MIN * MIN;
    const yes = await ui.confirm({ title: 'Cancel this reservation?', message: early ? 'Your ' + fmtMoney(d.reservation.fee) + ' booking fee will be refunded.' : 'It is less than ' + R.FREE_CANCEL_MIN + ' minutes before your start time, so the booking fee will NOT be refunded.', confirmText: 'Cancel reservation', danger: true });
    if (!yes) return;
    const out = svc.cancelReservation(el.dataset.id); ui.toast(out.refunded ? 'Reservation cancelled. Fee refunded.' : 'Reservation cancelled.', 'ok'); CS.render();
  };
  A.jumpTo = (el) => {
    const d = svc.myReservations().find((x) => x.reservation.id === el.dataset.id); if (!d) return;
    const mins = Math.ceil((d.reservation.start - 5 * MIN - svc.now()) / MIN);
    if (mins > 0) svc.advanceClock(mins);
    ui.toast('Demo clock moved forward. Check-in is now open.', 'ok'); CS.render();
  };
  A.checkInOpen = (el) => {
    ui.openModal(html`<h2 id="modalTitle">Start charging</h2><form data-form="checkIn" novalidate><input type="hidden" name="id" value="${el.dataset.id}">
      ${ui.field({ label: 'Current battery level (%)', name: 'startPct', type: 'number', value: 20, attrs: 'min="0" max="95" step="1" required', hint: 'Used to estimate how much energy your battery can still take.' })}
      <div class="actions"><button type="button" class="btn light" data-action="closeModal">Not now</button><button class="btn volt" type="submit">Start charging</button></div></form>`);
  };
  A.checkIn = (form) => { const o = ui.readForm(form); const s = svc.checkIn(o.id, o.startPct); ui.closeModal(); ui.toast('Charging started.', 'ok'); CS.go('/session/' + s.id); };

  /* =====================================================  LIVE SESSION  ===================================================== */
  P.session = (sid) => {
    const u = svc.requireUser();
    const s = CS.db.get().sessions.find((x) => x.id === sid && x.userId === u.id);
    if (!s) return notFound('Session not found.');
    const d = svc.detail(CS.db.get().reservations.find((r) => r.id === s.reservationId));
    const p = svc.sessionProgress(s), active = s.status === 'Active', C = 2 * Math.PI * 90;
    const r = d.reservation, left = active ? Math.max(0, Math.min(r.end, p.fullAt) - svc.now()) : 0;
    return html`
      <div class="crumbs"><a href="#/reservations">My reservations</a> / Charging session</div>
      <div class="page-head"><div><h1>${active ? 'Charging in progress' : 'Session finished'}</h1><div class="muted">${d.station.name} - ${d.charger.label} - ${d.vehicle.model}</div></div>${ui.chip(active ? 'Occupied' : 'Completed')}</div>
      <div class="split">
        <div class="card center">
          <div class="gauge" role="img" aria-label="Battery ${p.pct} percent"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="90" fill="none" stroke="#e3ebe8" stroke-width="16"/><circle cx="100" cy="100" r="90" fill="none" stroke="#0b7a6e" stroke-width="16" stroke-linecap="round" stroke-dasharray="${(p.pct / 100) * C} ${C}"/></svg><div class="in"><div class="pct">${p.pct}%</div><div class="muted small">battery</div></div></div>
          <div class="grid g3 mt"><div><div class="muted small">Energy</div><b style="font-size:1.4rem">${fmtKwh(p.kwh)}</b></div><div><div class="muted small">Cost so far</div><b style="font-size:1.4rem">${fmtMoney(p.cost)}</b></div><div><div class="muted small">Time</div><b style="font-size:1.4rem">${fmtDuration(p.elapsedMs)}</b></div></div>
          <div class="row mt" style="justify-content:center">${active ? html`<button class="btn danger" data-action="endSession" data-id="${s.id}">End session and pay</button>` : html`<a class="btn volt" href="#/receipt/${s.id}">View receipt</a>`}<a class="btn light" href="#/reservations">Back</a></div>
        </div>
        <div class="card"><h3>Session details</h3><dl class="kv">
          <dt>Started</dt><dd>${fmtDateTime(s.startedAt)}</dd><dt>Charger power</dt><dd>${s.powerKw} kW</dd><dt>Price</dt><dd>${fmtMoney(s.pricePerKwh)} / kWh</dd><dt>Start battery</dt><dd>${s.startPct}%</dd>
          ${active ? html`<dt>Ends automatically</dt><dd>${fmtTime(Math.min(r.end, p.fullAt))} (${p.fullAt <= r.end ? 'battery full' : 'end of your booking'})</dd><dt>Time left</dt><dd>${fmtDuration(left)}</dd>` : html`<dt>Ended</dt><dd>${fmtTime(s.endedAt)} - ${s.endReason}</dd>`}</dl>
          <p class="small muted mt">Billing is calculated from the energy delivered. The session ends automatically when your booking time is over or the battery is full.</p></div>
      </div>`;
  };
  A.endSession = async (el) => {
    const yes = await ui.confirm({ title: 'End this charging session?', message: 'You will be charged for the energy delivered so far.', confirmText: 'End session' });
    if (!yes) return; svc.endSession(el.dataset.id); ui.toast('Session ended and payment processed.', 'ok'); CS.go('/receipt/' + el.dataset.id);
  };

  /* =====================================================  PROFILE  ===================================================== */
  const vehicleForm = (v) => html`<h2 id="modalTitle">${v ? 'Edit vehicle' : 'Add a vehicle'}</h2><form data-form="vehicle" novalidate><input type="hidden" name="id" value="${v ? v.id : ''}"><div class="form-grid">
    ${ui.field({ label: 'Make and model', name: 'model', value: v && v.model, attrs: 'required maxlength="40" placeholder="e.g. Tesla Model 3"' })}
    ${ui.field({ label: 'Plate number', name: 'plate', value: v && v.plate, attrs: 'required maxlength="12" placeholder="e.g. ABC 1234"' })}
    ${ui.field({ label: 'Connector type', name: 'connector', value: v ? v.connector : 'Connector 1', options: R.CONNECTORS })}
    ${ui.field({ label: 'Battery capacity (kWh)', name: 'batteryKwh', type: 'number', value: v && v.batteryKwh, attrs: 'required min="5" max="200" step="0.1"' })}</div>
    <div class="actions"><button type="button" class="btn light" data-action="closeModal">Cancel</button><button class="btn" type="submit">Save vehicle</button></div></form>`;
  P.profile = () => {
    const u = svc.requireUser(), vs = svc.myVehicles(), pm = u.paymentMethod, pays = svc.myPayments().slice(0, 12);
    return html`
      <div class="page-head"><div><h1>My profile</h1><div class="muted">Account, vehicles and payment method</div></div></div>
      <div class="grid g2">
        <div class="stack">
          <form class="card" data-form="profile" novalidate><h2>Account</h2>
            ${ui.field({ label: 'Full name', name: 'name', value: u.name, attrs: 'required' })}
            ${ui.field({ label: 'Email (used to sign in)', name: 'email', value: u.email, attrs: 'disabled' })}
            ${ui.field({ label: 'Mobile number', name: 'phone', value: u.phone, attrs: 'required inputmode="tel"' })}
            <button class="btn" type="submit">Save changes</button></form>
          <form class="card" data-form="password" novalidate><h2>Change password</h2>
            ${ui.field({ label: 'Current password', name: 'oldPassword', type: 'password', attrs: 'autocomplete="current-password" required' })}
            ${ui.field({ label: 'New password', name: 'newPassword', type: 'password', attrs: 'autocomplete="new-password" required', hint: 'At least 8 characters with letters and numbers.' })}
            <button class="btn" type="submit">Update password</button></form>
        </div>
        <div class="stack">
          <div class="card"><div class="card-head"><h2>Vehicles</h2><button class="btn sm" data-action="vehicleOpen">Add vehicle</button></div>
            ${vs.length ? html`<div class="table-wrap"><table><thead><tr><th>Vehicle</th><th>Plate</th><th>Connector</th><th class="num">Battery</th><th></th></tr></thead><tbody>${vs.map((v) => html`<tr><td>${v.model}</td><td>${v.plate}</td><td>${ui.badgeConn(v.connector)}</td><td class="num">${v.batteryKwh} kWh</td><td class="right"><button class="btn light sm" data-action="vehicleOpen" data-id="${v.id}">Edit</button> <button class="btn danger ghost sm" data-action="vehicleRemove" data-id="${v.id}">Remove</button></td></tr>`)}</tbody></table></div>` : html`<div class="empty"><b>No vehicles yet</b>Add your vehicle so we only show chargers that fit.</div>`}</div>
          <form class="card" data-form="card" novalidate><h2>Payment method</h2>
            ${pm ? html`<div class="notice mb">Saved: <b>${pm.brand} ending ${pm.last4}</b> - ${pm.holder} - expires ${pm.expiry}. Enter new details below to replace it.</div>` : html`<div class="notice warn mb">No payment method saved. You need one to reserve chargers.</div>`}
            ${ui.field({ label: 'Card number', name: 'number', attrs: 'inputmode="numeric" autocomplete="off" placeholder="4111 1111 1111 1111" required', hint: 'Demo only - use a test number such as 4111 1111 1111 1111. Only the last four digits are stored.' })}
            <div class="form-grid">${ui.field({ label: 'Name on card', name: 'holder', attrs: 'autocomplete="off" required' })}${ui.field({ label: 'Expiry (MM/YY)', name: 'expiry', attrs: 'placeholder="12/30" maxlength="5" autocomplete="off" required' })}</div>
            <div class="row"><button class="btn" type="submit">Save payment method</button>${pm ? html`<button type="button" class="btn danger ghost" data-action="cardRemove">Remove saved card</button>` : ''}</div></form>
          <div class="card"><h2>Recent payments</h2>${pays.length ? html`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th class="num">Amount</th></tr></thead><tbody>${pays.map((p) => html`<tr><td>${fmtDateTime(p.at)}</td><td>${{ booking_fee: 'Booking fee', charging: 'Charging', refund: 'Refund' }[p.type]}</td><td class="num">${p.type === 'refund' ? '- ' : ''}${fmtMoney(p.amount)}</td></tr>`)}</tbody></table></div>` : html`<div class="empty">No payments yet.</div>`}</div>
        </div>
      </div>`;
  };
  A.profile = (form) => { const o = ui.readForm(form); svc.updateProfile({ name: o.name, phone: o.phone }); ui.toast('Profile updated.', 'ok'); CS.render(); };
  A.password = async (form) => { const o = ui.readForm(form); await svc.changePassword(o.oldPassword, o.newPassword); form.reset(); ui.toast('Password changed.', 'ok'); };
  A.card = (form) => { svc.setPaymentMethod(ui.readForm(form)); ui.toast('Payment method saved.', 'ok'); CS.render(); };
  A.cardRemove = async () => { if (await ui.confirm({ title: 'Remove saved card?', message: 'You will not be able to book until you add a new one.', confirmText: 'Remove', danger: true })) { svc.removePaymentMethod(); CS.render(); } };
  A.vehicleOpen = (el) => { const v = el.dataset.id ? svc.myVehicles().find((x) => x.id === el.dataset.id) : null; ui.openModal(vehicleForm(v)); };
  A.vehicle = (form) => { const o = ui.readForm(form); if (o.id) svc.updateVehicle(o.id, o); else svc.addVehicle(o); ui.closeModal(); ui.toast('Vehicle saved.', 'ok'); CS.render(); };
  A.vehicleRemove = async (el) => { if (await ui.confirm({ title: 'Remove this vehicle?', message: 'Your reservation history stays available.', confirmText: 'Remove', danger: true })) { svc.removeVehicle(el.dataset.id); CS.render(); } };

  /* =====================================================  AUTH  ===================================================== */
  P.login = () => html`<div class="auth"><form class="card" data-form="login" novalidate><h1>Sign in</h1><p class="muted">Welcome back to ChargeSpot.</p>
      ${ui.field({ label: 'Email or mobile number', name: 'identifier', attrs: 'autocomplete="username" required' })}
      ${ui.field({ label: 'Password', name: 'password', type: 'password', attrs: 'autocomplete="current-password" required' })}
      <button class="btn block" type="submit">Sign in</button>
      <p class="mt small">New to ChargeSpot? <a href="#/register">Create a driver account</a></p></form>
      <div class="demo mt"><b>Demo accounts</b><div class="row mt"><button class="btn light sm" data-action="fillDemo" data-email="driver@demo.sa" data-pass="Driver@123">Driver</button><button class="btn light sm" data-action="fillDemo" data-email="admin@chargespot.sa" data-pass="Admin@123">System admin</button></div></div></div>`;
  A.fillDemo = (el) => { $('[name=identifier]').value = el.dataset.email; $('[name=password]').value = el.dataset.pass; $('[name=password]').focus(); };
  A.login = async (form) => { const o = ui.readForm(form); const u = await svc.login(o.identifier, o.password); const to = state.returnTo; state.returnTo = null; ui.toast('Welcome, ' + u.name.split(' ')[0] + '.', 'ok'); CS.go(to || (u.role === 'admin' ? '/admin' : '/')); };
  P.register = () => html`<div class="auth"><form class="card" data-form="register" novalidate><h1>Create your account</h1><p class="muted">Drivers can search, reserve and pay for charging.</p>
      ${ui.field({ label: 'Full name', name: 'name', attrs: 'autocomplete="name" required' })}
      ${ui.field({ label: 'Email', name: 'email', type: 'email', attrs: 'autocomplete="email" required' })}
      ${ui.field({ label: 'Mobile number', name: 'phone', attrs: 'autocomplete="tel" inputmode="tel" placeholder="05XXXXXXXX" required' })}
      ${ui.field({ label: 'Password', name: 'password', type: 'password', attrs: 'autocomplete="new-password" required', hint: 'At least 8 characters with letters and numbers.' })}
      <button class="btn block" type="submit">Create account</button><p class="mt small">Already registered? <a href="#/login">Sign in</a></p></form></div>`;
  A.register = async (form) => { const o = ui.readForm(form); await svc.register(o); ui.toast('Account created. Add a vehicle and a payment method to start booking.', 'ok'); const to = state.returnTo; state.returnTo = null; CS.go(to || '/profile'); };
  A.closeModal = () => ui.closeModal();
  void cp; void fmtDateTime;
})(window);
