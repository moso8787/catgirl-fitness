/* Catgirl chat: talk to her (text), she answers in a bubble, optional voice (speechSynthesis), mouth moves while she talks,
   and she sometimes speaks first. Uses the page's `sample` capability (no API key). */
(function () {
  const $ = (id) => document.getElementById(id);
  const bub = $('cgBubble'), form = $('cgForm'), inp = $('cgIn'), vbtn = $('cgVoice'), sendBtn = $('cgSend');
  if (!bub || !form) return;
  const EMO = ['happy', 'shy', 'angry', 'star', 'sleepy'];
  let sample = null, cg = null, hist = [], busy = false, voice = false;
  let ana = null, abuf = null, actx = null, lvl = 0;
  function hookAnalyser(a) {
    try {
      if (!actx || actx.state !== 'running') return; /* never route audio into a suspended context (it would be silent) */
      const src = actx.createMediaElementSource(a);
      const an = actx.createAnalyser(); an.fftSize = 512; abuf = new Uint8Array(an.fftSize);
      src.connect(an); an.connect(actx.destination); ana = an;
    } catch (e) { ana = null; }
  }
  const wakeAudio = () => {
    try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) {}
  };
  ['pointerdown', 'keydown', 'touchstart'].forEach((n) => window.addEventListener(n, wakeAudio, { passive: true }));
  let typing = false, speaking = false, asked = 0, lastAct = Date.now(), fadeT = null, typeT = null;
  const BRAIN = 'https://catgirl-brain.catgirl-brain.workers.dev';
  const tok = () => { try { return localStorage.getItem('cg-brain-token') || ''; } catch (e) { return ''; } };
  let audio = null;
  const poke = () => { try { window.dispatchEvent(new Event('cg-activity')); } catch (e) {} };
  try { voice = localStorage.getItem('cg-voice') === '1'; } catch (e) {}

  (async () => {
    try { sample = window.claude && window.claude.use ? await window.claude.use('sample') : null; } catch (e) { sample = null; }
  })();
  if (!('speechSynthesis' in window) && !tok()) vbtn.hidden = true;
  const paintVoice = () => { vbtn.textContent = voice ? '🔊' : '🔇'; vbtn.title = voice ? '關閉聲音' : '讓貓娘出聲'; vbtn.setAttribute('aria-pressed', String(voice)); };
  paintVoice();

  const poll = setInterval(() => {
    if (!window.__catgirl) return;
    clearInterval(poll); cg = window.__catgirl;
    const im = cg.model.internalModel;
    im.motionManager.on('afterMotionUpdate', () => {
      if (!(typing || speaking)) return;
      const t = performance.now();
      let v;
      if (speaking && ana && audio && !audio.paused) {
        /* real voice volume -> mouth opening */
        ana.getByteTimeDomainData(abuf);
        let sum = 0; for (let i = 0; i < abuf.length; i++) { const d = (abuf[i] - 128) / 128; sum += d * d; }
        const rms = Math.sqrt(sum / abuf.length);
        lvl = lvl * 0.45 + Math.min(1, rms * 6) * 0.55;
        v = lvl < 0.06 ? 0 : Math.min(1, 0.12 + lvl * 1.1);
      } else {
        v = 0.2 + 0.55 * Math.abs(Math.sin(t / 95)) * (0.65 + 0.35 * Math.sin(t / 250));
      }
      im.coreModel.setParameterValueById('ParamMouthOpenY', v);
    });
    setTimeout(() => { if (tok() || sample) ask('greet'); }, 6000);
  }, 400);

  function say(text, emo, silent) {
    clearTimeout(fadeT); clearInterval(typeT);
    bub.hidden = false; bub.textContent = '';
    if (cg && EMO.includes(emo)) cg.setExp(emo, 6000);
    let i = 0; typing = true;
    typeT = setInterval(() => {
      i++; bub.textContent = text.slice(0, i);
      if (i >= text.length) { clearInterval(typeT); typing = false; fadeT = setTimeout(() => { bub.hidden = true; }, 20000); }
    }, 75);
    if (audio) { try { audio.pause(); } catch (e) {} audio = null; speaking = false; }
    if (voice && !silent) speak(text, emo);
  }
  window.__cgSay = (t, e, sl) => say(t, e, sl);
  async function speak(text, emo) {
    try {
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      if (tok()) {
        const r = await fetch(BRAIN + '/tts', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tok() }, body: JSON.stringify({ text, emotion: emo || 'neutral' }) });
        if (!r.ok) throw new Error('tts ' + r.status);
        const url = URL.createObjectURL(await r.blob());
        const a = new Audio(url); audio = a; hookAnalyser(a);
        a.onplay = () => { speaking = true; };
        a.onended = a.onerror = () => { speaking = false; URL.revokeObjectURL(url); };
        await a.play();
        return;
      }
    } catch (e) { speaking = false; }
    if (!('speechSynthesis' in window) || tok()) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-TW'; u.pitch = 1.5; u.rate = 1.05;
      u.onstart = () => { speaking = true; };
      u.onend = u.onerror = () => { speaking = false; };
      speechSynthesis.speak(u);
    } catch (e) { speaking = false; }
  }
  bub.addEventListener('click', () => { bub.hidden = true; });

  function ctx() {
    let rows = [];
    try { rows = window.__cgRows ? window.__cgRows() : []; } catch (e) {}
    const since = new Date(Date.now() - 13 * 864e5).toISOString().slice(0, 10);
    const lines = rows.filter((r) => r.date >= since).slice(0, 12).map((r) => `${r.date} ${r.type} ${r.min || ''}分鐘 疼痛${r.pain || 0}/10${r.spot ? ' ' + r.spot : ''}${r.note ? ' 備註:' + r.note : ''}`).join('\n') || '（最近兩週沒有運動紀錄）';
    const n = new Date();
    const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`, did = rows.some((r) => r.date === today);
    return `今天${did ? '已經有' : '還沒有'}運動紀錄。現在是 ${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()} ${n.getHours()}:${String(n.getMinutes()).padStart(2, '0')}。主人最近的運動紀錄：\n${lines}`;
  }

  async function ask(mode, userText) {
    if (busy) return;
    if (!tok() && !sample) { if (mode === 'user') say('還沒設定大腦喵，按左下角「⚙ AI 設定」貼上貓娘大腦密碼。', 'shy'); return; }
    busy = true; sendBtn.disabled = true;
    const recent = hist.slice(-10).map((m) => (m.r === 'u' ? '主人：' : '你：') + m.t).join('\n');
    const task = mode === 'user'
      ? `主人剛剛對你說：「${userText}」\n請回答他。`
      : mode === 'greet'
        ? '主人剛打開網頁。請主動開口打個招呼，並根據運動紀錄問他一個簡短的問題或關心他（例如今天練了沒、身體還痠不痠）。'
        : '你想主動跟主人聊聊。請根據運動紀錄或剛才的對話，問他一個簡短的問題（不要重複問過的事）。';
    const prompt = `你是一隻住在主人運動紀錄網頁右下角的貓娘（Live2D 角色），個性活潑黏人、有點愛撒嬌，會關心主人的運動和身體。用台灣繁體中文口語回答，偶爾帶一點貓咪語氣（例如「喵」），但不要每句都加。每次回覆最多 2 句、50 字以內，不要用 Markdown、不要用表情符號。主人說身體疼痛嚴重、跛腳、腫脹或麻時，要提醒他去看醫生。不知道的事就老實說，不要亂編。\n\n${ctx()}\n\n最近的對話：\n${recent || '（還沒開始聊）'}\n\n${task}\n只回傳 JSON：{"reply":"你要說的話","emotion":"happy|shy|angry|star|sleepy|none 其中一個，配合語氣"}`;
    try {
      let v;
      if (tok()) {
        const msgs = hist.slice(-10).map((m) => ({ role: m.r === 'u' ? 'user' : 'assistant', content: m.t }));
        if (mode !== 'user') msgs.push({ role: 'user', content: '（系統提示，不是主人說的話）' + task });
        const r = await fetch(BRAIN + '/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tok() }, body: JSON.stringify({ source: 'fitness-web', context: ctx() + '\n你住在主人運動紀錄網頁的右下角，回覆最多兩句。', messages: msgs }) });
        if (r.status === 401) throw { code: 'bad_token' };
        if (!r.ok) throw { code: 'bad' };
        v = await r.json();
      } else v = await sample.json(prompt, { modelTier: 'default', cache: false });
      const t = String(v && v.reply || '').trim();
      if (!t) throw { code: 'bad' };
      hist.push({ r: 'a', t });
      say(t.slice(0, 120), v.emotion);
      if (window.__cgAct && v.action) window.__cgAct(v.action);
    } catch (err) {
      say(err && err.code === 'bad_token' ? '大腦密碼不對喵，到左下角「⚙ AI 設定」再貼一次。' : err && err.code === 'rate_limited' ? '我有點累了喵，等一下再聊。' : err && err.code === 'not_granted' ? '還沒設定金鑰喵，按左下角「⚙ AI 設定」貼上金鑰。' : '剛剛沒聽清楚喵，再說一次好嗎？', 'shy');
    }
    busy = false; sendBtn.disabled = false;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = inp.value.trim(); if (!t) return;
    inp.value = ''; lastAct = Date.now(); poke();
    hist.push({ r: 'u', t });
    bub.hidden = false; bub.textContent = '…'; clearTimeout(fadeT);
    ask('user', t);
  });
  vbtn.addEventListener('click', () => {
    voice = !voice; paintVoice();
    try { localStorage.setItem('cg-voice', voice ? '1' : '0'); } catch (e) {}
    if (!voice) { try { speechSynthesis.cancel(); } catch (e) {} if (audio) { try { audio.pause(); } catch (e) {} } speaking = false; }
    else say('這樣你就聽得到我說話了喵。', 'happy');
  });
  ['pointerdown', 'keydown'].forEach((n) => window.addEventListener(n, () => { lastAct = Date.now(); }, { passive: true }));

  /* she occasionally speaks first: every ~5 min, if the viewer is active, up to 6 times per visit */
  setInterval(() => {
    if (!cg || (!sample && !tok()) || busy || document.hidden || asked >= 6 || window.__cgAsleep) return;
    if (document.getElementById('cg').classList.contains('closed')) return;
    if (Date.now() - lastAct > 10 * 60000) return;
    asked++; ask('ask');
  }, 5 * 60000);
})();
