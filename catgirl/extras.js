/* Catgirl extras: falls asleep (sleep.gif) after being idle, wakes when clicked or spoken to;
   now and then walks along the bottom of the page (walk.gif, drawn facing right, mirrored when walking left). */
(function () {
  const box = document.getElementById('cg'), panel = document.getElementById('cgPanel');
  if (!box || !panel) return;
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const SLEEP_AFTER = 4 * 60000;
  let state = 'awake', lastAct = Date.now(), walkRaf = 0, walkTimer = 0;

  const st = document.createElement('style');
  st.textContent =
    '#cgSleep{position:absolute;left:0;right:0;bottom:0;width:100%;height:auto;max-height:100%;object-fit:contain;cursor:pointer}' +
    '#cgSleep[hidden]{display:none}' +
    '#cg.asleep #cgCanvas,#cg.walking #cgCanvas{visibility:hidden}' +
    '#cgWalk{position:fixed;bottom:max(10px,env(safe-area-inset-bottom));z-index:19;height:min(320px,42vh);width:auto;cursor:pointer;will-change:transform;user-select:none;-webkit-user-drag:none}';
  document.head.appendChild(st);

  const sleepImg = document.createElement('img');
  sleepImg.id = 'cgSleep'; sleepImg.alt = '貓娘睡著了，點她叫醒'; sleepImg.hidden = true; sleepImg.draggable = false;
  panel.appendChild(sleepImg);
  const walkImg = document.createElement('img');
  walkImg.id = 'cgWalk'; walkImg.alt = '貓娘在走路'; walkImg.hidden = true; walkImg.draggable = false;
  document.body.appendChild(walkImg);

  const closed = () => box.classList.contains('closed');
  const cg = () => window.__catgirl;

  function sleep() {
    if (state !== 'awake' || closed() || !cg()) return;
    state = 'asleep'; window.__cgAsleep = true;
    if (!sleepImg.src) sleepImg.src = 'catgirl/sleep.gif';
    sleepImg.hidden = false; box.classList.add('asleep');
  }
  function wake(quiet) {
    if (state !== 'asleep') return;
    state = 'awake'; window.__cgAsleep = false; lastAct = Date.now();
    sleepImg.hidden = true; box.classList.remove('asleep');
    try { if (!quiet && cg()) cg().setExp('shy', 3500); } catch (e) {}
  }
  sleepImg.addEventListener('click', () => wake());

  function stopWalk() {
    cancelAnimationFrame(walkRaf); walkRaf = 0;
    walkImg.hidden = true; box.classList.remove('walking');
    if (state === 'walking') state = 'awake';
  }
  function walk() {
    if (calm || state !== 'awake' || closed() || !cg() || document.hidden) return false;
    if (Date.now() - lastAct < 8000 || document.activeElement === document.getElementById('cgIn')) return false;
    const pr = panel.getBoundingClientRect();
    const startX = pr.left, dist = Math.min(innerWidth - pr.width - 30, 420);
    if (dist < 80) return false;
    if (!walkImg.src) walkImg.src = 'catgirl/walk.gif';
    state = 'walking';
    box.classList.add('walking');
    const w = pr.width, SPEED = 75; /* px per second */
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

  function nextWalk() {
    clearTimeout(walkTimer);
    walkTimer = setTimeout(() => { walk(); nextWalk(); }, 50000 + Math.random() * 70000);
  }
  nextWalk();

  const touch = () => { lastAct = Date.now(); };
  ['pointerdown', 'keydown', 'scroll', 'pointermove'].forEach((n) => window.addEventListener(n, () => { if (state !== 'asleep') touch(); }, { passive: true }));
  window.addEventListener('cg-activity', () => { if (state === 'asleep') wake(); else { touch(); if (state === 'walking') stopWalk(); } });
  setInterval(() => { if (state === 'awake' && Date.now() - lastAct > SLEEP_AFTER) sleep(); }, 10000);
  setTimeout(() => { const i = new Image(); i.src = 'catgirl/sleep.gif'; }, 20000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'walking') stopWalk(); });
  window.__cgExtras = { sleep, wake, walk, stopWalk };
})();
