/* Paisa shared logic.
 * Runs in the browser (window.PaisaLogic) and in Google Apps Script (global PaisaLogic).
 * Plain ES5-friendly code, no imports, no DOM.
 */
(function (root) {
  'use strict';
  var DAY = 86400000;

  // ---------- small helpers ----------
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function sod(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function dim(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function onDay(y, m, day) {
    while (m < 0) { m += 12; y--; }
    while (m > 11) { m -= 12; y++; }
    return new Date(y, m, Math.min(day || 1, dim(y, m)));
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { d = new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function between(ts, start, endIncl) { var t = new Date(ts); return t >= start && t < addDays(endIncl, 1); }
  function daysBetween(a, b) { return Math.round((sod(b) - sod(a)) / DAY); }
  function sum(list, key) {
    var s = 0; (list || []).forEach(function (x) { s += +(key ? x[key] : x.amount) || 0; }); return s;
  }
  function sumObj(o) { var s = 0; Object.keys(o || {}).forEach(function (k) { s += +o[k] || 0; }); return s; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function byTs(a, b) { return new Date(a.ts) - new Date(b.ts); }
  function round(n) { return Math.round(n || 0); }
  function money(n) {
    n = Math.round(+n || 0);
    var s = String(Math.abs(n)), last = s.slice(-3), rest = s.slice(0, -3);
    if (rest) last = ',' + last;
    return (n < 0 ? '-' : '') + '₹' + rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + last;
  }

  // ---------- defaults ----------
  var SPEND_CATEGORIES = ['Food', 'Groceries', 'Shopping', 'Travel', 'Fuel', 'Health', 'Fun', 'Bills', 'Other'];
  var ALL_CATEGORIES = SPEND_CATEGORIES.concat(['Rent', 'EMI', 'Subscriptions', 'Education', 'Gifts', 'Income', 'Card bill', 'Transfer', 'Investments']);

  var DEFAULT_RULES = [
    ['instamart', 'Swiggy Instamart', 'Groceries'], ['swiggy', 'Swiggy', 'Food'], ['zomato', 'Zomato', 'Food'],
    ['blinkit', 'Blinkit', 'Groceries'], ['grofers', 'Blinkit', 'Groceries'], ['zepto', 'Zepto', 'Groceries'],
    ['bigbasket', 'BigBasket', 'Groceries'], ['bbnow', 'BigBasket', 'Groceries'],
    ['ownly', 'Ownly', 'Food'], ['toing', 'Toing', 'Food'],
    ['amazon', 'Amazon', 'Shopping'], ['amzn', 'Amazon', 'Shopping'], ['flipkart', 'Flipkart', 'Shopping'],
    ['myntra', 'Myntra', 'Shopping'], ['ajio', 'Ajio', 'Shopping'], ['nykaa', 'Nykaa', 'Shopping'],
    ['tatacliq', 'Tata CLiQ', 'Shopping'], ['meesho', 'Meesho', 'Shopping'],
    ['uber', 'Uber', 'Travel'], ['olacabs', 'Ola', 'Travel'], ['rapido', 'Rapido', 'Travel'], ['irctc', 'IRCTC', 'Travel'],
    ['makemytrip', 'MakeMyTrip', 'Travel'], ['cleartrip', 'Cleartrip', 'Travel'], ['indigo', 'IndiGo', 'Travel'],
    ['netflix', 'Netflix', 'Subscriptions'], ['spotify', 'Spotify', 'Subscriptions'], ['hotstar', 'JioHotstar', 'Subscriptions'],
    ['youtube', 'YouTube', 'Subscriptions'], ['primevideo', 'Prime Video', 'Subscriptions'], ['googleone', 'Google One', 'Subscriptions'],
    ['sonyliv', 'Sony LIV', 'Subscriptions'], ['bookmyshow', 'BookMyShow', 'Fun'], ['pvr', 'PVR', 'Fun'], ['inox', 'INOX', 'Fun'],
    ['cultfit', 'Cult.fit', 'Health'], ['pharmeasy', 'PharmEasy', 'Health'], ['apollo', 'Apollo', 'Health'],
    ['netmeds', 'Netmeds', 'Health'], ['tata1mg', 'Tata 1mg', 'Health'],
    ['airtel', 'Airtel', 'Bills'], ['jio', 'Jio', 'Bills'], ['bescom', 'BESCOM', 'Bills'], ['electricity', 'Electricity', 'Bills'],
    ['hpcl', 'HPCL', 'Fuel'], ['bpcl', 'BPCL', 'Fuel'], ['indianoil', 'Indian Oil', 'Fuel'], ['iocl', 'Indian Oil', 'Fuel'],
    ['salary', 'Salary', 'Income']
  ].map(function (r) { return { match: r[0], merchant: r[1], category: r[2] }; });

  // Card rules as of Dec 2026. Every number is editable in the app.
  function defaultCards() {
    return [
      {
        id: 'millennia', name: 'HDFC Millennia', short: 'Millennia', on: true, last4: '', limit: 0,
        statementDay: 20, dueDay: 10, upi: false, color: '#1d4ea3', annualFee: 1000, feeWaiver: 100000, emi: true,
        rewards: {
          groups: [{ id: 'p5', label: '5% partners', rate: 5, cap: 1000, period: 'month',
            merchants: ['amazon', 'bookmyshow', 'cult', 'flipkart', 'myntra', 'sonyliv', 'swiggy', 'tatacliq', 'uber', 'zomato'] }],
          base: { rate: 1, cap: 1000, period: 'month' },
          exclude: ['Fuel', 'Rent', 'EMI', 'Card bill', 'Transfer', 'Investments', 'Wallet'],
          milestone: { spend: 100000, period: 'quarter', value: 1000, label: '₹1,000 voucher' },
          noRewardOnEmi: true
        }
      },
      {
        id: 'flipkart', name: 'Flipkart Axis', short: 'Flipkart Axis', on: true, last4: '', limit: 0,
        statementDay: 15, dueDay: 5, upi: false, color: '#8a1538', annualFee: 500, feeWaiver: 350000, emi: true,
        rewards: {
          groups: [
            { id: 'myntra', label: 'Myntra 7.5%', rate: 7.5, cap: 4000, period: 'quarter', merchants: ['myntra'] },
            { id: 'fk', label: 'Flipkart 5%', rate: 5, cap: 4000, period: 'quarter', merchants: ['flipkart'] },
            { id: 'ct', label: 'Cleartrip 5%', rate: 5, cap: 4000, period: 'quarter', merchants: ['cleartrip'] },
            { id: 'p4', label: '4% partners', rate: 4, cap: 0, period: 'month', merchants: ['swiggy', 'uber', 'pvr', 'cult', 'fitpass'] }
          ],
          base: { rate: 1, cap: 0, period: 'month' },
          exclude: ['Fuel', 'Rent', 'EMI', 'Card bill', 'Transfer', 'Investments', 'Wallet', 'Education']
        }
      },
      {
        id: 'flex', name: 'Google Pay Flex', short: 'Flex', on: true, last4: '', limit: 0,
        statementDay: 1, dueDay: 20, upi: true, color: '#1e8e3e', annualFee: 0, feeWaiver: 0, googleOne: true, emi: true,
        rewards: {
          groups: [],
          tier: { threshold: 15000, period: 'cycle', low: 1.6, high: 3.2, lowNoOne: 0.8, highNoOne: 1.6 },
          exclude: ['Rent', 'EMI', 'Card bill', 'Transfer', 'Investments', 'Wallet']
        }
      }
    ];
  }

  function defaultConfig() {
    return {
      version: 1,
      profile: { name: '' },
      income: { salary: 0, salaryDay: 1, other: [] },
      fixed: [], emis: [], subscriptions: [],
      savings: { monthly: 0 },
      goals: [],
      budgets: {},
      categories: ALL_CATEGORIES.slice(),
      spendCategories: SPEND_CATEGORIES.slice(),
      logic: {
        committedCategories: ['Rent', 'EMI', 'Subscriptions'],
        ignoredCategories: ['Card bill', 'Transfer', 'Investments'],
        minDaily: 100
      },
      alerts: { bigSpend: 5000, categoryWarnPct: 90 },
      rules: DEFAULT_RULES.map(function (r) { return { match: r.match, merchant: r.merchant, category: r.category }; }),
      accounts: [],
      cards: defaultCards(),
      widgets: [{ id: 'w1', type: 'safe' }, { id: 'w2', type: 'bills' }, { id: 'w3', type: 'today' }],
      emiDefaults: { rate: 16, fee: 199 },
      gmail: { query: '' }
    };
  }

  // ---------- budget period ----------
  function period(now, startDay) {
    startDay = +startDay || 1;
    var d = sod(now), y = d.getFullYear(), m = d.getMonth();
    var start = onDay(y, m, startDay);
    if (d < start) start = onDay(y, m - 1, startDay);
    var end = addDays(onDay(start.getFullYear(), start.getMonth() + 1, startDay), -1);
    return { start: start, end: end };
  }

  // ---------- card cycles ----------
  function cardCycle(date, sday) {
    sday = +sday || 1;
    var d = sod(date), y = d.getFullYear(), m = d.getMonth();
    var st = onDay(y, m, sday);
    if (d > st) st = onDay(y, m + 1, sday);
    var prev = onDay(st.getFullYear(), st.getMonth() - 1, sday);
    return { start: addDays(prev, 1), end: st, statement: st };
  }
  function dueAfter(stmt, dday) {
    var due = onDay(stmt.getFullYear(), stmt.getMonth(), +dday || 1);
    if (due <= stmt) due = onDay(stmt.getFullYear(), stmt.getMonth() + 1, +dday || 1);
    return due;
  }
  function freeDays(card, date) {
    var c = cardCycle(date, card.statementDay);
    return daysBetween(date, dueAfter(c.statement, card.dueDay));
  }
  function windowFor(card, per, date) {
    var d = sod(date);
    if (per === 'cycle') { var c = cardCycle(d, card.statementDay); return { start: c.start, end: c.end }; }
    if (per === 'quarter') {
      var c2 = cardCycle(d, card.statementDay), sm = c2.statement.getMonth(), q0 = sm - (sm % 3), yy = c2.statement.getFullYear();
      var qs = cardCycle(onDay(yy, q0, card.statementDay), card.statementDay).start;
      return { start: qs, end: onDay(yy, q0 + 2, card.statementDay) };
    }
    if (per === 'year') return { start: new Date(d.getFullYear(), 0, 1), end: new Date(d.getFullYear(), 11, 31) };
    return { start: new Date(d.getFullYear(), d.getMonth(), 1), end: new Date(d.getFullYear(), d.getMonth() + 1, 0) };
  }

  // ---------- rules / categories ----------
  function matchRule(cfg, text) {
    var k = norm(text); if (!k) return null;
    var rs = (cfg && cfg.rules) || [];
    for (var i = 0; i < rs.length; i++) if (rs[i].match && k.indexOf(norm(rs[i].match)) >= 0) return rs[i];
    return null;
  }
  function categorize(cfg, merchant) { var r = matchRule(cfg, merchant); return r ? r.category : 'Other'; }
  function cardByLast4(cfg, last4) {
    if (!last4) return null;
    var cs = (cfg && cfg.cards) || [];
    for (var i = 0; i < cs.length; i++) if (cs[i].last4 && String(cs[i].last4) === String(last4)) return cs[i];
    return null;
  }
  function enrich(cfg, t) {
    var rule = matchRule(cfg, (t.merchant || '') + ' ' + (t.vpa || ''));
    if (rule) {
      if (rule.merchant) t.merchant = rule.merchant;
      if (rule.category && !t.userCategory) t.category = rule.category;
    }
    if (!t.category) t.category = t.dir === 'in' ? 'Income' : 'Other';
    if (!t.card && t.last4) {
      var c = cardByLast4(cfg, t.last4);
      if (c) { t.card = c.id; if (!t.mode || t.mode === 'bank') t.mode = 'card'; }
    }
    return t;
  }

  // ---------- spending ----------
  function L(cfg) { return cfg.logic || {}; }
  function isVariable(t, cfg) {
    var l = L(cfg);
    return (l.committedCategories || []).indexOf(t.category) < 0 &&
      (l.ignoredCategories || []).indexOf(t.category) < 0 && !t.excluded && t.kind !== 'bill';
  }
  function netSpend(list, cfg) {
    var s = 0;
    list.forEach(function (t) {
      if (!isVariable(t, cfg)) return;
      if (t.dir === 'out') s += +t.amount || 0;
      else if (t.dir === 'in' && t.category !== 'Income') s -= +t.amount || 0;
    });
    return s;
  }
  function plannedIncome(cfg) { return (+cfg.income.salary || 0) + sum(cfg.income.other); }
  function activeEmis(cfg) { return (cfg.emis || []).filter(function (e) { return e.monthsLeft == null || +e.monthsLeft > 0; }); }
  function committedTotal(cfg) { return sum(cfg.fixed) + sum(activeEmis(cfg)) + sum(cfg.subscriptions); }
  function spendable(cfg) { return plannedIncome(cfg) - committedTotal(cfg) - (+(cfg.savings && cfg.savings.monthly) || 0); }

  function summary(cfg, txns, now) {
    now = now || new Date();
    var p = period(now, cfg.income.salaryDay);
    var inP = txns.filter(function (t) { return between(t.ts, p.start, p.end); });
    var today = sod(now);
    var todayList = inP.filter(function (t) { return sod(t.ts).getTime() === today.getTime(); });
    var budgetFull = spendable(cfg), budget = budgetFull, partial = false;
    // First month: if tracking started mid-month and nothing older was imported, count only the days since then.
    if (cfg.startedAt) {
      var st = sod(cfg.startedAt);
      if (st > p.start && st <= p.end && !inP.some(function (t) { return new Date(t.ts) < st; })) {
        budget = budgetFull * (daysBetween(st, p.end) + 1) / (daysBetween(p.start, p.end) + 1);
        partial = true;
      }
    }
    var spent = netSpend(inP, cfg), spentToday = netSpend(todayList, cfg);
    var daysLeft = Math.max(1, daysBetween(today, p.end) + 1);
    var perDay = (budget - (spent - spentToday)) / daysLeft;
    var byCat = {};
    inP.forEach(function (t) {
      if (!isVariable(t, cfg)) return;
      var v = t.dir === 'out' ? +t.amount : (t.category !== 'Income' ? -t.amount : 0);
      if (v) byCat[t.category] = (byCat[t.category] || 0) + v;
    });
    return {
      period: p, budget: budget, budgetFull: budgetFull, partial: partial, factor: budgetFull > 0 ? budget / budgetFull : 1,
      startedAt: partial ? sod(cfg.startedAt) : null, spent: spent, left: budget - spent, daysLeft: daysLeft,
      perDay: perDay, safeToday: perDay - spentToday, spentToday: spentToday, byCat: byCat,
      income: sum(inP.filter(function (t) { return t.dir === 'in' && t.category === 'Income'; })),
      plannedIncome: plannedIncome(cfg), committed: committedTotal(cfg),
      savings: +(cfg.savings && cfg.savings.monthly) || 0, today: todayList, inPeriod: inP
    };
  }

  function typicalSpend(cfg, txns, now) {
    var p = period(now, cfg.income.salaryDay), s = p.start, vals = [];
    for (var i = 0; i < 3; i++) {
      var pp = period(addDays(s, -1), cfg.income.salaryDay);
      var list = txns.filter(function (t) { return between(t.ts, pp.start, pp.end); });
      if (list.length >= 5) vals.push(netSpend(list, cfg));
      s = pp.start;
    }
    if (vals.length) return vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
    var b = sumObj(cfg.budgets);
    return b > 0 ? b : spendable(cfg) * 0.9;
  }

  // ---------- rewards ----------
  function groupFor(card, t) {
    var g = (card.rewards && card.rewards.groups) || [], k = norm(t.merchant);
    if (!k) return null;
    for (var i = 0; i < g.length; i++) {
      var ms = g[i].merchants || [];
      for (var j = 0; j < ms.length; j++) if (ms[j] && k.indexOf(norm(ms[j])) >= 0) return g[i];
    }
    return null;
  }
  function excludedFor(card, t) {
    var ex = (card.rewards && card.rewards.exclude) || [];
    if (ex.indexOf(t.category) >= 0) return true;
    if (t.mode === 'wallet' && ex.indexOf('Wallet') >= 0) return true;
    if (t.emi && card.rewards && card.rewards.noRewardOnEmi) return true;
    return false;
  }
  function tierRates(card) {
    var tr = card.rewards.tier;
    return card.googleOne === false ? { low: tr.lowNoOne, high: tr.highNoOne } : { low: tr.low, high: tr.high };
  }
  function cardOut(card, txns, w) {
    return txns.filter(function (t) { return t.card === card.id && t.dir === 'out' && t.kind !== 'bill' && between(t.ts, w.start, w.end); });
  }
  function earnedIn(card, list, g) {
    var s = 0, base = (card.rewards && card.rewards.base) || { rate: 0 };
    list.forEach(function (t) {
      if (excludedFor(card, t)) return;
      var tg = groupFor(card, t);
      if ((g && tg && tg.id === g.id) || (!g && !tg)) s += t.amount * (g ? g.rate : base.rate) / 100;
    });
    return s;
  }
  function rewardFor(card, t, txns, now) {
    var r = card.rewards || {}, res = { value: 0, rate: 0, label: '', capLeft: null, note: '' };
    if (excludedFor(card, t)) { res.note = t.emi ? 'No reward on EMI' : 'No reward on ' + (t.category || 'this'); return res; }
    var g = groupFor(card, t);
    if (g) {
      var raw = t.amount * g.rate / 100; res.rate = g.rate; res.label = g.label;
      if (+g.cap > 0) {
        var used = Math.min(g.cap, earnedIn(card, cardOut(card, txns, windowFor(card, g.period, now)), g));
        var left = Math.max(0, g.cap - used); res.capLeft = left; res.value = Math.min(raw, left);
        if (raw > left) res.note = left > 0 ? 'Cap almost used' : 'Cap used up';
      } else res.value = raw;
    } else if (r.tier) {
      var cyc = 0;
      cardOut(card, txns, windowFor(card, r.tier.period || 'cycle', now)).forEach(function (x) { if (!excludedFor(card, x)) cyc += +x.amount; });
      var tr = tierRates(card), after = cyc + t.amount, rate = after >= r.tier.threshold ? tr.high : tr.low;
      res.rate = rate; res.value = t.amount * rate / 100; res.label = rate === tr.high ? 'High tier' : 'Low tier';
      if (cyc < r.tier.threshold && after >= r.tier.threshold) {
        res.value += cyc * (tr.high - tr.low) / 100; res.note = 'Unlocks ' + tr.high + '% on the whole cycle';
      } else if (after < r.tier.threshold) res.note = money(r.tier.threshold - after) + ' more for ' + tr.high + '%';
      res.cycleSpend = cyc;
    } else {
      var b = r.base || { rate: 0 }, rawb = t.amount * b.rate / 100; res.rate = b.rate; res.label = 'Other spends';
      if (+b.cap > 0) {
        var usedb = Math.min(b.cap, earnedIn(card, cardOut(card, txns, windowFor(card, b.period, now)), null));
        var leftb = Math.max(0, b.cap - usedb); res.capLeft = leftb; res.value = Math.min(rawb, leftb);
        if (rawb > leftb) res.note = 'Cap used up';
      } else res.value = rawb;
    }
    res.value = Math.round(res.value * 100) / 100;
    return res;
  }
  function rewardOfLogged(cfg, t, txns) {
    if (!t.card || t.dir !== 'out') return null;
    var card = (cfg.cards || []).filter(function (c) { return c.id === t.card; })[0];
    if (!card) return null;
    var before = txns.filter(function (x) { return x.id !== t.id && new Date(x.ts) < new Date(t.ts); });
    var r = rewardFor(card, t, before, t.ts);
    if (r.note && r.note.indexOf('Unlocks') === 0) r.value = Math.round(t.amount * r.rate) / 100;
    return r;
  }
  function cardStatus(card, txns, now) {
    var today = sod(now || new Date()), sd = card.statementDay || 1;
    var cyc = cardCycle(today, sd), prevStmt = addDays(cyc.start, -1), prevCyc = cardCycle(prevStmt, sd);
    var mine = txns.filter(function (t) { return t.card === card.id; });
    function net(list) {
      var s = 0;
      list.forEach(function (t) { if (t.kind === 'bill' || t.category === 'Card bill') return; s += t.dir === 'out' ? +t.amount : -t.amount; });
      return s;
    }
    var unbilled = net(mine.filter(function (t) { return between(t.ts, cyc.start, today); }));
    var bills = mine.filter(function (t) { return t.kind === 'bill' && new Date(t.ts) > prevStmt; }).sort(byTs);
    var billRec = bills[bills.length - 1];
    var bill = billRec ? +billRec.amount : Math.max(0, net(mine.filter(function (t) { return between(t.ts, prevCyc.start, prevCyc.end); })));
    var due = billRec && billRec.due ? sod(billRec.due) : dueAfter(prevStmt, card.dueDay);
    var paidAmt = sum(mine.filter(function (t) { return t.category === 'Card bill' && t.kind !== 'bill' && new Date(t.ts) > prevStmt; }));
    var paid = card.paidFor === ymd(prevStmt) || paidAmt >= bill - 1;
    var owe = paid ? 0 : Math.max(0, bill - paidAmt);
    var used = Math.max(0, unbilled) + owe, limit = +card.limit || 0;
    return {
      cycle: cyc, statement: prevStmt, statementKey: ymd(prevStmt), bill: round(bill), due: due,
      dueIn: daysBetween(today, due), paid: paid, owe: round(owe), unbilled: round(unbilled), used: round(used),
      limit: limit, usedPct: limit ? used / limit : 0, available: limit ? limit - used : null
    };
  }
  function bestCards(cfg, q, txns, now) {
    now = now || new Date();
    var t = { merchant: q.merchant || '', amount: +q.amount || 0, category: q.category || categorize(cfg, q.merchant),
      dir: 'out', mode: q.mode === 'upi' ? 'upi' : 'card', emi: !!q.emi };
    return (cfg.cards || []).filter(function (c) { return c.on; }).map(function (c) {
      var res;
      if (q.mode === 'upi' && !c.upi) res = { value: 0, rate: 0, blocked: true, note: 'Not on UPI' };
      else res = rewardFor(c, t, txns, now);
      res.card = c;
      res.freeDays = c.statementDay ? freeDays(c, now) : null;
      if (c.limit) { var st = cardStatus(c, txns, now); if (st.available != null && st.available < t.amount) res.note = (res.note ? res.note + ' · ' : '') + 'Limit low'; res.lowLimit = st.available < t.amount; }
      return res;
    }).sort(function (a, b) {
      if (!!a.blocked !== !!b.blocked) return a.blocked ? 1 : -1;
      if (!!a.lowLimit !== !!b.lowLimit) return a.lowLimit ? 1 : -1;
      if (b.value !== a.value) return b.value - a.value;
      return (b.freeDays || 0) - (a.freeDays || 0);
    });
  }
  function feeStatus(card, txns, now) {
    if (!card.annualFee || !card.feeWaiver) return null;
    var y = new Date(now || new Date()).getFullYear(), spent = 0;
    txns.forEach(function (t) {
      if (t.card === card.id && t.dir === 'out' && t.kind !== 'bill' && new Date(t.ts).getFullYear() === y && !excludedFor(card, t)) spent += +t.amount;
    });
    return { spent: round(spent), target: card.feeWaiver, left: Math.max(0, card.feeWaiver - spent), fee: card.annualFee };
  }
  function milestoneStatus(card, txns, now) {
    var m = card.rewards && card.rewards.milestone; if (!m) return null;
    var w = windowFor(card, m.period || 'quarter', now || new Date()), s = 0;
    cardOut(card, txns, w).forEach(function (t) { if (!excludedFor(card, t)) s += +t.amount; });
    return { spent: round(s), target: m.spend, left: Math.max(0, m.spend - s), label: m.label, ends: w.end };
  }

  // ---------- EMI and afford ----------
  function emiPlan(amount, months, rate, fee, noCost) {
    var r = (+rate || 0) / 1200, n = +months || 1;
    var emi = r ? amount * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1) : amount / n;
    var interest = emi * n - amount, gstInt = 0.18 * interest, f = +fee || 0;
    var monthly = (noCost ? amount / n : emi) + gstInt / n;
    var extra = (noCost ? 0 : interest) + gstInt + f * 1.18;
    return { months: n, monthly: round(monthly), extra: round(extra), total: round(amount + extra),
      interest: round(noCost ? 0 : interest), gst: round(gstInt + f * 0.18), fee: f, noCost: !!noCost };
  }
  function afford(cfg, txns, now, amount, opt) {
    opt = opt || {}; amount = +amount || 0; now = now || new Date();
    var s = summary(cfg, txns, now);
    var buffer = s.daysLeft * (+L(cfg).minDaily || 0);
    var after = s.left - amount;
    var cash = { leftAfter: round(after), perDayAfter: round(after / s.daysLeft),
      verdict: after >= buffer ? 'yes' : after >= 0 ? 'tight' : 'no' };
    var saved = sum(cfg.goals, 'saved');
    if (after < 0 && saved >= -after) cash.fromSavings = round(-after);
    var room = s.budgetFull - typicalSpend(cfg, txns, now);
    var months = opt.months ? [+opt.months] : [3, 6, 9, 12];
    var emis = months.map(function (n) {
      var pl = emiPlan(amount, n, cfg.emiDefaults.rate, cfg.emiDefaults.fee, opt.noCost);
      pl.verdict = pl.monthly <= room ? 'yes' : pl.monthly <= room + s.savings ? 'tight' : 'no';
      return pl;
    });
    var cards = bestCards(cfg, { merchant: opt.merchant || '', amount: amount, mode: opt.mode || 'online' }, txns, now);
    return { amount: amount, cash: cash, emis: emis, room: round(room), summary: s, best: cards[0] || null, cards: cards };
  }

  // ---------- bills, repeat charges, odd spends ----------
  function nextOn(day, now) {
    var d = sod(now), x = onDay(d.getFullYear(), d.getMonth(), +day || 1);
    if (x < d) x = onDay(d.getFullYear(), d.getMonth() + 1, +day || 1);
    return x;
  }
  function paidThisPeriod(cfg, txns, now, item) {
    var p = period(now, cfg.income.salaryDay), k = norm(item.name);
    return txns.some(function (t) {
      if (t.dir !== 'out' || !between(t.ts, p.start, p.end)) return false;
      var nameHit = k && norm(t.merchant).indexOf(k) >= 0;
      var amtHit = Math.abs(t.amount - item.amount) <= Math.max(5, item.amount * 0.05);
      return nameHit && amtHit || (item.category && t.category === item.category && amtHit);
    });
  }
  function upcomingBills(cfg, txns, now, days) {
    now = now || new Date(); days = days || 10;
    var out = [];
    (cfg.cards || []).filter(function (c) { return c.on; }).forEach(function (c) {
      var st = cardStatus(c, txns, now);
      if (st.owe > 0) out.push({ kind: 'card', id: c.id, name: c.short || c.name, amount: st.owe, date: st.due, dueIn: st.dueIn });
    });
    [['fixed', cfg.fixed], ['emi', activeEmis(cfg)], ['sub', cfg.subscriptions]].forEach(function (pair) {
      (pair[1] || []).forEach(function (it) {
        if (!it.day) return;
        if (paidThisPeriod(cfg, txns, now, it)) return;
        var d = nextOn(it.day, now);
        out.push({ kind: pair[0], id: it.id, name: it.name, amount: +it.amount || 0, date: d, dueIn: daysBetween(now, d) });
      });
    });
    return out.filter(function (b) { return b.dueIn <= days; }).sort(function (a, b) { return a.dueIn - b.dueIn; });
  }
  function recurring(cfg, txns) {
    var byM = {};
    txns.forEach(function (t) {
      if (t.dir !== 'out' || !t.merchant || t.kind === 'bill') return;
      if ((L(cfg).ignoredCategories || []).indexOf(t.category) >= 0) return;
      var k = norm(t.merchant); (byM[k] = byM[k] || []).push(t);
    });
    var out = [];
    Object.keys(byM).forEach(function (k) {
      var l = byM[k].sort(byTs), months = {};
      l.forEach(function (t) { var d = new Date(t.ts), mk = d.getFullYear() * 12 + d.getMonth(); (months[mk] = months[mk] || []).push(t); });
      var keys = Object.keys(months).map(Number).sort(function (a, b) { return a - b; });
      if (keys.length < 2 || l.length / keys.length > 2) return;
      var a = keys[keys.length - 2], b = keys[keys.length - 1];
      if (b - a !== 1) return;
      var prev = months[a][months[a].length - 1], last = months[b][months[b].length - 1];
      if (Math.abs(last.amount - prev.amount) > Math.max(5, 0.1 * prev.amount)) return;
      if (Math.abs(new Date(last.ts).getDate() - new Date(prev.ts).getDate()) > 5) return;
      out.push({ merchant: last.merchant, amount: last.amount, day: new Date(last.ts).getDate(), card: last.card, category: last.category });
    });
    return out.sort(function (a, b) { return b.amount - a.amount; });
  }
  function oddSpends(cfg, txns, now) {
    var since = addDays(sod(now || new Date()), -7), res = [];
    txns.forEach(function (t) {
      if (t.dir !== 'out' || t.kind === 'bill' || t.dismissOdd || new Date(t.ts) < since) return;
      var why = null;
      var dup = t.merchant && txns.some(function (x) {
        return x.id !== t.id && x.dir === 'out' && norm(x.merchant) === norm(t.merchant) &&
          Math.abs(x.amount - t.amount) < 1 && Math.abs(new Date(x.ts) - new Date(t.ts)) < DAY;
      });
      if (dup) why = 'Same charge twice?';
      else if (cfg.alerts && cfg.alerts.bigSpend && t.amount >= cfg.alerts.bigSpend) why = 'Big spend';
      else {
        var hist = txns.filter(function (x) { return x.category === t.category && x.dir === 'out' && x.id !== t.id; })
          .map(function (x) { return +x.amount; }).sort(function (a, b) { return a - b; });
        if (hist.length >= 6 && t.amount > 4 * hist[Math.floor(hist.length / 2)] && t.amount > 1000) why = 'Much more than usual';
      }
      if (why) res.push({ t: t, why: why });
    });
    return res;
  }
  function pendingRefunds(txns) {
    return txns.filter(function (t) {
      if (t.refund !== 'expected') return false;
      return !txns.some(function (x) {
        return x.dir === 'in' && new Date(x.ts) > new Date(t.ts) && norm(x.merchant) === norm(t.merchant) &&
          Math.abs(x.amount - t.amount) <= Math.max(2, t.amount * 0.02);
      });
    });
  }
  function owed(txns) {
    var by = {};
    txns.forEach(function (t) {
      (t.split || []).forEach(function (s) {
        if (s.settled) return;
        var k = s.person || 'Someone';
        by[k] = by[k] || { person: k, amount: 0, items: [] };
        by[k].amount += +s.amount || 0; by[k].items.push({ txn: t.id, amount: +s.amount, merchant: t.merchant, ts: t.ts });
      });
    });
    return Object.keys(by).map(function (k) { by[k].amount = round(by[k].amount); return by[k]; })
      .sort(function (a, b) { return b.amount - a.amount; });
  }
  function report(cfg, txns, now) {
    var s = summary(cfg, txns, now);
    var pp = period(addDays(s.period.start, -1), cfg.income.salaryDay);
    var prev = summary(cfg, txns, pp.end);
    var top = {};
    s.inPeriod.forEach(function (t) { if (t.dir === 'out' && isVariable(t, cfg) && t.merchant) top[t.merchant] = (top[t.merchant] || 0) + +t.amount; });
    var topList = Object.keys(top).map(function (k) { return { merchant: k, amount: round(top[k]) }; })
      .sort(function (a, b) { return b.amount - a.amount; }).slice(0, 5);
    var cats = {};
    Object.keys(s.byCat).concat(Object.keys(prev.byCat)).forEach(function (c) { cats[c] = 1; });
    var rows = Object.keys(cats).map(function (c) { return { category: c, now: round(s.byCat[c] || 0), before: round(prev.byCat[c] || 0) }; })
      .sort(function (a, b) { return b.now - a.now; });
    return { now: round(s.spent), before: round(prev.spent), rows: rows, top: topList, period: s.period, prevPeriod: pp };
  }
  function widgetValue(cfg, txns, now, w) {
    var range;
    if (w.period === 'today') range = { start: sod(now), end: sod(now) };
    else if (w.period === 'week') range = { start: addDays(sod(now), -6), end: sod(now) };
    else range = period(now, cfg.income.salaryDay);
    var list = txns.filter(function (t) {
      return between(t.ts, range.start, range.end) && t.dir === (w.dir || 'out') && t.kind !== 'bill' &&
        (!w.category || t.category === w.category) &&
        (!w.merchant || norm(t.merchant).indexOf(norm(w.merchant)) >= 0) &&
        (!w.card || t.card === w.card);
    });
    return w.metric === 'count' ? list.length : round(sum(list));
  }

  // ---------- SMS / email text reader (no AI) ----------
  var MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function dateIn(text) {
    var m = text.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = text.match(/\b(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\b/);
    if (m) { var y = +m[3]; if (y < 100) y += 2000; return new Date(y, +m[2] - 1, +m[1]); }
    m = text.match(/\b(\d{1,2})[- ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[- ,]*(\d{2,4})?/i);
    if (m) { var yy = m[3] ? +m[3] : new Date().getFullYear(); if (yy < 100) yy += 2000; return new Date(yy, MONTHS[m[2].toLowerCase()], +m[1]); }
    return null;
  }
  function cleanMerchant(s) {
    if (!s) return '';
    s = s.replace(/^(?:vpa\s+)/i, '')
      .replace(/^(?:raz\*|razp\*|razorpay\*?|payu\*?|ccavenue\*?|paytm\*|bd[-*]|ind\*|pyu\*|cf\*|easebuzz\*?)/i, '')
      .replace(/@[\w.]+$/, '')
      .replace(/\b(pvt|private|ltd|limited|technologies|india|internet|retail|marketplace|payments?)\b\.?/gi, ' ')
      .replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^\d+$/.test(s)) return '';
    return s.replace(/\b\w/g, function (c) { return c.toUpperCase(); }).slice(0, 40);
  }
  function parseMessage(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return { kind: 'ignore', why: 'empty' };
    if (/\b(otp|one[- ]time password|verification code)\b/i.test(t)) return { kind: 'ignore', why: 'otp' };
    if (/\b(declined|failed|unsuccessful|could not be processed)\b/i.test(t)) return { kind: 'ignore', why: 'failed' };
    var am = t.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (!am) return { kind: 'ignore', why: 'no amount' };
    var amount = parseFloat(am[1].replace(/,/g, ''));
    var l4 = t.match(/(?:card|a\/c|acct|account|ac)\s*(?:no\.?|number|ending(?:\s+(?:with|in))?)?\s*[:\-]?\s*[xX*]*\s*(\d{4})\b/i);
    var last4 = l4 ? l4[1] : null;
    var hasMove = /(debited|spent|paid|sent|withdrawn|purchase|txn of|transaction of|deducted|credited|received|deposited|refund|reversed)/i.test(t);
    if (/(statement|total (amount )?due|min(imum)? (amt|amount) due|payment due|is due)/i.test(t) &&
        !/(debited|spent|credited|received)/i.test(t)) {
      var d = dateIn(t.replace(/^.*?due/i, ''));
      return { kind: 'bill', amount: amount, last4: last4, due: d ? ymd(d) : null };
    }
    if (/(will be debited|requested|collect request|has requested|e-?mandate|autopay (set|registered)|scheduled)/i.test(t) || !hasMove)
      return { kind: 'ignore', why: 'not a payment' };
    var outI = t.search(/(debited|spent|paid|sent|withdrawn|purchase|txn of|transaction of|deducted)/i);
    var inI = t.search(/(credited|received|deposited|refund|reversed)/i);
    var dir = outI >= 0 && (inI < 0 || outI < inI) ? 'out' : 'in';
    var merchant = '', m;
    var stop = '(?=\\s+on\\s|\\s+via\\s|\\.\\s|\\.$|,|\\s+ref|\\s*\\(|\\s+avl|\\s+avbl|\\s+upi|\\s+is\\s|\\s+for\\s|\\s+info|$)';
    if ((m = t.match(new RegExp('\\bat\\s+([A-Za-z0-9][A-Za-z0-9 &*._\'\\/-]{1,40}?)' + stop, 'i')))) merchant = m[1];
    else if ((m = t.match(/vpa\s+([\w.\-]+@[\w]+)/i))) merchant = m[1].split('@')[0];
    else if (dir === 'out' && (m = t.match(new RegExp('\\bto\\s+(?!your|a\\/c|ac\\b|account)([A-Za-z0-9][A-Za-z0-9 &*._@\'\\/-]{1,40}?)' + stop, 'i')))) merchant = m[1];
    else if (dir === 'in' && (m = t.match(new RegExp('\\b(?:from|by)\\s+(?!your|a\\/c|account)([A-Za-z0-9][A-Za-z0-9 &*._@\'\\/-]{1,40}?)' + stop, 'i')))) merchant = m[1];
    var vpa = (t.match(/([\w.\-]+@[a-z]+)\b/i) || [])[1] || '';
    var ref = (t.match(/(?:upi\s*)?(?:ref(?:erence)?\.?(?:\s*no\.?|\s*number)?|utr|rrn|txn\s*id)\s*[:.#-]?\s*([A-Za-z0-9]{6,})/i) || [])[1] || null;
    var mode = /\bupi\b|vpa|@/i.test(t) ? 'upi' : /card/i.test(t) ? 'card' : /neft|imps|rtgs/i.test(t) ? 'bank' : /atm|withdrawn/i.test(t) ? 'cash' : null;
    var category = null;
    if (/(credit card|card).{0,40}(payment|pymt)|payment.{0,40}(received|credited).{0,40}card|cc\s?payment/i.test(t)) category = 'Card bill';
    else if (dir === 'in' && /refund|reversed|reversal|cashback/i.test(t)) category = null;
    else if (dir === 'in') category = 'Income';
    var dt = dateIn(t);
    return { kind: 'txn', dir: dir, amount: amount, merchant: cleanMerchant(merchant), vpa: vpa, last4: last4,
      ref: ref, mode: mode, category: category, date: dt ? ymd(dt) : null };
  }

  var api = {
    DAY: DAY, SPEND_CATEGORIES: SPEND_CATEGORIES, ALL_CATEGORIES: ALL_CATEGORIES,
    defaultConfig: defaultConfig, defaultCards: defaultCards, DEFAULT_RULES: DEFAULT_RULES,
    norm: norm, sod: sod, addDays: addDays, ymd: ymd, between: between, daysBetween: daysBetween, uid: uid, sum: sum, sumObj: sumObj,
    period: period, cardCycle: cardCycle, dueAfter: dueAfter, freeDays: freeDays, windowFor: windowFor,
    matchRule: matchRule, categorize: categorize, cardByLast4: cardByLast4, enrich: enrich,
    isVariable: isVariable, netSpend: netSpend, plannedIncome: plannedIncome, committedTotal: committedTotal,
    spendable: spendable, summary: summary, typicalSpend: typicalSpend,
    rewardFor: rewardFor, rewardOfLogged: rewardOfLogged, cardStatus: cardStatus, bestCards: bestCards,
    feeStatus: feeStatus, milestoneStatus: milestoneStatus, emiPlan: emiPlan, afford: afford,
    upcomingBills: upcomingBills, recurring: recurring, oddSpends: oddSpends, pendingRefunds: pendingRefunds,
    owed: owed, report: report, widgetValue: widgetValue, parseMessage: parseMessage, cleanMerchant: cleanMerchant, money: money
  };
  root.PaisaLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
