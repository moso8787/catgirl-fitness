/* 貓娘進食：點「🍙」選食物餵她（或對她說「給你吃烤魚」），午餐、晚餐時間她也會自己吃一次。
   食物由程式疊在手上，咬一口缺一塊；中間咀嚼循環好幾輪，吃完冒愛心、好感度加一點（每天有上限）。
   window.__cgFeed(foodId)  餵食  /  window.__cgEatStop()  中止 */
(() => {
  const BASE = window.__CG_BASE || '', ART = 'eat2';
  const FOODS = [
    { id: 'grill', name: '烤魚', re: /烤魚/, fav: 1, say: '烤魚！外皮焦焦的，最喜歡了喵～！' },
    { id: 'dried', name: '小魚乾', re: /小魚乾/, fav: 1, say: '小魚乾！香香脆脆的，我最愛了～！' },
    { id: 'can', name: '鮪魚罐頭', re: /鮪魚|罐頭/, say: '罐頭打開了～好香喵！' },
    { id: 'chicken', name: '炸雞腿', re: /炸雞|雞腿/, say: '炸雞腿！外酥內嫩，幸福喵～' },
    { id: 'onigiri', name: '三角飯糰', re: /飯糰/, say: '飯糰軟軟的，好好吃～' },
    { id: 'cake', name: '草莓蛋糕', re: /蛋糕/, say: '草莓蛋糕！甜到心裡去了，想轉圈圈～' },
    { id: 'taiyaki', name: '鯛魚燒', re: /鯛魚燒/, say: '鯛魚燒，熱熱甜甜的好好吃喵～' },
    { id: 'milk', name: '牛奶', re: /牛奶/, say: '牛奶好好喝～鬍子都沾到了啦。' },
  ];
  const IMG = {}; FOODS.forEach((f) => { const i = new Image(); i.src = `${BASE}catgirl/foods/${f.id}.png?v=${ART}`; IMG[f.id] = i; });
  const FR = []; let frPre = false;
  const frUrl = (n) => `${BASE}catgirl/eat/e${n}.webp?v=${ART}`;
  const preFrames = () => { if (frPre) return; frPre = true; for (let n = 1; n <= 8; n++) { const i = new Image(); i.src = frUrl(n); FR[n] = i; } };
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const cgEl = document.getElementById('cg');
  if (!cgEl) return;
  const rnd = (a) => a[Math.floor(Math.random() * a.length)];
  const away = () => document.hidden || !document.hasFocus();

  const st = document.createElement('style');
  st.textContent = '#cg.eating2 #cgCanvas{visibility:hidden}' +
    '#cgEat{position:fixed;z-index:22;pointer-events:none;user-select:none;will-change:transform,opacity;transition:opacity .25s;opacity:0}' +
    '#cgEatFood{position:fixed;z-index:23;pointer-events:none;will-change:transform}' +
    '#cgFeedBtn{position:fixed;z-index:40;min-height:36px;padding:2px 12px;border-radius:999px;background:rgba(16,26,44,.92);font-size:15px}' +
    '#cgFeedPan{position:fixed;z-index:41;display:grid;grid-template-columns:repeat(4,54px);gap:6px;padding:10px;border-radius:14px;background:rgba(16,26,44,.97);border:1px solid rgba(120,180,255,.25)}' +
    '#cgFeedPan[hidden]{display:none}#cgFeedPan button{min-height:0;padding:3px;height:58px;border-radius:10px;background:rgba(255,255,255,.06);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font-size:10px;line-height:1.1}' +
    '#cgFeedPan img{height:30px;max-width:44px;object-fit:contain}#cgFeedPan .t{grid-column:1/-1;font-size:12px;opacity:.75;text-align:center}';
  document.head.appendChild(st);

  const eEl = document.createElement('img'); eEl.id = 'cgEat'; eEl.hidden = true; eEl.draggable = false; eEl.setAttribute('aria-hidden', 'true'); document.body.appendChild(eEl);
  const fEl = document.createElement('canvas'); fEl.id = 'cgEatFood'; fEl.hidden = true; fEl.setAttribute('aria-hidden', 'true'); document.body.appendChild(fEl);

  /* ---- 食物被咬的樣子：缺口 + 縮小；牛奶用「喝掉一半」 ---- */
  const BITES = { // 缺口圓心（0~1）與半徑
    1: [[0.82, 0.26, 0.3]], 2: [[0.82, 0.26, 0.3], [0.32, 0.55, 0.42]],
  };
  function drawFood(id, bites) {
    const im = IMG[id]; if (!im || !im.naturalWidth) return;
    const w = im.naturalWidth, h = im.naturalHeight; fEl.width = w; fEl.height = h;
    const x = fEl.getContext('2d'); x.clearRect(0, 0, w, h); x.globalCompositeOperation = 'source-over'; x.drawImage(im, 0, 0);
    if (!bites) return;
    if (id === 'milk') { /* 杯子裡的牛奶往下降：把杯內的白色換成杯子的淡藍 */
      const d = x.getImageData(0, 0, w, h), lv = bites === 1 ? 0.55 : 0.8; /* 牛奶面降到這個高度（0 在頂端） */
      for (let yy = Math.round(h * 0.3); yy < Math.round(h * lv); yy++) for (let xx = Math.round(w * 0.2); xx < Math.round(w * 0.82); xx++) {
        const i = (yy * w + xx) * 4; if (d.data[i + 3] > 200 && d.data[i] > 235 && d.data[i + 1] > 235 && d.data[i + 2] > 235) { d.data[i] = 205; d.data[i + 1] = 232; d.data[i + 2] = 250; }
      }
      x.putImageData(d, 0, 0); return;
    }
    if (id === 'can') { /* 罐頭不咬缺口：裡面的魚肉變少（右半邊的粉紅魚肉換成罐頭內側的金屬色） */
      const d = x.getImageData(0, 0, w, h);
      for (let yy = 0; yy < h; yy++) for (let xx = Math.round(w * (bites === 1 ? 0.46 : 0.2)); xx < w; xx++) {
        const i = (yy * w + xx) * 4, r = d.data[i], g = d.data[i + 1], b = d.data[i + 2];
        if (d.data[i + 3] > 200 && r > 190 && r - g > 45 && r - b > 35 && yy < h * 0.6) { d.data[i] = 196; d.data[i + 1] = 202; d.data[i + 2] = 214; }
      }
      x.putImageData(d, 0, 0); return;
    }
    x.globalCompositeOperation = 'destination-out';
    (BITES[bites] || BITES[2]).forEach(([cx, cy, r]) => { x.beginPath(); x.arc(cx * w, cy * h, r * Math.min(w, h), 0, 7); x.fill(); });
    /* 缺口邊緣補一圈深色線，看起來像咬痕 */
    x.globalCompositeOperation = 'source-atop'; x.lineWidth = Math.max(2, w * 0.03); x.strokeStyle = '#96606c';
    (BITES[bites] || BITES[2]).forEach(([cx, cy, r]) => { x.beginPath(); x.arc(cx * w, cy * h, r * Math.min(w, h), 0, 7); x.stroke(); });
  }

  /* ---- 動作：影格 ms 食物位置 ---- */
  const CH = [3, 4, 5, 4];
  const POS = { chest: [0.53, 0.585, 0.25], mouth: [0.5, 0.47, 0.2] }; /* 手的位置（占圖寬/圖高）與食物寬度 */
  function seq() {
    const s = [], chew = (n, food, b) => { for (let k = 0; k < n; k++) CH.forEach((f) => s.push({ f, ms: 230, food, nod: 1, b })); };
    s.push({ f: 7, ms: 700, food: 'chest', b: 0 });               // 捧著期待
    s.push({ f: 1, ms: 650, food: 'mouth', b: 0 });               // 舉到嘴邊
    s.push({ f: 2, ms: 500, food: 'mouth', b: 1, bite: 1 });      // 咬下第一口
    chew(4, 'chest', 1);                                          // 嚼嚼嚼（4 輪）
    s.push({ f: 6, ms: 1100, food: null });                       // 捧臉陶醉
    s.push({ f: 7, ms: 450, food: 'chest', b: 1 });
    s.push({ f: 1, ms: 450, food: 'mouth', b: 1 });
    s.push({ f: 2, ms: 500, food: null, bite: 2 });               // 咬下最後一口（食物吃光）
    chew(4, null, 2);                                             // 再嚼 4 輪
    s.push({ f: 7, ms: 800, food: null });                        // 吞下、滿足微笑
    s.push({ f: 8, ms: 1000, food: null });                       // 擦嘴
    return s;
  }

  let eating = false, T = 0, curFood = null;
  const place = () => {
    const panel = document.getElementById('cgPanel'); if (!panel) return null;
    const pr = panel.getBoundingClientRect(), H = pr.height * 0.45, Wd = H * 579 / 560; /* 坐著的頭和站著的頭差不多大；腳底對齊面板底 */
    return { H, Wd, left: Math.max(4, Math.min(innerWidth - Wd - 4, pr.left + pr.width / 2 - Wd / 2)), top: Math.min(innerHeight - 6, pr.bottom) - H };
  };
  let T0 = 0, WD = 0;
  function endEat(natural) {
    clearTimeout(T); clearTimeout(WD); eating = false; window.__cgEating = false;
    eEl.style.opacity = '0'; fEl.hidden = true;
    if (!natural) { eEl.hidden = true; cgEl.classList.remove('eating2'); } /* 中途停止：立刻還原，不等計時器（背景分頁的計時器會被瀏覽器拖慢） */
    setTimeout(() => { if (!eating) { eEl.hidden = true; cgEl.classList.remove('eating2'); } }, 260);
    if (!natural) cgEl.classList.remove('eating2');
  }
  window.__cgEatStop = () => { if (eating) endEat(false); };
  /* 切到別的分頁或視窗失焦：馬上停，回來時不會看到卡在半途的畫面 */
  document.addEventListener('visibilitychange', () => { if (eating && (document.hidden || Date.now() - T0 > 28000)) endEat(false); });
  addEventListener('blur', () => { if (eating && document.hidden) endEat(false); });
  addEventListener('pagehide', () => { if (eating) endEat(false); });
  const DKEY = 'cg-feed-day', daily = () => { try { const o = JSON.parse(localStorage.getItem(DKEY) || '{}'); return o.d === new Date().toDateString() ? o.n : 0; } catch (e) { return 0; } };
  const bump = () => { try { localStorage.setItem(DKEY, JSON.stringify({ d: new Date().toDateString(), n: daily() + 1 })); } catch (e) {} };
  const MAXDAY = 5;

  function feed(id, auto) {
    const f = FOODS.find((x) => x.id === id); if (!f || eating) return false;
    if (cgEl.classList.contains('closed') || away()) return false;
    if (window.__cgMusic) { window.__cgSay && window.__cgSay(window.__cgListening ? '現在在聽歌，等一下再吃喵！' : '現在在唱歌跳舞，等一下再吃喵！', 'shy'); return false; }
    if (daily() >= MAXDAY && !auto) { window.__cgSay && window.__cgSay('肚子好撐，今天吃不下了啦……明天再吃喵～', 'shy'); return false; }
    if (!IMG[id].naturalWidth) return false;
    preFrames();
    if (window.__cgAct) { try { window.__cgAct('stand'); } catch (e) {} }
    eating = true; window.__cgEating = true; curFood = f; bump(); T0 = Date.now();
    clearTimeout(WD); WD = setTimeout(() => { if (eating) endEat(false); }, 30000); /* 保險：最久 30 秒，一定結束 */
    if (window.__cgSay) window.__cgSay(auto ? '到吃飯時間囉，いただきます！' : (f.fav ? '給我的嗎？！烤魚小魚乾是我的最愛，謝謝老大！いただきます！' : '給我的嗎？謝謝老大！いただきます！'), 'happy');
    const steps = seq(); let i = 0, p = null;
    const run = () => {
      if (!eating) return;
      if (away() || document.hidden || cgEl.classList.contains('closed') || Date.now() - T0 > 28000) { endEat(false); return; }
      const s = steps[i];
      if (!s) { finish(); return; }
      if (i === 0) { p = place(); eEl.style.height = p.H + 'px'; eEl.style.width = p.Wd + 'px'; eEl.style.left = p.left + 'px'; eEl.style.top = p.top + 'px'; }
      else { const q = place(); if (q) { p = q; eEl.style.height = p.H + 'px'; eEl.style.width = p.Wd + 'px'; eEl.style.left = p.left + 'px'; eEl.style.top = p.top + 'px'; } }
      eEl.src = frUrl(s.f);
      if (i === 0) { eEl.hidden = false; cgEl.classList.add('eating2'); requestAnimationFrame(() => { eEl.style.opacity = '1'; }); }
      eEl.style.transform = s.nod && !calm ? `translateY(${i % 2 ? 3 : -2}px)` : 'translateY(0)';
      if (s.food) { /* 食物放在手上 */
        const ps = POS[s.food], bi = s.b || 0;
        if (fEl.dataset.k !== f.id + ':' + bi) { drawFood(f.id, bi); fEl.dataset.k = f.id + ':' + bi; }
        const fw = ps[2] * p.Wd * (bi === 0 ? 1 : bi === 1 ? 0.85 : 0.7), fh = fw * fEl.height / Math.max(1, fEl.width);
        fEl.style.width = fw + 'px'; fEl.style.height = fh + 'px';
        fEl.style.left = (p.left + ps[0] * p.Wd - fw / 2) + 'px'; fEl.style.top = (p.top + ps[1] * p.H - fh / 2 + (s.nod ? (i % 2 ? 3 : -2) : 0)) + 'px';
        fEl.hidden = false;
      } else fEl.hidden = true;
      i++; T = setTimeout(run, calm ? s.ms * 1.2 : s.ms);
    };
    const finish = () => {
      endEat(true);
      if (window.__cgEmote) window.__cgEmote('heart');
      if (window.__cgBondPost) window.__cgBondPost('feed');
      setTimeout(() => { if (window.__cgSay) window.__cgSay(f.say, 'happy'); }, 500);
      window.__cgFed = { id: f.id, name: f.name, t: Date.now() };
    };
    fEl.dataset.k = '';
    /* 等第一張圖載入再開演，避免閃爍 */
    let started = false; const first = FR[7], go = () => { if (eating && !started) { started = true; run(); } }; /* 只能啟動一次，否則兩條計時鏈會把動畫加速、互相打架 */
    if (first && first.complete && first.naturalWidth) go(); else { first.onload = go; setTimeout(go, 1500); }
    return true;
  }
  window.__cgFeed = (id) => feed(id, false);

  /* ---- 餵食選單（🍙 按鈕在 🎵 旁邊） ---- */
  const fb = document.createElement('button'); fb.id = 'cgFeedBtn'; fb.type = 'button'; fb.textContent = '🍙'; fb.title = '餵貓娘吃東西'; fb.setAttribute('aria-label', '餵貓娘吃東西');
  const pan = document.createElement('div'); pan.id = 'cgFeedPan'; pan.hidden = true;
  pan.innerHTML = '<div class="t">今天要餵什麼？（最愛：烤魚、小魚乾）</div>' + FOODS.map((f) => `<button type="button" data-f="${f.id}" aria-label="餵${f.name}"><img alt="" src="${BASE}catgirl/foods/${f.id}.png?v=${ART}"><span>${f.name.replace('三角', '').replace('鮪魚', '')}</span></button>`).join('');
  document.body.appendChild(fb); document.body.appendChild(pan);
  function placeBtn() {
    const mb = document.getElementById('cgMusicBtn');
    if (mb) { const r = mb.getBoundingClientRect(); fb.style.left = (window.__CG_HOST ? r.left - 6 - (fb.offsetWidth || 44) : r.right + 6) + 'px'; /* HA：右邊是 🔑，改放左邊 */ fb.style.top = r.top + 'px'; fb.style.right = 'auto'; fb.style.bottom = 'auto'; if (!(r.width > 0)) { fb.style.left = '70px'; fb.style.top = (innerHeight - 92) + 'px'; } }
    else { fb.style.left = '70px'; fb.style.bottom = '56px'; }
    const b = fb.getBoundingClientRect(); pan.style.left = Math.max(6, Math.min(innerWidth - 250, b.left)) + 'px'; pan.style.bottom = (innerHeight - b.top + 6) + 'px';
  }
  placeBtn(); if (window.__CG_HOST) setInterval(placeBtn, 1600); addEventListener('resize', placeBtn); setTimeout(placeBtn, 1500); setTimeout(placeBtn, 4000);
  fb.addEventListener('click', (e) => { e.stopPropagation(); placeBtn(); pan.hidden = !pan.hidden; });
  pan.addEventListener('click', (e) => { const b = e.target.closest('button[data-f]'); if (!b) return; pan.hidden = true; feed(b.dataset.f, false); });
  document.addEventListener('click', (e) => { if (!pan.hidden && !pan.contains(e.target) && e.target !== fb) pan.hidden = true; });

  /* ---- 對她說「給你吃烤魚」 ---- */
  window.__cgFeedText = (t) => {
    t = String(t || ''); if (!/吃|餵|喂|給你|請你/.test(t)) return false;
    if (/不要|別|不用|不能|可不可以不|為什麼|怎麼/.test(t) && !/給你吃|餵你/.test(t)) return false;
    const f = FOODS.find((x) => x.re.test(t));
    if (f && /(給你|餵你|請你|來[，,\s]*吃|吃[個一]?|要不要吃|喂你)/.test(t)) return feed(f.id, false);
    if (/(給你吃|餵你|喂你)/.test(t)) return feed(rnd(FOODS).id, false);
    return false;
  };

  /* ---- 午餐、晚餐時間自己吃（每餐一次；睡著、唱歌、頁面不在前景不做） ---- */
  setInterval(() => {
    if (eating || window.__cgAsleep || window.__cgMusic || away() || cgEl.classList.contains('closed')) return;
    const d = new Date(), hm = d.getHours() * 60 + d.getMinutes(), meal = (hm >= 690 && hm <= 735) ? 'l' : (hm >= 1050 && hm <= 1095) ? 'd' : '';
    if (!meal) return;
    const k = 'cg-eat-' + d.toDateString() + meal; let done = false; try { done = !!localStorage.getItem(k); } catch (e) {}
    if (done || window.__cgWaking || window.__cgScareBusy) return;
    const fa = FOODS.filter((x) => x.fav), pool = Math.random() < 0.4 ? fa : FOODS;
    if (feed(rnd(pool).id, true)) { try { localStorage.setItem(k, '1'); } catch (e) {} }
  }, 20000);
})();
