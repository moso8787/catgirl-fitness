/* Catgirl Live2D corner widget (v9 model).
   Needs: PIXI 6, PIXI.live2d (pixi-live2d-display cubism4), Live2DCubismCore, all loaded before this file. */
(function () {
  const box = document.getElementById('cg');
  if (!box) return;
  const $ = (id) => document.getElementById(id);
  const cv = $('cgCanvas'), status = $('cgStatus'), toggle = $('cgToggle'), panel = $('cgPanel');
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  let collapsed = false;
  try { collapsed = localStorage.getItem('cg-collapsed') === '1'; } catch (e) {}

  let app = null, model = null, curExp = null, resetTimer = null, idleTimer = null;

  function fail(msg) {
    status.textContent = msg;
    status.hidden = false;
  }

  function size() {
    const r = panel.getBoundingClientRect();
    return { w: Math.max(120, Math.round(r.width)), h: Math.max(160, Math.round(r.height)) };
  }

  function fit() {
    if (!app || !model) return;
    const s = size();
    app.renderer.resize(s.w, s.h);
    model.scale.set(1);
    const k = Math.min(s.w / model.width, s.h / model.height) * 0.98;
    model.scale.set(k);
    model.x = (s.w - model.width) / 2;
    model.y = s.h - model.height;
  }

  function focusAt(e) {
    if (!model || collapsed) return;
    const r = cv.getBoundingClientRect();
    model.focus(e.clientX - r.left, e.clientY - r.top);
  }

  function resetExp() {
    clearTimeout(resetTimer);
    curExp = null;
    try { model.internalModel.motionManager.expressionManager.resetExpression(); } catch (e) {}
    document.querySelectorAll('#cgChips button').forEach((b) => b.classList.remove('on'));
  }

  function setExp(name, hold) {
    if (!model) return;
    clearTimeout(resetTimer);
    if (curExp === name) { resetExp(); return; }
    curExp = name;
    model.expression(name);
    document.querySelectorAll('#cgChips button').forEach((b) => b.classList.toggle('on', b.dataset.e === name));
    if (name !== 'sit' && name !== 'sleepy') {
      model.motion(name === 'happy' || name === 'star' ? 'Hop' : 'Nod');
    }
    if (hold) resetTimer = setTimeout(resetExp, hold);
  }

  function scheduleIdle() {
    clearTimeout(idleTimer);
    if (calm) return;
    idleTimer = setTimeout(() => {
      if (model && !collapsed && !document.hidden && curExp !== 'sit' && curExp !== 'sleepy') {
        model.motion(Math.random() < 0.6 ? 'Sway' : 'Tilt');
      }
      scheduleIdle();
    }, 9000 + Math.random() * 7000);
  }

  function setCollapsed(c) {
    collapsed = c;
    box.classList.toggle('closed', c);
    toggle.setAttribute('aria-expanded', String(!c));
    toggle.title = c ? '叫貓娘出來' : '收起貓娘';
    try { localStorage.setItem('cg-collapsed', c ? '1' : '0'); } catch (e) {}
    if (app) { c ? app.ticker.stop() : (app.ticker.start(), fit()); }
  }

  toggle.addEventListener('click', () => {
    setCollapsed(!collapsed);
    if (!collapsed && !app) start();
  });
  box.classList.toggle('closed', collapsed);
  toggle.setAttribute('aria-expanded', String(!collapsed));

  $('cgChips').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-e]');
    if (!b) return;
    if (b.dataset.e === 'reset') { resetExp(); return; }
    setExp(b.dataset.e, 0);
  });

  async function start() {
    if (app) return;
    if (!window.PIXI || !PIXI.live2d || !window.Live2DCubismCore) {
      fail('貓娘載入失敗（程式庫沒載到）');
      return;
    }
    status.hidden = false;
    status.textContent = '貓娘出門中…';
    try {
      try { PIXI.live2d.Live2DModel.registerTicker(PIXI.Ticker); } catch (e) {}
      /* serve the .moc3 from the embedded base64 instead of fetching it */
      PIXI.live2d.Live2DLoader.middlewares.unshift((ctx, next) => {
        if (/\.moc3$/.test(ctx.url) && window.__CATGIRL_MOC__) {
          const bin = atob(window.__CATGIRL_MOC__), u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          ctx.result = u8.buffer;
          return Promise.resolve();
        }
        return next();
      });
      const s = size();
      app = new PIXI.Application({
        view: cv, width: s.w, height: s.h, backgroundAlpha: 0, antialias: true,
        autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 2),
      });
      model = await PIXI.live2d.Live2DModel.from((window.__CG_BASE||'')+'catgirl/catgirl.model3.json', { autoInteract: false });
      app.stage.addChild(model);
      fit();
      status.hidden = true;
      if (collapsed) app.ticker.stop();
      window.addEventListener('pointermove', focusAt, { passive: true });
      cv.addEventListener('click', () => {
        const pool = ['shy', 'happy', 'star', 'angry'].filter((n) => n !== curExp);
        setExp(pool[Math.floor(Math.random() * pool.length)], 6000);
      });
      new ResizeObserver(fit).observe(panel);
      scheduleIdle();
      window.__catgirl = { model, setExp, resetExp };
    } catch (err) {
      console.error('catgirl', err);
      fail('貓娘載入失敗，重新整理再試一次');
      app = null;
    }
  }

  if (!collapsed) start();
})();
