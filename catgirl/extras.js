/* Catgirl extras: falls asleep (sleep.gif) after being idle, wakes when clicked or spoken to;
   now and then walks along the bottom of the page (walk.gif, drawn facing right, mirrored when walking left). */
(function () {
  const box = document.getElementById('cg'), panel = document.getElementById('cgPanel');
  if (!box || !panel) return;
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const SLEEP_AFTER = 4 * 60000;
  const FRAMES = [1, 2, 3, 4, 5, 6].map((i) => `catgirl/sleep/sleep_0${i}.webp?v=3`);
  const WFRAMES = [2, 3, 4, 6, 7, 8].map((i) => `catgirl/walk/walk_0${i}.webp?v=3`) /* frames 1 and 5 duplicate the landing poses 8 and 4, which made the stride stall */;
  WFRAMES.forEach((u) => { const im = new Image(); im.src = u; });
  let wf = 0, wAnim = 0;
  let frame = 0, sleepAnim = 0;
  let state = 'awake', lastAct = Date.now(), walkRaf = 0, walkTimer = 0;

  const st = document.createElement('style');
  st.textContent =
    '#cgPanel{margin-bottom:14px}' +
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
    '#cgWalk{position:fixed;bottom:max(10px,env(safe-area-inset-bottom));z-index:19;height:min(285px,38vh);width:auto;cursor:pointer;will-change:transform;user-select:none;-webkit-user-drag:none}';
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
  const cg = () => window.__catgirl;

  function sleep() {
    if (state !== 'awake' || closed() || !cg()) return;
    state = 'asleep'; window.__cgAsleep = true;
    frame = 0; sleepImg.src = FRAMES[0]; clearInterval(sleepAnim);
    sleepAnim = setInterval(() => { frame = (frame + 1) % FRAMES.length; sleepImg.src = FRAMES[frame]; }, 400);
    sleepImg.hidden = false; box.classList.add('asleep');
    dreams = 0; scheduleDream();
  }
  let dreams = 0, dreamT = 0; const recent = [];
  function scheduleDream() {
    clearTimeout(dreamT);
    if (state !== 'asleep' || dreams >= 6) return;
    dreamT = setTimeout(async () => {
      if (state !== 'asleep' || document.hidden) { scheduleDream(); return; }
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
  function wake(quiet) {
    if (state !== 'asleep') return;
    state = 'awake'; window.__cgAsleep = false; lastAct = Date.now();
    sleepImg.hidden = true; box.classList.remove('asleep'); clearTimeout(dreamT); clearInterval(sleepAnim);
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
    if (state === 'walking') state = 'awake';
  }
  function walk(force) {
    if (calm || state !== 'awake' || closed() || !cg() || document.hidden) return false;
    if ((!force && Date.now() - lastAct < 8000) || document.activeElement === document.getElementById('cgIn')) return false;
    const pr = panel.getBoundingClientRect();
    const startX = pr.left, dist = Math.min(innerWidth - pr.width - 30, 560);
    if (dist < 80) return false;
    wf = 0; walkImg.src = WFRAMES[0]; clearInterval(wAnim);
    wAnim = setInterval(() => { wf = (wf + 1) % WFRAMES.length; walkImg.src = WFRAMES[wf]; }, 200);
    state = 'walking';
    box.classList.add('walking');
    const w = pr.width, SPEED = 175; /* px per second */
    /* feet on the same ground line as the Live2D figure: the bottom edge of the panel */
    walkImg.style.bottom = Math.max(0, innerHeight - pr.bottom - 4) + 'px';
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
  function release() { holds.ParamSit.tgt = 0; holds.ParamBodyAngleY.tgt = 0; clearTimeout(holdT); }
  function act(name) {
    if (!cg()) return;
    if (name === 'sleep') { sleep(); return; }
    if (state === 'asleep') return;
    if (state === 'walking' && name !== 'walk') stopWalk();
    release();
    const m = cg().model;
    if (name === 'sway') m.motion(Math.random() < 0.6 ? 'Sway' : 'Tilt');
    else if (name === 'walk') walk(true);
    else if (name === 'sit') { holds.ParamSit.tgt = 1; holdT = setTimeout(release, 25000); }
    else if (name === 'crouch') { holds.ParamBodyAngleY.tgt = -10; holdT = setTimeout(release, 7000); }
  }
  window.__cgAct = act;
  /* when bored (nobody has touched the page for a while) she does something on her own */
  setInterval(() => {
    if (state !== 'awake' || closed() || !cg() || document.hidden || calm) return;
    const idle = Date.now() - lastAct;
    if (idle < 45000 || Math.random() > 0.5) return;
    const r = Math.random();
    act(r < 0.3 ? 'sway' : r < 0.55 ? 'sit' : r < 0.75 ? 'crouch' : r < 0.9 ? 'walk' : 'stand');
  }, 22000);

  function nextWalk() {
    clearTimeout(walkTimer);
    walkTimer = setTimeout(() => { walk(); nextWalk(); }, 25000 + Math.random() * 45000);
  }
  nextWalk();

  const touch = () => { lastAct = Date.now(); };
  ['pointerdown', 'keydown', 'scroll', 'pointermove'].forEach((n) => window.addEventListener(n, () => { if (state !== 'asleep') touch(); }, { passive: true }));
  window.addEventListener('cg-activity', () => { if (state === 'asleep') wake(); else { touch(); if (state === 'walking') stopWalk(); } });
  setInterval(() => { if (state === 'awake' && Date.now() - lastAct > SLEEP_AFTER) sleep(); }, 10000);
  setTimeout(() => { FRAMES.forEach((f) => { const i = new Image(); i.src = f; }); }, 15000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'walking') stopWalk(); });
  window.__cgExtras = { sleep, wake, walk, stopWalk, act };
})();
