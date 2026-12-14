// Главный экран: тренировка, таймер отдыха, вкладки. Открывается только в Telegram у владельца.
(function (root) {
  const L = root.GymLogic, S = root.SEED, Store = root.Store, U = root.UI;
  const { h, haptic, ask, say, EX, PROG, exName, progTitle, dShort } = U;
  const tg = root.Telegram && root.Telegram.WebApp;
  const OWNER = 553613010;
  const BOT = 'hermes_msss_bot';
  const app = document.getElementById('app');
  const fmt = L.fmt;

  // ---------- Тема ----------
  function applyTheme() {
    const dark = tg && tg.colorScheme ? tg.colorScheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.classList.toggle('dark', dark);
    try { tg.setHeaderColor('secondary_bg_color'); tg.setBackgroundColor('secondary_bg_color'); tg.setBottomBarColor && tg.setBottomBarColor('section_bg_color'); } catch (e) {}
  }

  // ---------- Доступ: только Telegram и только владелец ----------
  const user = tg && tg.initData && tg.initDataUnsafe && tg.initDataUnsafe.user;
  if (!user || user.id !== OWNER) {
    applyTheme();
    app.append(h('div', { class: 'gate' },
      h('div', { class: 'h1' }, 'Тренировки'),
      h('div', { class: 'mut' }, user ? 'Это личное приложение.' : 'Приложение открывается только в Telegram.'),
      user ? null : h('a', { href: 'https://t.me/' + BOT }, 'Открыть @' + BOT)));
    return;
  }
  try { tg.ready(); tg.expand(); tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (e) {}
  applyTheme();
  try { tg.onEvent('themeChanged', applyTheme); } catch (e) {}

  // ---------- Состояние ----------
  let tab = 'today', openIdx = 0, rest = null, restDur = 120, tick = null;

  function closeStaleIfNeeded() {
    const r = L.closeStale(Store.get('cur'), L.today());
    if (r.session) { Store.put('s_' + r.session.id, r.session); Store.del('cur'); }
    else if (Store.get('cur') && !r.cur) Store.del('cur');
  }

  function buildWorkout(p) {
    const prog = PROG[p], all = U.sessions(), date = L.today();
    return { date, p, start: Date.now(), ex: prog.exercises.map(pe => exState(pe, pe.key, all, date)) };
  }
  function exState(pe, key, all, date) {
    const pk = Object.assign({}, pe, { key, step_kg: key === pe.key ? pe.step_kg : (EX[key] && EX[key].step_kg) });
    const sg = L.suggest(all, pk, EX[key], date);
    return { k: key, orig: pe.key, rest: pe.rest_sec || 90, note: pe.note || '', why: sg.why, up: sg.up,
      prev: sg.last ? sg.last.top : null, lastD: sg.last ? sg.last.d : null,
      sets: Array.from({ length: sg.sets }, () => [sg.w, sg.reps, false]) };
  }
  const cur = () => Store.get('cur');
  const saveCur = (c) => Store.put('cur', c);

  // ---------- Таймер отдыха ----------
  function startRest(sec) {
    restDur = sec; rest = { end: Date.now() + sec * 1000, dur: sec };
    clearInterval(tick); tick = setInterval(drawRest, 500); drawRest();
  }
  function stopRest() { rest = null; clearInterval(tick); drawRest(); }
  const restEl = h('div', { class: 'rest' });
  function drawRest() {
    restEl.textContent = '';
    if (!rest || tab !== 'today') return;
    const left = Math.max(0, Math.ceil((rest.end - Date.now()) / 1000));
    if (left === 0 && !rest.buzzed) { rest.buzzed = true; haptic('ok'); setTimeout(() => haptic('heavy'), 300); }
    restEl.append(h('div', { class: 'card' },
      h('span', { class: 't', style: left === 0 ? 'color:var(--ink)' : '' }, left ? L.mmss(left) : 'Пора'),
      h('div', { class: 'prog' }, h('i', { style: 'width:' + (100 * (1 - left / rest.dur)) + '%' })),
      h('button', { class: 'btn ghost sm', onclick: () => { rest.end += 15000; rest.dur += 15; rest.buzzed = false; drawRest(); } }, '+15'),
      h('button', { class: 'btn ghost sm', onclick: stopRest }, left ? 'Пропустить' : 'Ок')));
  }

  // ---------- Сегодня ----------
  function viewToday() {
    const c = cur();
    if (!c) return viewStart();
    const done = c.ex.reduce((a, e) => a + e.sets.filter(s => s[2]).length, 0);
    const total = c.ex.filter(e => !e.skip).reduce((a, e) => a + e.sets.length, 0);
    const vol = c.ex.reduce((a, e) => a + e.sets.filter(s => s[2]).reduce((b, s) => b + (s[0] || 0) * s[1], 0), 0);
    const mins = Math.floor((Date.now() - c.start) / 60000);
    const box = h('div', { class: 'card list' });
    c.ex.forEach((e, i) => box.append(exRow(c, e, i)));
    return h('div', null,
      h('div', { class: 'card' }, h('div', { class: 'stats' },
        h('div', null, h('span', { class: 'lbl' }, 'Время'), h('b', null, mins + ' мин')),
        h('div', null, h('span', { class: 'lbl' }, 'Подходы'), h('b', null, done + '/' + total)),
        h('div', null, h('span', { class: 'lbl' }, 'Объём'), h('b', null, fmt(Math.round(vol)))))),
      h('div', { class: 'gap' }), box, h('div', { class: 'gap' }),
      h('button', { class: 'btn', onclick: finish }, 'Завершить и записать'),
      h('div', { class: 'gap' }),
      h('button', { class: 'btn ghost', onclick: async () => { if (await ask('Отменить тренировку? Отмеченные подходы не сохранятся.')) { Store.del('cur'); stopRest(); render(); } } }, 'Отменить'));
  }

  function exRow(c, e, i) {
    const done = e.sets.filter(s => s[2]).length, all = e.sets.length, isOpen = openIdx === i && !e.skip;
    const ex = EX[e.k] || {}, step = ex.step_kg || 1;
    const head = h('button', { class: 'row', style: 'width:100%;text-align:left', 'aria-expanded': isOpen ? 'true' : 'false', onclick: () => { openIdx = isOpen ? -1 : i; render(); } },
      h('span', { class: 'num' }, done >= all && !e.skip ? '✓' : String(i + 1)),
      h('div', { class: 'grow' },
        h('div', { class: 'exname' + (e.skip ? ' skip' : done >= all ? ' done' : '') }, exName(e.k), e.k !== e.orig ? h('span', { class: 'tag', style: 'margin-left:6px' }, 'замена') : null),
        h('div', { class: 'sub' }, e.skip ? 'пропущено' : (e.sets[0][0] == null ? (e.prev == null && !(ex.bw) && ex.step_kg ? 'подбери вес' : 'без веса') : fmt(e.sets[0][0]) + ' кг') + ' · ' + all + '×' + e.sets[0][1] + (e.up ? ' ' : ''), e.up && !e.skip ? h('span', { class: 'up' }, '↑') : null)),
      h('span', { class: 'sub' }, done + '/' + all));
    const row = h('div', { class: 'ex' + (isOpen ? ' open' : '') }, head);
    if (!isOpen) return row;
    row.append(h('div', { class: 'note' }, e.why + (e.prev != null ? ' · было ' + fmt(e.prev) + ' кг ' + dShort(e.lastD) : '') + (ex.per ? ' · ' + ex.per : '') + (e.note ? ' · ' + e.note : '')));
    e.sets.forEach((s, si) => {
      const bad = L.anomaly(s[0], e.prev);
      const stepper = (val, d, unit, onset, label) => h('div', { class: 'step' },
        h('button', { 'aria-label': label + ' меньше', onclick: () => { onset(-d); } }, '−'),
        h('input', { inputmode: unit === 'кг' ? 'decimal' : 'numeric', 'aria-label': label, value: val == null ? '' : String(val).replace('.', ','), placeholder: 'св',
          onchange: (ev) => { const v = ev.target.value.trim().replace(',', '.'); onset(null, v === '' ? null : +v); } }),
        h('span', { class: 'u' }, unit),
        h('button', { 'aria-label': label + ' больше', onclick: () => { onset(d); } }, '+'));
      const setW = (d, v) => {
        for (let j = si; j < e.sets.length; j++) if (j === si || !e.sets[j][2]) e.sets[j][0] = d == null ? v : Math.max(0, +((e.sets[j][0] || 0) + d).toFixed(2));
        saveCur(c); render();
      };
      const setR = (d, v) => {
        for (let j = si; j < e.sets.length; j++) if (j === si || !e.sets[j][2]) e.sets[j][1] = Math.max(0, d == null ? (v || 0) : e.sets[j][1] + d);
        saveCur(c); render();
      };
      row.append(h('div', { class: 'set' + (s[2] ? ' on' : '') },
        h('span', { class: 'n' }, si + 1),
        stepper(s[0], step, 'кг', setW, 'Вес'),
        stepper(s[1], 1, 'повт', setR, 'Повторы'),
        h('button', { class: 'chk' + (s[2] ? ' on' : ''), 'aria-label': s[2] ? 'Снять отметку' : 'Подход сделан', 'aria-pressed': s[2] ? 'true' : 'false', onclick: () => toggleSet(c, e, i, si) }, '✓')));
      if (bad && !s[2]) row.append(h('div', { class: 'warn', style: 'margin:6px 0 0 22px;padding:6px 10px' }, bad));
    });
    row.append(h('div', { class: 'row', style: 'margin-top:10px;flex-wrap:wrap' },
      h('button', { class: 'btn ghost sm', onclick: () => { const l = e.sets[e.sets.length - 1]; e.sets.push([l[0], l[1], false]); saveCur(c); render(); } }, '+ подход'),
      e.sets.length > 1 ? h('button', { class: 'btn ghost sm', onclick: () => { if (!e.sets[e.sets.length - 1][2]) { e.sets.pop(); saveCur(c); render(); } } }, '− подход') : null,
      h('button', { class: 'btn ghost sm', onclick: () => replace(c, e, i) }, 'Заменить'),
      h('button', { class: 'btn ghost sm', onclick: () => { e.skip = true; openIdx = nextOpen(c, i); saveCur(c); render(); } }, 'Пропустить')));
    return row;
  }

  function nextOpen(c, from) {
    for (let j = 1; j <= c.ex.length; j++) {
      const k = (from + j) % c.ex.length, e = c.ex[k];
      if (!e.skip && e.sets.some(s => !s[2])) return k;
    }
    return -1;
  }

  function toggleSet(c, e, i, si) {
    const s = e.sets[si];
    s[2] = !s[2];
    if (s[2]) {
      haptic('medium');
      if (e.sets.every(x => x[2])) openIdx = nextOpen(c, i);
      const last = c.ex.every(x => x.skip || x.sets.every(y => y[2]));
      if (!last) startRest(e.rest); else stopRest();
    }
    saveCur(c); render();
  }

  function replace(c, e, i) {
    const alts = (L.ALT[e.orig] || []).concat(e.k !== e.orig ? [e.orig] : []);
    const others = Object.keys(EX).filter(k => k !== e.k && !alts.includes(k));
    U.openSheet(el => {
      el.append(h('div', { class: 'h1', style: 'font-size:18px;margin-bottom:4px' }, 'Заменить на сегодня'),
        h('div', { class: 'sub', style: 'margin-bottom:12px' }, exName(e.k) + '. Прогрессия исходного упражнения не сбивается'));
      const pick = (k) => {
        const all = U.sessions(), pe = PROG[c.p].exercises.find(x => x.key === e.orig) || { key: e.orig, sets: e.sets.length, reps: e.sets[0][1], rest_sec: e.rest };
        const ns = exState(pe, k, all, c.date);
        c.ex[i] = Object.assign(ns, { orig: e.orig, note: '' });
        saveCur(c); U.closeSheet(); openIdx = i; render();
      };
      const list = h('div', { class: 'card list' });
      alts.forEach(k => list.append(h('button', { class: 'hist row', style: 'width:100%;text-align:left', onclick: () => pick(k) }, h('span', { class: 'exname grow' }, exName(k)), h('span', { class: 'tag' }, k === e.orig ? 'вернуть' : 'похожее'))));
      el.append(list, h('div', { class: 'gap' }),
        h('select', { onchange: (ev) => ev.target.value && pick(ev.target.value) }, h('option', { value: '' }, 'Другое упражнение…'), others.map(k => h('option', { value: k }, exName(k)))));
    });
  }

  async function finish() {
    const c = cur();
    const x = c.ex.filter(e => !e.skip).map(e => [e.k, e.sets.filter(s => s[2]).map(s => [s[0], s[1]])]).filter(e => e[1].length);
    if (!x.length) { say('Не отмечено ни одного подхода'); return; }
    const left = c.ex.filter(e => !e.skip).reduce((a, e) => a + e.sets.filter(s => !s[2]).length, 0);
    if (left && !(await ask('Осталось ' + left + ' неотмеченных подходов. Записать как есть?'))) return;
    const s = { id: 's' + c.start.toString(36), d: c.date, p: c.p, t: Date.now(), x };
    Store.put('s_' + s.id, s); Store.del('cur'); stopRest(); haptic('ok');
    const vol = x.reduce((a, [, sets]) => a + sets.reduce((b, [w, r]) => b + (w || 0) * r, 0), 0);
    say(progTitle(c.p) + ' записан: ' + x.reduce((a, e) => a + e[1].length, 0) + ' подходов, ' + fmt(Math.round(vol)) + ' кг за ' + Math.max(1, Math.round((Date.now() - c.start) / 60000)) + ' мин');
    tab = 'history'; render();
  }

  function viewStart() {
    const all = U.sessions(), next = L.nextDay(all, S.rotation), ph = L.phase(L.today());
    const last = L.live(all).pop();
    const card = (p) => {
      const prog = PROG[p];
      return h('button', { class: 'card start' + (p === next ? ' next' : ''), onclick: () => { saveCur(buildWorkout(p)); openIdx = 0; haptic('medium'); render(); } },
        h('div', { class: 'row' }, h('span', { class: 'exname grow', style: 'font-size:16px' }, prog.title), p === next ? h('span', { class: 'chip' }, 'следующая') : null),
        h('div', { class: 'sub' }, prog.exercises.map(e => exName(e.key).split(' ').slice(0, 2).join(' ')).join(' · ')),
        p === next ? h('div', { class: 'btn go' }, 'Начать') : null);
    };
    return h('div', null,
      h('div', { class: 'sub', style: 'margin:0 4px 12px' }, ph.short + (last ? ' · последняя: ' + progTitle(last.p) + ' ' + dShort(last.d) : '')),
      all.length ? null : h('div', { class: 'warn', style: 'margin-bottom:10px' }, 'История пустая. Импортируйте gym-export.json на вкладке «План», чтобы веса подставлялись по прошлым тренировкам.'),
      card(next), S.rotation.filter(p => p !== next).map(card));
  }

  // ---------- Каркас ----------
  const ICONS = {
    today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12"/></svg>',
    history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18l5-6 4 3 7-9"/></svg>',
    cardio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2-5 4 10 2-5h6"/></svg>',
    plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>'
  };
  const TABS = [['today', 'Сегодня'], ['history', 'История'], ['progress', 'Прогресс'], ['cardio', 'Кардио'], ['plan', 'План']];

  function render() {
    const y = root.scrollY;
    app.textContent = '';
    const c = cur();
    const st = Store.status();
    const title = tab === 'today' ? (c ? progTitle(c.p) : 'Тренировка') : TABS.find(t => t[0] === tab)[1];
    const body = tab === 'today' ? viewToday() : tab === 'history' ? U.viewHistory(render) : tab === 'progress' ? U.viewProgress(render) : tab === 'cardio' ? U.viewCardio(render) : U.viewPlan(render);
    app.append(h('div', { class: 'wrap' },
      h('div', { class: 'top' }, h('div', { class: 'h1 grow' }, title),
        h('span', { class: 'sync ' + st, title: st, 'aria-label': 'Синхронизация: ' + st }),
        h('span', { class: 'sub' }, L.today().slice(8, 10) + '.' + L.today().slice(5, 7))),
      body, h('div', { style: 'height:90px' })),
      restEl,
      h('nav', { class: 'tabs' }, TABS.map(([id, t]) => h('button', { class: tab === id ? 'on' : '', 'aria-current': tab === id ? 'page' : null, onclick: () => { tab = id; root.scrollTo(0, 0); haptic('light'); render(); } }, h('span', { svg: ICONS[id] }), t))));
    drawRest();
    if (y) root.scrollTo(0, y);
  }

  let pending = false;
  Store.on(() => { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; if (!document.querySelector('.sheet') && !(document.activeElement && document.activeElement.tagName === 'INPUT')) render(); }); } });
  // История из gym-export.json: загружается один раз, облачные правки и удаления важнее
  Store.seed((S.sessions || []).map(s => ['s_' + s.id, s]));
  closeStaleIfNeeded();
  render();
  Store.pull().then(() => { closeStaleIfNeeded(); render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) Store.pull().then(closeStaleIfNeeded); });
  setInterval(() => { if (tab === 'today' && cur() && !rest) render(); }, 30000);
})(this);
