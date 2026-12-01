// Same rules as lib/data/logic.dart in the Lottery POS app.
// Sales count the stake the customer actually paid (line.b), not the
// 1.4x amount printed on the voucher (line.c).
(function (root) {
  const PRODUCTS = {
    lao4d: { label: 'လာအို 4D', digits: 4, src: 'lao' },
    lao3d: { label: 'လာအို 3D', digits: 3, src: 'lao' },
    thai3d: { label: 'ထိုင်း 3D', digits: 3, src: 'thai' },
    d2: { label: '2D', digits: 2, src: 'd2' },
    thai2up: { label: 'ထိုင်း 2D ↑', digits: 2, src: 'thai' },
    thai2down: { label: 'ထိုင်း 2D ↓', digits: 2, src: 'd2' },
  };
  const PRIZE_ROWS = [
    ['r4', '(၄) လုံးဒဲ့'], ['b3', 'နောက်(၃)ဒဲ့'], ['f3', 'ရှေ့(၃)ဒဲ့'], ['p4', '(၄)လုံးပြန်'],
    ['pb3', 'နောက်(၃)ပြန်'], ['f2', 'ရှေ့(၂)ဒဲ့'], ['b2', 'နောက်(၂)ဒဲ့'],
  ];
  const sorted = (s) => s.split('').sort().join('');

  function resultFor(p, res) {
    const prod = PRODUCTS[p];
    if (!prod) return null;
    const v = res[prod.src];
    if (v == null || v.length < prod.digits) return null;
    return v.substring(v.length - prod.digits);
  }

  // returns {status: 'pending'|'win'|'lose', prize, why}
  function evalLine(l, data, res) {
    const r = resultFor(l.p, res);
    if (r == null) return { status: 'pending', prize: 0 };
    if (l.p !== 'lao4d') {
      return l.n === r ? { status: 'win', prize: Number(l.z), why: 'ဒဲ့' } : { status: 'lose', prize: 0 };
    }
    const n = l.n;
    const i = (data.tiers || []).indexOf(l.t == null ? -1 : l.t);
    if (i < 0) return { status: 'lose', prize: 0 };
    let best = { status: 'lose', prize: 0 };
    const check = (key, ok) => {
      if (!ok) return;
      const row = (data.table || {})[key];
      const v = Number((row && row[i]) || 0);
      if (v > best.prize) best = { status: 'win', prize: v, why: PRIZE_ROWS.find((e) => e[0] === key)[1] };
    };
    check('r4', n === r);
    check('b3', n.substring(1) === r.substring(1));
    check('f3', n.substring(0, 3) === r.substring(0, 3));
    check('p4', n !== r && sorted(n) === sorted(r));
    check('pb3', n.substring(1) !== r.substring(1) && sorted(n.substring(1)) === sorted(r.substring(1)));
    check('f2', n.substring(0, 2) === r.substring(0, 2));
    check('b2', n.substring(2) === r.substring(2));
    return best;
  }

  function evalTicket(t, res) {
    let pending = false, prize = 0;
    for (const l of t.data.lines) {
      const e = evalLine(l, t.data, res);
      if (e.status === 'pending') pending = true;
      prize += e.prize;
    }
    if (prize > 0) return { status: 'win', prize };
    return { status: pending ? 'pending' : 'lose', prize: 0 };
  }

  const cashOf = (t) => t.data.lines.reduce((a, l) => a + Number(l.b), 0);
  const shownOf = (t) => t.data.lines.reduce((a, l) => a + Number(l.c), 0);
  const deviceOf = (no) => (no.includes('-') ? no.substring(0, no.lastIndexOf('-')) : no);

  function acc() { return { count: 0, sales: 0, due: 0, paid: 0 }; }

  // tickets: rows from the server; resultsByDate: {date: {lao, thai, d2}}
  // Returns {shops: {code: acc}, devices: {code: acc}, days: {date: {shop: acc}}, winners: [...]}
  function summarize(tickets, resultsByDate) {
    const shops = {}, devices = {}, days = {}, winners = [];
    const get = (m, k) => (m[k] = m[k] || acc());
    for (const t of tickets) {
      if (t.voided) continue;
      const res = resultsByDate[t.draw_date] || {};
      const r = evalTicket(t, res);
      const shop = t.shop_code || '?';
      const dev = deviceOf(t.no);
      const day = (days[t.draw_date] = days[t.draw_date] || {});
      for (const a of [get(shops, shop), get(devices, dev), get(day, shop)]) {
        a.count += 1;
        a.sales += cashOf(t);
        a.due += r.prize;
      }
      if (r.prize > 0) {
        winners.push({ no: t.no, shop, date: t.draw_date, prize: r.prize, paid: t.paid_at != null, paidShop: t.paid_shop });
        if (t.paid_at != null) {
          const ps = t.paid_shop || shop;
          get(shops, ps).paid += r.prize;
          get(day, ps).paid += r.prize;
          get(devices, t.paid_by ? String(t.paid_by).split(' ')[0] : dev).paid += r.prize;
        }
      }
    }
    return { shops, devices, days, winners };
  }

  function total(m) {
    const t = acc();
    for (const a of Object.values(m)) { t.count += a.count; t.sales += a.sales; t.due += a.due; t.paid += a.paid; }
    return t;
  }

  const api = { PRODUCTS, evalLine, evalTicket, summarize, total, cashOf, shownOf, deviceOf };
  if (typeof module !== 'undefined') module.exports = api; else root.LP = api;
})(this);
