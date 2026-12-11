/* ChargeSpot - data layer. Persists everything in localStorage (acts as the demo "database"). */
(function (root) {
  const CS = root.CS;
  const { uid, mulberry32, MIN, HOUR, DAY, startOfDay, hashPassword, newSalt, round2 } = CS.util;

  const KEY = 'chargespot.db.v1';
  const SNAP_KEY = 'chargespot.snapshots.v1';
  const SCHEMA = 1;
  const COLLECTIONS = ['users', 'vehicles', 'stations', 'chargers', 'reservations', 'sessions', 'payments', 'audit'];

  let state = null;
  const store = () => root.localStorage;

  function emptyState() {
    const s = { schema: SCHEMA, clockOffset: 0, createdAt: Date.now() };
    COLLECTIONS.forEach((c) => (s[c] = []));
    return s;
  }

  function save() {
    try { store().setItem(KEY, JSON.stringify(state)); } catch (e) { console.error('Save failed', e); }
  }

  /* ---------- seed data ---------- */
  const STATIONS = [
    { name: 'Olaya Central Hub', address: 'Olaya Street, Al Olaya', city: 'Riyadh', lat: 24.7136, lng: 46.6753,
      ch: [['Connector 1', 'DC', 150, 0.95], ['Connector 1', 'DC', 150, 0.95], ['Connector 2', 'DC', 50, 0.75], ['Connector 3', 'AC', 22, 0.42]] },
    { name: 'KAFD Fast Charge', address: 'King Abdullah Financial District', city: 'Riyadh', lat: 24.7667, lng: 46.6431,
      ch: [['Connector 1', 'DC', 120, 0.9], ['Connector 1', 'DC', 120, 0.9], ['Connector 3', 'AC', 22, 0.4], ['Connector 3', 'AC', 22, 0.4], ['Connector 2', 'DC', 50, 0.7]] },
    { name: 'Granada District Station', address: 'Eastern Ring Road, Granada', city: 'Riyadh', lat: 24.7495, lng: 46.7245,
      ch: [['Connector 1', 'DC', 60, 0.7], ['Connector 3', 'AC', 11, 0.35], ['Connector 3', 'AC', 11, 0.35]] },
    { name: 'University Campus Station', address: 'Imam University Road, Al Qirawan', city: 'Riyadh', lat: 24.8186, lng: 46.7020,
      ch: [['Connector 1', 'DC', 60, 0.65], ['Connector 3', 'AC', 22, 0.38], ['Connector 3', 'AC', 22, 0.38], ['Connector 3', 'AC', 7, 0.3]] },
    { name: 'Airport Road Hub', address: 'King Khalid Airport Road', city: 'Riyadh', lat: 24.9576, lng: 46.6988,
      ch: [['Connector 1', 'DC', 180, 1.05], ['Connector 1', 'DC', 180, 1.05], ['Connector 2', 'DC', 100, 0.85], ['Connector 3', 'AC', 22, 0.45], ['Connector 3', 'AC', 22, 0.45], ['Connector 1', 'DC', 120, 0.9]] },
    { name: 'Diriyah West Station', address: 'Diriyah Gate Road', city: 'Riyadh', lat: 24.7340, lng: 46.5750,
      ch: [['Connector 1', 'DC', 90, 0.8], ['Connector 3', 'AC', 22, 0.4], ['Connector 3', 'AC', 22, 0.4]] },
    { name: 'Al Malqa Station', address: 'Anas Ibn Malik Road, Al Malqa', city: 'Riyadh', lat: 24.8100, lng: 46.6000,
      ch: [['Connector 1', 'DC', 120, 0.88], ['Connector 2', 'DC', 50, 0.7], ['Connector 3', 'AC', 11, 0.36]] },
    { name: 'Southern Plaza Chargers', address: 'Makkah Road, Al Aziziyah', city: 'Riyadh', lat: 24.5880, lng: 46.7240,
      ch: [['Connector 1', 'DC', 60, 0.68], ['Connector 3', 'AC', 22, 0.4], ['Connector 3', 'AC', 7, 0.3]] },
  ];

  const DRIVERS = [
    ['Demo Driver', 'driver@demo.sa', '0501234567'],
    ['Sara Alqahtani', 'sara@demo.sa', '0502345678'],
    ['Omar Alharbi', 'omar@demo.sa', '0503456789'],
    ['Lina Alotaibi', 'lina@demo.sa', '0504567890'],
    ['Khalid Alzahrani', 'khalid@demo.sa', '0505678901'],
    ['Noura Aldosari', 'noura@demo.sa', '0506789012'],
  ];
  const CAR_MODELS = [
    ['Tesla Model 3', 'Connector 1', 75], ['Lucid Air', 'Connector 1', 92], ['Hyundai Ioniq 5', 'Connector 1', 77], ['Nissan Leaf', 'Connector 2', 40],
    ['BMW i4', 'Connector 1', 80], ['Kia EV6', 'Connector 1', 77], ['Mitsubishi Outlander PHEV', 'Connector 2', 20], ['Renault Zoe', 'Connector 3', 52],
  ];
  const PLATE_L = ['ABC', 'XYZ', 'KSA', 'RUH', 'EVC', 'SAD'];

  const RES_FEE = 5;

  async function seed() {
    const s = emptyState();
    const rng = mulberry32(20261209);
    const now = Date.now();
    const log = (action, entity, id, detail, at) => s.audit.push({ id: uid('au'), at, actor: 'system', action, entity, entityId: id, detail });

    // users
    const mkUser = async (name, email, phone, role, password) => {
      const salt = newSalt();
      const u = { id: uid('u'), name, email, phone, role, salt, hash: await hashPassword(password, salt), status: 'Active', createdAt: now - 60 * DAY, paymentMethod: null };
      s.users.push(u); return u;
    };
    const admin = await mkUser('System Admin', 'admin@chargespot.sa', '0500000000', 'admin', 'Admin@123');
    const drivers = [];
    for (const [n, e, p] of DRIVERS) drivers.push(await mkUser(n, e, p, 'driver', 'Driver@123'));
    drivers.forEach((d, i) => {
      d.paymentMethod = { brand: i % 2 ? 'Mastercard' : 'Visa', last4: String(4242 + i * 111).slice(-4), holder: d.name, expiry: '12/29' };
      const cars = i === 0 ? [CAR_MODELS[0], CAR_MODELS[3]] : [CAR_MODELS[(i * 2) % CAR_MODELS.length]];
      cars.forEach((c, k) => s.vehicles.push({
        id: uid('v'), userId: d.id, model: c[0], plate: PLATE_L[(i + k) % PLATE_L.length] + ' ' + (1000 + i * 137 + k * 31),
        connector: c[1], batteryKwh: c[2], createdAt: now - 50 * DAY,
      }));
    });

    // stations & chargers
    STATIONS.forEach((st) => {
      const station = { id: uid('st'), name: st.name, address: st.address, city: st.city, lat: st.lat, lng: st.lng, status: 'Active', createdAt: now - 90 * DAY, updatedAt: now - 90 * DAY };
      s.stations.push(station);
      log('create', 'station', station.id, 'Station registered: ' + station.name, station.createdAt);
      st.ch.forEach((c, i) => {
        const ch = { id: uid('ch'), stationId: station.id, label: 'Charger ' + (i + 1), connector: c[0], currentType: c[1], powerKw: c[2], pricePerKwh: c[3],
          outOfService: false, oosReason: '', flagged: false, flagReason: '', plugged: false, archived: false, createdAt: station.createdAt };
        s.chargers.push(ch);
        log('create', 'charger', ch.id, station.name + ' / ' + ch.label + ' (' + ch.connector + ' ' + ch.currentType + ' ' + ch.powerKw + 'kW)', ch.createdAt);
      });
    });

    // history: 45 days of completed / cancelled / no-show reservations and sessions
    const hist = (dayOffset, n) => {
      for (let k = 0; k < n; k++) {
        const driver = drivers[Math.floor(rng() * drivers.length)];
        const veh = s.vehicles.filter((v) => v.userId === driver.id);
        const car = veh[Math.floor(rng() * veh.length)];
        const options = s.chargers.filter((c) => c.connector === car.connector);
        if (!options.length) continue;
        const charger = options[Math.floor(rng() * options.length)];
        const startTs = startOfDay(now) - dayOffset * DAY + (7 * HOUR + Math.floor(rng() * 28) * 30 * MIN);
        const dur = [30, 60, 90, 120][Math.floor(rng() * 4)] * MIN;
        // skip overlapping on the same charger
        if (s.reservations.some((r) => r.chargerId === charger.id && r.start < startTs + dur && startTs < r.end)) continue;
        const createdAt = startTs - Math.floor(2 + rng() * 40) * HOUR;
        const r = { id: uid('r'), code: 'CS-' + Math.floor(100000 + rng() * 899999), userId: driver.id, vehicleId: car.id, chargerId: charger.id,
          start: startTs, end: startTs + dur, durationMin: dur / MIN, status: 'Completed', createdAt, cancelledAt: null, cancelReason: '', fee: RES_FEE, feeRefunded: false };
        const roll = rng();
        if (roll < 0.12) { r.status = 'Cancelled'; r.cancelledAt = startTs - Math.floor(1 + rng() * 10) * HOUR; r.cancelReason = 'Cancelled by driver'; r.feeRefunded = true; }
        else if (roll < 0.17) { r.status = 'No-show'; r.cancelledAt = startTs + 15 * MIN; r.cancelReason = 'Not checked in on time'; }
        s.reservations.push(r);
        s.payments.push({ id: uid('p'), userId: driver.id, reservationId: r.id, sessionId: null, type: 'booking_fee', amount: RES_FEE, at: createdAt, card: driver.paymentMethod.last4 });
        if (r.feeRefunded) s.payments.push({ id: uid('p'), userId: driver.id, reservationId: r.id, sessionId: null, type: 'refund', amount: RES_FEE, at: r.cancelledAt, card: driver.paymentMethod.last4 });
        if (r.status === 'Completed') {
          const used = Math.max(10, Math.floor(dur / MIN * (0.6 + rng() * 0.4)));
          const startedAt = startTs + Math.floor(rng() * 8) * MIN;
          const endedAt = startedAt + used * MIN;
          const startPct = 10 + Math.floor(rng() * 40);
          const maxKwh = car.batteryKwh * (100 - startPct) / 100;
          const kwh = round2(Math.min(charger.powerKw * 0.92 * (used / 60), maxKwh));
          const se = { id: uid('s'), reservationId: r.id, userId: driver.id, vehicleId: car.id, chargerId: charger.id, startedAt, endedAt, startPct, pricePerKwh: charger.pricePerKwh,
            powerKw: charger.powerKw, maxKwh, kwh, cost: round2(kwh * charger.pricePerKwh), status: 'Completed', endReason: 'Reservation time ended' };
          s.sessions.push(se);
          s.payments.push({ id: uid('p'), userId: driver.id, reservationId: r.id, sessionId: se.id, type: 'charging', amount: se.cost, at: endedAt, card: driver.paymentMethod.last4 });
        }
      }
    };
    for (let d = 45; d >= 1; d--) hist(d, 4 + Math.floor(rng() * 9));

    // a few upcoming reservations for the demo driver
    const demo = drivers[0];
    const demoCar = s.vehicles.find((v) => v.userId === demo.id && v.connector === 'Connector 1');
    const ccs = s.chargers.filter((c) => c.connector === 'Connector 1');
    const mkFuture = (chargerIdx, hoursAhead, durMin) => {
      const startTs = Math.ceil((now + hoursAhead * HOUR) / (30 * MIN)) * 30 * MIN;
      const charger = ccs[chargerIdx];
      const r = { id: uid('r'), code: 'CS-' + Math.floor(100000 + rng() * 899999), userId: demo.id, vehicleId: demoCar.id, chargerId: charger.id,
        start: startTs, end: startTs + durMin * MIN, durationMin: durMin, status: 'Confirmed', createdAt: now - HOUR, cancelledAt: null, cancelReason: '', fee: RES_FEE, feeRefunded: false };
      s.reservations.push(r);
      s.payments.push({ id: uid('p'), userId: demo.id, reservationId: r.id, sessionId: null, type: 'booking_fee', amount: RES_FEE, at: now - HOUR, card: demo.paymentMethod.last4 });
    };
    mkFuture(2, 26, 60);
    mkFuture(4, 50, 90);

    log('seed', 'system', 'db', 'Demo database created', now);
    return s;
  }

  /* ---------- public api ---------- */
  async function init(opts) {
    opts = opts || {};
    let raw = null;
    try { raw = store().getItem(KEY); } catch (e) { /* ignore */ }
    if (raw && !opts.reset) {
      try {
        const parsed = JSON.parse(raw);
        if (validateShape(parsed)) { state = parsed; return state; }
      } catch (e) { /* fall through to seed */ }
    }
    state = await seed();
    save();
    return state;
  }

  function validateShape(s) {
    if (!s || typeof s !== 'object' || s.schema !== SCHEMA) return false;
    if (typeof s.clockOffset !== 'number') return false;
    return COLLECTIONS.every((c) => Array.isArray(s[c]));
  }

  const get = () => state;
  const nowMs = () => Date.now() + (state ? state.clockOffset : 0);

  function exportJSON() {
    return JSON.stringify({ app: 'ChargeSpot', exportedAt: new Date().toISOString(), data: state }, null, 2);
  }
  function importJSON(text) {
    let obj;
    try { obj = JSON.parse(text); } catch (e) { CS.util.fail('The file is not valid JSON.'); }
    const data = obj && obj.app === 'ChargeSpot' ? obj.data : null;
    if (!validateShape(data)) CS.util.fail('This is not a valid ChargeSpot backup file.');
    if (!data.users.some((u) => u.role === 'admin')) CS.util.fail('The backup has no administrator account, so it was rejected.');
    createSnapshot('Automatic - before restore');
    state = data;
    save();
  }

  function snapshots() {
    try { return JSON.parse(store().getItem(SNAP_KEY) || '[]'); } catch (e) { return []; }
  }
  function createSnapshot(label) {
    const list = snapshots();
    list.unshift({ id: uid('snap'), at: Date.now(), label: label || 'Manual snapshot', size: JSON.stringify(state).length, data: state });
    while (list.length > 5) list.pop();
    try { store().setItem(SNAP_KEY, JSON.stringify(list)); } catch (e) { CS.util.fail('Not enough browser storage to keep another snapshot.'); }
    return list[0];
  }
  function restoreSnapshot(id) {
    const snap = snapshots().find((x) => x.id === id);
    if (!snap || !validateShape(snap.data)) CS.util.fail('Snapshot not found or damaged.');
    createSnapshot('Automatic - before restore');
    state = snap.data;
    save();
  }
  function deleteSnapshot(id) {
    store().setItem(SNAP_KEY, JSON.stringify(snapshots().filter((x) => x.id !== id)));
  }

  CS.db = { init, get, save, nowMs, exportJSON, importJSON, snapshots, createSnapshot, restoreSnapshot, deleteSnapshot, RES_FEE, COLLECTIONS, KEY };
})(typeof window !== 'undefined' ? window : globalThis);
