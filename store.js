// Хранилище: localStorage + Telegram CloudStorage (синхронизация между устройствами).
// Каждая запись хранится отдельным ключом [A-Za-z0-9_-] и несёт время изменения u.
// При записи сначала читаем облако: если там новее, берём облачную версию —
// старая открытая вкладка не перезапишет свежие данные. Удаление = запись с del:true.
(function (root) {
  const L = root.GymLogic;
  const LS = 'gym.v1';
  const CHUNK = 3900;
  const tg = root.Telegram && root.Telegram.WebApp;
  const cs = tg && tg.CloudStorage && tg.isVersionAtLeast && tg.isVersionAtLeast('6.9') ? tg.CloudStorage : null;

  let recs = {};
  try { recs = JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { recs = {}; }
  const listeners = [];
  let status = cs ? 'sync' : 'local';

  const saveLocal = () => { try { localStorage.setItem(LS, JSON.stringify(recs)); } catch (e) {} };
  const emit = () => listeners.forEach(f => f());
  const p = (fn) => new Promise((res, rej) => fn((err, v) => err ? rej(err) : res(v)));

  const cget = (keys) => p(cb => cs.getItems(keys, cb));
  const cset = (k, v) => p(cb => cs.setItem(k, v, cb));
  const ckeys = () => p(cb => cs.getKeys(cb));
  const cdel = (k) => p(cb => cs.removeItem(k, cb));

  // Значение > 4096 символов режем на части: k, k__1, k__2 ...
  async function cloudWrite(k, obj) {
    const s = JSON.stringify(obj);
    if (s.length <= CHUNK) return cset(k, s);
    const parts = Math.ceil(s.length / CHUNK);
    for (let i = 1; i < parts; i++) await cset(k + '__' + i, s.slice(i * CHUNK, (i + 1) * CHUNK));
    return cset(k, '#' + parts + '#' + s.slice(0, CHUNK));
  }
  async function cloudReadMany(keys) {
    const out = {};
    if (!keys.length) return out;
    const raw = {};
    for (let i = 0; i < keys.length; i += 50) Object.assign(raw, await cget(keys.slice(i, i + 50)));
    for (const k of keys) {
      let v = raw[k];
      if (!v) continue;
      const m = /^#(\d+)#/.exec(v);
      if (m) {
        const n = +m[1], rest = [];
        for (let i = 1; i < n; i++) rest.push(k + '__' + i);
        const more = await cget(rest);
        v = v.slice(m[0].length) + rest.map(x => more[x] || '').join('');
      }
      try { out[k] = JSON.parse(v); } catch (e) {}
    }
    return out;
  }

  let pulling = null;
  async function pull() {
    if (!cs) return;
    if (pulling) return pulling;
    pulling = (async () => {
      try {
        status = 'sync'; emit();
        const keys = (await ckeys()).filter(k => !k.includes('__'));
        const remote = await cloudReadMany(keys);
        let changed = false;
        for (const k of Object.keys(remote)) {
          const m = L.mergeRec(recs[k], remote[k]);
          if (m !== recs[k]) { recs[k] = m; changed = true; }
        }
        for (const k of Object.keys(recs)) {
          if (!remote[k] || (recs[k].u || 0) > (remote[k].u || 0)) await cloudWrite(k, recs[k]);
        }
        if (changed) saveLocal();
        status = 'ok';
      } catch (e) { status = 'offline'; }
      pulling = null; emit();
    })();
    return pulling;
  }

  async function push(k) {
    if (!cs) return;
    try {
      const remote = (await cloudReadMany([k]))[k];
      if (remote && (remote.u || 0) > (recs[k].u || 0)) { recs[k] = remote; saveLocal(); emit(); return; }
      await cloudWrite(k, recs[k]);
      status = 'ok';
    } catch (e) { status = 'offline'; }
    emit();
  }

  const Store = {
    get: (k) => (recs[k] && !recs[k].del ? recs[k] : null),
    all: (prefix) => Object.keys(recs).filter(k => k.startsWith(prefix) && !recs[k].del).map(k => recs[k]),
    put(k, obj) { recs[k] = Object.assign({}, obj, { u: Math.max(Date.now(), (recs[k] && recs[k].u || 0) + 1) }); saveLocal(); emit(); push(k); },
    del(k) { if (!recs[k]) return; recs[k] = { del: true, u: Date.now() }; saveLocal(); emit(); push(k); },
    putMany(list) { const t = Date.now(); list.forEach(([k, o], i) => { recs[k] = Object.assign({}, o, { u: t + i }); }); saveLocal(); emit(); pull(); },
    wipe: async () => { const ks = Object.keys(recs); recs = {}; saveLocal(); emit(); if (cs) { try { const all = await ckeys(); for (let i = 0; i < all.length; i += 50) await p(cb => cs.removeItems(all.slice(i, i + 50), cb)); } catch (e) {} } return ks.length; },
    seed(list) { let n = 0; list.forEach(([k, o]) => { if (!recs[k]) { recs[k] = Object.assign({}, o, { u: 1 }); n++; } }); if (n) { saveLocal(); emit(); } return n; },
    pull, on: (f) => listeners.push(f), status: () => status, cloud: !!cs
  };
  root.Store = Store;
})(this);
