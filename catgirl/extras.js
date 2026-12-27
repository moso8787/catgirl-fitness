/* Catgirl extras: falls asleep (sleep.gif) after being idle, wakes when clicked or spoken to;
   now and then walks along the bottom of the page (walk.gif, drawn facing right, mirrored when walking left). */
(function () {
  const box = document.getElementById('cg'), panel = document.getElementById('cgPanel');
  if (!box || !panel) return;
  if (window.__cgExtrasLoaded) return; window.__cgExtrasLoaded = true; /* never run two copies of this script */
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  /* per-page settings (set before this file loads by whoever embeds her, e.g. Home Assistant): { noScare, skip:['walk','perch',...] } */
  const HOST = window.__CG_HOST || {}, SKIP = HOST.skip || [];
  /* 閒置才藝（讀書／健身）開關：預設關閉（TALENTS 為空），行為和以前完全一樣：3 分鐘沒反應就睡。
     圖到了之後由頁面設 window.__CG_HOST = { talents: ['study','workout'] }（並在 act() 加上對應動作）才會啟用：
     5 分鐘～1 小時之間約 75% 的空檔輪流做才藝，1 小時才睡覺。 */
  const TALENTS = (HOST.talents || []).filter((k) => SKIP.indexOf(k) < 0);
  const SLEEP_AFTER = TALENTS.length ? 60 * 60000 : 3 * 60000, ROUTINE_AFTER = 5 * 60000; /* 有才藝時：閒置 5 分鐘才開始讀書／健身，閒置 1 小時才睡；沒有才藝時維持 3 分鐘睡 */
  const FRAMES = [1, 2, 3, 4, 5, 6].map((i) => `${window.__CG_BASE||''}catgirl/sleep/sleep_0${i}.webp?v=4`);
  const WFRAMES = [2, 3, 4, 6, 7, 8].map((i) => `${window.__CG_BASE||''}catgirl/walk/walk_0${i}.webp?v=7`) /* frames 1 and 5 duplicate the landing poses 8 and 4, which made the stride stall */;
  WFRAMES.forEach((u) => { const im = new Image(); im.src = u; });
  const RFRAMES = [1, 2, 3, 4, 5, 6].map((i) => `${window.__CG_BASE||''}catgirl/run/run_0${i}.webp?v=4`);
  RFRAMES.forEach((u) => { const im = new Image(); im.src = u; });
  let wf = 0, wAnim = 0, ballEl = null;
  let frame = 0, sleepAnim = 0;
  let state = 'awake', lastAct = Date.now(), walkRaf = 0, walkTimer = 0;

  const st = document.createElement('style');
  st.textContent =
    '#cgPanel{margin-bottom:14px}' +
    '#cgBall{position:fixed;left:0;top:0;z-index:22;font-size:30px;line-height:1;pointer-events:none;will-change:transform;filter:drop-shadow(0 3px 2px rgba(0,0,0,.4))}' +
    '#cgBall::after{content:"";position:absolute;inset:-18px}' +
    '#cgYarn{min-height:36px;min-width:36px;padding:2px 8px;font-size:18px;border-radius:999px;background:rgba(16,26,44,.92)}' +
    '#cgZ{position:absolute;left:24%;bottom:98px;width:60px;height:60px;pointer-events:none;display:none}' +
    '#cg.asleep #cgZ{display:block}' +
    '#cgZ i{position:absolute;left:0;bottom:0;font:700 16px/1 system-ui,sans-serif;font-style:normal;color:#cfe6ff;text-shadow:0 0 6px rgba(120,180,255,.7);opacity:0;animation:cgz 3.3s ease-in-out infinite}' +
    '#cgZ i:nth-child(2){animation-delay:1.1s;font-size:20px}#cgZ i:nth-child(3){animation-delay:2.2s;font-size:25px}' +
    '@keyframes cgz{0%{transform:translate(0,0) scale(.6) rotate(-8deg);opacity:0}20%{opacity:.95}100%{transform:translate(26px,-46px) scale(1.25) rotate(10deg);opacity:0}}' +
    '@media(prefers-reduced-motion:reduce){#cgZ i{animation:none;opacity:.8}#cgZ i:nth-child(2){left:12px;bottom:14px}#cgZ i:nth-child(3){left:26px;bottom:28px}}' +
    '#cgSleep{position:absolute;left:25%;right:25%;bottom:0;width:50%;height:auto;max-height:100%;object-fit:contain;cursor:pointer}' +
    '#cgSleep[hidden]{display:none}' +
    '#cg.asleep #cgCanvas,#cg.walking #cgCanvas{visibility:hidden}' +
    (/[?&]debug\b/.test(location.search) ? '' : '#cgChips{display:none!important}') +
    '#cgWalk{position:fixed;bottom:max(10px,env(safe-area-inset-bottom));z-index:19;height:min(230px,30.6vh);width:auto;cursor:pointer;will-change:transform;user-select:none;-webkit-user-drag:none}';
  document.head.appendChild(st);

  const sleepImg = document.createElement('img');
  sleepImg.id = 'cgSleep'; sleepImg.alt = '貓娘睡著了，點她叫醒'; sleepImg.hidden = true; sleepImg.draggable = false;
  panel.appendChild(sleepImg);
  const zz = document.createElement('div');
  zz.id = 'cgZ'; zz.setAttribute('aria-hidden', 'true'); zz.innerHTML = '<i>z</i><i>Z</i><i>Z</i>';
  panel.appendChild(zz);
  const walkImg = document.createElement('img');
  walkImg.id = 'cgWalk'; walkImg.alt = '貓娘在走路'; walkImg.hidden = true; walkImg.draggable = false;
  document.body.appendChild(walkImg);

  const closed = () => box.classList.contains('closed');
  /* the chat bar under her ("跟貓娘說話…" + send + mute): its top edge is the invisible wall she sits on and peeks over */
  const formEl = document.getElementById('cgForm'), inEl = document.getElementById('cgIn');
  const barOK = () => !!(formEl && formEl.offsetParent && !closed());
  const typing = () => document.activeElement === inEl;
  const cg = () => window.__catgirl;

  /* lying-asleep sprite (breathing) and the wake-up sequence: curled up -> stretch -> standing, from the GPT art */
  const WF = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `${window.__CG_BASE||''}catgirl/dance/W${i}.webp?v=1`);
  let wPre = false;
  const wEl = document.createElement('img');
  wEl.id = 'cgWake'; wEl.hidden = true; wEl.draggable = false; wEl.alt = '貓娘睡著了，點她叫醒';
  wEl.style.cssText = 'position:fixed;z-index:22;user-select:none;will-change:transform,opacity;transition:opacity .25s;opacity:0';
  document.body.appendChild(wEl);
  const stW = document.createElement('style'); stW.textContent = '#cg.waking #cgCanvas{visibility:hidden}'; document.head.appendChild(stW);
  let wBreath = null, wT = 0;
  function placeW() {
    const pr = panel.getBoundingClientRect(), H = Math.min(270, innerHeight * 0.378) * Math.min(1, pr.height / 320), Wd = H * 376 / 400;
    wEl.style.height = H + 'px'; wEl.style.width = Wd + 'px';
    wEl.style.left = Math.max(4, Math.min(innerWidth - Wd - 4, pr.left + pr.width / 2 - Wd / 2)) + 'px';
    wEl.style.top = (Math.min(innerHeight - 6, pr.bottom) - H) + 'px';
  }
  window.addEventListener('resize', () => { if (!wEl.hidden) placeW(); });
  function preW() { if (wPre) return; wPre = true; WF.forEach((u) => { const im = new Image(); im.src = u; }); }
  setTimeout(preW, 4000);
  function showLying() {
    clearTimeout(wT); placeW(); wEl.src = WF[0]; wEl.hidden = false; wEl.style.pointerEvents = 'auto'; wEl.style.cursor = 'pointer';
    requestAnimationFrame(() => { wEl.style.opacity = '1'; });
    if (wBreath) wBreath.cancel();
    wEl.style.transformOrigin = '50% 100%';
    wBreath = wEl.animate([{ transform: 'scale(1,1)' }, { transform: 'scale(1.012,1.03)' }, { transform: 'scale(1,1)' }], { duration: 3600, iterations: Infinity, easing: 'ease-in-out' });
  }
  wEl.addEventListener('click', () => { if (state === 'asleep') wake(); });
  function playWake() {
    if (wEl.hidden || calm) { wEl.hidden = true; return; }
    preW(); window.__cgWaking = true; box.classList.add('waking');
    if (wBreath) { wBreath.cancel(); wBreath = null; }
    wEl.style.pointerEvents = 'none'; placeW();
    const dur = [450, 550, 650, 950, 650, 1100, 650, 800]; let i = 1;
    const step = () => {
      if (i >= WF.length) { wEl.style.opacity = '0'; box.classList.remove('waking'); wT = setTimeout(() => { wEl.hidden = true; window.__cgWaking = false; touch2(); }, 260); return; }
      wEl.src = WF[i]; wT = setTimeout(step, dur[i]); i++;
    };
    wT = setTimeout(step, dur[0]);
  }
  const touch2 = () => { lastAct = Date.now(); };
  function sleep() {
    if (state !== 'awake' || studying || closed() || !cg() || window.__cgMusic || scaring || doodling || window.__cgWaking) return;
    if (window.__cgEating && window.__cgEatStop) window.__cgEatStop(); /* 要睡了就先把吃東西收掉，不要兩個疊在一起 */
    endPerch(); state = 'asleep'; window.__cgAsleep = true;
    frame = 0; clearInterval(sleepAnim);
    if (calm || !wEl.animate) { sleepImg.src = FRAMES[0]; sleepAnim = setInterval(() => { frame = (frame + 1) % FRAMES.length; sleepImg.src = FRAMES[frame]; }, 400); sleepImg.hidden = false; }
    else showLying();
    box.classList.add('asleep');
    dreams = 0; scheduleDream();
  }
  let dreams = 0, dreamT = 0; const recent = [];
  function scheduleDream() {
    clearTimeout(dreamT);
    if (state !== 'asleep' || dreams >= 6) return;
    dreamT = setTimeout(async () => {
      if (state !== 'asleep' || document.hidden || !document.hasFocus()) { scheduleDream(); return; }
      let tk = ''; try { tk = localStorage.getItem('cg-brain-token') || ''; } catch (e) {}
      let text = '';
      if (tk) {
        try {
          const r = await fetch('https://catgirl-brain.catgirl-brain.workers.dev/dream', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tk }, body: JSON.stringify({ recent: recent.join('、') }) });
          if (r.ok) text = (await r.json()).text || '';
        } catch (e) {}
      }
      if (!text) text = ['唔…再五分鐘…', '喵…那是我的魚…', '嘿嘿…好香喔…'][Math.floor(Math.random() * 3)];
      if (state === 'asleep' && window.__cgSay) { window.__cgSay(text, 'sleepy', true); recent.push(text.slice(0, 12)); if (recent.length > 3) recent.shift(); dreams++; }
      scheduleDream();
    }, 35000 + Math.random() * 55000);
  }
  let lastDreamNow = 0;
  async function dreamNow() {
    if (Date.now() - lastDreamNow < 20000) return; lastDreamNow = Date.now();
    let tk = ''; try { tk = localStorage.getItem('cg-brain-token') || ''; } catch (e) {}
    let text = '';
    if (tk) {
      try {
        const r = await fetch('https://catgirl-brain.catgirl-brain.workers.dev/dream', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tk }, body: JSON.stringify({ recent: recent.join('、') }) });
        if (r.ok) text = (await r.json()).text || '';
      } catch (e) {}
    }
    if (!text) text = ['唔…再五分鐘…', '喵…那是我的魚…', '嘿嘿…好香喔…'][Math.floor(Math.random() * 3)];
    if (state === 'asleep' && window.__cgSay) { window.__cgSay(text, 'sleepy'); recent.push(text.slice(0, 12)); if (recent.length > 3) recent.shift(); }
  }
  function wake(quiet, skipAnim) {
    if (state !== 'asleep') return;
    state = 'awake'; window.__cgAsleep = false; lastAct = Date.now();
    sleepImg.hidden = true; box.classList.remove('asleep'); clearTimeout(dreamT); clearInterval(sleepAnim);
    if (skipAnim) { clearTimeout(wT); if (wBreath) { wBreath.cancel(); wBreath = null; } wEl.style.opacity = '0'; wEl.hidden = true; box.classList.remove('waking'); window.__cgWaking = false; }
    else playWake();
    try {
      if (!quiet && cg()) {
        if (Math.random() < 0.7) { cg().setExp('angry', 3000); if (window.__cgSay) window.__cgSay(['唔…吵醒人家了啦。', '哼，我正夢到好吃的耶！', '嗚…還想再睡一下…'][Math.floor(Math.random() * 3)], 'angry', true); }
        else cg().setExp('shy', 3500);
      }
    } catch (e) {}
  }
  sleepImg.addEventListener('click', () => wake());

  function stopWalk() {
    cancelAnimationFrame(walkRaf); walkRaf = 0;
    clearInterval(wAnim); walkImg.hidden = true; box.classList.remove('walking');
    walkImg.style.height = '';
    if (ballEl) { ballEl.remove(); ballEl = null; }
    if (state === 'walking') state = 'awake';
  }
  function walk(force) {
    if (window.__cgMusic || window.__cgWaking || window.__cgEating || perched || doodling || scaring || calm || state !== 'awake' || closed() || !cg() || document.hidden) return false;
    if ((!force && Date.now() - lastAct < 8000) || document.activeElement === document.getElementById('cgIn')) return false;
    const pr = panel.getBoundingClientRect();
    const startX = pr.left, dist = Math.min(innerWidth - pr.width - 30, 560);
    if (dist < 80) return false;
    wf = 0; walkImg.src = WFRAMES[0]; clearInterval(wAnim);
    wAnim = setInterval(() => { wf = (wf + 1) % WFRAMES.length; walkImg.src = WFRAMES[wf]; }, 225);
    state = 'walking';
    box.classList.add('walking');
    const w = pr.width, SPEED = 120; /* px per second; one 6-frame cycle (225 ms a frame) covers two steps of the 230 px sprite, ~170 px, so the planted foot does not slide */
    /* feet on the same ground line as the Live2D figure: the bottom edge of the panel */
    walkImg.style.bottom = Math.max(0, innerHeight - pr.bottom - 3) + 'px';
    walkImg.hidden = false; walkImg.style.left = '0px';
    let x = startX, dir = -1, t0 = 0, last = 0;
    const flip = () => { walkImg.style.transform = `translateX(${x}px) scaleX(${dir < 0 ? -1 : 1})`; };
    flip();
    const step = (t) => {
      if (state !== 'walking') return;
      if (!t0) t0 = last = t;
      const dt = Math.min(0.1, (t - last) / 1000); last = t;
      x += dir * SPEED * dt;
      if (dir < 0 && x <= startX - dist) { x = startX - dist; dir = 1; }
      else if (dir > 0 && x >= startX) { stopWalk(); return; }
      flip();
      walkRaf = requestAnimationFrame(step);
    };
    walkRaf = requestAnimationFrame(step);
    return true;
  }
  walkImg.addEventListener('click', () => { stopWalk(); try { cg().setExp('happy', 4000); } catch (e) {} });


  /* yarn-ball game: she dashes after a thrown ball on all fours, bats it away a few times, then walks back and sits or naps */
  function setFrames(list, ms) {
    clearInterval(wAnim); wf = 0; walkImg.src = list[0];
    wAnim = setInterval(() => { wf = (wf + 1) % list.length; walkImg.src = list[wf]; }, ms);
  }
  function throwBall(tx) {
    if (calm || window.__cgMusic || scaring) return false;
    endPerch(); endDoodle(); try { purrKill(); } catch (e) {}
    if (state === 'asleep') { wake(true); setTimeout(() => throwBall(tx), 700); return true; }
    if (state !== 'awake' || closed() || !cg() || document.hidden) return false;
    stopAll(); /* 一次只能有一隻：先收掉吃東西、起床動畫、坐/跳等，再開始追球 */
    const pr = panel.getBoundingClientRect(), ground = pr.bottom;
    tx = Math.max(170, Math.min(innerWidth - 90, tx));
    state = 'walking'; touch();
    box.classList.add('walking');
    const el = document.createElement('div'); el.id = 'cgBall'; el.textContent = '\u{1F9F6}';
    el.style.pointerEvents = 'auto'; el.style.cursor = 'grab'; el.style.touchAction = 'none'; el.style.userSelect = 'none';
    document.body.appendChild(el); ballEl = el;
    let held = false, hist = [], endStart = 0;
    walkImg.style.height = 'min(167px,22.5vh)';
    walkImg.style.bottom = Math.max(0, innerHeight - ground - 3) + 'px';
    walkImg.hidden = false; walkImg.style.left = '0px';
    setFrames(RFRAMES, 85);
    const startX = pr.left + pr.width / 2;
    let W = (walkImg.getBoundingClientRect().height || 185) * 517 / 383;
    let x = startX - W / 2, dir = tx < startX ? -1 : 1;
    const THROW = 650, sx = startX, sh = pr.height * 0.45;
    let bx = sx, bh = sh, bvx = 0, bvy = 0, rot = 0;
    let t0 = 0, last = 0, bats = 0, lastBat = 0, phase = 'throw', endAt = 0, backMode = false;
    const BATS_MAX = 3 + Math.floor(Math.random() * 3);
    const draw = () => {
      walkImg.style.transform = `translateX(${x}px) scaleX(${dir < 0 ? -1 : 1})`;
      if (ballEl) ballEl.style.transform = `translate(${bx - 15}px,${ground - 32 - bh}px) rotate(${rot}deg)`;
    };
    draw();
    const step = (t) => {
      if (state !== 'walking') return;
      if (!t0) t0 = last = t;
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      const now = t - t0;
      if (phase === 'throw') {
        const k = Math.min(1, now / THROW);
        bx = sx + (tx - sx) * k; bh = sh * (1 - k) + 150 * 4 * k * (1 - k); rot = k * 720;
        if (k >= 1) { phase = 'chase'; bh = 0; bvx = 0; bvy = 0; }
      }
      if ((phase === 'chase' || phase === 'end') && !held) {
        bx += bvx * dt; bvx *= Math.pow(bh > 0 ? 0.8 : 0.3, dt); bh += bvy * dt; bvy -= 1100 * dt;
        if (bh < 0) { bh = 0; bvy = bvy < -80 ? -bvy * 0.45 : 0; }
        const top = ground - 20;
        if (bh > top) { bh = top; bvy = -Math.abs(bvy) * 0.5; }
        if (bx < 170) { bx = 170; bvx = Math.abs(bvx) * 0.7; } else if (bx > innerWidth - 60) { bx = innerWidth - 60; bvx = -Math.abs(bvx) * 0.7; }
        rot += bvx * dt * 1.2;
      }
      if (phase === 'chase' && now > 40000) { phase = 'end'; endAt = 0; endStart = now; }
      if (phase === 'throw' || phase === 'chase' || (phase === 'end' && held)) {
        const hx = x + W * (dir > 0 ? 0.88 : 0.12), dx = bx - hx;
        if (Math.abs(dx) > 25) dir = dx > 0 ? 1 : -1;
        const mv = Math.min(Math.abs(dx), 360 * dt);
        if (Math.abs(dx) > 18) x += (dx > 0 ? 1 : -1) * mv;
        if (phase === 'chase' && Math.abs(dx) < 34 && bh < 25 && now - lastBat > 450) {
          bats++; lastBat = now;
          bvx = dir * (300 + Math.random() * 280); bvy = 280; rot += dir * 40;
          if (bats >= BATS_MAX) { phase = 'end'; endAt = 0; endStart = now; }
        }
      } else if (phase === 'end') {
        const hx = x + W * (dir > 0 ? 0.88 : 0.12), dx = bx - hx;
        if (Math.abs(dx) > 25) { dir = dx > 0 ? 1 : -1; x += dir * Math.min(Math.abs(dx), 360 * dt); }
        if (!held && ((Math.abs(bvx) < 14 && bh === 0 && Math.abs(dx) < 40) || (endStart && now - endStart > 7000))) {
          if (endStart && now - endStart > 7000 && !endAt) { bvx = 0; bh = 0; bx = Math.max(170, Math.min(innerWidth - 60, x + W / 2)); }
          if (!endAt) {
            endAt = now; clearInterval(wAnim); walkImg.src = RFRAMES[2];
            try { cg().setExp('happy', 4000); } catch (e) {}
            if (window.__cgSay) window.__cgSay(['抓到啦～毛線球是我的！', '嘿嘿，再丟一次嘛！', '呼…跑好累，可是好好玩！'][Math.floor(Math.random() * 3)], 'happy', true);
          } else if (now - endAt > 5000 && !backMode) {
            backMode = true; phase = 'back';
            walkImg.style.height = ''; W = (walkImg.getBoundingClientRect().height || 256) * 433 / 433;
            setFrames(WFRAMES, 225);
            const im = new Image(); im.onload = () => { W = (walkImg.getBoundingClientRect().height || 256) * im.naturalWidth / im.naturalHeight; };
            im.src = WFRAMES[0];
            walkImg.style.bottom = Math.max(0, innerHeight - ground - 3) + 'px';
            if (ballEl) { ballEl.style.transition = 'opacity .6s'; ballEl.style.opacity = '0'; }
          }
        }
      } else if (phase === 'back') {
        const target = startX - W / 2, dx = target - x;
        dir = dx > 0 ? 1 : -1;
        x += dir * Math.min(Math.abs(dx), 120 * dt);
        if (Math.abs(dx) < 4) {
          stopWalk();
          setTimeout(() => { if (state === 'awake') { if (Math.random() < 0.45) sleep(); else act('sit'); } }, 600);
          return;
        }
      }
      draw();
      walkRaf = requestAnimationFrame(step);
    };
    el.addEventListener('pointerdown', (e) => {
      if (phase === 'back' || phase === 'throw') return;
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      held = true; hist = [];
      if (phase === 'end' || endAt) { // pick up again: resume the game
        phase = 'chase'; endAt = 0; endStart = 0; backMode = false; bats = 0;
        setFrames(RFRAMES, 85);
      }
      el.style.cursor = 'grabbing';
      const move = (ev) => {
        const t = performance.now();
        bx = Math.max(15, Math.min(innerWidth - 15, ev.clientX));
        bh = Math.max(0, Math.min(ground - 20, ground - 16 - ev.clientY));
        hist.push([t, ev.clientX, ev.clientY]); while (hist.length && t - hist[0][0] > 100) hist.shift();
        bvx = 0; bvy = 0;
      };
      move(e);
      const up = () => {
        el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
        held = false; el.style.cursor = 'grab';
        if (hist.length >= 2) {
          const a = hist[0], b = hist[hist.length - 1], dtm = Math.max(16, b[0] - a[0]);
          const cl = (v) => Math.max(-2600, Math.min(2600, v));
          bvx = cl((b[1] - a[1]) / dtm * 1000 * 1.4); bvy = cl(-(b[2] - a[2]) / dtm * 1000 * 1.4);
        }
        lastBat = now0();
      };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
    const now0 = () => (t0 ? last - t0 : 0);
    walkRaf = requestAnimationFrame(step);
    return true;
  }
  /* 🧶 button next to the cat toggle, or double-click anywhere on the page */
  const yarnBtn = document.createElement('button');
  yarnBtn.id = 'cgYarn'; yarnBtn.type = 'button'; yarnBtn.textContent = '\u{1F9F6}'; yarnBtn.title = '丟毛線球給貓娘'; yarnBtn.setAttribute('aria-label', '丟毛線球給貓娘');
  const tg = document.getElementById('cgToggle');
  if (tg && tg.parentNode) tg.parentNode.insertBefore(yarnBtn, tg); else box.appendChild(yarnBtn);
  yarnBtn.addEventListener('click', () => {
    const pr = panel.getBoundingClientRect();
    const hi = Math.max(120, pr.left - 120), lo = Math.min(hi - 60, Math.max(60, innerWidth * 0.25));
    throwBall(lo + Math.random() * (hi - lo));
  });
  document.addEventListener('dblclick', (e) => {
    if (e.target.closest && e.target.closest('input,textarea,select,button,a,label,#cg,#cgWalk')) return;
    throwBall(e.clientX);
  });


  /* touch play on the Live2D figure: rub her head (happy), rub her tummy (tickle), drag her sleeve / cloak (pull).
     Only existing model parameters are driven, added on top of whatever the motions are doing. */
  const fx = {};
  const fxSet = (id, v, k) => { const f = fx[id] || (fx[id] = { cur: 0, tgt: 0, k: 6 }); f.tgt = v; if (k) f.k = k; };
  const fxRelease = (k) => { for (const id in fx) { fx[id].tgt = 0; fx[id].k = k || 5; } };
  window.__cgFx = fx;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let fxHooked = false, g = null, sayAt = {}, quietUntil = 0;
  /* lines for touch play come from the brain (a batch per phase, cached; one used per interaction), with the fixed list as fallback */
  const RQ = 'cg-react-', BRAINU = 'https://catgirl-brain.catgirl-brain.workers.dev';
  const rLoad = (k) => { try { const v = JSON.parse(localStorage.getItem(RQ + k) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const rSave = (k, v) => { try { localStorage.setItem(RQ + k, JSON.stringify(v.slice(-12))); } catch (e) {} };
  const rBusy = {}, rUsed = [];
  async function rRefill(k) {
    let tk = ''; try { tk = localStorage.getItem('cg-brain-token') || ''; } catch (e) {}
    if (!tk || rBusy[k]) return; rBusy[k] = true;
    try {
      const r = await fetch(BRAINU + '/react', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tk }, body: JSON.stringify({ phase: k, hour: new Date().getHours(), recent: rUsed.slice(-10) }) });
      if (r.ok) { const d = await r.json(); if (Array.isArray(d.lines) && d.lines.length) rSave(k, rLoad(k).concat(d.lines)); }
    } catch (e) {}
    rBusy[k] = false;
  }
  const away = () => document.hidden || !document.hasFocus();
  const say2 = (kind, list, emo) => {
    const n = performance.now(); if (n - (sayAt[kind] || 0) < 12000 || !window.__cgSay) return;
    sayAt[kind] = n;
    let text = list[Math.floor(Math.random() * list.length)], e2 = emo;
    const q = rLoad(kind);
    if (q.length) { const it = q.shift(); rSave(kind, q); if (it && it.text) { text = it.text; e2 = it.emotion || emo; rUsed.push(text.slice(0, 12)); } }
    if (q.length < 2) rRefill(kind);
    /* voiced lines are capped per day so the free voice quota is not eaten by petting */
    let silent = false;
    try { const d = new Date().toDateString(), c = JSON.parse(localStorage.getItem('cg-react-n') || '{}'); const cnt = c.d === d ? c.n : 0; if (cnt >= 60) silent = true; else localStorage.setItem('cg-react-n', JSON.stringify({ d, n: cnt + 1 })); } catch (e) {}
    window.__cgSay(text, e2, silent);
  };
  function hookFx() {
    if (fxHooked || !cg()) return; fxHooked = true;
    const im = cg().model.internalModel; let tp = performance.now();
    im.on('beforeModelUpdate', () => {
      const now = performance.now(), dt = Math.min(0.1, (now - tp) / 1000); tp = now;
      if (g && g.active) tickGesture(now);
      for (const id in fx) {
        const f = fx[id]; f.cur += (f.tgt - f.cur) * (1 - Math.exp(-dt * f.k));
        if (Math.abs(f.cur) > 0.003 || f.tgt !== 0) im.coreModel.addParameterValueById(id, f.cur);
      }
    });
  }
  const fxPoll = setInterval(() => { if (cg()) { clearInterval(fxPoll); hookFx(); } }, 500);
  const cvs = document.getElementById('cgCanvas');
  function zoneOf(cx, cy) {
    try {
      const b = cg().model.getBounds(), r = cvs.getBoundingClientRect();
      const u = (cx - r.left - b.x) / b.width, v = (cy - r.top - b.y) / b.height;
      if (u < -0.05 || u > 1.05 || v < 0 || v > 1) return null;
      if (v < 0.30 && u > 0.22 && u < 0.78) return 'head';
      if (v >= 0.28 && v < 0.72 && (u < 0.28 || u > 0.72)) return 'side';
      if (v >= 0.30 && v < 0.64) return 'belly';
    } catch (e) {}
    return null;
  }
  /* sound effects for touch play: a synthesized purr (no audio file, nothing to license), plus short laugh / yelp clips in her own voice.
     They follow the voice switch and volume slider, stay silent when the tab/window is away, and the purr ducks while she is talking. */
  const sfxOk = () => { let v = false; try { v = localStorage.getItem('cg-voice') === '1'; } catch (e) {} return v && !away(); };
  const sfxVol = () => { let v = 0.8; try { const x = parseFloat(localStorage.getItem('cg-vol')); if (x >= 0 && x <= 1) v = x; } catch (e) {} return v; };
  const sfxClip = (name) => { if (!sfxOk()) return; try { const a = new Audio((window.__CG_BASE||'')+'catgirl/ack/' + name + '.mp3?v=1'); a.volume = sfxVol() * 0.9; a.play().catch(() => {}); } catch (e) {} };
  let pAC = null, pNodes = null, pTick = 0;
  function purrOn(on) {
    if (on && sfxOk()) {
      if (pNodes) { pNodes.want = 1; return; }
      try {
        pAC = pAC || new (window.AudioContext || window.webkitAudioContext)(); if (pAC.state === 'suspended') pAC.resume();
        const sr = pAC.sampleRate, buf = pAC.createBuffer(1, sr * 2, sr), d = buf.getChannelData(0); let last = 0;
        for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = last * 3.2; }   /* brown noise */
        const src = pAC.createBufferSource(); src.buffer = buf; src.loop = true;
        const lp = pAC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 230; lp.Q.value = 0.7;
        const am = pAC.createGain(); am.gain.value = 0.5;
        const lfo = pAC.createOscillator(); lfo.frequency.value = 24; const lg = pAC.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);   /* ~24 Hz pulses = the purr */
        const master = pAC.createGain(); master.gain.value = 0;
        src.connect(lp); lp.connect(am); am.connect(master); master.connect(pAC.destination); src.start(); lfo.start();
        pNodes = { src, lfo, master, want: 1 };
        pTick = setInterval(() => {
          if (!pNodes) return;
          const speaking = !!window.__cgSpeaking, tgt = (pNodes.want && sfxOk()) ? sfxVol() * (speaking ? 0.12 : 0.55) : 0;
          pNodes.master.gain.setTargetAtTime(tgt, pAC.currentTime, 0.25);
          if (!pNodes.want || !sfxOk()) { if (++pNodes.idle > 8) purrKill(); } else pNodes.idle = 0;
        }, 120); pNodes.idle = 0;
      } catch (e) { pNodes = null; }
    } else if (pNodes) pNodes.want = 0;
  }
  function purrKill() { clearInterval(pTick); const n = pNodes; pNodes = null; if (!n) return; try { n.master.gain.setTargetAtTime(0, pAC.currentTime, 0.1); setTimeout(() => { try { n.src.stop(); n.lfo.stop(); n.master.disconnect(); } catch (e) {} }, 500); } catch (e) {} }
  window.addEventListener('blur', () => setTimeout(() => { if (away()) purrKill(); }, 250));
  document.addEventListener('visibilitychange', () => { if (document.hidden) purrKill(); });
  function startGesture(kind) {
    g.kind = kind; g.active = true; g.t1 = performance.now();
    const c = cg();
    if (kind === 'pat') { purrOn(true); try { c.setExp('happy', 4000); } catch (e) {} say2('pat', ['嘿嘿～好舒服…', '再摸一下嘛～', '喵～老大的手暖暖的。'], 'happy'); }
    if (kind === 'tickle') { sfxClip('laugh'); try { c.setExp('happy', 3000); } catch (e) {} say2('tickle', ['哈哈哈～癢癢啦！住手！', '噗哈哈～不要搔我腰啦！', '咿～好癢～哈哈哈！'], 'happy'); }
  }
  function tickGesture(now) {
    const t = now - g.t1, held = !!g.down;
    if (g.kind === 'pat') {
      const lean = clamp((g.lx - g.cx0) / 60, -1, 1);
      fxSet('ParamEyeLSmile', 1, 8); fxSet('ParamEyeRSmile', 1, 8); fxSet('ParamCheek', 0.9, 6);
      fxSet('ParamAngleY', -9, 6); fxSet('ParamAngleX', lean * 9, 6); fxSet('ParamAngleZ', Math.sin(t / 330) * 4 + lean * -4, 6);
      if (!held && now - g.up > 900) endGesture(4);
      else if (held && now - g.lastMove > 1600) endGesture(4);
    } else if (g.kind === 'tickle') {
      fxSet('ParamEyeLSmile', 1, 12); fxSet('ParamEyeRSmile', 1, 12); fxSet('ParamCheek', 1, 8);
      fxSet('ParamMouthOpenY', 0.3 + 0.35 * Math.abs(Math.sin(t / 75)), 20);
      fxSet('ParamBodyAngleZ', 5.5 * Math.sin(t / 62), 20); fxSet('ParamAngleZ', 4 * Math.sin(t / 80 + 1), 20);
      fxSet('ParamArmL', 0.7 * Math.sin(t / 58), 20); fxSet('ParamArmR', -0.7 * Math.sin(t / 58), 20);
      if (t > 5500 && !g.mad) {
        g.mad = true; try { cg().setExp('angry', 2600); } catch (e) {}
        say2('mad', ['哼！夠了啦，再搔我就生氣囉！', '嗚～笑到沒力氣了，不准再玩了！'], 'angry');
        g.down = false; g.up = now - 300;
      }
      if (!held && now - g.up > 1100) endGesture(5);
    } else if (g.kind === 'pull') {
      const pull = clamp((g.lx - g.x0) / 80, -1, 1);
      fxSet('ParamBodyAngleX', pull * 7, 9); fxSet('ParamAngleX', pull * 12, 9); fxSet('ParamAngleZ', pull * -6, 9);
      fxSet('ParamCloth', pull * 0.9, 9);
      fxSet(g.left ? 'ParamArmR' : 'ParamArmL', pull, 9);
      if (Math.abs(pull) > 0.55) {
        if (!g.shyT) g.shyT = now;
        if (now - g.shyT > 300 && !g.shy) {
          g.shy = true; sfxClip('yelp'); try { cg().setExp('shy', 3000); } catch (e) {}
          say2('pull', ['呀！不要拉我的衣服啦～', '嗚…袖子要皺掉了…', '老大好壞～人家會害羞的！'], 'shy');
        }
        if (g.shy) fxSet('ParamCheek', 1, 6);
      }
      if (!held) endGesture(5, true);
    }
  }
  let lastBondT = 0;
  function endGesture(k, jiggle) {
    purrOn(false);
    if (window.__cgCare) window.__cgCare('pet');
    if (window.__cgEmote) window.__cgEmote('heart');
    if (Date.now() - lastBondT > 30000 && !away() && window.__cgBondPost) { lastBondT = Date.now(); window.__cgBondPost('touch'); } /* touching her counts a little toward the bond (the brain caps it per day) */
    fxRelease(k);
    if (jiggle) { try { cg().model.motion('Breeze', undefined, 2); } catch (e) {} }
    g = null;
  }
  if (cvs) {
    cvs.style.touchAction = 'none';
    cvs.addEventListener('pointerdown', (e) => {
      if (state !== 'awake' || !cg() || g) return;
      const z = zoneOf(e.clientX, e.clientY); if (!z) return;
      const r = cvs.getBoundingClientRect(), b = cg().model.getBounds();
      g = { zone: z, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, cx0: r.left + b.x + b.width / 2,
            t0: performance.now(), lastMove: performance.now(), sx: 0, sy: 0, changes: 0, path: 0, down: true, active: false,
            left: (e.clientX - r.left - b.x) / b.width < 0.5 };
      try { cvs.setPointerCapture(e.pointerId); } catch (_) {}
    });
    /* the cursor turns into a hand over the head / tummy / sleeve zones (open hand = can play, closed hand while dragging); only when those touches really work */
    const canPlay = () => state === 'awake' && cg() && !perched && !doodling && !scaring && !window.__cgMusic && !window.__cgWaking;
    const hoverCur = (e) => {
      if (g && g.down) { cvs.style.cursor = 'grabbing'; return; }
      cvs.style.cursor = canPlay() && !g && zoneOf(e.clientX, e.clientY) ? 'grab' : '';
    };
    cvs.addEventListener('pointerleave', () => { if (!g || !g.down) cvs.style.cursor = ''; });
    cvs.addEventListener('pointerup', () => { cvs.style.cursor = ''; });
    cvs.addEventListener('pointercancel', () => { cvs.style.cursor = ''; });
    cvs.addEventListener('pointerdown', (e) => { if (g && g.down) cvs.style.cursor = 'grabbing'; });
    cvs.addEventListener('pointermove', hoverCur);
    cvs.addEventListener('pointermove', (e) => {
      if (!g || !g.down) return;
      const dx = e.clientX - g.lx, dy = e.clientY - g.ly, now = performance.now();
      g.lx = e.clientX; g.ly = e.clientY;
      const m = Math.abs(dx) + Math.abs(dy);
      if (m > 1) g.lastMove = now;
      g.path += m;
      if (Math.abs(dx) > 2 && Math.sign(dx) !== g.sx) { if (g.sx) g.changes++; g.sx = Math.sign(dx); }
      if (Math.abs(dy) > 2 && Math.sign(dy) !== g.sy) { if (g.sy) g.changes++; g.sy = Math.sign(dy); }
      if (g.active) return;
      if (g.zone === 'head' && (g.changes >= 2 || g.path > 90)) startGesture('pat');
      else if (g.zone === 'belly' && g.changes >= 3 && g.path > 120) startGesture('tickle');
      else if (g.zone === 'side' && Math.abs(g.lx - g.x0) > 10) startGesture('pull');
    });
    const up = () => {
      if (!g) return;
      if (g.active) { g.down = false; g.up = performance.now(); window.__cgSuppressClick = performance.now() + 400; }
      else g = null;
    };
    cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);
    cvs.addEventListener('click', (e) => { if (performance.now() < (window.__cgSuppressClick || 0)) e.stopImmediatePropagation(); }, true);
  }

  /* eased "hold" parameters: sit (ParamSit 0..1) and crouch (ParamBodyAngleY toward -10) */
  const holds = { ParamSit: { cur: 0, tgt: 0 }, ParamBodyAngleY: { cur: 0, tgt: 0 } };
  let hooked = false, holdT = 0;
  function hook() {
    if (hooked || !cg()) return; hooked = true;
    const im = cg().model.internalModel;
    let tPrev = performance.now();
    im.on('beforeModelUpdate', () => {
      const now = performance.now(), dt = Math.min(0.5, (now - tPrev) / 1000); tPrev = now;
      const k = 1 - Math.exp(-dt * 4);
      for (const id in holds) {
        const h = holds[id]; h.cur += (h.tgt - h.cur) * k;
        if (Math.abs(h.cur) > 0.02 || h.tgt !== 0) im.coreModel.setParameterValueById(id, id === 'ParamSit' ? Math.max(0, Math.min(1, h.cur)) : h.cur);
      }
    });
  }
  /* every few seconds a tiny shake (Breeze motion): physics only reacts to motion, so this keeps hair, tail and cloak swinging.
     Played at idle priority so real actions are never interrupted. */
  function breeze() {
    if (calm || state !== 'awake' || closed() || document.hidden || !cg()) return;
    try { if (cg().model.internalModel.motionManager.queueManager.isFinished()) cg().model.motion('Breeze', undefined, 1); } catch (e) {}
  }
  (function loop() { setTimeout(() => { breeze(); loop(); }, 3000 + Math.random() * 3500); })();
  const hookPoll = setInterval(() => { if (cg()) { clearInterval(hookPoll); hook(); } }, 500);
  /* perch: she sits on the top edge of a page card with her lower legs hanging down in front and swinging (sprite layers from the GPT art) */
  const PM = { w: 378, h: 559, seat: 347.1, pivL: [164.7, 369.4], pivR: [235.9, 369.4] };
  let perched = false, perchCard = null, perchT = 0, perchRaf = 0, pK = 1;
  const pw = document.createElement('div');
  pw.id = 'cgPerch'; pw.hidden = true; pw.setAttribute('aria-label', '貓娘坐在方框邊緣，點她下來');
  const pImgs = {};
  ['base', 'legL', 'legR'].forEach((n) => {
    const im = new Image(); im.src = `${window.__CG_BASE||''}catgirl/perch/${n}.webp?v=2`; im.draggable = false; im.alt = '';
    im.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;user-select:none;-webkit-user-drag:none';
    pw.appendChild(im); pImgs[n] = im;
  });
  document.body.appendChild(pw);
  const st2 = document.createElement('style');
  st2.textContent = '#cgPerch{position:fixed;z-index:21;pointer-events:none;opacity:0;transition:opacity .4s}#cgPerch.on{opacity:1}#cgPerch[hidden]{display:none}#cg.perching #cgCanvas{visibility:hidden}';
  document.head.appendChild(st2);
  if (inEl) { inEl.addEventListener('focus', () => endPerch()); inEl.addEventListener('input', () => endPerch()); }
  if (formEl) formEl.addEventListener('pointerdown', () => endPerch());
  function perchTrack() {
    if (!perched || !perchCard) return;
    if (!barOK()) { endPerch(); return; }
    const r = perchCard.getBoundingClientRect();
    pw.style.top = (r.top - PM.seat * pK) + 'px';
  }
  function perchLoop() {
    if (!perched) return;
    const t = performance.now() / 1000, A = 11;
    const L = A * Math.sin(t * 2.4), R = A * Math.sin(t * 2.4 + 3.14159);
    pImgs.legL.style.transform = `rotate(${L}deg)`; pImgs.legR.style.transform = `rotate(${R}deg)`;
    perchRaf = requestAnimationFrame(perchLoop);
  }
  function endPerch() {
    if (!perched) return;
    perched = false; perchCard = null; clearTimeout(perchT); cancelAnimationFrame(perchRaf);
    pw.classList.remove('on'); box.classList.remove('perching');
    setTimeout(() => { if (!perched) pw.hidden = true; }, 450);
  }
  window.addEventListener('scroll', perchTrack, { passive: true });
  window.addEventListener('resize', perchTrack);
  function perch() {
    if (closed() || document.hidden) return false;
    if (!barOK() || typing() || perched || doodling || scaring || window.__cgMusic || window.__cgWaking || state !== 'awake') return false;
    const H = Math.min(234, innerHeight * 0.324) * Math.min(1, document.getElementById('cgPanel').getBoundingClientRect().height / 320); pK = H / PM.h;
    pw.style.width = PM.w * pK + 'px'; pw.style.height = H + 'px';
    const pwid = PM.w * pK, fr = formEl.getBoundingClientRect();
    perchCard = formEl;
    /* over the right end (send / mute buttons) so the typed text stays readable; her legs are click-through */
    pw.style.left = Math.max(4, Math.min(innerWidth - pwid - 4, fr.right - pwid + 14)) + 'px';
    ['legL', 'legR'].forEach((n) => { const pv = n === 'legL' ? PM.pivL : PM.pivR; pImgs[n].style.transformOrigin = `${pv[0] * pK}px ${pv[1] * pK}px`; });
    perched = true; pw.hidden = false; perchTrack();
    box.classList.add('perching');
    requestAnimationFrame(() => pw.classList.add('on'));
    cancelAnimationFrame(perchRaf); perchLoop();
    perchT = setTimeout(endPerch, 40000);
    return true;
  }
  /* bored: she crouches and draws circles on the ground with one finger (D1-6 loop), then stands back up */
  const DF = [1, 2, 3, 4, 5, 6].map((i) => `${window.__CG_BASE||''}catgirl/dance/D${i}.webp?v=1`);
  const dEl = document.createElement('img');
  dEl.id = 'cgDoodle'; dEl.hidden = true; dEl.draggable = false; dEl.setAttribute('aria-hidden', 'true');
  dEl.style.cssText = 'position:fixed;z-index:22;pointer-events:none;user-select:none;opacity:0;transition:opacity .3s';
  document.body.appendChild(dEl);
  const stD = document.createElement('style'); stD.textContent = '#cg.doodling #cgCanvas{visibility:hidden}'; document.head.appendChild(stD);
  let doodling = false, dT = 0, dPre = false;
  function endDoodle() {
    if (!doodling) return;
    clearTimeout(dT); dEl.style.opacity = '0'; box.classList.remove('doodling');
    dT = setTimeout(() => { dEl.hidden = true; doodling = false; }, 320);
  }
  function doodle() {
    if (doodling || perched || scaring || state !== 'awake' || closed() || !cg() || document.hidden || calm || window.__cgMusic || window.__cgWaking || window.__cgScareBusy) return false;
    if (!dPre) { dPre = true; DF.forEach((u) => { const im = new Image(); im.src = u; }); }
    doodling = true; release();
    const pr = panel.getBoundingClientRect(), H = Math.min(144, innerHeight * 0.207) * Math.min(1, pr.height / 320), Wd = H * 560 / 512;
    dEl.style.height = H + 'px'; dEl.style.width = Wd + 'px';
    dEl.style.left = Math.max(4, Math.min(innerWidth - Wd - 4, pr.left + pr.width / 2 - Wd * 0.36)) + 'px';
    dEl.style.top = (Math.min(innerHeight - 6, pr.bottom) - H) + 'px';
    dEl.src = DF[0]; dEl.hidden = false; box.classList.add('doodling');
    requestAnimationFrame(() => { dEl.style.opacity = '1'; });
    let n = 0; const total = 6 * (4 + Math.floor(Math.random() * 3));
    const step = () => {
      if (!doodling) return;
      if (state !== 'awake' || n >= total) { endDoodle(); return; }
      dEl.src = DF[n % 6]; n++; dT = setTimeout(step, 230);
    };
    dT = setTimeout(step, 400);
    return true;
  }
  window.addEventListener('pointerdown', endDoodle, { passive: true });
  window.addEventListener('cg-activity', endDoodle);
  function release() { holds.ParamSit.tgt = 0; holds.ParamBodyAngleY.tgt = 0; clearTimeout(holdT); if (perched) endPerch(); }

  /* ===== 閒置讀書（新造型）：final_1~8.png（讀書／翻頁／抬頭，第 5 格不用），384x512 透明底、同位置同大小。
     一次只顯示一張，直接切換不淡入淡出，整張圖不位移不縮放。
     流程：turn_1 讀書 8~12 秒 → 翻頁（TURN 逐格播，回 turn_1）→ 翻 2~3 次後抬頭一次（LOOK 逐格播，回 turn_1）→ 繼續讀到結束。
     一次讀書 30~45 秒，結束前至少抬頭一次，抬頭只在翻頁之後。任何互動（點擊、按鍵、說話、放歌、換頁籤）立刻中斷。
     要換格數／毫秒只改下面兩個陣列：n＝圖的編號、ms＝該格停留毫秒。 */
  /* ---- 設定（換圖組只改這一段）----
     *_SRC：圖路徑樣板，{n} 換成格數；翻頁組與抬頭組可指向同一組或不同組。
     *_SEQ：依序播放的格數；*_MS：每格停留毫秒（長度要與 SEQ 相同）。播完回到 REST（讀書格）。
     例（同一張 8 格圖）：TURN_SRC=LOOK_SRC='catgirl/study/s_{n}.png?v=5'，REST=1，TURN_SEQ=[2,3,4,5]，LOOK_SEQ=[6,7,8,6]。 */
  const SB = (window.__CG_BASE||'');
  const TURN_SRC = SB + 'catgirl/study/final_{n}.png?v=5', LOOK_SRC = TURN_SRC; /* 最終版：同一張 8 格圖（第 5 格畫錯，不用）。1 讀書、2~4 翻頁、6~8 抬頭托臉 */
  const REST_SRC = TURN_SRC.replace('{n}', 1);
  const TURN_SEQ = [2, 3, 4], TURN_MS = [230, 230, 290]; /* 第 4 格＝書頁壓平在右邊，停久一點 */
  const LOOK_SEQ = [6, 7, 8, 6], LOOK_MS = [250, 2000, 1500, 250]; /* 6 是過渡，要短；7 托臉想 2 秒；8 微笑 1.5 秒 */
  /* 連續讀書＋趴睡設定：讀書不再自己結束；每完成一輪（翻頁 2~3 次＋抬頭一次）算 1，達到目標輪數就在該輪結束處趴睡。
     ROUNDS_MIN~MAX＝目標輪數（含），每次重新抽。輪數期間有任何互動（lastAct 變了）就歸零重抽。
     NAP_SEQ：[格數, 毫秒]（1＝final_1 裝沒事）；NAP_LOOP：趴睡循環，從 nap_6 開始算 NAP_TOTAL_MS 後醒來（最後一格播完才醒）；NAP_WAKE：醒來序列，之後回讀書格。 */
  const ROUNDS_MIN = 5, ROUNDS_MAX = 6;
  const NAP_TPL = SB + 'catgirl/study/nap_{n}.png?v=1';
  const NAP_SEQ = [[2, 1500], [3, 1000], [2, 600], [3, 1000], [4, 1200], [1, 1500], [5, 1000], [6, 800]];
  const NAP_LOOP = [[7, 1500], [8, 1500]], NAP_TOTAL_MS = 30000, NAP_WAKE = [[6, 400]];
  const napSrc = (n) => (n === 1 ? REST_SRC : NAP_TPL.replace('{n}', n));
  const NAP_URLS = Array.from(new Set([].concat(NAP_SEQ, NAP_LOOP, NAP_WAKE).map((x) => napSrc(x[0]))));
  const mk = (tpl, seq, ms) => seq.map((n, i) => ({ src: tpl.replace('{n}', n), ms: ms[i] }));
  const TURN = mk(TURN_SRC, TURN_SEQ, TURN_MS), LOOK = mk(LOOK_SRC, LOOK_SEQ, LOOK_MS);
  const READ_SRC = REST_SRC;
  const STUDY_URLS = Array.from(new Set([READ_SRC].concat(TURN.map((t) => t.src), LOOK.map((t) => t.src), NAP_URLS)));
  let studying = false, sT = 0, sPre = false, sDreamT = 0, lastNapTalk = '';
  /* 讀書時安靜：讀書期間 window.__cgStudying = true，chat.js 的自動閒聊（約每 30 秒一句）和主動搭話看到就不說；聊天輸入照常回答。 */
  window.__cgStudying = false;
  /* 趴睡夢話：每次趴睡說一句（趴下後 3~6 秒），不連續同一句。顯示方式比照睡覺的夢話：__cgSay(text, 'sleepy', 靜音)，沒有聲音。 */
  const NAP_TALK = ["這題…選…小魚乾…", "老師…我沒有睡…我在用眼皮看書…", "一加一…等於…兩條烤魚…", "書…不可以吃…嗎…舔一口就好…", "第三頁…第三頁…怎麼還是第三頁…", "我考了一百分…獎品是…罐罐…", "不要追我…數學課本長腳了…", "再五分鐘…再五分鐘就讀第二行…", "口水…不是我的…是書流的…", "喵…知識…從耳朵…漏出去了…", "老闆…這本書…我要大份的…加蛋…", "這個字…長得好像…鮪魚罐頭…", "我不是在睡…我在…跟桌子抱抱…", "翻頁…好累…請書自己翻…", "誰…把枕頭…印滿了字…", "報告老師…作業被我…吃掉了…很好吃…", "貓咪大學…第一名…畢業…喵嘿嘿…", "啞鈴…走開…今天是…讀書日…", "再吵…就把你…畫進課本裡…", "答案是C…C是…吃飯的吃…"];
  let napBag = []; /* 洗牌袋：20 句輪完才重洗，洗牌後第一句不等於上一句 */
  const drawTarget = () => ROUNDS_MIN + Math.floor(Math.random() * (ROUNDS_MAX - ROUNDS_MIN + 1));
  let sRounds = 0, sTarget = drawTarget(), sMark = lastAct; /* 輪數在換分頁（endStudy）時保留；只有 lastAct 變了才歸零 */
  window.__cgStudyLog = [];
  const slog = (ev) => { window.__cgStudyLog.push([Date.now(), ev, sRounds, sTarget]); if (window.__cgStudyLog.length > 300) window.__cgStudyLog.shift(); };
  const sEl = document.createElement('img');
  sEl.id = 'cgStudy'; sEl.hidden = true; sEl.draggable = false; sEl.alt = '貓娘在讀書';
  sEl.style.cssText = 'position:fixed;z-index:22;user-select:none;pointer-events:none;';
  document.body.appendChild(sEl);
  const sZ = document.createElement('div'); /* 趴睡的 Zzz：樣式同 #cgZ，掛在讀書圖頭的右上方 */
  sZ.id = 'cgSZ'; sZ.setAttribute('aria-hidden', 'true'); sZ.innerHTML = '<i>z</i><i>Z</i><i>Z</i>'; document.body.appendChild(sZ);
  const stZ = document.createElement('style');
  stZ.textContent = '#cgSZ{position:fixed;z-index:23;width:60px;height:60px;pointer-events:none;display:none}#cgSZ.on{display:block}' +
    '#cgSZ i{position:absolute;left:0;bottom:0;font:700 16px/1 system-ui,sans-serif;font-style:normal;color:#cfe6ff;text-shadow:0 0 6px rgba(120,180,255,.7);opacity:0;animation:cgz 3.3s ease-in-out infinite}' +
    '#cgSZ i:nth-child(2){animation-delay:1.1s;font-size:20px}#cgSZ i:nth-child(3){animation-delay:2.2s;font-size:25px}';
  document.head.appendChild(stZ);
  const stS = document.createElement('style'); stS.textContent = '#cg.studying #cgCanvas{visibility:hidden}'; document.head.appendChild(stS);
  function placeS() {
    const pr = panel.getBoundingClientRect(), H = Math.min(300, innerHeight * 0.42) * Math.min(1, pr.height / 320), Wd = H * 0.75;
    sEl.style.height = H + 'px'; sEl.style.width = Wd + 'px';
    sEl.style.left = Math.max(4, Math.min(innerWidth - Wd - 4, pr.left + pr.width / 2 - Wd / 2)) + 'px';
    const top = Math.min(innerHeight - 6, pr.bottom) - H, left = Math.max(4, Math.min(innerWidth - Wd - 4, pr.left + pr.width / 2 - Wd / 2));
    sEl.style.top = top + 'px';
    sZ.style.left = (left + Wd * 0.62) + 'px'; sZ.style.top = (top + H * 0.14 - 60) + 'px'; /* 圖寬 62%、圖高 14% 處往上飄 */
  }
  window.addEventListener('resize', () => { if (studying) placeS(); });
  function preS() { if (sPre) return; sPre = true; window.__cgStudyImgs = STUDY_URLS.map((u) => { const im = new Image(); im.src = u; return im; }); }
  setTimeout(preS, 6000);
  const sShowUrl = (u) => { if (sEl.getAttribute('src') !== u) sEl.src = u; };
  function endStudy() {
    if (!studying) return;
    studying = false; window.__cgStudying = false; clearTimeout(sT); clearTimeout(sDreamT); sZ.classList.remove('on');
    sEl.hidden = true; box.classList.remove('studying');
  }
  function startStudy() {
    if (studying || calm || !sEl.animate || state !== 'awake' || !cg()) return false;
    if (lastAct !== sMark) { sRounds = 0; sTarget = drawTarget(); sMark = lastAct; } /* 上次之後有互動：重新計算 */
    preS(); studying = true; window.__cgStudying = true; placeS(); sShowUrl(READ_SRC); sEl.hidden = false; box.classList.add('studying'); slog('start');
    const later = (ms, f) => { sT = setTimeout(() => { if (studying) f(); }, ms); };
    const bad = () => window.__cgMusic || window.__cgEating || document.hidden;
    const play = (seq, done) => { let i = 0; const step = () => { if (i >= seq.length) { sShowUrl(READ_SRC); done(); return; } sShowUrl(seq[i].src); const ms = seq[i].ms; i++; later(ms, step); }; step(); };
    const playN = (seq, done) => play(seq.map((x) => ({ src: napSrc(x[0]), ms: x[1] })), done);
    const tooIdle = () => Date.now() - lastAct > SLEEP_AFTER; /* 該去睡了：結束讀書，讓排程的 sleep() 接手 */
    const round = () => { /* 一輪：讀 → 翻頁 → …（2~3 次）→ 抬頭 */
      let flips = 0; const lookAfter = 2 + Math.floor(Math.random() * 2);
      const reading = () => {
        if (bad()) { endStudy(); return; }
        later(8000 + Math.random() * 4000, () => {
          if (bad()) { endStudy(); return; }
          play(TURN, () => {
            flips++;
            if (flips >= lookAfter) play(LOOK, roundDone); else reading();
          });
        });
      };
      reading();
    };
    const resetCount = () => { sRounds = 0; sTarget = drawTarget(); sMark = lastAct; };
    const roundDone = () => {
      if (bad()) { endStudy(); return; }
      if (lastAct !== sMark) resetCount(); else sRounds++; /* 輪中有互動：這輪不算，歸零重抽 */
      slog('round');
      if (tooIdle()) { endStudy(); return; }
      if (sRounds >= sTarget) nap(); else round();
    };
    const nap = () => {
      slog('nap');
      playN(NAP_SEQ.slice(0, -1), () => { /* 到 nap_6 為止（nap_6 當作計時起點） */
        const t6 = Date.now(), last = NAP_SEQ[NAP_SEQ.length - 1];
        sShowUrl(napSrc(last[0]));
        later(last[1], () => {
          sZ.classList.add('on'); slog('zzz');
          clearTimeout(sDreamT);
          sDreamT = setTimeout(() => { /* 夢話 */
            if (!studying || document.hidden || closed() || !window.__cgSay) return;
            if (!napBag.length) { napBag = NAP_TALK.slice(); for (let i = napBag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [napBag[i], napBag[j]] = [napBag[j], napBag[i]]; } if (napBag[napBag.length - 1] === lastNapTalk) napBag.unshift(napBag.pop()); } /* 從尾端取，所以尾端不能等於上一句 */
            const t = napBag.pop(); lastNapTalk = t;
            window.__cgAsleep = true; /* 只在這一下：和睡覺夢話一樣不跳表情符號（說話函式同步判斷） */
            try { window.__cgSay(t, 'sleepy', true); } finally { window.__cgAsleep = false; }
            slog('dream');
          }, 3000 + Math.random() * 3000);
          let k = 0;
          const loop = () => {
            if (bad()) { endStudy(); return; }
            if (Date.now() - t6 >= NAP_TOTAL_MS) { /* 醒來 */
              sZ.classList.remove('on');
              playN(NAP_WAKE, () => { resetCount(); slog('napEnd'); if (tooIdle()) endStudy(); else round(); });
              return;
            }
            const f = NAP_LOOP[k++ % NAP_LOOP.length]; sShowUrl(napSrc(f[0])); later(f[1], loop);
          };
          loop();
        });
      });
    };
    round();
    return true;
  }
  ['pointerdown', 'keydown', 'cg-activity'].forEach((n) => window.addEventListener(n, () => { if (studying) { endStudy(); touch(); } }, { passive: true }));

  /* one animation at a time: stop everything that may be on screen (peek/jump, doodle, perch, walk, wake-up) */
  function stopAll() {
    if (scaring) { scAbort = true; [pkImg, jmp].forEach((e) => { try { e.getAnimations().forEach((a) => a.cancel()); } catch (x) {} }); }
    endPerch(); endDoodle(); endStudy();
    if (window.__cgEating && window.__cgEatStop) window.__cgEatStop();
    if (state === 'walking') stopWalk();
    if (window.__cgWaking) { clearTimeout(wT); wEl.style.opacity = '0'; box.classList.remove('waking'); wEl.hidden = true; window.__cgWaking = false; }
  }
  window.__cgStopAll = stopAll;

  /* ===== 收起貓娘（#cg.closed）：所有疊在頁面上的圖（睡、走、坐卡片、畫圈、讀書、健身、跳舞、聽歌、吃東西）一起收掉，歌繼續播。
     走路／坐卡片／畫圈／讀書／健身／吃東西／出場在收起的當下就中斷；睡著只是藏起來（再打開還在睡）；
     聽歌、跳舞的圖只是藏起來，歌還在播的話重新打開就會再戴上耳機／繼續跳。 ===== */
  const stC = document.createElement('style');
  stC.textContent = 'html.cg-closed :is(#cgSleep,#cgZ,#cgWake,#cgWalk,#cgPerch,#cgDoodle,#cgStudy,#cgSZ,#cgPress,#cgDance,#cgSpot,#cgListen,#cgEat,#cgEatFood,#cgBall){display:none!important}';
  document.head.appendChild(stC);
  let wasClosed = false;
  const syncClosed = () => {
    const c = closed(); if (c === wasClosed) return; wasClosed = c;
    document.documentElement.classList.toggle('cg-closed', c);
    if (c) stopAll();
  };
  new MutationObserver(syncClosed).observe(box, { attributes: true, attributeFilter: ['class'] });
  syncClosed();
  function act(name) {
    if (!cg()) return;
    if (name !== 'sleep') stopAll();
    if (name === 'sleep') { sleep(); return; }
    if (state === 'asleep') wake(true, name === 'study' || name === 'stand'); /* 'stand'＝餵食／聽歌叫她起來：略過起床動畫，才不會一隻在起床、一隻在吃（兩隻同時出現）*/ /* she was told to do something: get up first instead of ignoring it */
    if (state === 'walking' && name === 'walk') return;
    if (state === 'walking' && name !== 'walk') stopWalk();
    release();
    const m = cg().model;
    if (name === 'sway') m.motion(Math.random() < 0.6 ? 'Sway' : 'Tilt');
    else if (name === 'walk') walk(true);
    else if (name === 'perch') { if (!perch()) { holds.ParamSit.tgt = 1; holdT = setTimeout(release, 25000); } }
    else if (name === 'sit') { holds.ParamSit.tgt = 1; holdT = setTimeout(release, 25000); }
    else if (name === 'doodle') { if (!doodle()) { holds.ParamBodyAngleY.tgt = -10; holdT = setTimeout(release, 7000); } }
    else if (name === 'study') startStudy();
    else if (name === 'crouch') { holds.ParamBodyAngleY.tgt = -10; holdT = setTimeout(release, 7000); }
  }
  window.__cgAct = act;
  /* when bored: after 10 s without the visitor doing anything (and 10 s after her last action ended) she picks something quiet on her own,
     never the same one twice in a row. These do not reset the sleep timer. */
  let lastBusy = Date.now(), lastPick = '', lastTalent = '';
  const busyNow = () => studying || window.__cgEating || perched || doodling || scaring || state !== 'awake' || window.__cgMusic || window.__cgWaking || holds.ParamSit.tgt > 0 || holds.ParamBodyAngleY.tgt < 0;
  const AUTO = ['walk', 'sit', 'doodle', 'perch', 'sway', 'crouch', 'dance:A', 'dance:B', 'dance:C', 'sing:I', 'sing:L', 'sing:R'].filter((k) => SKIP.indexOf(k) < 0);
  setInterval(() => {
    const now = Date.now();
    if (document.hidden || calm || closed() || !cg() || busyNow() || typing()) { lastBusy = now; return; }
    if (now - lastAct < 10000 || now - lastBusy < 10000) return;
    lastBusy = now;
    if (!HOST.noScare && Math.random() < 0.05) { scare(); return; }
    let pick;
    if (TALENTS.length && now - lastAct >= ROUTINE_AFTER && now - lastAct < SLEEP_AFTER && Math.random() < 0.75) { pick = TALENTS[(TALENTS.indexOf(lastTalent) + 1) % TALENTS.length]; lastTalent = pick; }
    else do { pick = AUTO[Math.floor(Math.random() * AUTO.length)]; } while (pick === lastPick);
    lastPick = pick;
    if (pick.indexOf(':') > 0) { if (!(window.__cgSilentDance && window.__cgSilentDance(pick.split(':')[1]))) act('sway'); }
    else act(pick);
  }, 1500);

  function nextWalk() {
    clearTimeout(walkTimer);
  }


  /* ===== 久沒理她：先討摸摸，再久一點生氣；隔 12 小時以上回來就先生氣。摸她（或跟她說話）就消氣。只在頁面在前景、她醒著時出聲；不扣好感度。 ===== */
  const NK = 'cg-care', BEG_MS = 30 * 60000, SULK_MS = 90 * 60000, LONG_MS = 12 * 36e5, GAP_MS = 15 * 60000, SULKBEG_MS = 4 * 60000;
  const NL = {
    beg: ['老大～都不理我……摸摸我的頭嘛喵～', '好無聊喔，過來摸摸我啦，一下下就好！', '（蹭蹭）老大，人家想要摸摸……', 'なでなで、してほしいなぁ……老大～'],
    sulk: ['哼！老大都不理我，我生氣了喵！', 'もう～！人家等了好久，哼，才不要理你咧！', '老大壞壞……都不跟我玩，哼～'],
    longSulk: ['哼，老大終於想起我了？我超生氣的喵！', 'もう！好久都沒來看我，哼，我在生氣！'],
    sulkBeg: ['……哼。可是、可是你摸摸我，我就原諒你喵。', '才沒有想要摸摸……好啦，有一點點。老大～'],
    forgive: ['嗚～好啦好啦，被摸摸就不生氣了……喵～', 'えへへ……摸摸好舒服，原諒你了啦。', '哼……下次不可以這麼久不理我喔？（呼嚕～）'],
    thanks: ['好舒服～老大最好了喵！', 'えへへ、摸摸最棒了～']
  };
  const nLoad = () => { try { return JSON.parse(localStorage.getItem(NK) || 'null'); } catch (e) { return null; } };
  const nSave = (o) => { try { localStorage.setItem(NK, JSON.stringify(o)); } catch (e) {} };
  let nst = nLoad();
  if (!nst || !nst.t) { nst = { t: Date.now(), gap: 0, begs: 0, sulked: 0, mood: '', mt: 0 }; nSave(nst); }
  const nPick = (k) => NL[k][Math.floor(Math.random() * NL[k].length)];
  window.__cgCare = (kind) => {
    const was = nst.mood, long = Date.now() - nst.t;
    nst = { t: Date.now(), gap: nst.gap || 0, begs: 0, sulked: 0, mood: '', mt: 0 }; nSave(nst);
    if (kind === 'pet' && was && window.__cgSay && !document.hidden) {
      const k = was === 'sulk' ? 'forgive' : 'thanks';
      setTimeout(() => { if (window.__cgSay) window.__cgSay(nPick(k), 'happy'); }, 1100);
    }
  };
  window.__cgMood = () => nst.mood;
  const nSay = (k, emo, mood) => {
    if (!window.__cgSay) return; window.__cgSay(nPick(k), emo);
    nst.gap = Date.now(); if (mood) { nst.mood = mood; nst.mt = Date.now(); } nSave(nst);
  };
  setTimeout(function nTick() {
    setTimeout(nTick, 30000);
    if (document.hidden || !document.hasFocus() || calm || closed() || !cg() || busyNow() || typing() || state !== 'awake' || window.__cgScareBusy) return;
    const now = Date.now(), idle = now - nst.t;
    if (now - (nst.gap || 0) < GAP_MS) { if (!(nst.mood === 'sulk' && !nst.sbeg && now - nst.mt > SULKBEG_MS && now - (nst.gap || 0) > SULKBEG_MS)) return; }
    if (nst.mood === 'sulk' && !nst.sbeg && now - nst.mt > SULKBEG_MS) { nst.sbeg = 1; nSay('sulkBeg', 'shy', 'sulk'); return; }
    if (idle >= LONG_MS && !nst.sulked) { nst.sulked = 1; nSay('longSulk', 'angry', 'sulk'); return; }
    if (idle >= SULK_MS && !nst.sulked) { nst.sulked = 1; nSay('sulk', 'angry', 'sulk'); return; }
    if (idle >= BEG_MS && idle < SULK_MS && nst.begs < 2 && nst.mood !== 'sulk') { nst.begs++; nSay('beg', 'shy', 'beg'); }
  }, 20000);

  const touch = () => { lastAct = Date.now(); };
  ['pointerdown', 'keydown', 'scroll', 'pointermove'].forEach((n) => window.addEventListener(n, () => { if (state !== 'asleep') touch(); }, { passive: true }));
  window.addEventListener('cg-activity', () => { if (state === 'asleep') wake(); else { touch(); if (state === 'walking') stopWalk(); } });
  setInterval(() => { if (state === 'awake' && Date.now() - lastAct > SLEEP_AFTER) sleep(); }, 10000);
  setTimeout(() => { FRAMES.forEach((f) => { const i = new Image(); i.src = f; }); }, 15000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAll();
    if (!document.hidden && state === 'asleep') dreamNow(); /* came back to the tab while she's dozing: a sleep-talk line */
  });

  /* entrance: she peeks over the top edge of a page card (ears, then eyes, glance, blink, startle, ducks), pauses, then jumps out
     from behind the card, lands next to her usual spot and giggles. Frames: P1-4 (peek), J1-6 (crouch, rise, apex "wa!", fall, land, giggle). */
  const PK = [1, 2, 3, 4].map((i) => `${window.__CG_BASE||''}catgirl/dance/P${i}.webp?v=1`), JF = [1, 2, 3, 4, 5, 6].map((i) => `${window.__CG_BASE||''}catgirl/dance/J${i}.webp?v=1`);
  let scAbort = false, clipEl = null, trackFn = null;
  const sleepMs = (ms) => new Promise((r, j) => setTimeout(() => (scAbort ? j('abort') : r()), ms));
  let scaring = false, scPre = false;
  function preScare() { if (scPre) return; scPre = true; PK.concat(JF).forEach((u) => { const im = new Image(); im.src = u; }); }
  preScare();
  const mkEl = (id, css) => { const e = document.createElement(id === 'cgPk' ? 'div' : 'img'); e.id = id; e.hidden = true; e.setAttribute('aria-hidden', 'true'); e.style.cssText = css; document.body.appendChild(e); return e; };
  const pkBox = mkEl('cgPk', 'position:fixed;z-index:23;overflow:hidden;pointer-events:none');
  const pkImg = document.createElement('img'); pkImg.draggable = false; pkImg.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;user-select:none'; pkBox.appendChild(pkImg);
  const jmp = mkEl('cgJump', 'position:fixed;z-index:23;pointer-events:none;user-select:none;will-change:transform');
  jmp.draggable = false;
  const st3 = document.createElement('style');
  st3.textContent = '#cg.scaring #cgCanvas{visibility:hidden}';
  document.head.appendChild(st3);
  const anim = (el, kf, o) => el.animate(kf, Object.assign({ fill: 'forwards' }, o)).finished.then((v) => { if (scAbort) throw 'abort'; return v; });
  async function scare(entrance) {
    if (typing() || scaring || doodling || window.__cgMusic || window.__cgWaking || state !== 'awake' || closed() || (!cg() && !entrance) || document.hidden || calm || !pkBox.animate) return false;
    scaring = true; scAbort = false; window.__cgScareBusy = true; release(); preScare();
    box.classList.add('scaring');
    const done = () => { if (trackFn) { window.removeEventListener('scroll', trackFn); trackFn = null; } if (clipEl) { clipEl.remove(); clipEl = null; } [pkImg, jmp].forEach((e) => { try { e.getAnimations().forEach((a) => a.cancel()); } catch (x) {} }); box.classList.remove('scaring'); pkBox.hidden = true; jmp.hidden = true; scaring = false; window.__cgScareBusy = false; };
    try {
      const pr = panel.getBoundingClientRect(), H = Math.min(216, innerHeight * 0.302) * 1.155 * Math.min(1, pr.height / 320), JW = H * 376 / 400;
      const destCx = Math.max(JW / 2 + 4, Math.min(innerWidth - JW / 2 - 4, pr.left + pr.width / 2)), destFeet = Math.min(innerHeight - 6, pr.bottom);
      /* pick a card whose top edge is on screen */
      const card = barOK() ? formEl : null;
      let cx = destCx, feet = destFeet, cr = null;
      if (card) {
        cr = card.getBoundingClientRect();
        const PW = Math.max(54, Math.min(79, cr.width * 0.252)), PH = PW * 321 / 352;
        cx = Math.min(cr.right - PW / 2 - 40, Math.max(cr.left + PW / 2 + 20, cr.left + cr.width * (0.3 + Math.random() * 0.45)));
        const track = () => { const r = card.getBoundingClientRect(); feet = r.top; pkBox.style.top = (r.top - PH) + 'px'; jmp.style.top = (r.top - H) + 'px'; return r.top > 90 && r.top < innerHeight + 10; };
        pkBox.style.width = PW + 'px'; pkBox.style.height = PH + 'px'; pkBox.style.left = (cx - PW / 2) + 'px'; track();
        trackFn = track; window.addEventListener('scroll', track, { passive: true });
        pkImg.src = PK[0]; pkImg.style.transform = 'translateY(100%)'; pkBox.hidden = false;
        const rise = (to, ms, ease) => anim(pkImg, [{ transform: pkImg.style.transform || 'translateY(100%)' }, { transform: `translateY(${to}%)` }], { duration: ms, easing: ease || 'ease-in-out' }).then(() => { pkImg.style.transform = `translateY(${to}%)`; });
        const set = (n) => { pkImg.src = PK[n]; };
        await sleepMs(900);
        await rise(76, 900); await sleepMs(700);       /* ear tips only */
        await rise(92, 350); await sleepMs(350);       /* ducks back a little */
        await rise(0, 1100);                           /* slowly up: hair and eyes */
        await sleepMs(500); set(1); await sleepMs(650); set(0); await sleepMs(350);
        set(2); await sleepMs(260); set(0); await sleepMs(450);   /* blink */
        set(3); await rise(100, 260, 'ease-in');                  /* startled, ducks away */
        window.removeEventListener('scroll', track); trackFn = null;
        pkBox.hidden = true;
        if (!track()) { done(); return true; }
        await sleepMs(1000);
        /* jump out from behind the same card edge */
        jmp.style.height = H + 'px'; jmp.style.width = JW + 'px'; jmp.style.left = (cx - JW / 2) + 'px'; jmp.style.top = (cr.top - H) + 'px';
      } else {
        jmp.style.height = H + 'px'; jmp.style.width = JW + 'px'; jmp.style.left = (destCx - JW / 2) + 'px'; jmp.style.top = (destFeet - H) + 'px';
        cx = innerWidth + JW; await sleepMs(900);
      }
      /* the jump: frames 1-2 are clipped by the card edge (a box that ends at the card top), then she flies free */
      box.classList.add('scaring');
      jmp.src = JF[0];
      const fromX = card ? 0 : innerWidth - destCx + JW / 2, dx = card ? destCx - cx : 0, dy = card ? destFeet - feet : 0;
      if (card) {
        const clip = document.createElement('div'); clip.style.cssText = `position:fixed;z-index:23;overflow:hidden;pointer-events:none;left:${cx - JW}px;width:${JW * 2}px;top:${feet - H}px;height:${H}px`;
        const ci = document.createElement('img'); ci.src = JF[0]; ci.style.cssText = `position:absolute;left:${JW / 2}px;top:0;width:${JW}px;height:${H}px;transform:translateY(${H * 0.55}px)`;
        clip.appendChild(ci); document.body.appendChild(clip); clipEl = clip;
        await anim(ci, [{ transform: `translateY(${H * 0.55}px)` }, { transform: `translateY(${H * 0.3}px)` }], { duration: 600, easing: 'ease-out' }); await sleepMs(350);   /* crouching, head above the edge */
        ci.src = JF[1];
        await anim(ci, [{ transform: `translateY(${H * 0.3}px)` }, { transform: 'translateY(0)' }], { duration: 260, easing: 'ease-in' });
        clip.remove(); clipEl = null;
      }
      jmp.hidden = false; jmp.src = JF[1];
      try { const a = new Audio((window.__CG_BASE||'')+'catgirl/ack/fwa.mp3'); a.volume = Math.min(1, (+localStorage.getItem('cg-vol') || 0.8)); if (localStorage.getItem('cg-voice') === '1' && !document.hidden && document.hasFocus()) setTimeout(() => a.play().catch(() => {}), 230); } catch (e) {}
      const N = 14, T = 1150, kf = [];
      for (let k = 0; k <= N; k++) { const t = k / N, lift = -Math.min(H * 0.2056, Math.max(0, (card ? feet : destFeet) - H - 12)) * 4 * t * (1 - t); kf.push({ transform: `translate(${fromX ? fromX * (1 - t) : dx * t}px,${(card ? dy * t : H * 0.2 * (1 - t) * 0) + lift}px)`, offset: t }); }
      const fl = jmp.animate(kf, { duration: T, easing: 'linear', fill: 'forwards' });
      [[0, 1], [0.3, 2], [0.62, 3]].forEach(([f, fr]) => setTimeout(() => { jmp.src = JF[fr]; }, T * f));
      await fl.finished; if (scAbort) throw 'abort';
      jmp.src = JF[4];
      await sleepMs(500);
      jmp.src = JF[5];
      jmp.animate([{ transform: jmp.style.transform || 'none' }], { duration: 1 });
      await sleepMs(1700);
      if (entrance) { const w0 = Date.now(); while (!cg() && Date.now() - w0 < 40000) await sleepMs(150); } /* the real her is not loaded yet: keep the last frame until she is */
    } catch (e) {}
    done();
    return true;
  }
  /* every page load: the entrance (peek, then jump out) covers the wait while the real her is still loading */
  (function () {
    if (calm || HOST.noScare) return;
    const go = () => { if (document.hidden) { document.addEventListener('visibilitychange', go, { once: true }); return; } scare(true); };
    setTimeout(go, 150);
  })();
  window.__cgExtras = { scare, perch, endPerch, sleep, wake, walk, stopWalk, act, throwBall, doodle };
})();
