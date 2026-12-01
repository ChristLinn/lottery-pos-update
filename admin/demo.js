// Demo mode: open the page with ?demo to try every screen with made-up data.
// Nothing is sent to the cloud and nothing is saved; reloading starts over.
(function (root) {
  const TIERS = [150, 100, 60, 40, 20];
  const TABLE = {
    r4: [500000, 300000, 200000, 100000, 55000], b3: [20000, 15000, 10000, 6000, 3000],
    f3: [1500, 1000, 800, 400, 200], p4: [2000, 1500, 1000, 500, 250], pb3: [1000, 800, 550, 300, 150],
    f2: [1000, 800, 550, 300, 150], b2: [1000, 800, 550, 300, 150],
  };
  const MULT = { lao3d: 700, thai3d: 700, thai2up: 50, thai2down: 50 };
  let seed = 7;
  const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const digits = (n) => Array.from({ length: n }, () => rnd(10)).join('');
  const ymd = (d) => d.toISOString().slice(0, 10);

  const shops = [
    { code: 'A', name: 'ဆိုင် A (demo)', active: true },
    { code: 'B', name: 'ဆိုင် B (demo)', active: true },
  ];
  const devices = {
    A: [{ user_id: 'demo-a1', device_code: 'A1', active: true, created_at: '2026-11-16T02:00:00Z' },
        { user_id: 'demo-a2', device_code: 'A2', active: true, created_at: '2026-11-16T02:30:00Z' }],
    B: [{ user_id: 'demo-b1', device_code: 'B1', active: true, created_at: '2026-11-21T03:00:00Z' }],
  };
  const results = {}; // date -> {lao, thai, d2}
  const history = [];
  const tickets = [];
  const counters = {};

  // 20 days of sales up to today (Myanmar time); results for every day except today.
  const now = new Date(Date.now() + 6.5 * 3600e3);
  for (let back = 19; back >= 0; back--) {
    const d = new Date(now.getTime() - back * 86400e3);
    const date = ymd(d);
    if (back > 0) results[date] = { lao: digits(4), thai: digits(6), d2: digits(2) };
    const n = 8 + rnd(10);
    for (let i = 0; i < n; i++) {
      const dev = ['A1', 'A2', 'B1'][rnd(3)];
      counters[dev] = (counters[dev] || 0) + 1;
      const lines = [];
      const k = 1 + rnd(3);
      for (let j = 0; j < k; j++) {
        const p = ['lao4d', 'lao3d', 'thai3d', 'thai2up', 'thai2down'][rnd(5)];
        const r = results[date];
        // About 1 in 150 lines hits the draw so the winners list is not empty.
        const hit = r && rnd(150) === 0;
        if (p === 'lao4d') {
          const t = TIERS[rnd(5)];
          const n4 = hit ? digits(2) + r.lao.slice(2) : digits(4);
          lines.push({ p, n: n4, t, b: t, c: t, m: 0, z: TABLE.r4[TIERS.indexOf(t)] });
        } else {
          const nd = p.startsWith('thai2') ? 2 : 3;
          const src = p === 'thai2down' ? 'd2' : p.startsWith('thai') ? 'thai' : 'lao';
          const num = hit ? r[src].slice(-nd) : digits(nd);
          const b = [10, 20, 50, 70, 100][rnd(5)];
          lines.push({ p, n: num, t: null, b, c: Math.round(b * 1.4), m: MULT[p], z: b * MULT[p] });
        }
      }
      tickets.push({
        no: dev + '-' + String(counters[dev]).padStart(6, '0'), shop_code: dev[0], draw_date: date,
        data: { lines, tiers: TIERS, table: TABLE }, paid_at: null, paid_by: null, paid_shop: null,
        voided: rnd(25) === 0,
      });
    }
  }
  // Mark most past winners as paid, some at the other shop.
  for (const t of tickets) {
    const r = results[t.draw_date];
    if (!r || t.voided || !root.LP) continue;
    if (root.LP.evalTicket(t, r).prize > 0 && rnd(4) !== 0) {
      t.paid_at = 1;
      t.paid_shop = rnd(5) === 0 ? (t.shop_code === 'A' ? 'B' : 'A') : t.shop_code;
      t.paid_by = t.paid_shop === t.shop_code ? t.no.split('-')[0] : t.paid_shop + '1';
    }
  }

  const code = () => digits(5).replace(/\d/g, (c) => 'ABCDEFGHJK'[c]) + '-' + digits(5);
  const q = (path) => new URLSearchParams(path.split('?')[1] || '');
  function dateFilter(params) {
    const all = params.getAll('draw_date');
    return (d) => all.every((f) => {
      const [op, v] = [f.slice(0, f.indexOf('.')), decodeURIComponent(f.slice(f.indexOf('.') + 1))];
      return op === 'eq' ? d === v : op === 'gte' ? d >= v : op === 'lte' ? d <= v : true;
    });
  }
  const ok = (data) => ({ code: 200, data });

  function request(method, path, body) {
    const params = q(path);
    const first = !params.get('offset') || params.get('offset') === '0';
    if (path.startsWith('/rest/v1/tickets')) {
      const f = dateFilter(params);
      return ok(first ? tickets.filter((t) => f(t.draw_date)).map((t) => JSON.parse(JSON.stringify(t))) : []);
    }
    if (path.startsWith('/rest/v1/results_history')) {
      const f = dateFilter(params);
      return ok(first ? history.filter((h) => f(h.draw_date)) : []);
    }
    if (path.startsWith('/rest/v1/results') && method === 'GET') {
      const f = dateFilter(params);
      const out = [];
      for (const [d, r] of Object.entries(results)) if (f(d)) for (const [src, value] of Object.entries(r)) out.push({ src, draw_date: d, value });
      return ok(first ? out : []);
    }
    if (path.startsWith('/rest/v1/results') && method === 'POST') {
      const r = (results[body.draw_date] = results[body.draw_date] || {});
      history.unshift({ src: body.src, draw_date: body.draw_date, old_value: r[body.src] || null, new_value: body.value,
        changed_by_device: 'Admin (demo)', changed_at: new Date().toISOString() });
      r[body.src] = body.value;
      return { code: 201, data: null };
    }
    const fn = path.replace('/rest/v1/rpc/', '');
    switch (fn) {
      case 'owner_shops':
        return ok(shops.map((s) => ({ ...s, devices: (devices[s.code] || []).length })));
      case 'owner_devices':
        return ok(devices[body.p_shop] || []);
      case 'owner_new_join_code':
      case 'owner_new_owner_code':
        return ok(code());
      case 'owner_set_shop_active':
        shops.find((s) => s.code === body.p_shop).active = body.p_active;
        return ok(null);
      case 'owner_set_device_active':
        for (const l of Object.values(devices)) for (const d of l) if (d.user_id === body.p_user) d.active = body.p_active;
        return ok(null);
      case 'owner_create_shop': {
        const c = String.fromCharCode(65 + shops.length);
        shops.push({ code: c, name: body.p_name, active: true });
        devices[c] = [];
        return ok({ shop_code: c, join_code: code() });
      }
    }
    return { code: 404, data: null };
  }

  root.DEMO = { request };
})(this);
