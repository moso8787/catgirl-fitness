/* Reads the text that the iPhone shortcut copies from the Health app. No page access here, so it can be tested in Node.
   Each block is a heading line, then lists separated by a "=" line, one item per line:
     #HRV / #步數 / #距離   dates = values
     #運動                  types = start dates = durations [= average heart rates]
   parse(text) -> {days:{'2026-12-25':{hrv:{'07:50':9},steps,dist}}, workouts:[...], found:{...}, problems:[...]} */
(function (root) {
  const pad = (n) => String(n).padStart(2, '0');
  const HEADS = [
    ['hrv', /^(hrv|心率變異.*|heart rate variability.*)$/i],
    ['steps', /^(步數|steps?)$/i],
    ['dist', /^(距離|(步行|走路).*距離|(walking.*)?distance)$/i],
    ['wo', /^(運動|體能訓練|workouts?)$/i],
  ];
  const NAME = { hrv: 'HRV', steps: '步數', dist: '距離', wo: '運動' };

  /* clock hour -> 24-hour, for "上午/清晨/下午…" and AM/PM */
  function hour24(h, p) {
    if (!p || h > 12) return h;
    if (/凌晨|清晨|早上|上午|午夜|半夜|am/i.test(p)) return h === 12 ? 0 : h;
    if (/中午/.test(p)) return h < 11 ? h + 12 : h;
    return h === 12 ? 12 : h + 12;
  }
  function parseDate(s) {
    s = String(s).trim();
    let y, mo, d, h = 0, mi = 0;
    if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(s)) {
      const t = new Date(s); if (isNaN(t)) return null;
      [y, mo, d, h, mi] = [t.getFullYear(), t.getMonth() + 1, t.getDate(), t.getHours(), t.getMinutes()];
    } else {
      const m = s.match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?!\d)\s*日?(.*)$/);
      if (m) {
        [y, mo, d] = [+m[1], +m[2], +m[3]];
        const t = m[4].match(/(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|午夜|半夜|[AP]M)?\s*(\d{1,2}):(\d{2})(?::\d{2})?(?:\.\d+)?\s*([AP]M)?/i);
        if (t) { h = hour24(+t[2], t[1] || t[4]); mi = +t[3]; }
      } else {
        if (!/[a-z]{3}/i.test(s) || !/\d{4}/.test(s)) return null;
        const t = new Date(s.replace(/\s+at\s+/i, ' ').replace(/\u202f/g, ' ')); if (isNaN(t)) return null;
        [y, mo, d, h, mi] = [t.getFullYear(), t.getMonth() + 1, t.getDate(), t.getHours(), t.getMinutes()];
      }
    }
    const c = new Date(y, mo - 1, d);
    if (c.getMonth() !== mo - 1 || c.getDate() !== d || h > 23 || mi > 59) return null;
    return { date: `${y}-${pad(mo)}-${pad(d)}`, time: `${pad(h)}:${pad(mi)}` };
  }
  function parseNum(s) {
    const m = String(s).replace(/(\d),(?=\d{3}(?!\d))/g, '$1').match(/^\s*(-?\d+(?:\.\d+)?)\s*(.*)$/);
    return m ? { v: +m[1], unit: m[2].trim().toLowerCase() } : null;
  }
  /* -> minutes. A bare number is minutes, or seconds when it is too long to be minutes */
  function parseDuration(s) {
    s = String(s).trim();
    const c = s.match(/^(\d+):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/);
    if (c) return c[3] != null ? +c[1] * 60 + +c[2] + +c[3] / 60 : +c[1] + +c[2] / 60;
    let t = 0, hit = false;
    [[/(\d+(?:\.\d+)?)\s*(?:小時|hours?|hrs?|h)/i, 60], [/(\d+(?:\.\d+)?)\s*(?:分鐘|分|minutes?|mins?|m(?![a-z]))/i, 1], [/(\d+(?:\.\d+)?)\s*(?:秒|seconds?|secs?|s(?![a-z]))/i, 1 / 60]]
      .forEach(([re, k]) => { const m = s.match(re); if (m) { t += +m[1] * k; hit = true; } });
    if (hit) return t;
    const n = parseNum(s); return n && !n.unit ? (n.v >= 300 ? n.v / 60 : n.v) : null;
  }

  function sections(text) {
    const out = []; let cur = null;
    String(text).replace(/\r\n?|\u2028/g, '\n').split('\n').forEach((raw) => {
      const l = raw.trim(); if (!l) return;
      const name = l.replace(/^#+\s*/, '').replace(/[：:]$/, '').trim();
      const hd = HEADS.find(([, re]) => re.test(name));
      /* inside #運動 a workout can itself be called "步行" etc., so only "#" headings count there */
      if (hd && (l[0] === '#' || !cur || cur.k !== 'wo')) { cur = { k: hd[0], cols: [[]] }; out.push(cur); return; }
      if (!cur) return;
      if (/^[=＝]+$/.test(l)) cur.cols.push([]); else cur.cols[cur.cols.length - 1].push(l);
    });
    return out;
  }

  function parse(text, now) {
    now = now || new Date();
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const days = {}, workouts = [], problems = [], found = { hrv: 0, steps: 0, dist: 0, wo: 0 };
    const day = (d) => days[d] || (days[d] = {});
    const secs = sections(text);
    if (!secs.length) return { days, workouts, found, problems: ['找不到 #HRV、#步數 這類標題，請確認貼上的是捷徑拷貝的內容'] };
    secs.forEach(({ k, cols }) => {
      const n = NAME[k], need = k === 'wo' ? 3 : 2;
      if (!cols.some((c) => c.length)) { problems.push(`${n}沒有資料，請檢查捷徑的「健康」權限`); return; }
      if (cols.length < need || cols.slice(1, need).some((c) => c.length !== cols[0].length)) {
        problems.push(`${n}的各欄數量對不起來（${cols.map((c) => c.length).join('、')}），這部分沒有匯入`); return;
      }
      let bad = 0;
      if (k === 'wo') {
        const hrs = cols[3] && cols[3].length === cols[0].length ? cols[3] : null;
        if (cols[3] && cols[3].length && !hrs) problems.push('運動的平均心率數量不同，先略過心率');
        cols[0].forEach((name, i) => {
          const t = parseDate(cols[1][i]), min = parseDuration(cols[2][i]), hr = hrs && parseNum(hrs[i]);
          if (!t || t.date > today || !(min > 0 && min <= 1440)) { bad++; return; }
          workouts.push({ name, date: t.date, time: t.time, min: Math.max(1, Math.round(min)), hr: hr && hr.v >= 30 && hr.v <= 240 ? Math.round(hr.v) : 0 });
          found.wo++;
        });
      } else {
        const sum = {}, cnt = {};
        cols[0].forEach((ds, i) => {
          const t = parseDate(ds), x = parseNum(cols[1][i]);
          if (!t || !x || t.date > today || x.v < 0) { bad++; return; }
          if (k === 'hrv') {
            if (!(x.v > 0 && x.v <= 500)) { bad++; return; }
            const o = day(t.date); (o.hrv = o.hrv || {})[t.time] = Math.round(x.v * 10) / 10; found.hrv++; return;
          }
          let v = x.v;
          if (k === 'dist') v = /^(公尺|米|m|meters?|metres?)$/.test(x.unit) ? v / 1000 : /^(英里|哩|mi|miles?)$/.test(x.unit) ? v * 1.609344 : v;
          sum[t.date] = (sum[t.date] || 0) + v; cnt[t.date] = (cnt[t.date] || 0) + 1;
        });
        Object.keys(sum).forEach((d) => {
          let v = sum[d]; if (k === 'dist' && v > 150) v /= 1000; /* nobody walks 150 km a day: a bare number was in metres */
          day(d)[k] = k === 'steps' ? Math.round(v) : Math.round(v * 100) / 100; found[k]++;
        });
        if (Object.values(cnt).some((c) => c > 1)) problems.push(`${n}一天有很多筆，已經加總，但 iPhone 和手錶可能重複算。請把捷徑的「分組依據」設成「天」`);
      }
      if (bad) problems.push(`${n}有 ${bad} 筆看不懂，已略過`);
    });
    return { days, workouts, found, problems };
  }

  /* Merge an import into what is stored. HRV readings merge by time; a day's step and distance totals only grow,
     so the larger one wins and a half-finished day never replaces a full one. */
  function merge(old, add) {
    const days = JSON.parse(JSON.stringify((old && old.days) || {}));
    Object.entries((add && add.days) || {}).forEach(([d, x]) => {
      const o = days[d] || (days[d] = {});
      if (x.hrv) o.hrv = Object.assign(o.hrv || {}, x.hrv);
      ['steps', 'dist'].forEach((k) => { if (x[k] != null) o[k] = Math.max(o[k] || 0, x[k]); });
    });
    const by = {}; [...((old && old.workouts) || []), ...((add && add.workouts) || [])].forEach((w) => { by[w.date + w.time + w.name] = w; });
    return Object.assign({}, old, { days, workouts: Object.values(by).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)) });
  }

  const api = { parse, merge, parseDate, parseDuration };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HealthImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
