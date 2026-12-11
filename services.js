/* ChargeSpot - business logic. No DOM access: the same file is exercised by the Node test-suite. */
(function (root) {
  const CS = root.CS;
  const U = CS.util;
  const { uid, fail, MIN, HOUR, DAY, round2, startOfDay, dateKey, parseDateKey, haversineKm } = U;
  const db = CS.db;

  /* ---------- rules (Phase 1 backlog) ---------- */
  const RULES = {
    GRACE_MIN: 15,            // charger held this long after the start time, then released (PB-14)
    EARLY_CHECKIN_MIN: 10,    // driver may check in this early
    FREE_CANCEL_MIN: 30,      // full refund if cancelled/modified at least this long before start
    MAX_DAYS_AHEAD: 7,
    DURATIONS: [30, 60, 90, 120],
    SLOT_MIN: 30,
    EFFICIENCY: 0.92,         // share of rated power actually delivered to the battery
    CONNECTORS: ['Connector 1', 'Connector 2', 'Connector 3'],
    CONNECTOR_CURRENT: { 'Connector 1': 'DC', 'Connector 2': 'DC', 'Connector 3': 'AC' },  // each connector works with one current type
    CURRENTS: ['AC', 'DC'],
    FEE: db.RES_FEE,
    MAX_FAILED_LOGINS: 5,
    LOCK_MIN: 5,
  };
  const STATUS = { AVAILABLE: 'Available', OCCUPIED: 'Occupied', RESERVED: 'Reserved', OOS: 'Out of Service' };

  const S = () => db.get();
  const now = () => db.nowMs();
  const listeners = [];
  const subscribe = (fn) => listeners.push(fn);
  const changed = () => { db.save(); listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); };

  /* ---------- session / RBAC ---------- */
  const SESSION_KEY = 'chargespot.session';
  let currentId = null;
  function restoreSession() {
    try { currentId = root.sessionStorage.getItem(SESSION_KEY); } catch (e) { currentId = null; }
    if (currentId && !S().users.some((u) => u.id === currentId)) currentId = null;
  }
  function setSession(id) {
    currentId = id;
    try { id ? root.sessionStorage.setItem(SESSION_KEY, id) : root.sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }
  function currentUser() {
    const u = S().users.find((x) => x.id === currentId);
    return u && u.status === 'Active' ? u : null;
  }
  function requireUser() { const u = currentUser(); if (!u) fail('Please sign in to continue.', 'auth'); return u; }
  function requireDriver() { const u = requireUser(); if (u.role !== 'driver') fail('This action is only available to drivers.', 'auth'); return u; }
  function requireAdmin() { const u = requireUser(); if (u.role !== 'admin') fail('This action is only available to system administrators.', 'auth'); return u; }

  function audit(action, entity, entityId, detail, actor) {
    const u = actor === undefined ? currentUser() : null;
    S().audit.push({ id: uid('au'), at: now(), actor: actor || (u ? u.email : 'system'), action, entity, entityId, detail });
    if (S().audit.length > 3000) S().audit.splice(0, S().audit.length - 3000);
  }

  /* ---------- accounts ---------- */
  async function register({ name, email, phone, password }) {
    name = String(name || '').trim(); email = String(email || '').trim().toLowerCase(); phone = U.normPhone(phone);
    if (name.length < 2 || name.length > 60) fail('Please enter your full name (2-60 characters).', 'name');
    if (!U.isEmail(email)) fail('Please enter a valid email address.', 'email');
    if (!U.isPhone(phone)) fail('Please enter a valid Saudi mobile number, e.g. 0501234567.', 'phone');
    if (!U.isStrongPassword(password)) fail('Password must be at least 8 characters and contain letters and numbers.', 'password');
    const users = S().users;
    if (users.some((u) => u.email === email)) fail('An account with this email already exists.', 'email');
    if (users.some((u) => U.normPhone(u.phone) === phone)) fail('An account with this phone number already exists.', 'phone');
    const salt = U.newSalt();
    const user = { id: uid('u'), name, email, phone, role: 'driver', salt, hash: await U.hashPassword(password, salt), status: 'Active', createdAt: now(), paymentMethod: null };
    users.push(user);
    audit('register', 'user', user.id, 'Driver registered: ' + email, email);
    setSession(user.id);
    changed();
    return user;
  }

  async function login(identifier, password) {
    const id = String(identifier || '').trim().toLowerCase();
    const phone = U.normPhone(identifier);
    const user = S().users.find((u) => u.email === id || (phone && U.normPhone(u.phone) === phone));
    const generic = 'Incorrect email/phone or password.';
    if (!user) fail(generic, 'identifier');
    const t = Date.now();
    if (user.lockUntil && user.lockUntil > t) fail('Too many failed attempts. Try again in ' + Math.ceil((user.lockUntil - t) / MIN) + ' minute(s).', 'identifier');
    const ok = (await U.hashPassword(String(password || ''), user.salt)) === user.hash;
    if (!ok) {
      user.failed = (user.failed || 0) + 1;
      if (user.failed >= RULES.MAX_FAILED_LOGINS) { user.lockUntil = t + RULES.LOCK_MIN * MIN; user.failed = 0; }
      db.save();
      fail(generic, 'identifier');
    }
    if (user.status !== 'Active') fail('This account is suspended. Please contact the platform administrator.', 'identifier');
    user.failed = 0; user.lockUntil = 0; user.lastLogin = now();
    setSession(user.id);
    audit('login', 'user', user.id, 'Signed in', user.email);
    changed();
    return user;
  }
  function logout() { const u = currentUser(); if (u) audit('logout', 'user', u.id, 'Signed out', u.email); setSession(null); db.save(); }

  function updateProfile({ name, phone }) {
    const u = requireUser();
    name = String(name || '').trim(); phone = U.normPhone(phone);
    if (name.length < 2 || name.length > 60) fail('Please enter your full name (2-60 characters).', 'name');
    if (!U.isPhone(phone)) fail('Please enter a valid Saudi mobile number, e.g. 0501234567.', 'phone');
    if (S().users.some((x) => x.id !== u.id && U.normPhone(x.phone) === phone)) fail('This phone number belongs to another account.', 'phone');
    u.name = name; u.phone = phone; changed();
  }
  async function changePassword(oldPw, newPw) {
    const u = requireUser();
    if ((await U.hashPassword(String(oldPw || ''), u.salt)) !== u.hash) fail('Your current password is incorrect.', 'oldPassword');
    if (!U.isStrongPassword(newPw)) fail('New password must be at least 8 characters and contain letters and numbers.', 'newPassword');
    u.salt = U.newSalt(); u.hash = await U.hashPassword(newPw, u.salt);
    audit('password', 'user', u.id, 'Password changed'); changed();
  }

  /* ---------- driver: payment method & vehicles ---------- */
  function setPaymentMethod({ number, holder, expiry }) {
    const u = requireDriver();
    const digits = String(number || '').replace(/\D/g, '');
    if (!U.luhn(digits)) fail('The card number is not valid.', 'number');
    holder = String(holder || '').trim();
    if (holder.length < 2) fail('Enter the name on the card.', 'holder');
    const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(expiry || '').trim());
    if (!m || +m[1] < 1 || +m[1] > 12) fail('Enter the expiry date as MM/YY.', 'expiry');
    const n = new Date(now());
    const endOfMonth = new Date(2000 + +m[2], +m[1], 0, 23, 59, 59).getTime();
    if (endOfMonth < n.getTime()) fail('This card has expired.', 'expiry');
    const brand = digits[0] === '4' ? 'Visa' : /^(5[1-5]|2[2-7])/.test(digits) ? 'Mastercard' : digits[0] === '6' ? 'Mada/Discover' : 'Card';
    // Only the last four digits are kept - never the full number or CVV.
    u.paymentMethod = { brand, last4: digits.slice(-4), holder, expiry: m[1] + '/' + m[2] };
    audit('payment-method', 'user', u.id, 'Saved ' + brand + ' ending ' + u.paymentMethod.last4); changed();
  }
  function removePaymentMethod() {
    const u = requireDriver();
    if (S().reservations.some((r) => r.userId === u.id && ['Confirmed', 'CheckedIn'].includes(r.status))) fail('You have an upcoming reservation. Cancel it before removing your payment method.');
    u.paymentMethod = null; changed();
  }

  const normPlate = (p) => String(p || '').toUpperCase().replace(/\s+/g, ' ').trim();
  function checkVehicle(v, ignoreId) {
    const model = String(v.model || '').trim();
    const plate = normPlate(v.plate);
    const battery = Number(v.batteryKwh);
    if (model.length < 2 || model.length > 40) fail('Enter the vehicle make and model.', 'model');
    if (!/^[A-Z0-9 \-]{3,12}$/.test(plate)) fail('Enter a valid plate number (3-12 letters/digits).', 'plate');
    if (!RULES.CONNECTORS.includes(v.connector)) fail('Choose a connector type.', 'connector');
    if (!(battery >= 5 && battery <= 200)) fail('Battery capacity must be between 5 and 200 kWh.', 'batteryKwh');
    if (S().vehicles.some((x) => x.id !== ignoreId && normPlate(x.plate).replace(/ /g, '') === plate.replace(/ /g, ''))) fail('A vehicle with this plate number is already registered.', 'plate');
    return { model, plate, connector: v.connector, batteryKwh: battery };
  }
  function addVehicle(v) {
    const u = requireDriver();
    const clean = checkVehicle(v);
    const rec = Object.assign({ id: uid('v'), userId: u.id, createdAt: now() }, clean);
    S().vehicles.push(rec); changed(); return rec;
  }
  function updateVehicle(id, v) {
    const u = requireDriver();
    const rec = S().vehicles.find((x) => x.id === id && x.userId === u.id);
    if (!rec) fail('Vehicle not found.');
    const clean = checkVehicle(v, id);
    if (clean.connector !== rec.connector && S().reservations.some((r) => r.vehicleId === id && ['Confirmed', 'CheckedIn'].includes(r.status))) fail('This vehicle has an upcoming reservation, so its connector type cannot be changed.');
    Object.assign(rec, clean); changed();
  }
  function removeVehicle(id) {
    const u = requireDriver();
    const rec = S().vehicles.find((x) => x.id === id && x.userId === u.id);
    if (!rec) fail('Vehicle not found.');
    if (S().reservations.some((r) => r.vehicleId === id && ['Confirmed', 'CheckedIn'].includes(r.status))) fail('This vehicle has an upcoming reservation and cannot be removed.');
    rec.removed = true; // soft delete keeps history readable
    changed();
  }
  const myVehicles = () => S().vehicles.filter((v) => v.userId === requireDriver().id && !v.removed);

  /* ---------- lookups ---------- */
  const station = (id) => S().stations.find((s) => s.id === id);
  const charger = (id) => S().chargers.find((c) => c.id === id);
  const stationChargers = (sid, includeArchived) => S().chargers.filter((c) => c.stationId === sid && (includeArchived || !c.archived));
  const visibleStation = (s) => s && s.status === 'Active';

  /* ---------- live charger status ---------- */
  function activeSession(chargerId) { return S().sessions.find((s) => s.chargerId === chargerId && s.status === 'Active') || null; }
  function chargerStatus(c, at) {
    at = at == null ? now() : at;
    if (c.outOfService) return { status: STATUS.OOS };
    const sess = activeSession(c.id);
    if (sess) return { status: STATUS.OCCUPIED, session: sess };
    if (c.plugged) return { status: STATUS.OCCUPIED };
    const res = S().reservations.find((r) => r.chargerId === c.id && r.status === 'Confirmed' && at >= r.start - RULES.EARLY_CHECKIN_MIN * MIN && at < r.start + RULES.GRACE_MIN * MIN);
    if (res) return { status: STATUS.RESERVED, reservation: res };
    return { status: STATUS.AVAILABLE };
  }
  function nextReservation(chargerId) {
    const t = now();
    return S().reservations.filter((r) => r.chargerId === chargerId && r.status === 'Confirmed' && r.end > t).sort((a, b) => a.start - b.start)[0] || null;
  }

  /* ---------- search & filter (PB-11 / PB-12) ---------- */
  function conflicts(chargerId, start, end, excludeId) {
    return S().reservations.some((r) => r.id !== excludeId && r.chargerId === chargerId && ['Confirmed', 'CheckedIn'].includes(r.status) && r.start < end && start < r.end);
  }
  function driverBusy(userId, start, end, excludeId) {
    return S().reservations.find((r) => r.id !== excludeId && r.userId === userId && ['Confirmed', 'CheckedIn'].includes(r.status) && r.start < end && start < r.end) || null;
  }
  function chargerFree(c, start, end) { return !c.outOfService && !conflicts(c.id, start, end); }

  function search(f) {
    f = f || {};
    const q = String(f.q || '').trim().toLowerCase();
    const out = [];
    S().stations.filter(visibleStation).forEach((st) => {
      const distanceKm = f.loc ? haversineKm(f.loc, st) : null;
      if (f.maxKm && distanceKm != null && distanceKm > f.maxKm) return;
      if (q && !(st.name + ' ' + st.address + ' ' + st.city).toLowerCase().includes(q)) return;
      let chs = stationChargers(st.id).filter((c) => (!f.connector || c.connector === f.connector) && (!f.maxPrice || c.pricePerKwh <= f.maxPrice) && (!f.current || c.currentType === f.current));
      const withStatus = chs.map((c) => ({ charger: c, live: chargerStatus(c) }));
      let usable = withStatus;
      if (f.availability === 'now') usable = withStatus.filter((x) => x.live.status === STATUS.AVAILABLE);
      else if (f.availability === 'time' && f.atStart) usable = withStatus.filter((x) => chargerFree(x.charger, f.atStart, f.atStart + (f.durationMin || 60) * MIN));
      if (!chs.length || !usable.length) return;
      out.push({
        station: st, distanceKm, chargers: withStatus, matching: usable.length,
        availableNow: withStatus.filter((x) => x.live.status === STATUS.AVAILABLE).length,
        minPrice: Math.min(...chs.map((c) => c.pricePerKwh)), maxPower: Math.max(...chs.map((c) => c.powerKw)),
        connectors: Array.from(new Set(chs.map((c) => c.connector))),
      });
    });
    const sorters = { distance: (a, b) => (a.distanceKm || 0) - (b.distanceKm || 0), price: (a, b) => a.minPrice - b.minPrice, power: (a, b) => b.maxPower - a.maxPower, availability: (a, b) => b.availableNow - a.availableNow };
    out.sort(sorters[f.sort] || sorters.distance);
    return out;
  }

  /* ---------- reservations (PB-13 / PB-15 / PB-18) ---------- */
  function availableSlots(chargerId, dayKey, durationMin, ignoreResId) {
    const c = charger(chargerId);
    if (!c) fail('Charger not found.');
    durationMin = durationMin || 60;
    const t = now(), limit = t + RULES.MAX_DAYS_AHEAD * DAY, dayStart = parseDateKey(dayKey);
    const me = currentUser();
    const slots = [];
    for (let i = 0; i < 48; i++) {
      const s = new Date(dayStart); s.setMinutes(i * RULES.SLOT_MIN); // local-time arithmetic through Date to survive DST
      const st = s.getTime(), end = st + durationMin * MIN;
      let free = true, reason = '';
      if (st < t) { free = false; reason = 'Past'; }
      else if (st > limit) { free = false; reason = 'Too far ahead'; }
      else if (c.outOfService) { free = false; reason = 'Out of service'; }
      else if (conflicts(c.id, st, end, ignoreResId)) { free = false; reason = 'Booked'; }
      else if (me && me.role === 'driver' && driverBusy(me.id, st, end, ignoreResId)) { free = false; reason = 'You have another booking'; }
      slots.push({ start: st, end, free, reason });
    }
    return slots;
  }

  function checkBookingWindow(c, vehicle, start, durationMin, userId, ignoreId) {
    if (!RULES.DURATIONS.includes(+durationMin)) fail('Choose a duration of 30, 60, 90 or 120 minutes.', 'durationMin');
    if (!Number.isFinite(start)) fail('Choose a start time.', 'start');
    const t = now();
    if (start < t) fail('The start time is in the past.', 'start');
    if (start > t + RULES.MAX_DAYS_AHEAD * DAY) fail('You can book up to ' + RULES.MAX_DAYS_AHEAD + ' days ahead.', 'start');
    const d = new Date(start);
    if (d.getMinutes() % RULES.SLOT_MIN !== 0 || d.getSeconds() !== 0 || d.getMilliseconds() !== 0) fail('Start time must be on the hour or half hour.', 'start');
    if (c.archived || !visibleStation(station(c.stationId))) fail('This charger is not available for booking.');
    if (c.outOfService) fail('This charger is currently out of service.');
    if (vehicle.connector !== c.connector) fail('Your vehicle uses ' + vehicle.connector + ' but this charger is ' + c.connector + '.', 'vehicleId');
    const end = start + durationMin * MIN;
    if (conflicts(c.id, start, end, ignoreId)) fail('That time overlaps another booking on this charger. Please pick another slot.', 'start');
    const busy = driverBusy(userId, start, end, ignoreId);
    if (busy) fail('You already have a reservation at that time (' + busy.code + ').', 'start');
    return end;
  }

  function newCode() {
    let code;
    do { code = 'CS-' + Math.floor(100000 + Math.random() * 900000); } while (S().reservations.some((r) => r.code === code));
    return code;
  }
  function addPayment(userId, type, amount, reservationId, sessionId, card) {
    const p = { id: uid('p'), userId, reservationId: reservationId || null, sessionId: sessionId || null, type, amount: round2(amount), at: now(), card: card || '----' };
    S().payments.push(p); return p;
  }

  function createReservation({ chargerId, vehicleId, start, durationMin }) {
    const u = requireDriver();
    tick(true);
    if (!u.paymentMethod) fail('Add a payment method in your profile before booking.', 'payment');
    const c = charger(chargerId); if (!c) fail('Charger not found.');
    const v = S().vehicles.find((x) => x.id === vehicleId && x.userId === u.id && !x.removed); if (!v) fail('Choose one of your vehicles.', 'vehicleId');
    start = Number(start); durationMin = Number(durationMin);
    const end = checkBookingWindow(c, v, start, durationMin, u.id);
    const r = { id: uid('r'), code: newCode(), userId: u.id, vehicleId: v.id, chargerId: c.id, start, end, durationMin, status: 'Confirmed', createdAt: now(), cancelledAt: null, cancelReason: '', fee: RULES.FEE, feeRefunded: false };
    S().reservations.push(r);
    addPayment(u.id, 'booking_fee', RULES.FEE, r.id, null, u.paymentMethod.last4);
    audit('reserve', 'reservation', r.id, r.code + ' - ' + station(c.stationId).name + ' / ' + c.label);
    changed();
    return r;
  }

  function ownReservation(id) {
    const u = requireDriver();
    const r = S().reservations.find((x) => x.id === id && x.userId === u.id);
    if (!r) fail('Reservation not found.');
    return r;
  }

  function modifyReservation(id, { start, durationMin, vehicleId }) {
    const u = requireDriver(); tick(true);
    const r = ownReservation(id);
    if (r.status !== 'Confirmed') fail('Only upcoming (confirmed) reservations can be changed.');
    if (now() > r.start - RULES.FREE_CANCEL_MIN * MIN) fail('Reservations can only be changed up to ' + RULES.FREE_CANCEL_MIN + ' minutes before the start time.');
    const v = S().vehicles.find((x) => x.id === (vehicleId || r.vehicleId) && x.userId === u.id && !x.removed); if (!v) fail('Choose one of your vehicles.', 'vehicleId');
    const c = charger(r.chargerId);
    start = Number(start); durationMin = Number(durationMin);
    const end = checkBookingWindow(c, v, start, durationMin, u.id, r.id);
    Object.assign(r, { start, end, durationMin, vehicleId: v.id, modifiedAt: now() });
    audit('modify', 'reservation', r.id, r.code + ' rescheduled');
    changed(); return r;
  }

  function refund(r, reasonText, actor) {
    if (r.feeRefunded || !r.fee) return false;
    const user = S().users.find((x) => x.id === r.userId);
    addPayment(r.userId, 'refund', r.fee, r.id, null, user && user.paymentMethod ? user.paymentMethod.last4 : '----');
    r.feeRefunded = true;
    audit('refund', 'reservation', r.id, r.code + ' booking fee refunded - ' + reasonText, actor);
    return true;
  }

  function cancelCore(r, { by, reason, forceRefund }) {
    const t = now();
    const early = t <= r.start - RULES.FREE_CANCEL_MIN * MIN;
    r.status = 'Cancelled'; r.cancelledAt = t; r.cancelReason = reason;
    const refunded = forceRefund || early ? refund(r, reason, by) : false;
    audit('cancel', 'reservation', r.id, r.code + ' cancelled - ' + reason + (refunded ? ' (fee refunded)' : ' (fee kept)'), by);
    return refunded;
  }
  function cancelReservation(id) {
    const u = requireDriver(); tick(true);
    const r = ownReservation(id);
    if (r.status !== 'Confirmed') fail(r.status === 'CheckedIn' ? 'This session has already started. End the session instead.' : 'This reservation can no longer be cancelled.');
    const refunded = cancelCore(r, { by: u.email, reason: 'Cancelled by driver' });
    changed(); return { refunded };
  }
  function adminCancelReservation(id, reason) {
    const a = requireAdmin();
    const r = S().reservations.find((x) => x.id === id);
    if (!r) fail('Reservation not found.');
    if (r.status !== 'Confirmed') fail('Only confirmed reservations can be cancelled by an administrator.');
    cancelCore(r, { by: a.email, reason: 'Cancelled by administrator' + (reason ? ': ' + reason : ''), forceRefund: true });
    changed();
  }

  /* ---------- charging sessions (PB-16 / PB-17) ---------- */
  function checkIn(reservationId, startPct) {
    const u = requireDriver(); tick(true);
    const r = ownReservation(reservationId);
    const t = now();
    if (r.status !== 'Confirmed') fail('This reservation is not active (status: ' + r.status + ').');
    if (t < r.start - RULES.EARLY_CHECKIN_MIN * MIN) fail('Check-in opens ' + RULES.EARLY_CHECKIN_MIN + ' minutes before your start time (' + U.fmtTime(r.start) + ').');
    if (t >= r.start + RULES.GRACE_MIN * MIN) fail('The check-in window has closed.');
    startPct = Number(startPct == null ? 20 : startPct);
    if (!(startPct >= 0 && startPct <= 95)) fail('Enter your current battery level between 0 and 95%.', 'startPct');
    const c = charger(r.chargerId);
    if (c.outOfService) fail('This charger is out of service.');
    if (activeSession(c.id)) fail('The charger is still in use by another session.');
    const v = S().vehicles.find((x) => x.id === r.vehicleId);
    const sess = { id: uid('s'), reservationId: r.id, userId: u.id, vehicleId: v.id, chargerId: c.id, startedAt: t, endedAt: null, startPct, pricePerKwh: c.pricePerKwh, powerKw: c.powerKw,
      maxKwh: round2(v.batteryKwh * (100 - startPct) / 100), kwh: 0, cost: 0, status: 'Active', endReason: '' };
    S().sessions.push(sess);
    r.status = 'CheckedIn'; c.plugged = true;
    audit('checkin', 'session', sess.id, r.code + ' charging started at ' + c.label);
    changed(); return sess;
  }

  function sessionProgress(s, at) {
    const end = s.endedAt || (at == null ? now() : at);
    const hours = Math.max(0, end - s.startedAt) / HOUR;
    const kwh = s.status === 'Completed' ? s.kwh : round2(Math.min(s.powerKw * RULES.EFFICIENCY * hours, s.maxKwh));
    const cost = s.status === 'Completed' ? s.cost : round2(kwh * s.pricePerKwh);
    const full = kwh >= s.maxKwh - 0.005;
    const pct = s.maxKwh > 0 ? Math.min(100, s.startPct + (kwh / s.maxKwh) * (100 - s.startPct)) : s.startPct;
    const fullAt = s.startedAt + (s.maxKwh / (s.powerKw * RULES.EFFICIENCY)) * HOUR;
    return { kwh, cost, pct: Math.round(pct), full, fullAt, elapsedMs: end - s.startedAt };
  }

  function finishSession(s, endAt, reason) {
    const prog = sessionProgress(Object.assign({}, s, { status: 'Active', endedAt: null }), endAt);
    s.status = 'Completed'; s.endedAt = endAt; s.kwh = prog.kwh; s.cost = prog.cost; s.endReason = reason;
    const r = S().reservations.find((x) => x.id === s.reservationId);
    if (r) r.status = 'Completed';
    const c = charger(s.chargerId); if (c) c.plugged = false;
    const user = S().users.find((x) => x.id === s.userId);
    addPayment(s.userId, 'charging', s.cost, s.reservationId, s.id, user && user.paymentMethod ? user.paymentMethod.last4 : '----');
    audit('session-end', 'session', s.id, 'Charging ended (' + reason + '): ' + s.kwh + ' kWh, SAR ' + s.cost.toFixed(2), 'system');
  }
  function endSession(id) {
    const u = requireDriver();
    const s = S().sessions.find((x) => x.id === id && x.userId === u.id);
    if (!s) fail('Session not found.');
    if (s.status !== 'Active') fail('This session has already ended.');
    const r = S().reservations.find((x) => x.id === s.reservationId);
    finishSession(s, Math.min(now(), r ? r.end : now()), 'Ended by driver');
    changed(); return s;
  }

  /* ---------- background rules: hold release + automatic session end (PB-14) ---------- */
  function tick(silent) {
    const t = now();
    let n = 0;
    S().reservations.forEach((r) => {
      if (r.status === 'Confirmed' && t >= r.start + RULES.GRACE_MIN * MIN) {
        r.status = 'No-show'; r.cancelledAt = r.start + RULES.GRACE_MIN * MIN; r.cancelReason = 'Not checked in on time - charger released';
        audit('no-show', 'reservation', r.id, r.code + ' released: driver did not check in within ' + RULES.GRACE_MIN + ' minutes', 'system');
        n++;
      }
    });
    S().sessions.filter((s) => s.status === 'Active').forEach((s) => {
      const r = S().reservations.find((x) => x.id === s.reservationId);
      const prog = sessionProgress(s, t);
      const endAtRes = r ? r.end : Infinity;
      const limit = Math.min(endAtRes, prog.fullAt);
      if (t >= limit) { finishSession(s, limit, prog.fullAt <= endAtRes ? 'Battery full' : 'Reservation time ended'); n++; }
    });
    if (n) { silent ? db.save() : changed(); }
    return n;
  }
  function advanceClock(minutes) {
    requireUser();
    minutes = Number(minutes);
    if (!(minutes > 0 && minutes <= 7 * 24 * 60)) fail('Choose between 1 minute and 7 days.');
    const target = now() + minutes * MIN;
    // step through time so every state change (no-show, auto-end) happens at the correct moment
    const step = 5 * MIN; let guard = 0;
    while (now() < target && guard++ < 3000) { S().clockOffset += Math.min(step, target - now()); tick(true); }
    changed();
  }
  function resetClock() { requireUser(); S().clockOffset = 0; changed(); }

  /* ---------- admin: stations & chargers (PB-01..06) ---------- */
  function cleanStation(d) {
    const name = String(d.name || '').trim(), address = String(d.address || '').trim(), city = String(d.city || '').trim();
    const lat = Number(d.lat), lng = Number(d.lng);
    if (name.length < 3 || name.length > 60) fail('Station name must be 3-60 characters.', 'name');
    if (address.length < 3) fail('Enter the station address.', 'address');
    if (city.length < 2) fail('Enter the city.', 'city');
    if (!(lat >= -90 && lat <= 90) || d.lat === '' || d.lat == null) fail('Latitude must be between -90 and 90.', 'lat');
    if (!(lng >= -180 && lng <= 180) || d.lng === '' || d.lng == null) fail('Longitude must be between -180 and 180.', 'lng');
    return { name, address, city, lat, lng };
  }
  function createStation(d) {
    requireAdmin();
    const clean = cleanStation(d);
    if (S().stations.some((s) => s.status !== 'Archived' && s.name.toLowerCase() === clean.name.toLowerCase())) fail('A station with this name already exists.', 'name');
    const st = Object.assign({ id: uid('st'), status: 'Active', createdAt: now(), updatedAt: now() }, clean);
    S().stations.push(st);
    audit('create', 'station', st.id, 'Station registered: ' + st.name); changed(); return st;
  }
  function updateStation(id, d) {
    requireAdmin();
    const st = station(id); if (!st || st.status === 'Archived') fail('Station not found.');
    const clean = cleanStation(d);
    if (S().stations.some((s) => s.id !== id && s.status !== 'Archived' && s.name.toLowerCase() === clean.name.toLowerCase())) fail('A station with this name already exists.', 'name');
    Object.assign(st, clean, { updatedAt: now() });
    audit('update', 'station', id, 'Station updated: ' + st.name); changed();
  }
  function setStationStatus(id, status) {
    requireAdmin();
    const st = station(id); if (!st || st.status === 'Archived') fail('Station not found.');
    if (!['Active', 'Inactive'].includes(status)) fail('Invalid status.');
    if (status === 'Inactive') blockIfBusy(stationChargers(id).map((c) => c.id), 'deactivate this station');
    st.status = status; st.updatedAt = now();
    audit('status', 'station', id, st.name + ' set to ' + status); changed();
  }
  function blockIfBusy(chargerIds, verb) {
    const t = now();
    const sess = S().sessions.filter((s) => s.status === 'Active' && chargerIds.includes(s.chargerId)).length;
    const res = S().reservations.filter((r) => r.status === 'Confirmed' && r.end > t && chargerIds.includes(r.chargerId)).length;
    if (sess || res) fail('Cannot ' + verb + ': ' + res + ' upcoming reservation(s) and ' + sess + ' active session(s) depend on it. Cancel them first.');
  }
  function archiveStation(id) {
    requireAdmin();
    const st = station(id); if (!st || st.status === 'Archived') fail('Station not found.');
    const chs = stationChargers(id, true);
    blockIfBusy(chs.map((c) => c.id), 'delete this station');
    st.status = 'Archived'; st.updatedAt = now();
    chs.forEach((c) => { c.archived = true; });
    audit('delete', 'station', id, 'Station deleted (kept in historical records): ' + st.name); changed();
  }

  function cleanCharger(d) {
    const label = String(d.label || '').trim();
    const powerKw = Number(d.powerKw), price = Number(d.pricePerKwh);
    if (label.length < 1 || label.length > 30) fail('Enter a charger label (e.g. Charger 3).', 'label');
    if (!RULES.CONNECTORS.includes(d.connector)) fail('Choose a connector type.', 'connector');
    if (!RULES.CURRENTS.includes(d.currentType)) fail('Choose AC or DC.', 'currentType');
    if (!(powerKw >= 1 && powerKw <= 400)) fail('Power must be between 1 and 400 kW.', 'powerKw');
    if (!(price > 0 && price <= 10)) fail('Price per kWh must be greater than 0 and at most SAR 10.', 'pricePerKwh');
    if (RULES.CONNECTOR_CURRENT[d.connector] !== d.currentType) fail(d.connector + ' is ' + (RULES.CONNECTOR_CURRENT[d.connector] === 'AC' ? 'an AC' : 'a DC') + ' connector.', 'connector');
    return { label, connector: d.connector, currentType: d.currentType, powerKw, pricePerKwh: round2(price) };
  }
  function createCharger(stationId, d) {
    requireAdmin();
    const st = station(stationId); if (!st || st.status === 'Archived') fail('Station not found.');
    const clean = cleanCharger(d);
    if (stationChargers(stationId).some((c) => c.label.toLowerCase() === clean.label.toLowerCase())) fail('This station already has a charger with that label.', 'label');
    const c = Object.assign({ id: uid('ch'), stationId, outOfService: false, oosReason: '', flagged: false, flagReason: '', plugged: false, archived: false, createdAt: now() }, clean);
    S().chargers.push(c);
    audit('create', 'charger', c.id, st.name + ' / ' + c.label + ' (' + c.connector + ' ' + c.currentType + ' ' + c.powerKw + 'kW)'); changed(); return c;
  }
  function updateCharger(id, d) {
    requireAdmin();
    const c = charger(id); if (!c || c.archived) fail('Charger not found.');
    const clean = cleanCharger(d);
    if (stationChargers(c.stationId).some((x) => x.id !== id && x.label.toLowerCase() === clean.label.toLowerCase())) fail('This station already has a charger with that label.', 'label');
    if ((clean.connector !== c.connector || clean.powerKw !== c.powerKw) && (activeSession(id) || S().reservations.some((r) => r.chargerId === id && r.status === 'Confirmed' && r.end > now()))) fail('Connector type and power cannot be changed while the charger has upcoming reservations or an active session.');
    const priceChanged = clean.pricePerKwh !== c.pricePerKwh;
    Object.assign(c, clean);
    audit('update', 'charger', id, 'Charger updated: ' + c.label + (priceChanged ? ' (price now SAR ' + c.pricePerKwh + '/kWh)' : '')); changed();
  }
  function archiveCharger(id) {
    requireAdmin();
    const c = charger(id); if (!c || c.archived) fail('Charger not found.');
    blockIfBusy([id], 'delete this charger');
    c.archived = true;
    audit('delete', 'charger', id, 'Charger deleted (kept in historical records): ' + c.label); changed();
  }

  // Real-time status maintenance: take a charger out of / back into service.
  function setChargerService(id, outOfService, reason) {
    const a = requireAdmin();
    const c = charger(id); if (!c || c.archived) fail('Charger not found.');
    if (outOfService) {
      reason = String(reason || '').trim();
      if (reason.length < 3) fail('Enter a short reason (e.g. maintenance).', 'reason');
      takeOffline(c, reason, a.email);
    } else {
      c.outOfService = false; c.oosReason = '';
      audit('status', 'charger', id, c.label + ' back in service');
    }
    changed();
  }
  function takeOffline(c, reason, actor) {
    c.outOfService = true; c.oosReason = reason;
    const t = now();
    S().sessions.filter((s) => s.status === 'Active' && s.chargerId === c.id).forEach((s) => finishSession(s, t, 'Charger went out of service'));
    S().reservations.filter((r) => r.chargerId === c.id && r.status === 'Confirmed').forEach((r) => cancelCore(r, { by: actor, reason: 'Charger out of service (' + reason + ')', forceRefund: true }));
    c.plugged = false;
    audit('status', 'charger', c.id, c.label + ' set Out of Service: ' + reason, actor);
  }
  function flagCharger(id, reason) {
    requireAdmin();
    const c = charger(id); if (!c || c.archived) fail('Charger not found.');
    reason = String(reason || '').trim(); if (reason.length < 3) fail('Enter the reason for flagging.', 'reason');
    c.flagged = true; c.flagReason = reason; audit('flag', 'charger', id, c.label + ' flagged: ' + reason); changed();
  }
  function resolveFlag(id) {
    requireAdmin();
    const c = charger(id); if (!c) fail('Charger not found.');
    c.flagged = false; c.flagReason = ''; audit('unflag', 'charger', id, c.label + ' flag resolved'); changed();
  }

  /* ---------- IoT sensor simulation (PB-05 / PB-27) ---------- */
  const SENSOR_EVENTS = ['PLUG_IN', 'PLUG_OUT', 'FAULT', 'RESTORE'];
  function sensorEvent(chargerId, type, actorLabel) {
    const c = charger(chargerId); if (!c || c.archived) fail('Charger not found.');
    if (!SENSOR_EVENTS.includes(type)) fail('Unknown sensor event.');
    const actor = actorLabel || 'IoT sensor';
    const t = now();
    let msg = '';
    if (type === 'PLUG_IN') {
      if (c.outOfService) fail('Sensor ignored: the charger is out of service.');
      c.plugged = true; msg = 'Vehicle detected - connector engaged';
    } else if (type === 'PLUG_OUT') {
      const s = activeSession(c.id);
      if (s) finishSession(s, t, 'Cable unplugged');
      c.plugged = false; msg = 'Connector released' + (s ? ' - active session ended' : '');
    } else if (type === 'FAULT') {
      if (c.outOfService) fail('The charger is already out of service.');
      takeOffline(c, 'Fault reported by sensor', actor);
      c.flagged = true; c.flagReason = 'Fault reported by IoT sensor'; msg = 'Fault detected - charger set Out of Service and flagged';
    } else if (type === 'RESTORE') {
      c.outOfService = false; c.oosReason = ''; msg = 'Sensor reports charger healthy - back in service (flag stays until an admin resolves it)';
    }
    audit('sensor', 'charger', c.id, type + ': ' + msg, actor);
    changed();
    return msg;
  }
  function randomSensorEvent(rng) {
    rng = rng || Math.random;
    const chs = S().chargers.filter((c) => !c.archived && visibleStation(station(c.stationId)));
    if (!chs.length) return null;
    const c = chs[Math.floor(rng() * chs.length)];
    const live = chargerStatus(c);
    let type;
    if (c.outOfService) type = rng() < 0.5 ? 'RESTORE' : null;
    else if (live.status === STATUS.OCCUPIED) type = c.plugged && !live.session ? 'PLUG_OUT' : (rng() < 0.1 ? 'PLUG_OUT' : null);
    else type = rng() < 0.04 ? 'FAULT' : (rng() < 0.4 ? 'PLUG_IN' : null);
    if (!type) return null;
    try { const msg = sensorEvent(c.id, type); return { charger: c, type, msg }; } catch (e) { return null; }
  }

  /* ---------- dashboard, trends, reports (PB-19..21, 24, 25) ---------- */
  function revenueBetween(from, to) {
    return round2(S().payments.reduce((sum, p) => {
      if (p.at < from || p.at >= to) return sum;
      return p.type === 'refund' ? sum - p.amount : sum + p.amount;
    }, 0));
  }
  function dashboardStats() {
    const t = now(), day0 = startOfDay(t);
    const stations = S().stations.filter((s) => s.status === 'Active');
    const chargers = S().chargers.filter((c) => !c.archived && stations.some((s) => s.id === c.stationId));
    const byStatus = { [STATUS.AVAILABLE]: 0, [STATUS.OCCUPIED]: 0, [STATUS.RESERVED]: 0, [STATUS.OOS]: 0 };
    chargers.forEach((c) => { byStatus[chargerStatus(c).status]++; });
    const inService = chargers.length - byStatus[STATUS.OOS];
    return {
      activeStations: stations.length, chargers: chargers.length, byStatus,
      occupancyPct: inService ? Math.round(((byStatus[STATUS.OCCUPIED] + byStatus[STATUS.RESERVED]) / inService) * 100) : 0,
      sessionsToday: S().sessions.filter((s) => s.startedAt >= day0).length,
      activeSessions: S().sessions.filter((s) => s.status === 'Active').length,
      revenueToday: revenueBetween(day0, day0 + DAY),
      revenueMonth: revenueBetween(t - 30 * DAY, t + 1),
      kwhToday: round2(S().sessions.filter((s) => s.startedAt >= day0).reduce((a, s) => a + sessionProgress(s, t).kwh, 0)),
      upcoming: S().reservations.filter((r) => r.status === 'Confirmed' && r.end > t).length,
      drivers: S().users.filter((u) => u.role === 'driver').length,
      flagged: chargers.filter((c) => c.flagged || c.outOfService),
    };
  }
  function trends(days) {
    days = days || 14;
    const day0 = startOfDay(now()), rows = [];
    for (let i = days - 1; i >= 0; i--) {
      const from = day0 - i * DAY, to = from + DAY;
      rows.push({
        from, label: U.fmtDate(from).slice(0, -5),
        created: S().reservations.filter((r) => r.createdAt >= from && r.createdAt < to).length,
        cancelled: S().reservations.filter((r) => r.status === 'Cancelled' && r.cancelledAt >= from && r.cancelledAt < to).length,
        noShow: S().reservations.filter((r) => r.status === 'No-show' && r.cancelledAt >= from && r.cancelledAt < to).length,
      });
    }
    return rows;
  }
  function buckets(period) {
    const t = now(), day0 = startOfDay(t), out = [];
    if (period === 'daily') for (let i = 13; i >= 0; i--) { const from = day0 - i * DAY; out.push({ from, to: from + DAY, label: U.fmtDate(from).slice(0, -5) }); }
    else if (period === 'weekly') for (let i = 7; i >= 0; i--) { const to = day0 + DAY - i * 7 * DAY, from = to - 7 * DAY; out.push({ from, to, label: U.fmtDate(from).slice(0, -5) + ' - ' + U.fmtDate(to - DAY).slice(0, -5) }); }
    else { const d = new Date(t); for (let i = 5; i >= 0; i--) { const a = new Date(d.getFullYear(), d.getMonth() - i, 1), b = new Date(d.getFullYear(), d.getMonth() - i + 1, 1); out.push({ from: a.getTime(), to: b.getTime(), label: U.MONTHS[a.getMonth()] + ' ' + a.getFullYear() }); } }
    return out;
  }
  function usageReport(period) {
    const t = now();
    const rows = buckets(period).map((b) => {
      const sess = S().sessions.filter((s) => s.startedAt >= b.from && s.startedAt < b.to);
      const pays = S().payments.filter((p) => p.at >= b.from && p.at < b.to);
      const sum = (type) => round2(pays.filter((p) => p.type === type).reduce((a, p) => a + p.amount, 0));
      const charging = sum('charging'), fees = sum('booking_fee'), refunds = sum('refund');
      return {
        label: b.label, from: b.from, to: b.to, sessions: sess.length, kwh: round2(sess.reduce((a, s) => a + sessionProgress(s, t).kwh, 0)),
        charging, fees, refunds, revenue: round2(charging + fees - refunds),
        reservations: S().reservations.filter((r) => r.createdAt >= b.from && r.createdAt < b.to).length,
        cancellations: S().reservations.filter((r) => r.status === 'Cancelled' && r.cancelledAt >= b.from && r.cancelledAt < b.to).length,
      };
    });
    const totals = rows.reduce((a, r) => { Object.keys(r).forEach((k) => { if (typeof r[k] === 'number' && !['from', 'to'].includes(k)) a[k] = round2((a[k] || 0) + r[k]); }); return a; }, {});
    return { rows, totals };
  }
  function utilization(days) {
    days = days || 7;
    const t = now(), from = t - days * DAY, win = t - from;
    const busy = (cid) => S().sessions.filter((s) => s.chargerId === cid).reduce((a, s) => {
      const e = s.endedAt || t; const ov = Math.min(e, t) - Math.max(s.startedAt, from); return a + (ov > 0 ? ov : 0);
    }, 0);
    return S().stations.filter((s) => s.status !== 'Archived').map((st) => {
      const chs = stationChargers(st.id).map((c) => {
        const sess = S().sessions.filter((s) => s.chargerId === c.id && s.startedAt >= from);
        return { charger: c, rate: round2(busy(c.id) / win * 100), sessions: sess.length, kwh: round2(sess.reduce((a, s) => a + sessionProgress(s, t).kwh, 0)) };
      });
      const rate = chs.length ? round2(chs.reduce((a, c) => a + c.rate, 0) / chs.length) : 0;
      return { station: st, rate, chargers: chs, sessions: chs.reduce((a, c) => a + c.sessions, 0), kwh: round2(chs.reduce((a, c) => a + c.kwh, 0)) };
    }).sort((a, b) => b.rate - a.rate);
  }

  /* ---------- admin: users & reservations ---------- */
  function listUsers() {
    requireAdmin();
    return S().users.filter((u) => u.role === 'driver').map((u) => ({
      user: u,
      vehicles: S().vehicles.filter((v) => v.userId === u.id && !v.removed).length,
      reservations: S().reservations.filter((r) => r.userId === u.id).length,
      noShows: S().reservations.filter((r) => r.userId === u.id && r.status === 'No-show').length,
      spent: round2(S().payments.filter((p) => p.userId === u.id).reduce((a, p) => (p.type === 'refund' ? a - p.amount : a + p.amount), 0)),
    }));
  }
  function setUserStatus(userId, status) {
    const a = requireAdmin();
    const u = S().users.find((x) => x.id === userId);
    if (!u) fail('User not found.');
    if (u.role === 'admin') fail('Administrator accounts cannot be suspended here.');
    if (!['Active', 'Suspended'].includes(status)) fail('Invalid status.');
    u.status = status;
    if (status === 'Suspended') S().reservations.filter((r) => r.userId === u.id && r.status === 'Confirmed').forEach((r) => cancelCore(r, { by: a.email, reason: 'Account suspended', forceRefund: true }));
    audit('user-status', 'user', u.id, u.email + ' set to ' + status); changed();
  }
  function listReservations() {
    requireAdmin();
    return S().reservations.slice().sort((a, b) => b.start - a.start).map(detail);
  }
  function detail(r) {
    const c = charger(r.chargerId);
    return { reservation: r, charger: c, station: c ? station(c.stationId) : null, vehicle: S().vehicles.find((v) => v.id === r.vehicleId), user: S().users.find((u) => u.id === r.userId), session: S().sessions.find((s) => s.reservationId === r.id) || null };
  }
  function myReservations() {
    const u = requireDriver();
    return S().reservations.filter((r) => r.userId === u.id).sort((a, b) => b.start - a.start).map(detail);
  }
  function myPayments() { const u = requireDriver(); return S().payments.filter((p) => p.userId === u.id).sort((a, b) => b.at - a.at); }

  function records() { requireAdmin(); return S().audit.slice().sort((a, b) => b.at - a.at); }

  function resetDemo() { return db.init({ reset: true }).then(() => { setSession(null); listeners.forEach((f) => f()); }); }

  CS.svc = {
    RULES, STATUS, SENSOR_EVENTS, subscribe, restoreSession, currentUser, requireUser, register, login, logout, updateProfile, changePassword,
    setPaymentMethod, removePaymentMethod, addVehicle, updateVehicle, removeVehicle, myVehicles,
    station, charger, stationChargers, chargerStatus, nextReservation, activeSession, search, availableSlots, conflicts,
    createReservation, modifyReservation, cancelReservation, adminCancelReservation, checkIn, endSession, sessionProgress, tick, advanceClock, resetClock,
    createStation, updateStation, setStationStatus, archiveStation, createCharger, updateCharger, archiveCharger, setChargerService, flagCharger, resolveFlag,
    sensorEvent, randomSensorEvent, dashboardStats, trends, usageReport, utilization, listUsers, setUserStatus, listReservations, myReservations, myPayments, detail,
    records, revenueBetween, resetDemo, now,
  };
})(typeof window !== 'undefined' ? window : globalThis);
