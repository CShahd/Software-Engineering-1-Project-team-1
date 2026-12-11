/* ChargeSpot - router, navigation chrome, event delegation and background timers. */
(function (root) {
  const CS = root.CS;
  const U = CS.util, svc = CS.svc, ui = CS.ui;
  const { html, fmtDateTime, fmtDuration } = U;
  const state = (CS.state = CS.state || {});
  const $ = (s, c) => (c || document).querySelector(s);
  CS.config = Object.assign({ demoTools: true }, root.CS_CONFIG || {});

  const ROUTES = [
    { re: /^\/?$/, page: 'search', title: 'Find a charger', guestOk: true, noAdmin: true },
    { re: /^\/station\/([^/]+)$/, page: 'station', title: 'Station', guestOk: true, noAdmin: true },
    { re: /^\/login$/, page: 'login', title: 'Sign in', guestOk: true, guestOnly: true },
    { re: /^\/register$/, page: 'register', title: 'Create account', guestOk: true, guestOnly: true },
    { re: /^\/reserve\/([^/]+)$/, page: 'reserve', title: 'Reserve a charger', role: 'driver' },
    { re: /^\/modify\/([^/]+)$/, page: 'modify', title: 'Change reservation', role: 'driver' },
    { re: /^\/confirmation\/([^/]+)$/, page: 'confirmation', title: 'Booking confirmation', role: 'driver' },
    { re: /^\/reservations$/, page: 'reservations', title: 'My reservations', role: 'driver', live: 6000 },
    { re: /^\/session\/([^/]+)$/, page: 'session', title: 'Charging session', role: 'driver', live: 2000 },
    { re: /^\/receipt\/([^/]+)$/, page: 'receipt', title: 'Payment receipt', role: 'driver' },
    { re: /^\/profile$/, page: 'profile', title: 'My profile', role: 'driver' },
    { re: /^\/admin$/, page: 'adminDash', title: 'Dashboard', role: 'admin', live: 6000 },
    { re: /^\/admin\/stations$/, page: 'adminStations', title: 'Stations', role: 'admin' },
    { re: /^\/admin\/stations\/([^/]+)$/, page: 'adminStation', title: 'Station chargers', role: 'admin', live: 8000 },
    { re: /^\/admin\/reservations$/, page: 'adminReservations', title: 'Reservations', role: 'admin' },
    { re: /^\/admin\/users$/, page: 'adminUsers', title: 'Users', role: 'admin' },
    { re: /^\/admin\/reports$/, page: 'adminReports', title: 'Reports', role: 'admin' },
    { re: /^\/admin\/simulator$/, page: 'adminSim', title: 'IoT simulator', role: 'admin', live: 5000 },
    { re: /^\/admin\/records$/, page: 'adminRecords', title: 'Historical records', role: 'admin' },
    { re: /^\/admin\/backup$/, page: 'adminBackup', title: 'Backup and recovery', role: 'admin' },
  ];
  const DRIVER_NAV = [['/', 'Find chargers'], ['/reservations', 'My reservations'], ['/profile', 'Profile']];
  const ADMIN_NAV = [['/admin', 'Dashboard'], ['/admin/stations', 'Stations'], ['/admin/reservations', 'Reservations'], ['/admin/users', 'Users'], ['/admin/reports', 'Reports'], ['/admin/simulator', 'IoT simulator'], ['/admin/records', 'Records'], ['/admin/backup', 'Backup']];
  const GUEST_NAV = [['/', 'Find chargers'], ['/login', 'Sign in'], ['/register', 'Register']];

  const currentPath = () => (location.hash.replace(/^#/, '') || '/').split('?')[0];
  CS.go = (path) => { const h = '#' + path; if (location.hash === h) CS.render(); else location.hash = h; };

  let lastPath = null, lastRoute = null, lastRenderAt = 0;

  function chrome() {
    const u = svc.currentUser();
    const path = currentPath();
    const items = !u ? GUEST_NAV : u.role === 'admin' ? ADMIN_NAV : DRIVER_NAV;
    const active = (p) => (p === '/' ? path === '/' || path.startsWith('/station') || path.startsWith('/reserve') : p === '/admin' ? path === '/admin' : path.startsWith(p));
    $('#nav').innerHTML = items.map(([p, l]) => `<a href="#${p}" ${active(p) ? 'class="active" aria-current="page"' : ''}>${U.esc(l)}</a>`).join('');
    $('#userbox').innerHTML = u ? html`<div class="who"><b>${u.name}</b><span>${u.role === 'admin' ? 'System admin' : 'Driver'}</span></div><button class="btn light sm" data-action="logout">Sign out</button>`.toString() : '';
    const off = CS.db.get().clockOffset, cb = $('#clockbar');
    if (off && u) { cb.classList.remove('hidden'); cb.innerHTML = html`Demo clock: it is now <b>${fmtDateTime(svc.now())}</b> (${fmtDuration(Math.abs(off))} ahead of real time)<button class="btn sm light" data-action="clockBack">Back to real time</button>`.toString(); }
    else cb.classList.add('hidden');
  }

  CS.render = function () {
    const path = currentPath();
    const main = $('#app');
    const u = svc.currentUser();
    let route = null, params = [];
    for (const r of ROUTES) { const m = r.re.exec(path); if (m) { route = r; params = m.slice(1); break; } }
    if (!route) { main.innerHTML = '<div class="card empty"><b>Page not found</b><a class="btn mt" href="#/">Back to search</a></div>'; chrome(); return; }
    // access control
    if (route.role && !u) { state.returnTo = path; return CS.go('/login'); }
    if (route.role && u.role !== route.role) return CS.go(u.role === 'admin' ? '/admin' : '/');
    if (route.noAdmin && u && u.role === 'admin') return CS.go('/admin');
    if (route.guestOnly && u) return CS.go(u.role === 'admin' ? '/admin' : '/');
    const navChange = path !== lastPath;
    const scroll = navChange ? 0 : root.scrollY;
    try {
      const out = CS.pages[route.page].apply(null, params);
      main.innerHTML = out.toString();
    } catch (e) {
      if (e && e.field === 'auth') { return CS.go('/login'); }
      console.error(e);
      main.innerHTML = '<div class="card empty"><b>Something went wrong</b>' + U.esc(e && e.message ? e.message : 'Please try again.') + '<div><a class="btn mt" href="#/">Back to start</a></div></div>';
    }
    document.title = route.title + ' - ChargeSpot';
    lastPath = path; lastRoute = route; lastRenderAt = Date.now();
    chrome();
    root.scrollTo(0, scroll);
    if (navChange) { const h = main.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }
  };

  /* ---------- event delegation ---------- */
  async function guarded(fn, form) {
    try { await fn(); }
    catch (e) {
      if (e && e.name === 'AppError') { if (form) ui.showError(form, e); else ui.toast(e.message, 'error'); if (e.field === 'auth') CS.go('/login'); }
      else { console.error(e); ui.toast('Unexpected error: ' + (e && e.message ? e.message : e), 'error'); }
    }
  }
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-action]'); if (!el || el.disabled) return;
    const fn = CS.actions[el.dataset.action]; if (!fn) return;
    ev.preventDefault();
    guarded(() => fn(el, ev));
  });
  document.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('[role=button][data-action]')) { ev.preventDefault(); ev.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  });
  document.addEventListener('submit', (ev) => {
    const form = ev.target.closest('form[data-form]'); if (!form) return;
    ev.preventDefault();
    const fn = CS.actions[form.dataset.form]; if (!fn) return;
    ui.clearErrors(form);
    const btn = form.querySelector('[type=submit]'); if (btn) btn.disabled = true;
    guarded(() => fn(form), form).finally(() => { if (btn && document.body.contains(btn)) btn.disabled = false; });
  });
  document.addEventListener('input', (ev) => {
    const form = ev.target.closest('form[data-live]');
    if (form && CS.live[form.dataset.live]) CS.live[form.dataset.live](form);
    if (ev.target.name === 'expiry' && ev.target.closest('[data-form=card]')) { let v = ev.target.value.replace(/[^\d]/g, '').slice(0, 4); if (v.length > 2) v = v.slice(0, 2) + '/' + v.slice(2); ev.target.value = v; }
  });
  document.addEventListener('change', (ev) => {
    const el = ev.target.closest('[data-change]'); if (!el) return;
    const fn = CS.actions[el.dataset.change]; if (fn) guarded(() => fn(el, ev));
  });

  CS.actions.logout = () => { svc.logout(); ui.toast('Signed out.', 'ok'); state.filters = null; CS.go('/login'); };
  CS.actions.clockBack = () => { svc.resetClock(); ui.toast('Clock is back to real time.', 'ok'); CS.render(); };

  /* ---------- background timers ---------- */
  function safeToRefresh() {
    if (document.visibilityState !== 'visible' || ui.modalOpen()) return false;
    const a = document.activeElement;
    return !(a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.closest('#app'));
  }
  setInterval(() => {
    if (!CS.db.get()) return;
    const changed = svc.tick(false);
    if (!lastRoute || !safeToRefresh()) return;
    if (lastRoute.page === 'search' && CS.refresh) { CS.refresh.search(); return; }
    const every = lastRoute.live;
    if ((changed || (every && Date.now() - lastRenderAt >= every)) && every) CS.render();
    else if (changed) chrome();
  }, 2000);
  let simTimer = null;
  CS.syncAutoSim = () => {
    clearInterval(simTimer); simTimer = null;
    if (state.simAuto) simTimer = setInterval(() => { try { svc.randomSensorEvent(); } catch (e) { /* ignore */ } if (lastRoute && /admin(Sim|Dash)/.test(lastRoute.page) && safeToRefresh()) CS.render(); }, 6000);
  };

  /* ---------- boot ---------- */
  (async function boot() {
    try {
      await CS.db.init();
      svc.restoreSession(); svc.tick(true);
      svc.subscribe(chrome);
      root.addEventListener('hashchange', CS.render);
      CS.render();
    } catch (e) {
      console.error(e);
      $('#app').innerHTML = '<div class="card empty"><b>ChargeSpot could not start</b>' + U.esc(e.message || e) + '<div class="mt small">Make sure browser storage is enabled, then reload the page.</div></div>';
    }
  })();
})(window);
