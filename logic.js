// Чистая логика: прогрессия, ротация, аномалии, слияние данных. Без DOM.
(function (root) {
  const RANGE = { pulldown: [10, 12] };           // диапазоны повторов (низ, верх)
  const LEGPRESS_FROM = '2026-11-27';            // раньше вес был со станиной
  const PLAN_START = '2026-12-14';               // начало 12-недельного плана (понедельник)
  const ALT = {
    bench: ['dbbench', 'incline'], cablerow: ['dbrow', 'pulldown'], dbohp: ['machinepress'],
    pulldown: ['cablerow'], curl: ['cablecurl'], pushdown: ['ohtri'],
    squat: ['goblet', 'legpress'], rdl: ['hyper'], legpress: ['goblet'], lunge: ['stepup', 'splitsquat'],
    legcurl: ['rdl'], calf: ['legpresscalf'], crunch: ['plank', 'deadbug'],
    incline: ['dbbench', 'bench'], dbrow: ['cablerow'], goblet: ['legpress'],
    latraise: ['cablelat'], reardelt: ['chestrear']
  };
  const EXTRA = [
    { key: 'dbbench', name: 'Жим гантелей лёжа', step_kg: 2 },
    { key: 'machinepress', name: 'Жим в тренажёре сидя', step_kg: 5 },
    { key: 'cablecurl', name: 'Сгибания на нижнем блоке', step_kg: 5 },
    { key: 'ohtri', name: 'Французский жим с гантелью', step_kg: 2 },
    { key: 'hyper', name: 'Гиперэкстензия', step_kg: 2.5 },
    { key: 'stepup', name: 'Зашагивания на скамью', step_kg: 2 },
    { key: 'splitsquat', name: 'Сплит-присед с гантелями', step_kg: 2 },
    { key: 'legpresscalf', name: 'Носки в жиме ногами', step_kg: 10 },
    { key: 'plank', name: 'Планка (повторы = секунды)', step_kg: 0, bw: true },
    { key: 'deadbug', name: 'Мёртвый жук', step_kg: 0, bw: true },
    { key: 'cablelat', name: 'Махи на нижнем блоке', step_kg: 2.5 },
    { key: 'chestrear', name: 'Разведения лёжа грудью на наклонной', step_kg: 1 },
    { key: 'kbswing', name: 'Махи гирей 16 кг', step_kg: 0 }
  ];

  const today = (d = new Date()) => {
    const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return z.toISOString().slice(0, 10);
  };
  const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  const roundTo = (w, step) => step > 0 ? Math.round(w / step) * step : w;

  function phase(date) {
    const days = dayDiff(PLAN_START, date);
    const week = Math.floor(days / 7) + 1;
    if (week < 1) return { week: 0, id: 'pre', title: 'До старта плана', short: 'старт 14.12' };
    if (week <= 4) return { week, id: 'acc', title: 'Накопление', short: 'нед ' + week + ' · накопление' };
    if (week === 5) return { week, id: 'deload', title: 'Разгрузка', short: 'нед 5 · разгрузка −10%' };
    if (week <= 9) return { week, id: 'str', title: 'Сила', short: 'нед ' + week + ' · сила' };
    if (week === 10) return { week, id: 'deload', title: 'Разгрузка', short: 'нед 10 · разгрузка −10%' };
    if (week <= 12) return { week, id: 'vol', title: 'Объём', short: 'нед ' + week + ' · объём' };
    return { week, id: 'done', title: 'План пройден', short: 'нед ' + week + ' · новый цикл' };
  }

  // Сессии, отсортированные по дате; удалённые исключены.
  const live = (sessions) => sessions.filter(s => !s.del).sort((a, b) => (a.d + (a.t || 0)).localeCompare(b.d + (b.t || 0)) || (a.t || 0) - (b.t || 0));

  // Подходы упражнения в сессиях (с фильтром старого жима ногами)
  function historyOf(sessions, key) {
    const out = [];
    for (const s of live(sessions)) {
      if (key === 'legpress' && s.d < LEGPRESS_FROM) continue;
      for (const [k, sets] of s.x) {
        if (k !== key || !sets.length) continue;
        const ws = sets.map(x => x[0]).filter(w => w != null);
        out.push({ d: s.d, id: s.id, sets, top: ws.length ? Math.max(...ws) : null,
          vol: sets.reduce((a, [w, r]) => a + (w || 0) * r, 0), reps: sets.reduce((a, x) => a + x[1], 0) });
      }
    }
    return out;
  }

  // Подсказка: вес, повторы, подходы и причина
  function suggest(sessions, pe, ex, date) {
    const step = pe.step_kg ?? ex?.step_kg ?? 0;
    const [lo, hi] = RANGE[pe.key] || [pe.reps, pe.reps];
    let sets = pe.sets, reps = lo === hi ? hi : lo;
    const h = historyOf(sessions, pe.key);
    const last = h[h.length - 1];
    let w = null, why = 'впервые: подбери вес с 2–3 повторами в запасе', up = false;
    if (last) {
      w = last.top;
      const work = last.sets.filter(x => x[0] === last.top);
      const allTop = last.sets.length >= pe.sets && work.length >= Math.min(pe.sets, last.sets.length) &&
        last.sets.every(x => x[1] >= hi);
      const lastReps = Math.min(...work.map(x => x[1]));
      if (w == null) {
        reps = hi; why = 'без веса';
      } else if (allTop && step > 0) {
        w = +(w + step).toFixed(2); up = true; reps = lo;
        why = '+' + fmt(step) + ': прошлый раз все подходы по ' + hi;
      } else {
        reps = Math.min(hi, Math.max(lo, lastReps + (lastReps < hi ? 1 : 0)));
        why = last.sets.length < pe.sets ? 'вес тот же: было ' + last.sets.length + ' из ' + pe.sets + ' подходов'
          : 'вес тот же: добери до ' + hi + ' во всех подходах';
      }
    }
    const ph = phase(date);
    if (ph.id === 'deload' && w != null) {
      w = roundTo(w * 0.9, step || 1); sets = Math.max(2, sets - 1); up = false; why = 'разгрузка: −10% и на подход меньше';
    } else if (ph.id === 'str' && (pe.key === 'squat' || pe.key === 'bench')) {
      sets = 4; reps = 6;
      if (last && last.sets.length && w != null) {
        const was6 = last.sets.length >= 4 && last.sets.every(x => x[1] <= 7);
        if (!was6) { w = roundTo(last.top * 1.05, step); why = 'фаза силы: 4×6, вес ≈ +5%'; }
        else if (last.sets.every(x => x[1] >= 6)) { w = +(last.top + step).toFixed(2); why = 'фаза силы: все 4×6 сделаны, +' + fmt(step); }
        else { w = last.top; why = 'фаза силы: добери 4×6'; }
      }
    }
    return { w, reps, sets, why, up, last };
  }

  // Следующий день по кругу: тот, что после последнего сделанного
  function nextDay(sessions, rotation) {
    const l = live(sessions).filter(s => rotation.includes(s.p));
    if (!l.length) return rotation[0];
    const i = rotation.indexOf(l[l.length - 1].p);
    return rotation[(i + 1) % rotation.length];
  }

  // Явные аномалии веса относительно прошлого раза
  function anomaly(w, prev) {
    if (w == null || prev == null || prev <= 0) return w != null && w > 400 ? 'Вес ' + fmt(w) + ' кг выглядит как опечатка' : '';
    if (w > prev * 1.3 || w < prev * 0.6)
      return 'Вес ' + fmt(w) + ' кг сильно отличается от прошлого раза (' + fmt(prev) + ' кг). Точно?';
    return '';
  }

  // Слияние записей по времени изменения (u): новое побеждает, старое не перезаписывает
  function mergeRec(a, b) {
    if (!a) return b; if (!b) return a;
    return (b.u || 0) > (a.u || 0) ? b : a;
  }

  // Незаконченная тренировка прошлого дня -> сессия (если есть отмеченные подходы)
  function closeStale(cur, date) {
    if (!cur || cur.date >= date) return { cur, session: null };
    const x = cur.ex.filter(e => !e.skip).map(e => [e.k, e.sets.filter(s => s[2]).map(s => [s[0], s[1]])]).filter(e => e[1].length);
    if (!x.length) return { cur: null, session: null };
    return { cur: null, session: { id: 's' + cur.start.toString(36), d: cur.date, p: cur.p, t: cur.start, x, auto: true, u: Date.now() } };
  }

  function pace500(sec, m) { return m > 0 ? sec * 500 / m : 0; }
  function mmss(s) { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function fmt(n) { return n == null ? '—' : String(+(+n).toFixed(2)).replace('.', ','); }

  const api = { RANGE, ALT, EXTRA, LEGPRESS_FROM, PLAN_START, today, phase, live, historyOf, suggest, nextDay, anomaly, mergeRec, closeStale, pace500, mmss, fmt, roundTo };
  if (typeof module !== 'undefined') module.exports = api; else root.GymLogic = api;
})(this);
