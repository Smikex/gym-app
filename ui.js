// Общие помощники и вкладки «История», «Прогресс», «Кардио», «План».
(function (root) {
  const L = root.GymLogic, S = root.SEED, Store = root.Store;
  const tg = root.Telegram && root.Telegram.WebApp;
  const EX = {};
  S.exercises.concat(L.EXTRA).forEach(e => { EX[e.key] = e; });
  const PROG = {};
  S.programs.forEach(p => { PROG[p.id] = p; });
  const fmt = L.fmt;

  function h(t, a, ...c) {
    const e = document.createElement(t);
    if (a) for (const k in a) {
      const v = a[k];
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k === 'svg') e.innerHTML = v; // только статичные иконки
      else if (k === 'value') e.value = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const x of c.flat(9)) if (x != null && x !== false) e.append(x.nodeType ? x : String(x));
    return e;
  }
  const haptic = (t) => { try { if (t === 'ok') tg.HapticFeedback.notificationOccurred('success'); else if (t === 'warn') tg.HapticFeedback.notificationOccurred('warning'); else tg.HapticFeedback.impactOccurred(t || 'light'); } catch (e) {} };
  const ask = (msg) => new Promise(res => { if (tg && tg.showConfirm && tg.isVersionAtLeast && tg.isVersionAtLeast('6.2')) tg.showConfirm(msg, ok => res(!!ok)); else res(root.confirm(msg)); });
  const say = (msg) => { if (tg && tg.showAlert && tg.isVersionAtLeast && tg.isVersionAtLeast('6.2')) tg.showAlert(msg); else root.alert(msg); };
  const exName = (k) => (EX[k] && EX[k].name) || k;
  const progTitle = (p) => (PROG[p] && PROG[p].title) || p;
  const dShort = (d) => d.slice(8, 10) + '.' + d.slice(5, 7);
  const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const wd = (d) => WD[new Date(d + 'T12:00:00').getDay()];
  const sessions = () => Store.all('s_');
  const sessionVol = (s) => s.x.reduce((a, [, sets]) => a + sets.reduce((b, [w, r]) => b + (w || 0) * r, 0), 0);
  const sessionSets = (s) => s.x.reduce((a, [, sets]) => a + sets.length, 0);

  // Нижний лист (sheet). Закрывается кнопкой «Назад» Telegram или тапом по фону.
  let sheetEl = null;
  function openSheet(build) {
    closeSheet();
    const inner = h('div', { role: 'dialog' });
    sheetEl = h('div', { class: 'sheet', onclick: (e) => { if (e.target === sheetEl) closeSheet(); } }, inner);
    document.body.append(sheetEl);
    build(inner);
    try { tg.BackButton.onClick(closeSheet); tg.BackButton.show(); } catch (e) {}
  }
  function closeSheet() {
    if (sheetEl) { sheetEl.remove(); sheetEl = null; }
    try { tg.BackButton.offClick(closeSheet); tg.BackButton.hide(); } catch (e) {}
  }

  // ---------- История ----------
  function viewHistory(rerender) {
    const list = L.live(sessions()).reverse();
    const box = h('div', { class: 'card list' });
    if (!list.length) box.append(h('div', { class: 'pad mut' }, 'Тренировок пока нет'));
    const all = sessions();
    for (const s of list) {
      const flags = s.x.filter(([k, sets]) => {
        const prev = L.historyOf(all.filter(o => (o.d + o.t) < (s.d + s.t)), k).pop();
        return sets.some(([w]) => L.anomaly(w, prev && prev.top));
      }).length;
      box.append(h('button', { class: 'hist', style: 'display:block;width:100%;text-align:left', onclick: () => editSession(s, rerender) },
        h('div', { class: 'row' },
          h('span', { class: 'exname grow' }, progTitle(s.p)),
          s.auto ? h('span', { class: 'tag' }, 'авто') : null,
          flags ? h('span', { class: 'tag flag' }, '⚠ проверь вес') : null,
          h('span', { class: 'sub' }, wd(s.d) + ' ' + dShort(s.d))),
        h('div', { class: 'sub', style: 'margin-top:3px' }, s.x.length + ' упр · ' + sessionSets(s) + ' подх · ' + fmt(Math.round(sessionVol(s))) + ' кг')));
    }
    return h('div', null,
      h('div', { class: 'row', style: 'margin:4px 2px 10px' }, h('div', { class: 'lbl grow' }, 'Все тренировки · ' + list.length),
        h('button', { class: 'btn ghost sm', onclick: () => editSession(null, rerender) }, '+ Добавить')),
      box);
  }

  function editSession(orig, rerender) {
    const s = orig ? JSON.parse(JSON.stringify(orig)) : { id: 's' + Date.now().toString(36), d: L.today(), p: 'U', t: Date.now(), x: [] };
    delete s.u;
    openSheet(function draw(el) {
      el.textContent = '';
      const all = sessions().filter(o => o.id !== s.id);
      el.append(h('div', { class: 'row', style: 'margin-bottom:12px' },
        h('div', { class: 'h1 grow', style: 'font-size:18px' }, orig ? 'Тренировка' : 'Новая тренировка'),
        h('button', { class: 'btn ghost sm', onclick: closeSheet }, 'Закрыть')));
      el.append(h('div', { class: 'grid2' },
        h('label', null, h('div', { class: 'lbl' }, 'Дата'), h('input', { type: 'date', value: s.d, onchange: (e) => { s.d = e.target.value || s.d; } })),
        h('label', null, h('div', { class: 'lbl' }, 'День'), h('select', { onchange: (e) => { s.p = e.target.value; } },
          S.programs.map(p => h('option', { value: p.id, selected: p.id === s.p }, p.title + (p.active ? '' : ' (старая)')))))));
      el.append(h('div', { class: 'gap' }));
      s.x.forEach((pair, xi) => {
        const [k, sets] = pair;
        const prev = L.historyOf(all.filter(o => o.d < s.d), k).pop();
        const card = h('div', { class: 'card pad', style: 'margin-bottom:8px' },
          h('div', { class: 'row' }, h('div', { class: 'exname grow' }, exName(k)),
            prev ? h('span', { class: 'sub' }, 'прошлый ' + fmt(prev.top)) : null,
            h('button', { class: 'btn ghost sm', 'aria-label': 'Удалить упражнение', onclick: () => { s.x.splice(xi, 1); draw(el); } }, '✕')));
        sets.forEach((st, si) => {
          const bad = L.anomaly(st[0], prev && prev.top);
          card.append(h('div', { class: 'set' },
            h('span', { class: 'n' }, si + 1),
            h('input', { inputmode: 'decimal', class: bad ? 'flag' : null, value: st[0] == null ? '' : String(st[0]).replace('.', ','), placeholder: 'без веса', 'aria-label': 'Вес',
              onchange: (e) => { const v = e.target.value.trim().replace(',', '.'); st[0] = v === '' ? null : +v; draw(el); } }),
            h('span', { class: 'sub' }, 'кг ×'),
            h('input', { inputmode: 'numeric', value: st[1], 'aria-label': 'Повторы', style: 'width:64px', onchange: (e) => { st[1] = Math.max(0, parseInt(e.target.value, 10) || 0); } }),
            h('button', { class: 'chk', 'aria-label': 'Удалить подход', onclick: () => { sets.splice(si, 1); draw(el); } }, '−')));
          if (bad) card.append(h('div', { class: 'sub flag', style: 'margin:4px 0 0 22px' }, bad));
        });
        card.append(h('button', { class: 'btn ghost sm', style: 'margin-top:8px', onclick: () => { const l = sets[sets.length - 1]; sets.push(l ? [l[0], l[1]] : [prev ? prev.top : null, 10]); draw(el); } }, '+ подход'));
        el.append(card);
      });
      const sel = h('select', { onchange: (e) => { if (e.target.value) { s.x.push([e.target.value, []]); draw(el); } } },
        h('option', { value: '' }, '+ Добавить упражнение…'),
        Object.values(EX).map(e => h('option', { value: e.key }, e.name)));
      el.append(sel, h('div', { class: 'gap' }));
      el.append(h('button', { class: 'btn', onclick: () => {
        s.x = s.x.map(([k, sets]) => [k, sets.filter(x => x[1] > 0)]).filter(([, sets]) => sets.length);
        if (!s.x.length) { say('Добавьте хотя бы один подход'); return; }
        Store.put('s_' + s.id, s); haptic('ok'); closeSheet(); rerender();
      } }, 'Сохранить'));
      if (orig) el.append(h('div', { class: 'gap' }), h('button', { class: 'btn ghost', style: 'color:var(--red)', onclick: async () => {
        if (await ask('Удалить тренировку ' + dShort(s.d) + '?')) { Store.del('s_' + s.id); closeSheet(); rerender(); }
      } }, 'Удалить тренировку'));
    });
  }

  // ---------- Прогресс ----------
  let progKey = 'bench', progMode = 'w';
  function chart(points, mode) {
    const W = 340, H = 170, P = 26;
    if (!points.length) return h('div', { class: 'pad mut' }, 'Нет данных');
    const vals = points.map(p => mode === 'w' ? p.top : p.vol).map(v => v || 0);
    const max = Math.max(...vals) || 1, min = mode === 'w' ? Math.min(...vals) * 0.85 : 0;
    const x = (i) => P + (points.length === 1 ? (W - 2 * P) / 2 : i * (W - 2 * P) / (points.length - 1));
    const y = (v) => H - 22 - (v - min) / ((max - min) || 1) * (H - 44);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img">';
    svg += '<defs><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--acc);stop-opacity:.28"/><stop offset="1" style="stop-color:var(--acc);stop-opacity:0"/></linearGradient></defs>';
    for (let g = 0; g < 3; g++) { const gy = 22 + g * (H - 44) / 2; svg += '<line x1="' + P + '" x2="' + (W - P) + '" y1="' + gy + '" y2="' + gy + '" style="stroke:var(--hair)" stroke-width="1"/>'; }
    if (mode === 'w') {
      const pts = vals.map((v, i) => x(i) + ',' + y(v));
      svg += '<polygon style="fill:url(#gg)" points="' + x(0) + ',' + (H - 22) + ' ' + pts.join(' ') + ' ' + x(vals.length - 1) + ',' + (H - 22) + '"/>';
      svg += '<polyline fill="none" style="stroke:var(--acc)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="' + pts.join(' ') + '"/>';
      vals.forEach((v, i) => { svg += '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="' + (i === vals.length - 1 ? 4.5 : 3) + '" style="fill:' + (i === vals.length - 1 ? 'var(--acc)' : 'var(--el)') + ';stroke:var(--acc)" stroke-width="2"/>'; });
    } else {
      const bw = Math.max(4, (W - 2 * P) / points.length * 0.6);
      vals.forEach((v, i) => { svg += '<rect x="' + (x(i) - bw / 2) + '" y="' + y(v) + '" width="' + bw + '" height="' + (H - 22 - y(v)) + '" rx="3" style="fill:var(--acc)" opacity="' + (i === vals.length - 1 ? 1 : 0.35) + '"/>'; });
    }
    const lab = (i) => '<text x="' + x(i) + '" y="' + (H - 6) + '" font-size="10" text-anchor="middle" fill="currentColor" opacity=".55" >' + dShort(points[i].d) + '</text>';
    svg += lab(0); if (points.length > 1) svg += lab(points.length - 1);
    svg += '<text x="' + x(vals.length - 1) + '" y="' + (y(vals[vals.length - 1]) - 8) + '" font-size="11" text-anchor="end" fill="currentColor" >' + fmt(Math.round(vals[vals.length - 1] * 10) / 10) + '</text>';
    return h('div', { class: 'chart', svg: svg + '</svg>' });
  }
  function viewProgress(rerender) {
    const all = sessions();
    const keys = Object.keys(EX).filter(k => L.historyOf(all, k).length);
    if (!keys.includes(progKey)) progKey = keys[0];
    const hs = progKey ? L.historyOf(all, progKey) : [];
    const first = hs[0], last = hs[hs.length - 1];
    const grow = first && last && first.top && last.top ? Math.round((last.top / first.top - 1) * 100) : null;
    return h('div', null,
      h('select', { onchange: (e) => { progKey = e.target.value; rerender(); } }, keys.map(k => h('option', { value: k, selected: k === progKey }, exName(k)))),
      h('div', { class: 'gap' }),
      h('div', { class: 'card' },
        h('div', { class: 'stats' },
          h('div', null, h('span', { class: 'lbl' }, 'Старт'), h('b', null, first ? fmt(first.top) : '—')),
          h('div', null, h('span', { class: 'lbl' }, 'Сейчас'), h('b', null, last ? fmt(last.top) : '—')),
          h('div', null, h('span', { class: 'lbl' }, 'Рост'), h('b', { class: 'up' }, grow == null ? '—' : (grow >= 0 ? '+' : '') + grow + '%'))),
        h('div', { style: 'border-top:1px solid var(--hair);padding:10px 10px 4px' },
          h('div', { class: 'row', style: 'margin-bottom:6px' }, h('span', { class: 'lbl grow' }, progMode === 'w' ? 'Рабочий вес, кг' : 'Объём за тренировку, кг'),
            h('div', { class: 'seg' },
              h('button', { class: progMode === 'w' ? 'on' : '', onclick: () => { progMode = 'w'; rerender(); } }, 'Вес'),
              h('button', { class: progMode === 'v' ? 'on' : '', onclick: () => { progMode = 'v'; rerender(); } }, 'Объём'))),
          chart(hs, progMode),
          progKey === 'legpress' ? h('div', { class: 'sub', style: 'padding:4px 4px 8px' }, 'До 27.11 вес был со станиной, эти тренировки не показаны') : null)),
      h('div', { class: 'gap' }),
      h('div', { class: 'card list' }, hs.slice().reverse().map(x => h('div', { class: 'hist row' },
        h('span', { class: 'sub', style: 'width:52px' }, dShort(x.d)),
        h('span', { class: 'grow mono small' }, x.sets.map(([w, r]) => (w == null ? 'св' : fmt(w)) + '×' + r).join('  ')),
        h('span', { class: 'sub' }, fmt(Math.round(x.vol)))))));
  }

  // ---------- Кардио ----------
  const CTYPES = { row: 'Гребля', bike: 'Велосипед', walk: 'Ходьба', run: 'Бег' };
  function viewCardio(rerender) {
    const list = Store.all('c_').sort((a, b) => b.d.localeCompare(a.d) || b.t - a.t);
    const f = { type: 'row', min: '', sec: '', m: '', spm: '', hr: '' };
    const inp = (k, ph, mode) => h('input', { inputmode: mode || 'numeric', placeholder: ph, 'aria-label': ph, oninput: (e) => { f[k] = e.target.value; paceEl.textContent = paceText(); } });
    const paceText = () => { const t = (+f.min || 0) * 60 + (+f.sec || 0), m = +f.m || 0; return t && m ? 'темп ' + L.mmss(L.pace500(t, m)) + ' /500 м' : 'темп —'; };
    const paceEl = h('span', { class: 'sub up' }, 'темп —');
    const seg = h('div', { class: 'seg' });
    const drawSeg = () => { seg.textContent = ''; for (const k in CTYPES) seg.append(h('button', { class: f.type === k ? 'on' : '', onclick: () => { f.type = k; drawSeg(); } }, CTYPES[k])); };
    drawSeg();
    const zone = (c, t, s) => h('div', { class: 'zone' }, h('i', { style: 'background:' + c }), h('div', { class: 'grow' }, h('div', { class: 'exname' }, t), h('div', { class: 'sub' }, s)));
    return h('div', null,
      h('div', { class: 'card pad' },
        h('div', { class: 'lbl', style: 'margin-bottom:8px' }, 'Записать кардио'), seg, h('div', { class: 'gap' }),
        h('div', { class: 'grid2' }, inp('min', 'минуты'), inp('sec', 'секунды'), inp('m', 'метры'), inp('spm', 'гребков/мин'), inp('hr', 'пульс средний')),
        h('div', { class: 'row', style: 'margin:10px 0' }, paceEl),
        h('button', { class: 'btn', onclick: () => {
          const t = (+f.min || 0) * 60 + (+f.sec || 0);
          if (!t) { say('Укажите время'); return; }
          const id = 'c' + Date.now().toString(36);
          Store.put('c_' + id, { id, d: L.today(), t: Date.now(), type: f.type, sec: t, m: +f.m || 0, spm: +f.spm || 0, hr: +f.hr || 0 });
          haptic('ok'); rerender();
        } }, 'Сохранить')),
      h('div', { class: 'gap' }),
      h('div', { class: 'card list' }, list.length ? list.map(c => h('div', { class: 'hist row' },
        h('div', { class: 'grow' }, h('div', { class: 'exname' }, CTYPES[c.type] || c.type, ' · ', L.mmss(c.sec)),
          h('div', { class: 'sub' }, [c.m ? c.m + ' м' : '', c.m ? L.mmss(L.pace500(c.sec, c.m)) + '/500' : '', c.spm ? c.spm + ' гр/мин' : '', c.hr ? '♥ ' + c.hr : ''].filter(Boolean).join(' · '))),
        h('span', { class: 'sub' }, dShort(c.d)),
        h('button', { class: 'btn ghost sm', 'aria-label': 'Удалить', onclick: async () => { if (await ask('Удалить запись?')) { Store.del('c_' + c.id); rerender(); } } }, '✕'))) : h('div', { class: 'pad mut' }, 'Записей пока нет')),
      h('div', { class: 'gap' }),
      h('div', { class: 'card pad' }, h('div', { class: 'lbl', style: 'margin-bottom:6px' }, 'Пульсовые зоны · макс ≈179'),
        zone('#8e8e93', 'Z1 · 100–115', 'разминка, восстановление'),
        zone('#34c759', 'Z2 · 115–135', 'основа: вт и чт 35–45 мин'),
        zone('#ff9500', 'Z3 · 135–150', 'темповая работа, редко'),
        zone('#ff3b30', 'Z4 · 155–165', 'интервалы с 5-й недели: 6×1 мин'),
        h('div', { class: 'sub', style: 'margin-top:8px' }, 'Разминка на PM5: 5 мин, 22–24 гр/мин, 2:35–2:45 на 500 м. Ориентир темп, не калории.')));
  }

  // ---------- План ----------
  const BLOCKS = [
    ['acc', 'Нед 1–4 · Накопление', 'Двойная прогрессия как сейчас. 1–3 повтора в запасе. Перед ногами 5 мин гребли и мобильность.'],
    ['deload', 'Нед 5 · Разгрузка', 'Те же упражнения, веса −10% и на подход меньше. Кардио в зоне 2.'],
    ['str', 'Нед 6–9 · Сила', 'Присед и жим лёжа 4×6, отдых 2–3 мин. Остальное как раньше. Присед +2,5 кг не чаще раза в неделю.'],
    ['deload', 'Нед 10 · Разгрузка', '−10% и меньше подходов. Можно технический тест: 5 повторов с запасом.'],
    ['vol', 'Нед 11–12 · Объём', 'Снова 3×8–10 с новыми весами. Добавить боковую планку 2×30 с и паллоф-пресс на блоке.']
  ];
  const MOB = [
    ['Кошка-корова', '8 медленных циклов'], ['Птица-собака', '2×8 на сторону'], ['Ягодичный мост без веса', '2×12'],
    ['Мёртвый жук', '2×8 на сторону'], ['Растяжка сгибателей бедра', '2×30 с'], ['Грудной отдел: повороты на четвереньках', '2×8']
  ];
  function viewPlan(rerender) {
    const ph = L.phase(L.today());
    const rangeOf = (i) => [[1, 4], [5, 5], [6, 9], [10, 10], [11, 12]][i];
    return h('div', null,
      h('div', { class: 'card plan list' }, BLOCKS.map(([id, t, s], i) => {
        const [a, b] = rangeOf(i);
        return h('div', { class: 'pad' + (ph.week >= a && ph.week <= b ? ' cur' : '') }, h('h3', null, t, ph.week >= a && ph.week <= b ? h('span', { class: 'tag', style: 'margin-left:6px' }, 'сейчас') : null), h('p', null, s));
      })),
      h('div', { class: 'gap' }),
      h('div', { class: 'card pad' }, h('div', { class: 'lbl', style: 'margin-bottom:6px' }, 'Мобильность · 6–8 мин перед тренировкой'),
        MOB.map(([n, d]) => h('div', { class: 'mob' }, h('span', { class: 'grow' }, n), h('span', { class: 'sub' }, d)))),
      h('div', { class: 'gap' }),
      h('div', { class: 'card pad' }, h('div', { class: 'lbl', style: 'margin-bottom:6px' }, 'Спина'),
        h('p', { class: 'small', style: 'margin:0;color:var(--body)' }, 'Нейтральная спина, без рывков и без отказа в приседе и тягах. Осевую нагрузку повышать по одному шагу. Если тянет в пояснице, замени присед на гоблет или жим ногами кнопкой «Заменить».')),
      h('div', { class: 'gap' }),
      h('div', { class: 'card pad' }, h('div', { class: 'lbl', style: 'margin-bottom:8px' }, 'Данные'),
        h('div', { class: 'grid2' },
          h('button', { class: 'btn ghost sm', style: 'width:100%', onclick: exportJson }, 'Экспорт JSON'),
          h('label', { class: 'btn ghost sm', style: 'width:100%' }, 'Импорт JSON', h('input', { type: 'file', accept: '.json,application/json', style: 'display:none', onchange: (e) => importJson(e.target.files[0], rerender) }))),
        h('div', { class: 'sub', style: 'margin-top:8px' }, Store.cloud ? 'Данные синхронизируются через облако Telegram' : 'Только на этом устройстве')));
  }

  function exportJson() {
    const out = { exported_at: new Date().toISOString(), units: 'kg', rotation: S.rotation,
      exercises: Object.values(EX), programs: S.programs,
      sessions: L.live(sessions()).map(s => ({ id: s.id, date: s.d, program: s.p, finished_at_ms: s.t,
        exercises: s.x.map(([k, sets]) => ({ key: k, name: exName(k), sets: sets.map(([w, r]) => ({ weight_kg: w, reps: r })) })) })),
      cardio: Store.all('c_') };
    const text = JSON.stringify(out, null, 1);
    const file = new File([text], 'gym-export-' + L.today() + '.json', { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(() => {}); return; }
    const done = () => say('JSON скопирован в буфер обмена (' + out.sessions.length + ' тренировок)');
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => fallback());
    else fallback();
    function fallback() { openSheet(el => el.append(h('div', { class: 'lbl' }, 'Скопируйте текст'), h('textarea', { rows: 14, readonly: true, value: text }))); }
  }
  function importJson(file, rerender) {
    if (!file) return;
    file.text().then(async (txt) => {
      let d; try { d = JSON.parse(txt); } catch (e) { say('Это не JSON'); return; }
      const ss = (d.sessions || []).map(s => s.x ? s : { id: s.id, d: s.date, p: s.program, t: s.finished_at_ms || Date.parse(s.date),
        x: (s.exercises || []).map(e => [e.key, (e.sets || []).map(x => [x.weight_kg, x.reps])]) }).filter(s => s.id && s.d && s.x);
      if (!ss.length) { say('Тренировок в файле не найдено'); return; }
      if (!(await ask('Импортировать ' + ss.length + ' тренировок? Совпадающие по id будут заменены.'))) return;
      const list = ss.map(s => ['s_' + s.id, s]).concat((d.cardio || []).filter(c => c.id).map(c => ['c_' + c.id, c]));
      Store.putMany(list); haptic('ok'); rerender();
    });
  }

  root.UI = { h, haptic, ask, say, EX, PROG, exName, progTitle, dShort, wd, sessions, sessionVol, openSheet, closeSheet,
    viewHistory, viewProgress, viewCardio, viewPlan };
})(this);
