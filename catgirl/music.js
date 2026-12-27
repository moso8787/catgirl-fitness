/* Catgirl music: (1) a YouTube player (paste a song or playlist link) she dances to, with a tap-tempo button;
   (2) her own song (catgirl/songs/song.mp3): she sings it, mouth follows the voice, and she dances. */
(function () {
  const cgEl = document.getElementById('cg');
  if (!cgEl) return;
  if (window.__cgMusicLoaded) return; window.__cgMusicLoaded = true;
  /* her songs. 'calm' songs are slow and soft: gentler sway and light, lyrical sprites only, and never picked by "dance". */
  const SB = (window.__CG_BASE||'')+'catgirl/songs/';
  const SONGS = [
    { id: 'morning', title: '老大老大早安喵', file: 'song.mp3', info: 'song.json', re: /早安/ },
    { id: 'workout', title: '老大動起來', file: 'workout.mp3', info: 'workout.json', re: /運動|動起來|健身|加油/ },
    { id: 'night', title: '老大晚安喵', file: 'night.mp3', info: 'night.json', re: /晚安|睡/, calm: true },
  ];
  let curSong = SONGS[0];
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const $ = (id) => document.getElementById(id);
  let bpm = 110; try { const b = +localStorage.getItem('cg-bpm'); if (b >= 60 && b <= 200) bpm = b; } catch (e) {}
  let dancing = false, singing = false, mood = 1, ytPlaying = false, amp = 0, hooked = false;
  let ytErr = 0, errCount = 0, curList = false, yt = null, ytReady = false, ytLocal = null, ytLocalReady = false, pendingLoad = null, song = null, actx = null, ana = null, fbuf = null, fastE = 0, slowE = 0, lvl = 0;

  const st = document.createElement('style');
  st.textContent =
    '#cgMusicBtn{position:fixed;left:12px;bottom:56px;z-index:40;min-height:36px;padding:2px 12px;border-radius:999px;background:rgba(16,26,44,.92);font-size:15px}' +
    '#cgMusic{position:fixed;left:12px;bottom:98px;z-index:40;width:340px;max-width:calc(100vw - 24px);padding:10px;border-radius:14px;background:rgba(16,26,44,.96);border:1px solid rgba(120,180,255,.25);font-size:13px;display:none}' +
    '#cgMusic.on{display:block}#cgMusic .r{display:flex;gap:6px;margin-top:6px;align-items:center;flex-wrap:wrap}' +
    '#cgMusic input{flex:1;min-width:0;min-height:34px;padding:2px 10px;border-radius:999px;font-size:14px}' +
    '#cgMusic button{min-height:34px;padding:2px 10px;border-radius:999px;font-size:13px}#cgMusic select{flex:1;min-width:0;min-height:34px;padding:2px 10px;border-radius:999px;font-size:14px;background:rgba(16,26,44,.92);color:inherit;border:1px solid rgba(120,180,255,.25)}' +
    '#cgYT{width:100%;aspect-ratio:16/9;background:#000;border-radius:8px;overflow:hidden;display:none}#cgYT.on{display:block}#cgYT iframe{width:100%;height:100%;border:0}';
  document.head.appendChild(st);
  const btn = document.createElement('button');
  btn.id = 'cgMusicBtn'; btn.textContent = '🎵'; btn.title = '音樂與唱歌'; btn.setAttribute('aria-label', '音樂與唱歌');
  const pan = document.createElement('div');
  pan.id = 'cgMusic';
  pan.innerHTML = '<div id="cgYT"><div id="cgYTp"></div></div>' +
    '<div class="r"><input id="cgYTin" type="text" placeholder="貼上 YouTube 歌曲或播放清單連結" aria-label="YouTube 連結"><button id="cgYTgo">播放</button></div>' +
    '<div class="r"><select id="cgHist" aria-label="放過的歌單"><option value="">📜 放過的歌（自動存）</option></select><button id="cgHistGo" title="播放這個">▶</button><button id="cgHistDel" title="從清單移除">🗑</button></div>' +
    '<div class="r"><label for="cgYTvol" style="white-space:nowrap">🔊 音樂音量</label><input id="cgYTvol" type="range" min="0" max="100" step="1" value="100" aria-label="音樂音量（YouTube）" style="min-height:34px;padding:0"><span id="cgYTvolN" style="min-width:2.4em;text-align:right">100</span></div>' +
    '<div class="r"><label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input id="cgYTpop" type="checkbox" style="flex:none;min-height:0;width:18px;height:18px;padding:0"> 🪟 用獨立小視窗播放（換頁、重新整理也不會斷）</label><span id="cgYTnote" style="width:100%;opacity:.75;font-size:12px"></span></div>' +
    '<div class="r"><button id="cgTap">🥁 拍一下對節奏</button><span id="cgBpm"></span></div>' +
    '<div class="r"><select id="cgSongSel" aria-label="選歌"><option value="">🎲 輪流唱</option>' + SONGS.map((x) => `<option value="${x.id}">${x.title}</option>`).join('') + '</select></div>' +
    '<div class="r"><button id="cgSing">🎤 唱這首</button><button id="cgMStop">⏹ 停止</button></div>';
  document.body.appendChild(btn); document.body.appendChild(pan);
  btn.addEventListener('click', () => pan.classList.toggle('on'));
  const bpmEl = pan.querySelector('#cgBpm');
  const paintBpm = () => { bpmEl.textContent = bpm + ' BPM'; };
  paintBpm();

  /* tap tempo */
  let taps = [];
  pan.querySelector('#cgTap').addEventListener('click', () => {
    const n = performance.now(); if (taps.length && n - taps[taps.length - 1] > 2500) taps = [];
    taps.push(n); taps = taps.slice(-7);
    if (taps.length >= 3) {
      const iv = []; for (let i = 1; i < taps.length; i++) iv.push(taps[i] - taps[i - 1]);
      const avg = iv.reduce((a, b) => a + b, 0) / iv.length;
      bpm = Math.max(60, Math.min(200, Math.round(60000 / avg)));
      try { localStorage.setItem('cg-bpm', String(bpm)); } catch (e) {}
      paintBpm();
    }
  });

  /* dance + mouth, driven at beforeModelUpdate (after motions, so it wins) */
  const cg = () => window.__catgirl;
  function hook() {
    if (hooked || !cg()) return; hooked = true;
    const im = cg().model.internalModel; let tp = performance.now(), t0 = performance.now();
    im.on('beforeModelUpdate', () => {
      const now = performance.now(), dt = Math.min(0.2, (now - tp) / 1000); tp = now;
      amp += ((dancing ? 1 : 0) - amp) * (1 - Math.exp(-dt * 3));
      const c = im.coreModel;
      if (amp > 0.02 && !calm) {
        const ph = (now - t0) / 1000 * bpm / 60 * Math.PI; /* one half-sine per beat */
        const s = Math.sin(ph), b = Math.abs(Math.sin(ph)); /* s sways side to side every 2 beats, b bounces each beat */
        const set = (id, v) => c.setParameterValueById(id, v * amp * mood);
        set('ParamAngleZ', 6 * s); set('ParamBodyAngleZ', 5 * s); set('ParamBodyAngleX', 4 * Math.cos(ph));
        set('ParamAngleY', 4 * (b - 0.5)); set('ParamBodyAngleY', -5 * (1 - b));
        set('ParamHop', Math.max(0, b - 0.15) * 0.55 * (mood < 1 ? 0.4 : 1) / mood);
        c.setParameterValueById('ParamArmL', 0.5 * amp * mood * (0.5 + 0.5 * s)); c.setParameterValueById('ParamArmR', 0.5 * amp * mood * (0.5 - 0.5 * s));
      }
      if (singing && ana) {
        /* the song has no separate vocal track: listen to the voice band only (300-3400 Hz) and open the mouth on pulses above its own recent average */
        ana.getFloatFrequencyData(fbuf);
        const hz = actx.sampleRate / ana.fftSize; let e = 0;
        for (let i = Math.ceil(300 / hz); i < Math.min(fbuf.length, Math.floor(3400 / hz)); i++) { const a = Math.pow(10, fbuf[i] / 20); e += a * a; }
        e = Math.sqrt(e);
        fastE += (e - fastE) * 0.45; slowE += (e - slowE) * 0.02;
        const ratio = fastE / Math.max(slowE, 0.002);
        lvl = fastE < 0.004 ? 0 : Math.max(0, Math.min(1, (ratio - 0.7) * 1.6));
        window.__cgLvl = lvl;
        c.setParameterValueById('ParamMouthOpenY', lvl < 0.08 ? 0 : Math.min(1, 0.1 + lvl * 0.95));
      }
    });
  }
  const hp = setInterval(() => { if (cg()) { clearInterval(hp); hook(); } }, 500);

  /* picture dances (from the GPT art): now and then she swaps from the Live2D dance to a 6-frame sprite dance, changing frame on the beat.
     Sets: A/B/C = dances (everyday outfit), I = idol, L = lyrical, R = rock (the last three hold a microphone; L and R are the stage outfit).
     'open' lists the frames with an open mouth: while she sings her own song, loud passages pick those and quiet ones pick the closed frames. */
  const mk = (k, v) => [1, 2, 3, 4, 5, 6].map((i) => `${window.__CG_BASE||''}catgirl/dance/${k}${i}.webp?v=${v}`);
  const DS = { A: mk('A', 1), B: mk('B', 1), C: mk('C', 1), I: mk('I', 1), L: mk('L', 1), R: mk('R', 1) };
  const WIDE = { I: 1, L: 1, R: 1 }; /* these were cut with a wider window */
  const OPEN = { I: [1, 2, 3, 5], L: [1, 2, 3, 4], R: [1, 2, 3, 4] }; /* 0-based indexes with an open mouth */
  const ROT = ['C', 'A', 'B', 'I', 'C', 'A', 'B', 'L', 'C', 'A', 'B', 'R']; /* YouTube rotation */
  const STYLE = { idol: 'I', lyric: 'L', rock: 'R' }, DANCE3 = ['C', 'A', 'B'];
  let silentKey = null, silentT = 0;
  let dprel = false, dT = 0, dToggle = 0, dAnim = null, segs = null;
  const dEl = document.createElement('img');
  dEl.id = 'cgDance'; dEl.hidden = true; dEl.draggable = false; dEl.setAttribute('aria-hidden', 'true');
  dEl.style.cssText = 'position:fixed;z-index:22;pointer-events:none;user-select:none;will-change:transform,opacity;transition:opacity .22s';
  document.body.appendChild(dEl);
  const st2 = document.createElement('style'); st2.textContent = '#cg.dancing2 #cgCanvas{visibility:hidden}'; document.head.appendChild(st2);
  /* concert spotlight: a soft cone from above her head and a pool of light at her feet, faded in and out with the sprite */
  const spot = document.createElement('div');
  spot.id = 'cgSpot'; spot.setAttribute('aria-hidden', 'true'); spot.hidden = true;
  spot.innerHTML = '<i class="cone"></i><i class="pool"></i>';
  document.body.appendChild(spot);
  const stS = document.createElement('style');
  stS.textContent = '#cgSpot{position:fixed;z-index:21;pointer-events:none;opacity:0;transition:opacity .5s}' +
    '#cgSpot i{position:absolute;display:block}' +
    '#cgSpot .cone{left:0;top:0;width:100%;height:100%;clip-path:polygon(46% 0,54% 0,100% 100%,0 100%);filter:blur(9px);background:linear-gradient(to bottom,rgba(255,238,220,0) 0%,rgba(255,236,214,.5) 28%,rgba(255,214,228,.26) 66%,rgba(255,206,224,.1))}' +
    '#cgSpot .pool{left:2%;bottom:-2%;width:96%;height:11%;border-radius:50%;filter:blur(5px);background:radial-gradient(ellipse at center,rgba(255,236,216,.6),rgba(255,206,226,.26) 55%,rgba(255,206,226,0) 74%)}' +
    /* 淺色背景（例如 HA 的白色頁面）上，淡淡的白光看不出來：改成較飽和的暖金＋粉紅，邊緣再帶一點點暗，讓光柱看得清楚 */
    '#cgSpot.lt .cone{filter:blur(8px);background:linear-gradient(to bottom,rgba(255,196,110,0) 0%,rgba(255,190,100,.62) 26%,rgba(255,150,190,.42) 64%,rgba(255,140,185,.2))}' +
    '#cgSpot.lt .pool{background:radial-gradient(ellipse at center,rgba(255,170,90,.75),rgba(255,130,180,.42) 55%,rgba(255,130,180,0) 74%)}' +
    '@keyframes cgSpotPulse{0%,100%{filter:brightness(1)}50%{filter:brightness(1.18)}}' +
    '#cgSpot.pulse{animation:cgSpotPulse 1s ease-in-out infinite}';
  document.head.appendChild(stS);
  function bgIsLight(x, y) {
    try {
      const parse = (c) => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(parseFloat); return (p.length > 3 && p[3] === 0) ? null : p; };
      let col = null;
      for (const e of document.elementsFromPoint(Math.max(0, Math.min(innerWidth - 1, x)), Math.max(0, Math.min(innerHeight - 1, y)))) { if (e.id === 'cgSpot' || e.closest && e.closest('#cg')) continue; col = parse(getComputedStyle(e).backgroundColor); if (col) break; }
      if (!col) col = parse(getComputedStyle(document.body).backgroundColor) || parse(getComputedStyle(document.documentElement).backgroundColor);
      if (!col) return true; /* 讀不到背景（透明）：瀏覽器預設是白的 */
      return (0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2]) > 150;
    } catch (e) { return false; }
  }
  function showSpot(left, top, Wd, H, beat) {
    const cx = left + Wd / 2, sw = Math.max(Wd * 0.8, Math.min(Wd * 1.45, 2 * (innerWidth - cx - 6))), sh = H * 1.12; /* never wider than the room to the right edge, so it is not cut off */
    spot.style.width = sw + 'px'; spot.style.height = sh + 'px';
    spot.style.left = (cx - sw / 2) + 'px'; spot.style.top = (top - sh * 0.12) + 'px';
    spot.classList.toggle('pulse', !calm && mood >= 1); spot.style.animationDuration = (beat * 2) + 'ms'; spot.dataset.o = mood < 1 ? '.6' : '1';
    spot.classList.toggle('lt', bgIsLight(cx, top + sh * 0.3));
    spot.hidden = false; requestAnimationFrame(() => { spot.style.opacity = spot.dataset.o || '1'; });
  }
  function hideSpot() { spot.style.opacity = '0'; setTimeout(() => { if (spot.style.opacity === '0') spot.hidden = true; }, 520); }
  function preloadDance() { if (dprel) return; dprel = true; Object.values(DS).forEach((a) => a.forEach((u) => { const im = new Image(); im.src = u; })); }
  function endSprite() {
    clearTimeout(dT); if (dAnim) { try { dAnim.cancel(); } catch (e) {} dAnim = null; }
    dEl.style.opacity = '0'; hideSpot();
    setTimeout(() => { if (!dEl.style.opacity || dEl.style.opacity === '0') { dEl.hidden = true; } }, 240);
    cgEl.classList.remove('dancing2');
  }
  function liveFor() { if (silentKey && !singing && !ytPlaying) return 350; return (singing ? (mood < 1 ? 5000 + Math.random() * 4000 : 14000 + Math.random() * 10000) : 7000 + Math.random() * 6000); }
  /* which set to dance: while singing the song.json segments decide (idol / lyric / rock / dance); otherwise the rotation */
  function pickSet() {
    if (silentKey && !singing && !ytPlaying) return silentKey;
    if (singing && segs && segs.length) {
      const t = sa ? sa.currentTime : 0; let st = segs[0].style;
      segs.forEach((g) => { if (t >= g.from) st = g.style; });
      if (st === 'dance') return DANCE3[dToggle++ % 3];
      if (STYLE[st]) return STYLE[st];
    }
    return singing ? 'I' : ROT[dToggle++ % ROT.length];
  }
  function danceLoop() {
    clearTimeout(dT);
    if (!dancing) return;
    dT = setTimeout(() => {
      if (!dancing || calm) return;
      const key = pickSet(), seq = DS[key], beat = 60000 / bpm, panel = document.getElementById('cgPanel');
      if (!panel || cgEl.classList.contains('closed')) { danceLoop(); return; }
      const pr = panel.getBoundingClientRect(), H = Math.min(300, innerHeight * 0.42) * 0.81 * Math.min(1, pr.height / 320), Wd = H * (WIDE[key] ? 357 : 308) / 395;
      dEl.style.height = H + 'px'; dEl.style.width = Wd + 'px';
      dEl.style.left = Math.max(4, Math.min(innerWidth - Wd - 4, pr.left + pr.width / 2 - Wd / 2)) + 'px';
      dEl.style.top = (Math.min(innerHeight - 6, pr.bottom) - H) + 'px';
      dEl.style.filter = 'brightness(1.1) saturate(1.04)';
      showSpot(parseFloat(dEl.style.left), parseFloat(dEl.style.top), Wd, H, beat);
      let i = 0, k = 0, n = singing ? 8 : 12, ci = 0, oi = 0, last = -1;
      const open = OPEN[key] || [], closed = [0, 1, 2, 3, 4, 5].filter((x) => open.indexOf(x) < 0);
      const step = () => {
        if (!dancing) { endSprite(); return; }
        if (i >= n) { endSprite(); danceLoop(); return; }
        let f;
        if (singing && open.length && closed.length) { /* mouth follows the voice, but keeps cycling so it never jumps around */
          if (lvl > 0.3) { f = open[oi++ % open.length]; } else { f = closed[ci++ % closed.length]; }
          if (f === last) f = (f + 1) % 6;
        } else f = i % 6;
        last = f; dEl.src = seq[f]; i++;
        if (i === 1) { dEl.hidden = false; requestAnimationFrame(() => { dEl.style.opacity = '1'; }); cgEl.classList.add('dancing2'); dAnim = dEl.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${mood < 1 ? -3 : -7}px)` }, { transform: 'translateY(0)' }], { duration: mood < 1 ? beat * 2 : beat, iterations: Infinity }); }
        dT = setTimeout(step, beat);
      };
      dEl.style.opacity = '0'; step();
    }, liveFor());
  }
  function setDancing(on) {
    if (on && listening) endListen(true); /* she was asked to dance / sing: the headphones pose gives way */
    dancing = on; window.__cgMusic = on || listening; if (on && window.__cgEatStop) window.__cgEatStop();
    if (on) { preloadDance(); danceLoop(); } else endSprite();
    if (on && window.__cgAct) { try { window.__cgAct('stand'); } catch (e) {} } /* wake her, stop walking / perching */
    if (on) { try { cg().model.expression('happy'); } catch (e) {} }
  }

  /* listening to a YouTube song: she puts on headphones and sways slowly with her eyes closed (H1-H8, an 8-frame loop, new frame cross-faded in).
     Live2D is hidden while this plays, so there is only ever one of her on screen; anything else that wants the stage waits (__cgMusic blocks the idle actions,
     feeding, the yarn ball, napping...). When the song pauses, stops, ends or fails she returns as the normal Live2D figure. */
  const HF = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `${window.__CG_BASE||''}catgirl/dance/H${i}.webp?v=1`);
  const HW = 280, HH = 402, HANCHOR = 0.524; /* frame size and where the boots' centre sits across it */
  let listening = false, lT = 0, lEnd = 0, lWait = 0, lShown = false, lIdx = -1, lZ = 0, lClr = 0, lHide = 0;
  const hEl = document.createElement('div');
  hEl.id = 'cgListen'; hEl.hidden = true; hEl.setAttribute('aria-hidden', 'true');
  hEl.style.cssText = 'position:fixed;z-index:22;pointer-events:none;user-select:none;opacity:0';
  const hImgs = HF.map((u) => { const im = document.createElement('img'); im.draggable = false; im.src = u; im.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;opacity:0'; hEl.appendChild(im); return im; });
  document.body.appendChild(hEl);
  const stH = document.createElement('style'); stH.textContent = '#cg.listening2 #cgCanvas{visibility:hidden}'; document.head.appendChild(stH);
  function placeListen() {
    const panel = document.getElementById('cgPanel'); if (!panel) return;
    const pr = panel.getBoundingClientRect(), H = Math.min(300, innerHeight * 0.42) * 0.81 * Math.min(1, pr.height / 320) * HH / 395, Wd = H * HW / HH;
    hEl.style.height = H + 'px'; hEl.style.width = Wd + 'px';
    hEl.style.left = Math.max(4, Math.min(innerWidth - Wd - 4, pr.left + pr.width / 2 - Wd * HANCHOR)) + 'px';
    hEl.style.top = (Math.min(innerHeight - 6, pr.bottom) - H) + 'px';
  }
  window.addEventListener('resize', () => { if (lShown) placeListen(); });
  /* one picture at a time, hard cut (cross-fading two different poses leaves a ghost); a small continuous sway about her boots keeps the motion smooth */
  function showFrame(i) {
    const n = hImgs[i]; lIdx = i;
    n.style.opacity = '1';
    hImgs.forEach((x) => { if (x !== n) x.style.opacity = '0'; });
  }
  let lSway = null;
  function swayStart() {
    if (lSway || calm || !hEl.animate) return;
    const kf = []; for (let k = 0; k <= 16; k++) kf.push({ transform: `rotate(${(-1.3 * Math.sin(2 * Math.PI * (k / 16 - 0.09))).toFixed(3)}deg)` });
    hEl.style.transformOrigin = (HANCHOR * 100) + '% 100%';
    lSway = hEl.animate(kf, { duration: 8 * 312, iterations: Infinity, easing: 'linear' });
  }
  function swayStop() { if (lSway) { try { lSway.cancel(); } catch (e) {} lSway = null; } }
  const otherStage = () => window.__cgWaking || window.__cgScareBusy || window.__cgEating || window.__cgAsleep;
  function listenLoop() {
    clearTimeout(lT);
    if (!listening) return;
    if (document.hidden || cgEl.classList.contains('closed')) { lT = setTimeout(listenLoop, 500); return; }
    /* safety net in case a player event was missed */
    try { if (yt && ytReady && !singing && ytPlaying) { const s = yt.getPlayerState(); if (s !== 1 && s !== 3) { ytPlaying = false; endListen(); return; } } } catch (e) {}
    placeListen();
    showFrame((lIdx + 1) % HF.length);
    lT = setTimeout(listenLoop, 312); /* 8 poses ~ 2.5 s a round */
  }
  function listenShow() {
    clearTimeout(lWait);
    if (!listening) return;
    if (otherStage()) { lWait = setTimeout(listenShow, 300); return; } /* she is still waking up / finishing something: wait, so two of her are never on screen */
    if (lShown) return;
    lShown = true; clearTimeout(lHide); placeListen();
    hEl.style.transition = 'none'; hEl.style.opacity = '1'; hEl.hidden = false; showFrame(calm ? 0 : Math.max(0, lIdx)); swayStart();
    cgEl.classList.add('listening2');
    if (!calm) listenLoop();
  }
  function startListen() {
    clearTimeout(lEnd);
    if (listening) return;
    listening = true; window.__cgListening = true; window.__cgMusic = true;
    cgEl.classList.add('listening2'); /* Live2D steps aside at once; the headphones pose appears as soon as nothing else is on stage */
    if (window.__cgEatStop) window.__cgEatStop();
    if (window.__cgAct) { try { window.__cgAct('stand'); } catch (e) {} } /* wake her, stop walking / perching / the yarn ball */
    preloadDance(); lIdx = -1; listenShow();
  }
  function endListen(now) {
    clearTimeout(lEnd); clearTimeout(lWait);
    if (!listening) return;
    listening = false; window.__cgListening = false; window.__cgMusic = dancing;
    clearTimeout(lT); lShown = false;
    /* swap straight back to Live2D with no cross-fade, so there is never a moment with two of her on screen */
    swayStop(); hEl.style.transition = 'none'; hEl.style.opacity = '0'; hEl.hidden = true; cgEl.classList.remove('listening2');
    clearTimeout(lHide); hImgs.forEach((x) => { x.style.transition = 'none'; x.style.opacity = '0'; }); lIdx = -1;
  }
  function endListenSoon(ms) { clearTimeout(lEnd); lEnd = setTimeout(() => { if (!ytPlaying) endListen(); }, ms); }

  /* YouTube volume: its own slider, kept separate from the voice volume at the bottom right; remembered between visits */
  let ytVol = 100; try { const x = parseFloat(localStorage.getItem('cg-yt-vol')); if (x >= 0 && x <= 100) ytVol = Math.round(x); } catch (e) {}
  const volEl = pan.querySelector('#cgYTvol'), volN = pan.querySelector('#cgYTvolN');
  volEl.value = String(ytVol); volN.textContent = String(ytVol);
  function applyYtVol(unmute) {
    if (!yt || !ytReady) return;
    try { yt.setVolume(ytVol); if (ytVol === 0) yt.mute(); else if (unmute) yt.unMute(); } catch (e) {}
  }
  volEl.addEventListener('input', () => { ytVol = +volEl.value; volN.textContent = String(ytVol); try { localStorage.setItem('cg-yt-vol', String(ytVol)); } catch (e) {} applyYtVol(true); });

  /* YouTube */
  function parse(u) {
    u = (u || '').trim(); if (!u) return null;
    try {
      const x = new URL(/^https?:/.test(u) ? u : 'https://' + u);
      if (!/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)music\.youtube\.com$/.test(x.hostname)) return null;
      const list = x.searchParams.get('list'), v = x.hostname.endsWith('youtu.be') ? x.pathname.slice(1) : x.searchParams.get('v');
      if (list && !v) return { list };
      if (v && /^[\w-]{6,15}$/.test(v)) return list ? { v, list } : { v };
    } catch (e) {}
    return null;
  }
  function loadYT() {
    if (window.YT && window.YT.Player) { mkPlayer(); return; }
    if (document.getElementById('cgYTapi')) return;
    window.onYouTubeIframeAPIReady = mkPlayer;
    const s = document.createElement('script'); s.id = 'cgYTapi'; s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
  }
  function onYtError(code, len) { /* in a playlist, skip songs that can't be embedded; give up only when a whole run of them fails */
    if (curList && yt) { errCount++; const n = Math.max(3, Math.min(12, len || 5)); if (errCount >= n) ytErr = code; else { try { yt.nextVideo(); } catch (x) { ytErr = code; } } } else ytErr = code;
  }
  function mkPlayer() {
    if (ytLocal) return;
    ytLocal = new YT.Player('cgYTp', {
      width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0 },
      events: {
        onReady: () => { ytLocalReady = true; if (!popMode || localOnce) { yt = ytLocal; ytReady = true; applyYtVol(false); if (pendingLoad) { go(pendingLoad); pendingLoad = null; } } },
        onError: (e) => { let n = 5; try { n = (ytLocal.getPlaylist() || []).length; } catch (x) {} if (yt === ytLocal) onYtError(e.data, n); },
        onStateChange: (e) => { if (yt === ytLocal) ytState(e.data); },
      },
    });
    if (!popMode || localOnce) yt = ytLocal;
  }

  /* Separate little player window (catgirl/player.html). The song lives there, so reloading the page, opening another site in this tab or closing the tab
     does not stop it; this page controls it (next / stop / volume) and listens to it over a BroadcastChannel. */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let localOnce = false, rch = null, rReady = false, rState = -1, rLen = 0;
  try { if (typeof BroadcastChannel === 'function' && !window.__CG_BASE) rch = new BroadcastChannel('cg-music'); } catch (e) {}
  let popMode = !!rch; try { if (localStorage.getItem('cg-yt-popup') === '0') popMode = false; } catch (e) {}
  const noteEl = pan.querySelector('#cgYTnote'), popEl = pan.querySelector('#cgYTpop');
  const note = (t) => { noteEl.textContent = t || ''; };
  const rsend = (m, a) => { try { rch.postMessage({ t: 'cmd', m, a }); } catch (e) {} };
  const remote = {
    stopVideo() { rsend('stop'); }, pauseVideo() { rsend('pause'); }, playVideo() { rsend('play'); }, nextVideo() { rsend('next'); },
    loadPlaylist(o) { rsend('list', o); }, loadVideoById(v) { rsend('video', v); },
    setVolume(v) { rsend('vol', v); }, mute() { rsend('mute'); }, unMute() { rsend('unmute'); },
    getPlayerState() { return rState; }, getPlaylist() { return new Array(rLen); },
  };
  function adoptRemote() { yt = remote; ytReady = true; applyYtVol(false); if (pendingLoad) { const p = pendingLoad; pendingLoad = null; go(p); } }
  if (rch) {
    rch.onmessage = (e) => {
      const m = e.data || {};
      if (m.t === 'ready' || m.t === 'state') {
        rReady = true; rState = m.s; rLen = m.n || 0;
        if (!popMode || localOnce) return;
        if (yt !== remote) adoptRemote();
        ytState(m.s);
      } else if (m.t === 'err') { if (yt === remote) onYtError(m.c, m.n); }
      else if (m.t === 'closed') {
        rReady = false; rState = -1;
        if (yt === remote) { yt = ytLocalReady && !popMode ? ytLocal : null; ytReady = yt === ytLocal && !!yt; ytState(2); }
      }
    };
    /* page just (re)loaded: is a player window already playing? then pick up its state (headphone animation etc.) */
    setTimeout(() => { if (popMode) { try { rch.postMessage({ t: 'hello' }); } catch (e) {} } }, 700);
  }
  popEl.checked = popMode; if (!rch) { popEl.disabled = true; popEl.parentNode.style.opacity = '.5'; }
  popEl.addEventListener('change', () => {
    const on = popEl.checked && !!rch; note('');
    try { localStorage.setItem('cg-yt-popup', on ? '1' : '0'); } catch (e) {}
    if (on === popMode) return;
    /* switching where the music plays: stop it in the old place so it never plays in two places */
    try { if (yt) yt.stopVideo(); } catch (e) {}
    if (!on && rReady) rsend('close');
    popMode = on; ytPlaying = false;
    if (on) { yt = rReady ? remote : null; ytReady = !!yt; pan.querySelector('#cgYT').classList.remove('on'); }
    else { yt = ytLocalReady ? ytLocal : null; ytReady = !!yt; }
    ytState(2);
  });
  /* start the music in the player window (opening it if needed). Must be called straight from a click so the browser allows the window. */
  async function openRemote() {
    if (yt === remote && ytReady && rReady) return true;
    if (!rReady) {
      let w = null; try { w = window.open((window.__CG_BASE || '') + 'catgirl/player.html', 'cgMusicPlayer', 'popup,width=400,height=300'); } catch (e) {}
      if (!w) return false;
      for (let i = 0; i < 40 && !rReady; i++) await sleep(250);
      if (!rReady) return false;
    }
    adoptRemote(); pan.querySelector('#cgYT').classList.remove('on');
    return true;
  }
  /* returns true if the song was handed to a player (inline or window) */
  async function startP(p) {
    localOnce = false;
    if (popMode) {
      if (await openRemote()) { note(''); go(p); return; }
      note('瀏覽器擋住了小視窗，這次先在這裡播（要換頁也不斷，請允許本網站的彈出視窗）');
      localOnce = true; yt = ytLocalReady ? ytLocal : null; ytReady = !!yt; /* just this once; the choice stays on */
    }
    pan.classList.add('on'); pan.querySelector('#cgYT').classList.add('on');
    if (yt && ytReady) { try { yt.stopVideo(); } catch (e) {} ytPlaying = false; go(p); } else { pendingLoad = p; if (!ytLocal) loadYT(); }
  }
  function ytState(data) {
    const playing = data === 1;
    const was = ytPlaying; ytPlaying = playing; if (playing) { errCount = 0; applyYtVol(false); if (!was) histRecord(); }
    if (playing) { stopSong(); endSilent(); if (!dancing) startListen(); else clearTimeout(lEnd); } /* a song is playing: headphones (unless she was told to dance to it) */
    else if (data !== 3) { /* paused / ended / stopped / cued: go back to normal after a short grace period (a playlist moves on to the next song by itself) */
      if (!singing && (data === 2 || data === 0)) setDancing(false);
      endListenSoon(data === 0 ? 2500 : 300);
    }
  }
  if (/[?&]debug\b/.test(location.search)) window.__cgYTState = (n) => { yt = yt || { getPlayerState: () => (ytPlaying ? 1 : 2), pauseVideo() {}, playVideo() {}, stopVideo() {} }; ytReady = true; ytState(n); };
  function go(p) {
    curList = !!p.list; errCount = 0;
    if (p.list) yt.loadPlaylist({ list: p.list, listType: 'playlist', index: 0 });
    else yt.loadVideoById(p.v);
  }
  const inEl = pan.querySelector('#cgYTin');

  try { inEl.value = localStorage.getItem('cg-music-url') || ''; } catch (e) {}
  /* "放歌": play the YouTube / YouTube Music link the user pasted (or the last one saved). Resolves 'ok' | 'nolink' | 'blocked' so she never claims to play what isn't playing. */
  async function playYT(arg) {
    const m = String(arg || '').match(/(?:https?:\/\/)?(?:[\w-]+\.)?(?:youtube\.com|youtu\.be)\/\S+/i);
    let p = m ? parse(m[0]) : null, url = m ? m[0] : '';
    if (!p) { try { url = localStorage.getItem('cg-music-url') || ''; } catch (e) {} p = parse(url); }
    if (!p) return 'nolink';
    try { localStorage.setItem('cg-music-url', url); inEl.value = url; } catch (e) {}
    if (singing) stopSong();
    ytErr = 0;
    if (!popMode) pan.classList.add('on');
    ytPlaying = false; await startP(p);
    for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 200)); if (ytPlaying) return 'ok'; if (ytErr) return 'error'; }
    return 'blocked';
  }
  window.__cgYTNext = () => { if (yt && ytReady && ytPlaying) { try { yt.nextVideo(); return true; } catch (e) {} } return false; };
  window.__cgYTList = () => curList;
  window.__cgPlayYT = playYT; window.__cgHasYT = () => { try { return !!parse(localStorage.getItem('cg-music-url') || ''); } catch (e) { return false; } };
  pan.querySelector('#cgYTgo').addEventListener('click', () => {
    const p = parse(inEl.value);
    if (!p) { inEl.value = ''; inEl.placeholder = '連結不對喔，請貼 YouTube 的連結'; return; }
    try { localStorage.setItem('cg-music-url', inEl.value); } catch (e) {}
    startP(p);
  });

  /* history of played YouTube links (auto-saved when a song really starts playing; stored in localStorage 'cg-music-hist') */
  const histEl = pan.querySelector('#cgHist');
  let hist = []; try { const h = JSON.parse(localStorage.getItem('cg-music-hist') || '[]'); if (Array.isArray(h)) hist = h.filter((x) => x && x.url && parse(x.url)).slice(0, 30); } catch (e) {}
  const hkey = (p) => (p.list ? 'L' + p.list : 'V' + p.v);
  const histSave = () => { try { localStorage.setItem('cg-music-hist', JSON.stringify(hist)); } catch (e) {} };
  function histPaint() {
    histEl.innerHTML = '<option value="">📜 放過的歌（自動存，共 ' + hist.length + '）</option>';
    hist.forEach((x, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = (x.list ? '📃 ' : '🎵 ') + (x.title || x.url); histEl.appendChild(o); });
  }
  async function histTitle(x) {
    try {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(x.url));
      if (r.ok) { const j = await r.json(); if (j && j.title) { x.title = String(j.title).slice(0, 80); histSave(); histPaint(); } }
    } catch (e) {}
  }
  function histRecord() {
    let url = ''; try { url = localStorage.getItem('cg-music-url') || ''; } catch (e) {}
    const p = parse(url); if (!p) return;
    const k = hkey(p), at = hist.findIndex((x) => hkey(parse(x.url)) === k);
    let x = at >= 0 ? hist.splice(at, 1)[0] : { url: url.trim(), list: !!p.list, title: '' };
    x.url = url.trim(); x.t = Date.now(); hist.unshift(x); hist = hist.slice(0, 30);
    histSave(); histPaint(); if (!x.title) histTitle(x);
  }
  histPaint(); hist.filter((x) => !x.title).slice(0, 5).forEach(histTitle);
  const histPick = () => { const x = hist[+histEl.value]; return histEl.value !== '' && x ? x : null; };
  pan.querySelector('#cgHistGo').addEventListener('click', () => {
    const x = histPick(); if (!x) return;
    inEl.value = x.url; try { localStorage.setItem('cg-music-url', x.url); } catch (e) {}
    const p = parse(x.url); if (p) { if (singing) stopSong(); ytErr = 0; startP(p); }
  });
  pan.querySelector('#cgHistDel').addEventListener('click', () => { const x = histPick(); if (!x) return; hist.splice(+histEl.value, 1); histSave(); histPaint(); });

  /* her own songs */
  const sas = {}, infos = {};
  let sa = null, rotI = 0; try { rotI = +localStorage.getItem('cg-song-i') || 0; } catch (e) {}
  /* lyric subtitles: only songs whose json carries a real "lyrics" list show them */
  const lyr = document.createElement('div'); lyr.id = 'cgLyric'; lyr.setAttribute('aria-live', 'off'); lyr.hidden = true; document.body.appendChild(lyr);
  const stL = document.createElement('style');
  stL.textContent = '#cgLyric{position:fixed;z-index:22;pointer-events:none;text-align:center;max-width:min(300px,calc(100vw - 16px));box-sizing:border-box;padding:5px 13px;border-radius:15px;font:700 15px/1.35 system-ui,-apple-system,"PingFang TC","Microsoft JhengHei",sans-serif;color:#fff;background:rgba(28,18,40,.74);border:1px solid rgba(255,214,232,.45);text-shadow:0 1px 2px rgba(0,0,0,.7),0 0 6px rgba(0,0,0,.5);box-shadow:0 2px 10px rgba(0,0,0,.28);opacity:0;transition:opacity .25s}#cgLyric.on{opacity:1}@media (max-width:760px){#cgLyric{font-size:13px;padding:4px 10px;max-width:calc(100vw - 16px)}}';
  document.head.appendChild(stL);
  let lyT = 0, lyCur = -1;
  function lyricTick() {
    const L = song && song.lyrics;
    if (!singing || !sa || !L || !L.length || document.hidden || cgEl.classList.contains('closed')) { lyr.classList.remove('on'); lyCur = -1; return; }
    const t = sa.currentTime + 0.2; let i = -1;
    for (let k = 0; k < L.length; k++) if (t >= L[k].t) i = k;
    if (i >= 0) { const end = Math.min(L[i + 1] ? L[i + 1].t : (song.lyricEnd || L[i].t + 6), L[i].t + 7); if (t >= end) i = -1; }
    if (i !== lyCur) { lyCur = i; if (i >= 0) { lyr.textContent = L[i].s; lyr.hidden = false; } lyr.classList.toggle('on', i >= 0); }
    if (i >= 0) {
      const panel = document.getElementById('cgPanel'), pr = panel ? panel.getBoundingClientRect() : null;
      if (pr) {
        const w = lyr.offsetWidth, h = lyr.offsetHeight;
        lyr.style.left = Math.max(8, Math.min(innerWidth - w - 8, pr.left + pr.width / 2 - w / 2)) + 'px';
        lyr.style.top = Math.max(8, Math.min(innerHeight - h - 8, pr.bottom - 8 - h)) + 'px';
      }
    }
  }
  function lyricStart() { clearInterval(lyT); lyCur = -1; lyT = setInterval(lyricTick, 120); }
  function lyricStop() { clearInterval(lyT); lyr.classList.remove('on'); lyCur = -1; setTimeout(() => { if (!lyr.classList.contains('on')) lyr.hidden = true; }, 300); }
  function stopSong() {
    if (!singing) return;
    lyricStop();
    singing = false; try { sa.pause(); } catch (e) {}
    mood = 1;
    if (!ytPlaying) setDancing(false);
  }
  function say(t, e) { try { window.__cgSay && window.__cgSay(t, e || 'happy', true); } catch (x) {} }
  /* which song: an id / title text ("唱運動歌", "晚安歌") picks it; nothing named = take turns; "dance" never picks a calm song */
  function pickSong(arg) {
    if (arg && typeof arg === 'object' && arg.id) return arg;
    if (typeof arg === 'string' && arg) {
      const byId = SONGS.find((x) => x.id === arg); if (byId) return byId;
      const t = SONGS.find((x) => arg.indexOf(x.title) >= 0) || [SONGS[2], SONGS[1], SONGS[0]].find((x) => x.re.test(arg));
      if (t) return t;
    }
    const pool = (arg && arg.dance) ? SONGS.filter((x) => !x.calm) : SONGS;
    rotI = (rotI + 1) % SONGS.length;
    let t = SONGS[rotI]; if (!pool.includes(t)) t = pool[(rotI) % pool.length];
    try { localStorage.setItem('cg-song-i', String(SONGS.indexOf(t))); } catch (e) {}
    return t;
  }
  async function sing(arg) {
    if (arg && typeof arg === 'object' && arg.target) arg = ''; /* click event */
    const want = (typeof arg === 'string' && arg) || (arg && arg.id) ? pickSong(arg) : null;
    if (singing && (!want || want === curSong)) return true;
    if (singing) stopSong();
    const sg = want || pickSong(arg);
    let ok = false; try { ok = (await fetch(SB + sg.file, { method: 'HEAD', cache: 'no-store' })).ok; } catch (e) {}
    if (!ok) { say('我的歌還沒準備好喵，等老大把歌放進來我就唱給你聽～', 'shy'); return true; }
    try {
      if (!infos[sg.id]) infos[sg.id] = await (await fetch(SB + sg.info, { cache: 'no-store' })).json();
      const j = infos[sg.id]; song = j;
      if (j && j.bpm >= 60 && j.bpm <= 200) { bpm = j.bpm; paintBpm(); }
      segs = (j && Array.isArray(j.segments)) ? j.segments.slice().sort((x, y) => x.from - y.from) : null;
    } catch (e) { segs = null; }
    try {
      curSong = sg; mood = sg.calm ? 0.6 : 1;
      if (yt && ytPlaying) { yt.pauseVideo(); ytPlaying = false; }
      endListen(true);
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') await actx.resume();
      if (!ana) { ana = actx.createAnalyser(); ana.fftSize = 1024; ana.smoothingTimeConstant = 0.3; fbuf = new Float32Array(ana.frequencyBinCount); ana.connect(actx.destination); }
      if (!sas[sg.id]) {
        const el = new Audio(SB + sg.file); el.crossOrigin = 'anonymous';
        actx.createMediaElementSource(el).connect(ana);
        el.addEventListener('ended', () => { if (sa === el) stopSong(); });
        sas[sg.id] = el;
      }
      sa = sas[sg.id]; fastE = 0; slowE = 0;
      let v = 0.8; try { const x = parseFloat(localStorage.getItem('cg-vol')); if (x >= 0 && x <= 1) v = x; } catch (e) {}
      sa.volume = v; sa.currentTime = 0;
      say(sg.calm ? `好喔，輕輕唱《${sg.title}》給你聽～` : `好喔，聽我唱《${sg.title}》～`, sg.calm ? 'shy' : 'star');
      await sa.play(); singing = true; setDancing(true); lyricStart();
    } catch (e) { mood = 1; say('唱不出來喵，可能是瀏覽器擋住了聲音，再按一次看看。', 'shy'); }
    return true;
  }
  /* "跳舞": dance to whatever is playing; if nothing is, she plays her own song (dance sprites lead) */
  function danceNow() { if (ytPlaying || singing) { setDancing(true); say('好喔～看我跳！', 'happy'); return true; } return sing({ dance: true }); }
  function stopAll() { stopSong(); if (yt && ytReady) { try { yt.pauseVideo(); } catch (e) {} } ytPlaying = false; setDancing(false); endListen(); say('好～不跳了喵。', 'happy'); }
  /* a quiet, sound-free dance or 'singing' pose, played as an idle action (sprites only, no music) */
  function endSilent() { if (!silentKey) return; silentKey = null; clearTimeout(silentT); if (!singing && !ytPlaying) setDancing(false); }
  function silentDance(key) {
    if (!DS[key] || silentKey || dancing || listening || singing || ytPlaying || calm || document.hidden || cgEl.classList.contains('closed')) return false;
    silentKey = key; setDancing(true);
    silentT = setTimeout(endSilent, 13000);
    return true;
  }
  window.addEventListener('pointerdown', endSilent, { passive: true });
  window.addEventListener('cg-activity', endSilent);
  window.__cgSilentDance = silentDance; window.__cgSilentKeys = ['A', 'B', 'C', 'I', 'L', 'R'];
  /* tab in the background / window minimised: the music keeps playing (the headphone / dance animation just pauses itself while hidden).
     When she is shown again, re-sync with what is really playing, in case a state event was missed while the tab was throttled. */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { endSilent(); return; }
    try { if (yt && ytReady && !singing) { const x = yt.getPlayerState(); if (x === 1 && !ytPlaying) ytState(1); else if (x !== 1 && x !== 3 && ytPlaying) { ytPlaying = false; endListenSoon(300); } } } catch (e) {}
  });
  window.__cgDanceNow = danceNow; window.__cgMusicStop = stopAll;
  window.__cgSing = sing; window.__cgDance = setDancing;
  pan.querySelector('#cgSing').addEventListener('click', () => sing(pan.querySelector('#cgSongSel').value || undefined));
  pan.querySelector('#cgMStop').addEventListener('click', () => { stopSong(); if (yt && ytReady) { try { yt.pauseVideo(); } catch (e) {} } ytPlaying = false; setDancing(false); endListen(); });
})();
