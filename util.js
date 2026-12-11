/* ChargeSpot - shared helpers (no DOM access here so the file can run in Node for tests). */
(function (root) {
  const CS = (root.CS = root.CS || {});

  /* ---------- HTML escaping: every interpolated value is escaped unless wrapped with raw() ---------- */
  class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ESC[c]);
  const renderVal = (v) => {
    if (v instanceof Safe) return v.s;
    if (Array.isArray(v)) return v.map(renderVal).join('');
    if (v == null || v === false) return '';
    return esc(v);
  };
  const html = (strings, ...vals) => {
    let out = '';
    strings.forEach((s, i) => { out += s; if (i < vals.length) out += renderVal(vals[i]); });
    return new Safe(out);
  };
  const raw = (s) => new Safe(String(s));

  /* ---------- ids / random ---------- */
  let counter = 0;
  const uid = (prefix) => prefix + '_' + Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 6);
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- time ---------- */
  const MIN = 60000, HOUR = 3600000, DAY = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const startOfDay = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const dateKey = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const parseDateKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 0, 0, 0, 0).getTime(); };
  const fmtTime = (ts) => { const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtDate = (ts) => { const d = new Date(ts); return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); };
  const fmtDateTime = (ts) => fmtDate(ts) + ', ' + fmtTime(ts);
  const fmtRange = (s, e) => fmtDate(s) + ', ' + fmtTime(s) + ' - ' + fmtTime(e);
  const fmtDuration = (ms) => { const m = Math.round(ms / MIN); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''); };

  /* ---------- numbers ---------- */
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const fmtMoney = (n) => 'SAR ' + (Number(n) || 0).toFixed(2);
  const fmtKwh = (n) => (Number(n) || 0).toFixed(1) + ' kWh';
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  function haversineKm(a, b) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }

  /* ---------- validation helpers ---------- */
  const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());
  const normPhone = (s) => String(s || '').replace(/[\s\-()]/g, '');
  const isPhone = (s) => /^(\+?966|0)?5\d{8}$/.test(normPhone(s)); // Saudi mobile numbers
  const isStrongPassword = (s) => typeof s === 'string' && s.length >= 8 && /[A-Za-z]/.test(s) && /\d/.test(s);
  const luhn = (num) => {
    const d = String(num).replace(/\D/g, '');
    if (d.length < 13 || d.length > 19) return false;
    let sum = 0, alt = false;
    for (let i = d.length - 1; i >= 0; i--) {
      let n = +d[i];
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n; alt = !alt;
    }
    return sum % 10 === 0;
  };
  class AppError extends Error { constructor(msg, field) { super(msg); this.name = 'AppError'; this.field = field; } }
  const fail = (msg, field) => { throw new AppError(msg, field); };

  /* ---------- password hashing (PBKDF2 via Web Crypto; works in browsers and Node 20+) ---------- */
  const toHex = (buf) => Array.from(new Uint8Array(buf)).map((b) => pad(b.toString(16))).join('');
  async function hashPassword(password, salt) {
    const subtle = (root.crypto || {}).subtle;
    const enc = new TextEncoder();
    const key = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 60000, hash: 'SHA-256' }, key, 256);
    return toHex(bits);
  }
  const newSalt = () => { const a = new Uint8Array(12); root.crypto.getRandomValues(a); return toHex(a); };

  CS.util = {
    Safe, esc, html, raw, uid, mulberry32, MIN, HOUR, DAY, pad, startOfDay, dateKey, parseDateKey, fmtTime, fmtDate,
    fmtDateTime, fmtRange, fmtDuration, round2, fmtMoney, fmtKwh, clamp, haversineKm, isEmail, isPhone, normPhone,
    isStrongPassword, luhn, AppError, fail, hashPassword, newSalt, MONTHS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
