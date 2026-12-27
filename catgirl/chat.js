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
  /* bond (好感度, shared by every page through the brain): shown as a small heart + level on the toggle button */
  function bondUi(b) {
    if (!b || !b.level) return;
    const t = document.getElementById('cgToggle'); if (t) { t.textContent = '🐱 貓娘 ♥' + b.level; t.dataset.bond = b.name + (b.next ? '（' + b.points + '/' + b.next + '）' : ''); t.setAttribute('aria-label', '貓娘，好感度 ' + b.level + ' 級 ' + b.name); }
  }
  window.__cgBond = bondUi;
  window.__cgBondPost = (kind) => { const k = tok(); if (!k) return; fetch(BRAIN + '/bond', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': k }, body: JSON.stringify({ kind }) }).then((r) => r.ok && r.json()).then(bondUi).catch(() => {}); };
  const tok = () => { try { return localStorage.getItem('cg-brain-token') || ''; } catch (e) { return ''; } };
  let audio = null;
  /* voice volume slider (0-100, remembered) */
  let vol = 0.8; try { const v = parseFloat(localStorage.getItem('cg-vol')); if (v >= 0 && v <= 1) vol = v; } catch (e) {}
  const volRow = document.createElement('label');
  volRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin:4px 2px 0;font-size:12px;opacity:.85';
  volRow.innerHTML = '<span>音量</span><input id="cgVol" type="range" min="0" max="100" step="5" style="flex:1;min-width:0" aria-label="貓娘聲音大小">';
  form.parentNode.insertBefore(volRow, form.nextSibling);
  const volIn = volRow.querySelector('input'); volIn.value = String(Math.round(vol * 100));
  volIn.addEventListener('input', () => {
    vol = volIn.value / 100; try { localStorage.setItem('cg-vol', String(vol)); } catch (e) {}
    if (audio) { try { audio.volume = vol; } catch (e) {} }
  });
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
    im.on('beforeModelUpdate', () => {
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
    const go = () => { if (window.__cgScareBusy) { setTimeout(go, 1000); return; } if (briefDue()) briefing(); else if (tok() || sample) ask('greet'); };
    setTimeout(go, 6000);
    if (tok()) fetch(BRAIN + '/bond', { headers: { 'X-Brain-Token': tok() } }).then((r) => r.ok && r.json()).then(bondUi).catch(() => {});
    setInterval(() => { if (briefDue() && !away() && !window.__cgScareBusy) briefing(); }, 30000);
  }, 400);

  /* morning briefing: ~6:00 Taiwan time (page open), or the first time the page is opened that morning (before noon) */
  const twNow = () => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' }).formatToParts(new Date()); const o = {}; p.forEach((x) => { o[x.type] = x.value; }); return { day: `${o.year}-${o.month}-${o.day}`, hour: +o.hour % 24 }; };
  function briefDue() {
    if (!tok() || busy) return false;
    const n = twNow(); if (n.hour < 6 || n.hour >= 12) return false;
    try { return localStorage.getItem('cg-brief-day') !== n.day; } catch (e) { return false; }
  }
  async function briefing() {
    const n = twNow(); try { localStorage.setItem('cg-brief-day', n.day); } catch (e) {}
    try {
      poke(); /* wake her if she is asleep */
      const r = await fetch(BRAIN + '/briefing', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tok() }, body: JSON.stringify({ source: 'catgirl-fitness', context: ctx() }) });
      if (!r.ok) throw new Error('briefing ' + r.status);
      const j = await r.json(); if (j.reply) say(j.reply, EMO.includes(j.emotion) ? j.emotion : 'happy');
    } catch (e) { try { localStorage.removeItem('cg-brief-day'); } catch (_) {} }
  }
  window.__cgBriefing = briefing;

  /* 'away' = tab in background OR this window not focused (clicking into the embedded YouTube iframe keeps document.hasFocus() true) */
  const away = () => document.hidden || !document.hasFocus();
  let sayId = 0, ttsEngine = ''; /* 'azure' for idle chatter, so the small daily Leda quota is kept for real conversation */
  function typeOut(text, per, prefix) {
    clearInterval(typeT); prefix = prefix || ''; bub.textContent = prefix;
    let i = 0; typing = true;
    typeT = setInterval(() => {
      i++; bub.textContent = prefix + text.slice(0, i);
      if (i >= text.length) { clearInterval(typeT); typing = false; fadeT = setTimeout(() => { bub.hidden = true; }, 20000); }
    }, per);
  }
  let srcEl = null, srcT = 0;
  function setSrc(src) { /* 新聞來源小連結：只顯示標題日期，點了在新分頁開（只收 https） */
    clearTimeout(srcT);
    if (!srcEl) { srcEl = document.createElement('a'); srcEl.id = 'cgSrc'; srcEl.target = '_blank'; srcEl.rel = 'noopener noreferrer'; srcEl.style.cssText = 'display:block;margin-top:4px;font-size:11px;opacity:.75;color:inherit;text-decoration:underline;word-break:break-all'; bub.parentNode.insertBefore(srcEl, bub.nextSibling); }
    if (src && /^https:\/\//.test(src.link || '')) { srcEl.href = src.link; srcEl.textContent = '🔗 來源：' + (src.src || '新聞') + ' ' + (src.date || ''); srcEl.hidden = false; srcT = setTimeout(() => { srcEl.hidden = true; }, 60000); } else srcEl.hidden = true;
  }
  /* 日語短詞後面補（中文翻譯）：只用在對話框顯示，語音照原文唸，不唸括號 */
  const JA = { 'おはよう': '早安', 'こんにちは': '你好', 'こんばんは': '晚安', 'ただいま': '我回來了', 'おかえり': '歡迎回來', 'やった': '太好了', 'すごい': '好厲害', 'えへへ': '嘿嘿', 'だめ': '不行', 'もう': '真是的', 'ごめんね': '對不起', 'ごめん': '對不起', 'がんばって': '加油', 'がんばれ': '加油', 'おやすみ': '晚安', 'なに': '什麼', 'にゃ': '喵', 'ありがとう': '謝謝', 'よろしく': '請多指教', 'かわいい': '可愛', 'おつかれさま': '辛苦了', 'おつかれ': '辛苦了', 'いただきます': '開動了', 'ごちそうさま': '吃飽了', 'だいすき': '最喜歡', 'うれしい': '好開心', 'たのしい': '好好玩', 'ねむい': '好睏', 'よかった': '太好了', 'まって': '等一下', 'ばいばい': '掰掰', 'またね': '待會見', 'ふぁいと': '加油', 'いってらっしゃい': '路上小心', 'いってきます': '我出門了', 'おめでとう': '恭喜', 'すき': '喜歡' };
  const JA_RE = new RegExp('(' + Object.keys(JA).sort((x, y) => y.length - x.length).join('|') + ')([ー〜～!！?？…っッ♪♡]*)(?![（(ぁ-んァ-ヶー])', 'g');
  function withTr(t) { return String(t).replace(JA_RE, (m, w, p, off, str) => { const after = str.slice(off + m.length); return /^[ー〜～!！?？…っッ♪♡」』”"\s]*[（(]/.test(after) ? m : w + p + '（' + JA[w] + '）'; }); }
  const stripTr = (t) => String(t).replace(/(?<=[ぁ-んァ-ヶー][!！?？〜～…。、」』”"]*)（[^）]*）/g, ''); /* 語音不唸日文後面的中文翻譯 */
  const TEXT_FIRST = false;
  function say(text, emo, silent, src) {
    const shown = text; text = stripTr(text); /* text = 要唸的；shown = 對話框顯示的 */
    clearTimeout(fadeT); clearInterval(typeT); setSrc(src);
    if (window.__cgEmoteHold) window.__cgEmoteHold('think', false);
    if (window.__cgEmoteText && !window.__cgAsleep) window.__cgEmoteText(text, emo); /* 靜音時也照跳，沒聲音更需要靠符號看情緒；睡著不跳 */
    const my = ++sayId;
    bub.hidden = false; bub.textContent = '';
    if (audio) { try { audio.pause(); } catch (e) {} audio = null; speaking = false; }
    const begin = (per) => { if (cg && EMO.includes(emo)) cg.setExp(emo, 6000); typeOut(withTr(shown), per); };
    if (voice && !silent && tok() && !away()) {
      /* fetch the voice first, then show the text, expression and play together so subtitle, voice and motion stay in sync */
      typing = false; bub.textContent = '…';
      if (TEXT_FIRST) { begin(35); return speakChain(withTr(shown), emo, my, () => {}, true); } /* 文字先出，語音好了再跟上；要還原把 TEXT_FIRST 改 false */
      return speakChain(withTr(shown), emo, my, begin);
    }
    begin(75);
    if (voice && !silent && !away()) speak(text, emo);
    return Promise.resolve(true);
  }
  window.__cgSay = (t, e, sl, sr) => say(t, e, sl, sr);
  /* split a reply into sentences and fetch every voice clip at once; the first clip plays as soon as it is ready
     (short first sentence = faster first sound) and the next ones follow back to back */
  function splitText(t) {
    const PU = '。！？!?～…', MK = (x) => x.replace(/[。！？!?～…]*[」』”"]?（[^）]*）/g, (m) => [...m].map((c) => { const i = PU.indexOf(c); return i < 0 ? c : String.fromCharCode(0xE000 + i); }).join('')), UM = (x) => x.replace(/[\uE000-\uE006]/g, (c) => PU[c.charCodeAt(0) - 0xE000]);
    let p = (MK(t).match(/[^。！？!?～…\n]+[。！？!?～…]*/g) || [MK(t)]).map((x) => UM(x.trim())).filter(Boolean);
    const out = [];
    for (const x of p) { if (out.length && out[out.length - 1].replace(/[。！？!?～…]/g, '').length < 6) out[out.length - 1] += x; else out.push(x); }
    while (out.length > 1) { const l = out.pop(); out[out.length - 1] += l; }
    return out.length ? out : [t];
  }
  async function ttsUrl(text, emo) {
    text = stripTr(text);
    try {
      const r = await fetch(BRAIN + '/tts', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tok() }, body: JSON.stringify({ text, emotion: emo || 'neutral', engine: ttsEngine || undefined }) });
      if (!r.ok) throw new Error('tts ' + r.status);
      return URL.createObjectURL(await r.blob());
    } catch (e) { return null; }
  }
  async function speakChain(text, emo, my, begin, quiet) {
    try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {}
    const parts = splitText(text), urls = parts.map((p) => ttsUrl(p, emo));
    const free = () => urls.forEach((u) => u.then((x) => { if (x) URL.revokeObjectURL(x); }));
    const first = await urls[0];
    if (my !== sayId) { free(); return false; }
    if (!first) { if (!quiet) begin(75); free(); return true; } /* voice failed: just show the text */
    const playOne = (url, part, prefix, startCb) => new Promise((res) => {
      if (away()) { URL.revokeObjectURL(url); res(); return; }
      const a = new Audio(url); a.volume = vol; audio = a; hookAnalyser(a);
      a.onended = a.onerror = () => { URL.revokeObjectURL(url); res(); };
      a.play().then(() => { if (away()) { try { a.pause(); } catch (e) {} speaking = false; URL.revokeObjectURL(url); res(); return; } speaking = true; startCb(isFinite(a.duration) && a.duration > 0 ? a.duration * 1000 : 0); }).catch(() => res());
    });
    const per = (ms, len) => (ms ? Math.max(40, Math.min(170, (ms * 0.92) / Math.max(1, len))) : 75);
    let shown = '';
    const run = async () => {
      for (let i = 0; i < parts.length; i++) {
        const url = i === 0 ? first : await urls[i];
        if (my !== sayId) { free(); return; }
        if (!url) { shown += parts[i]; if (!quiet) { bub.textContent = shown; typing = false; } continue; }
        const prefix = shown;
        await playOne(url, parts[i], prefix, (ms) => {
          if (my !== sayId) return;
          if (i === 0) begin(per(ms, parts[0].length)); else if (!quiet) typeOut(parts[i], per(ms, parts[i].length), prefix);
        });
        shown += parts[i];
      }
      if (my === sayId) { speaking = false; if (!quiet) { typing = false; bub.textContent = text; } }
    };
    return new Promise((resolve) => {
      let done = false;
      const prevBegin = begin;
      begin = (p) => { prevBegin(p); if (!done) { done = true; resolve(true); } };
      run().then(() => { if (!done) { done = true; if (my === sayId) prevBegin(75); resolve(true); } }).catch(() => { speaking = false; if (!done) { done = true; resolve(true); } });
    });
  }
  async function speak(text, emo) {
    if (away()) return 0;
    try {
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      if (tok()) {
        const r = await fetch(BRAIN + '/tts', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tok() }, body: JSON.stringify({ text, emotion: emo || 'neutral', engine: ttsEngine || undefined }) });
        if (!r.ok) throw new Error('tts ' + r.status);
        const blob = await r.blob(); if (away()) return 0;
        const url = URL.createObjectURL(blob);
        const a = new Audio(url); a.volume = vol; audio = a; hookAnalyser(a);
        a.onplay = () => { speaking = true; };
        a.onended = a.onerror = () => { speaking = false; URL.revokeObjectURL(url); };
        await a.play();
        return isFinite(a.duration) && a.duration > 0 ? a.duration * 1000 : 0;
      }
    } catch (e) { speaking = false; return 0; }
    return 0; /* 沒有大腦密碼時不再用瀏覽器內建聲音（男聲、很難聽）；設好密碼才有她的聲音 */
    if (!('speechSynthesis' in window) || tok()) return 0;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-TW'; u.pitch = 1.5; u.rate = 1.05; u.volume = vol;
      u.onstart = () => { speaking = true; };
      u.onend = u.onerror = () => { speaking = false; };
      speechSynthesis.speak(u);
    } catch (e) { speaking = false; }
  }
  bub.addEventListener('click', () => { bub.hidden = true; });
  /* tab in the background or window minimised: nothing from this page makes a sound; unfinished speech is dropped, not replayed */
  Object.defineProperty(window, '__cgSpeaking', { get: () => speaking, configurable: true });
  const stopVoice = () => {
    sayId++;
    try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {}
    if (audio) { try { audio.pause(); } catch (e) {} audio = null; }
    speaking = false;
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopVoice(); });
  window.addEventListener('blur', () => setTimeout(() => { if (away()) stopVoice(); }, 250));

  function ctx() {
    if (window.__CG_HOST && window.__CG_HOST.noWorkout) return `你現在住在老大家 Home Assistant 智慧家居頁面的右下角。現在是 ${new Date().toLocaleString('zh-TW')}。這個頁面沒有運動紀錄，不要提運動紀錄，也不要催老大運動。`;
    let rows = [];
    try { rows = window.__cgRows ? window.__cgRows() : []; } catch (e) {}
    const since = new Date(Date.now() - 13 * 864e5).toISOString().slice(0, 10);
    const lines = rows.filter((r) => r.date >= since).slice(0, 12).map((r) => `${r.date} ${r.type} ${r.min || ''}分鐘${r.sore != null ? ` 肌肉痠痛${r.sore}/10${r.soreSpot ? ' ' + r.soreSpot : ''}` : ''} 疼痛${r.pain || 0}/10${r.spot ? ' ' + r.spot : ''}${r.note ? ' 備註:' + r.note : ''}`).join('\n') || '（最近兩週沒有運動紀錄）';
    const body = (window.__cgBody ? window.__cgBody() : []).filter((b) => b.date >= since).slice(0, 8).map((b) => `${b.date} ${b.text || ''}${b.sore != null ? ` 肌肉痠痛${b.sore}/10${b.soreSpot ? ' ' + b.soreSpot : ''}` : ''}${b.pain != null ? ` 疼痛${b.pain}/10${b.spot ? ' ' + b.spot : ''}` : ''}${b.done ? '（已經好了）' : ''}`).join('\n');
    const n = new Date();
    const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`, did = rows.some((r) => r.date === today);
    return `今天${did ? '已經有' : '還沒有'}運動紀錄。今天你已經主動找老大聊過／催過 ${nagKey()} 次（一天上限 2 次，達上限就不要再主動催）。現在是 ${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()} ${n.getHours()}:${String(n.getMinutes()).padStart(2, '0')}。老大最近的運動紀錄：\n${lines}${body ? `\n老大記下的日常身體狀況（不是運動）：\n${body}` : ''}`;
  }

  /* she may start a conversation on her own at most twice a day (greeting / nudging); the count is also told to the brain */
  const nagKey = () => { try { const d = twNow().day, v = JSON.parse(localStorage.getItem('cg-nag') || '{}'); return v.day === d ? v.n : 0; } catch (e) { return 0; } };
  const nagBump = () => { try { localStorage.setItem('cg-nag', JSON.stringify({ day: twNow().day, n: nagKey() + 1 })); } catch (e) {} };
  /* the moment a message is sent she reacts (thinking bubble, head tilt, a short 'mm~' if voice is on) so the wait never feels like a freeze */
  const ACKS = [(window.__CG_BASE||'')+'catgirl/ack/f1.mp3?v=1', (window.__CG_BASE||'')+'catgirl/ack/f1.mp3?v=1', (window.__CG_BASE||'')+'catgirl/ack/f2.mp3?v=1', (window.__CG_BASE||'')+'catgirl/ack/f3.mp3?v=1'];
  function instantAck() {
    try {
      clearTimeout(fadeT); clearInterval(typeT); typing = false; bub.hidden = false; bub.textContent = '…';
      if (cg) { try { cg.model.motion('Tilt', undefined, 1); } catch (e) {} }
      if (voice && tok() && !window.__cgAsleep && !away()) {
        if (audio) { try { audio.pause(); } catch (e) {} }
        const a = new Audio(ACKS[Math.floor(Math.random() * ACKS.length)]); a.volume = vol; audio = a; hookAnalyser(a);
        a.onended = a.onerror = () => { if (audio === a) speaking = false; };
        a.play().then(() => { speaking = true; }).catch(() => {});
      }
    } catch (e) {}
  }

  /* ---- she can add a workout record: parse -> ask what's missing (never guess) -> show a summary card -> save only after the user confirms -> undo ---- */
  let pend = null, undoT = 0;
  const logCard = () => $('cgLog');
  const LOGRE = /記|紀錄|做了|練了|跑了|走了|公斤|kg|分鐘|分|組|下|核心|伸展|棒式|平板|瑜伽|皮拉提斯|慢跑|健走|深蹲|臥推|伏地挺身/i;
  const YES = /^[\s，。！!~]*(對|對的|好|好的|可以|確認|存|存吧|記吧|ok|okay|是|嗯|沒錯|正確|沒問題)[\s，。！!~啦喔喵了]*$/i;
  const NO = /^[\s，。！!~]*(不|不要|不用|取消|算了|別|錯|不對|不是)/;
  function logSummary(d) {
    const A = window.__cgLogApi, tn = A.types[d.type] || d.type;
    const md = d.date.slice(5).replace('-', '/') + ' ' + A.dow(d.date).replace('星期', '週');
    if (d.items && d.items.length) return `${md}・${tn}\n` + d.items.map((i) => `${i.n} ${i.kg ? i.kg + ' 公斤' : '徒手'} × ${i.reps} 下`).join('\n') + `\n共 ${d.rounds} 組` + (d.minutes ? `，${d.minutes} 分鐘` : '');
    return `${md}・${d.name || tn}${d.name && A.types[d.type] ? '（' + tn + '）' : ''}\n${d.minutes} 分鐘` + (d.distance ? `，${d.distance} 公里` : '');
  }
  function logMissing(d) {
    const A = window.__cgLogApi, m = [];
    if (!d || !A.types[d.type]) return ['type'];
    const its = Array.isArray(d.items) ? d.items : [];
    if (its.length) {
      if (!its.every((i) => i && i.n && +i.reps > 0 && Number.isFinite(+i.kg) && +i.kg >= 0)) m.push('items');
      if (!(+d.rounds >= 1)) m.push('rounds');
    } else if (!(+d.minutes > 0)) m.push('minutes');
    return m;
  }
  function sayA(t, e) { hist.push({ r: 'a', t }); return say(t, e || 'happy'); }
  function hideCard() { const c = logCard(); if (c) { c.hidden = true; c.textContent = ''; } clearTimeout(undoT); }
  function showConfirm() {
    const c = logCard(); if (!c || !pend) return;
    c.hidden = false; c.textContent = '';
    const t = document.createElement('div'); t.style.whiteSpace = 'pre-line'; t.textContent = logSummary(pend.draft); c.appendChild(t);
    const sm = document.createElement('small'); sm.textContent = '疼痛先記 0、痠痛先不記，存好可以到歷史紀錄修改'; c.appendChild(sm);
    const b = document.createElement('div'); b.className = 'lb';
    const ok = document.createElement('button'); ok.className = 'pri'; ok.textContent = '存'; ok.onclick = () => saveLog();
    const no = document.createElement('button'); no.textContent = '取消'; no.onclick = () => { pend = null; hideCard(); sayA('好，我先不記喔。', 'neutral'); };
    b.append(ok, no); c.appendChild(b);
  }
  async function saveLog() {
    if (!pend || pend.saving) return; pend.saving = true;
    const d = pend.draft, A = window.__cgLogApi;
    try {
      const id = await A.add({ date: d.date, type: d.type, min: d.minutes, rounds: d.rounds, items: d.items, name: d.name, note: d.note, distance: d.distance, hr: d.hr, steps: d.steps });
      pend = null; hideCard(); try { window.__cgBondPost('workout'); } catch (e) {}
      const c = logCard(); c.hidden = false; c.textContent = '';
      const t = document.createElement('div'); t.style.whiteSpace = 'pre-line'; t.textContent = '✓ 已記錄\n' + logSummary(d); c.appendChild(t);
      const b = document.createElement('div'); b.className = 'lb';
      const un = document.createElement('button'); un.textContent = '復原';
      un.onclick = async () => { un.disabled = true; try { const gone = await A.undo(id); hideCard(); sayA(gone ? '好，剛剛那筆我撤掉了喵。' : '撤銷好像沒成功，老大到歷史紀錄看看。', gone ? 'neutral' : 'shy'); } catch (e) { un.disabled = false; sayA('撤銷失敗了，老大到歷史紀錄手動刪一下喔。', 'shy'); } };
      b.appendChild(un); c.appendChild(b);
      undoT = setTimeout(hideCard, 90000);
      sayA('記好了喵～ ' + (d.items && d.items.length ? '' : (d.name || window.__cgLogApi.types[d.type]) + ' ' + d.minutes + ' 分鐘，') + '老大辛苦了！', 'star');
    } catch (e) {
      if (pend) pend.saving = false;
      sayA('沒有存成功喔：' + (e && e.message ? e.message : '不知道哪裡出錯') + '。這筆還沒記，老大可以再按一次「存」。', 'shy');
    }
  }
  async function logParse(prev, text) {
    const A = window.__cgLogApi;
    const r = await fetch(BRAIN + '/logparse', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tok() }, body: JSON.stringify({ text, prev, today: A.today(), dow: A.dow(A.today()), types: A.types, str: A.str, names: A.names() }) });
    if (!r.ok) throw new Error('parse ' + r.status);
    return (await r.json()).draft || {};
  }
  /* returns true when the message was handled as a record request (so it is not sent to normal chat) */
  async function logFlow(t) {
    const A = window.__cgLogApi;
    const EXPLICIT = /(幫我|請你|替我|給我|麻煩)?(記錄|紀錄|記一下|記起來|記下來|登記|記到|記進|存起來|存到)/;
    if (!A || !tok()) { /* 這裡存不了：不可以讓一般聊天回「記好了」 */
      if (!pend && EXPLICIT.test(t) && !/(查|看|問|有沒有|是不是|昨天的|之前的)/.test(t)) { sayA(!tok() ? '還沒設定大腦密碼，我現在沒辦法幫你記喔，記不到也不會騙你。先設定密碼，或直接用表單記一下喵。' : '這個地方我沒辦法幫老大寫運動紀錄，要到運動網頁跟我說，或用表單記喔，我先不騙你說記好了。', 'shy'); return true; }
      return false;
    }
    let prev = '';
    if (pend) {
      if (pend.stage === 'confirm' && YES.test(t)) { saveLog(); return true; }
      if (NO.test(t)) { pend = null; hideCard(); sayA('好，我先不記喔。', 'neutral'); return true; }
      prev = pend.text;
    } else if (!LOGRE.test(t)) return false;
    busy = true; sendBtn.disabled = true;
    try {
      const d = await logParse(prev, t);
      if (d.intent !== 'log') {
        const wantsLog = !pend && EXPLICIT.test(t) && !/(查|看|問|有沒有|是不是|昨天的|之前的|改|刪|刪除|修改)/.test(t);
        if (wantsLog) { /* 明明是要記錄，只是資料不夠：問缺的那項，不要丟給一般聊天（她會亂說記好了） */
          pend = { stage: 'ask', text: t, asks: 1 }; hideCard();
          sayA(String(d.question || '').trim() || '好喔，老大要記什麼呢？跟我說做了什麼、幾分鐘（肌力的話是重量、次數、組數）喵。', 'neutral');
          return true;
        }
        if (pend) { pend = null; hideCard(); }
        return false;
      }
      d.items = (Array.isArray(d.items) ? d.items : []).filter((i) => i && i.n);
      if (!/^\d{4}-\d\d-\d\d$/.test(d.date || '')) d.date = A.today();
      const miss = logMissing(d), asks = pend ? pend.asks : 0;
      const text = prev ? prev + '；' + t : t;
      if (miss.length || (d.missing && d.missing.length)) {
        if (asks >= 3) { pend = null; hideCard(); sayA('這筆我問不清楚，先不記了。老大可以直接用上面的表單記喔。', 'shy'); return true; }
        pend = { stage: 'ask', text, asks: asks + 1 }; hideCard();
        sayA(String(d.question || '').trim() || '還缺一些資料，老大再說一次完整的好嗎？', 'neutral');
        return true;
      }
      pend = { stage: 'confirm', text, draft: d, asks }; showConfirm();
      sayA('我整理好了，老大看一下對不對？對的話說「好」或按「存」喔。', 'happy');
      return true;
    } catch (e) {
      pend = null; hideCard();
      sayA('我現在整理不了這筆紀錄，先不記，老大用表單記一下喔。', 'shy');
      return true;
    } finally { busy = false; sendBtn.disabled = false; }
  }
  const SONG_SAY = /(播|放|唱|來)[^，、]{0,10}(歌|音樂)|歌[^，、]{0,4}(放|播|唱|給你|陪你)/, SONG_NO = /要不要|想不想|要我|嗎|不(要|用|會|想)|沒|\?|？|可以/;
  async function playYTSay(ut) {
    if (!window.__cgPlayYT) { say('這裡不能放 YouTube 的歌喵，只有運動紀錄網頁可以。', 'shy'); return false; }
    const r = await window.__cgPlayYT(ut);
    if (r === 'ok') return true;
    say(r === 'error' ? '這首歌不讓別的網站嵌入播放喵（YouTube 的限制），老大換一首連結貼給我好嗎？' : r === 'nolink' ? '我不能自己搜歌喵，老大先把 YouTube Music 的歌曲或播放清單連結貼給我（直接貼在這裡，或按左下角 🎵 貼上），之後我就能幫你放了。' : '放不出來喵…可能是瀏覽器擋住自動播放（請按左下角 🎵 面板裡影片的播放鍵一次），也可能是私人／不存在的歌單，或 YouTube 不讓外部網頁播。', 'shy');
    return false;
  }
  const songHint = () => (window.__cgSing ? '\n「唱歌」是唱你自己的歌（早安、運動、晚安）；「放歌／播歌」是播老大貼的 YouTube Music 連結，你不能自己搜歌。' + (window.__cgHasYT && window.__cgHasYT() ? '老大已存了連結，他要你放歌時你可以答應。' : '目前老大還沒貼連結，他要你放歌時，請他把 YouTube Music 的連結貼給你，不要說你在播。') : '');
  async function ask(mode, userText) {
    if (busy) return;
    if (mode === 'user' && window.__cgSing) {
      const ut = userText || '';
      const stopRe = /(不要|別|不用|先)(再)?(跳|唱)(舞|歌)?了?|停止(跳舞|唱歌|播放)|停下來|^[\s，。！!~]*停[\s。！!~啦喔喵了]*$|stop/i;
      if (stopRe.test(ut) && (window.__cgMusic || window.__cgMusicOn)) { window.__cgMusicStop && window.__cgMusicStop(); return; }
      if (/跳(一|個|支|首)?(支|個|首)?舞|來(一)?支舞|dance/i.test(ut) && !/(不要|別|不用)跳/.test(ut)) { window.__cgDanceNow ? window.__cgDanceNow() : window.__cgSing(); return; }
      if (/^[\s，。！!~]*(下一首|下一個|換(一)?首|跳過|next)/i.test(ut) && window.__cgYTNext && window.__cgYTNext()) { say(window.__cgYTList && window.__cgYTList() ? '好，下一首喵～' : '好，換下一首～', 'happy'); return; }
      if (/(放|播)[^，。！？]{0,8}(歌|音樂|music|youtube)|(放|播)音樂|youtube\.com|youtu\.be/i.test(ut) && !/唱/.test(ut) && !/(不要|別|不用)(再)?(放|播)/.test(ut)) { playYTSay(ut); return; }
      if (/唱.{0,8}歌|來(一)?首歌|唱(老大|動起來|晚安|早安)|sing/i.test(ut) && !/(不要|別|不用)唱/.test(ut)) { window.__cgSing(ut); return; }
    }
    if (mode === 'user' && userText && window.__cgFeedText && window.__cgFeedText(userText)) return;
    if (mode === 'user' && userText && await logFlow(userText)) return;
    if (mode !== 'user' && nagKey() >= 2) return;
    if (mode !== 'user') nagBump();
    if (mode === 'user') instantAck();
    if (!tok() && !sample) { if (mode === 'user') say((window.__CG_HOST ? '還沒設定大腦喵，按右下角「🔑」貼上貓娘大腦密碼。' : '還沒設定大腦喵，按左下角「⚙ AI 設定」貼上貓娘大腦密碼。'), 'shy'); return; }
    busy = true; sendBtn.disabled = true;
    if (window.__cgEmoteHold && mode === 'user') window.__cgEmoteHold('think', true);
    const recent = hist.slice(-10).map((m) => (m.r === 'u' ? '老大：' : '你：') + m.t).join('\n');
    const task = mode === 'user'
      ? `老大剛剛對你說：「${userText}」\n請回答他。`
      : mode === 'greet'
        ? '老大剛打開網頁。請主動開口打個招呼，並根據運動紀錄問他一個簡短的問題或關心他（例如今天練了沒、身體還痠不痠）。'
        : '你想主動跟老大聊聊。請根據運動紀錄或剛才的對話，問他一個簡短的問題（不要重複問過的事）。';
    const prompt = `你是一隻住在老大運動紀錄網頁右下角的貓娘（Live2D 角色），個性活潑黏人、有點愛撒嬌，會關心老大的運動和身體。用台灣繁體中文口語回答，偶爾帶一點貓咪語氣（例如「喵」），但不要每句都加。每次回覆最多 2 句、50 字以內，不要用 Markdown、不要用表情符號。老大說身體疼痛嚴重、跛腳、腫脹或麻時，要提醒他去看醫生。不知道的事就老實說，不要亂編。\n\n${ctx()}\n\n最近的對話：\n${recent || '（還沒開始聊）'}\n\n${task}\n只回傳 JSON：{"reply":"你要說的話","emotion":"happy|shy|angry|star|sleepy|none 其中一個，配合語氣"}`;
    try {
      let v;
      if (tok()) {
        const msgs = hist.slice(-10).map((m) => ({ role: m.r === 'u' ? 'user' : 'assistant', content: m.t }));
        if (mode !== 'user') msgs.push({ role: 'user', content: '（系統提示，不是老大說的話）' + task });
        const r = await fetch(BRAIN + '/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tok() }, body: JSON.stringify({ source: 'fitness-web', context: ctx() + '\n你住在老大運動紀錄網頁的右下角，回覆最多兩句。' + songHint(), messages: msgs }) });
        if (r.status === 401) throw { code: 'bad_token' };
        if (!r.ok) throw { code: 'bad' };
        v = await r.json();
      } else v = await sample.json(prompt, { modelTier: 'default', cache: false });
      if (v && v.bond) { bondUi(v.bond); if (v.bond.up && window.__cgEmote) setTimeout(() => window.__cgEmote('heart'), 900); }
      const t = String(v && v.reply || '').trim();
      if (!t) throw { code: 'bad' };
      hist.push({ r: 'a', t });
      const started = say(t.slice(0, 120), v.emotion, false, v.source);
      Promise.resolve(started).then((ok) => { if (ok !== false && window.__cgAct && v.action) window.__cgAct(v.action); });
      /* she said she'd sing (her own song) or play a song (YouTube link) -> really do it after she finishes talking */
      const songLine = stripTr(t).split(/[。！？!?，、～~\n]/).filter((x) => /歌|音樂/.test(x) && !SONG_NO.test(x)).join('。');
      const wantSing = window.__cgSing && !window.__cgMusic && (v.action === 'sing' || /唱[^，、]{0,10}歌|歌[^，、]{0,4}(唱|給你|陪你)/.test(songLine) && /唱/.test(songLine));
      const wantPlay = !wantSing && window.__cgPlayYT && !window.__cgMusic && SONG_SAY.test(songLine);
      if (wantSing || wantPlay) {
        Promise.resolve(started).then(async () => {
          for (let i = 0; i < 100 && speaking; i++) await new Promise((r) => setTimeout(r, 200));
          if (window.__cgMusic || window.__cgAsleep) return;
          if (wantSing) window.__cgSing(t); else playYTSay('');
        });
      }
    } catch (err) {
      say(err && err.code === 'bad_token' ? (window.__CG_HOST ? '大腦密碼不對喵，按右下角「🔑」再貼一次。' : '大腦密碼不對喵，到左下角「⚙ AI 設定」再貼一次。') : err && err.code === 'rate_limited' ? '我有點累了喵，等一下再聊。' : err && err.code === 'not_granted' ? '還沒設定金鑰喵，按左下角「⚙ AI 設定」貼上金鑰。' : '剛剛沒聽清楚喵，再說一次好嗎？', 'shy');
    }
    busy = false; sendBtn.disabled = false;
    if (window.__cgEmoteHold) window.__cgEmoteHold('think', false);
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = inp.value.trim(); if (!t) return;
    inp.value = ''; lastAct = Date.now(); if (window.__cgCare) window.__cgCare('chat'); poke();
    hist.push({ r: 'u', t }); if (window.__cgEmote) window.__cgEmote('exclaim');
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


  /* she chats unprompted about every 30 s: cold jokes, silly limericks, and her own take on the real exercise / English progress.
     The brain writes a batch at once (one AI call for ~12 lines); lines are used one by one, and voice is capped per day (text bubble only after that). */
  const QK = 'cg-quips', QVOICE_CAP = 120;
  const qLoad = () => { try { return JSON.parse(localStorage.getItem(QK) || '{}'); } catch (e) { return {}; } };
  const qSave = (o) => { try { localStorage.setItem(QK, JSON.stringify(o)); } catch (e) {} };
  const todayKey = () => new Date().toLocaleDateString('en-CA');
  function sportSummary() {
    let rows = []; try { rows = window.__cgRows ? window.__cgRows() : []; } catch (e) {}
    if (!rows || !rows.length) return '';
    const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    const wk = rows.filter((r) => r.date >= day(6)), today = todayKey();
    const all = rows.map((r) => r.date).sort(), lastD = all[all.length - 1];
    const ago = Math.round((new Date(today) - new Date(lastD)) / 864e5);
    const mins = wk.reduce((a, r) => a + (+r.min || 0), 0);
    const types = {}; wk.forEach((r) => { if (r.type) types[r.type] = (types[r.type] || 0) + 1; });
    const spots = {}; rows.filter((r) => r.date >= day(13)).forEach((r) => { [r.spot, r.soreSpot].filter(Boolean).forEach((s) => { spots[s] = (spots[s] || 0) + 1; }); });
    return `最近 7 天運動 ${wk.length} 次共 ${mins} 分鐘` + (Object.keys(types).length ? '（' + Object.entries(types).map(([k, v]) => k + v + '次').join('、') + '）' : '') + `；今天${rows.some((r) => r.date === today) ? '已經有' : '還沒有'}運動紀錄；上次運動是 ${ago <= 0 ? '今天' : ago + ' 天前'}` + (Object.keys(spots).length ? `；近兩週有記錄的痠痛或疼痛部位：${Object.keys(spots).join('、')}` : '') + `；總共 ${rows.length} 筆紀錄。`;
  }
  function englishSummary() {
    try {
      const ks = JSON.parse(localStorage.getItem('kidStat') || 'null'); if (!ks) return '';
      const out = [];
      Object.keys(ks).forEach((k) => {
        const v = ks[k]; if (!v || !v.d) return;
        const age = Math.round((new Date(todayKey()) - new Date(v.d)) / 864e5); if (age > 7) return;
        out.push(`${k}：${age === 0 ? '今天' : age + ' 天前'}的資料——${v.ck ? '今天已簽到' : '今天還沒簽到'}，連續簽到 ${v.streak || 0} 天` + (v.dy ? `，今日任務 ${v.dy[0]}/${v.dy[1]}` : '') + (v.wk ? `，本週任務 ${v.wk[0]}/${v.wk[1]}` : '') + (v.mo ? `，本月任務 ${v.mo[0]}/${v.mo[1]}` : ''));
      });
      return out.join('；');
    } catch (e) { return ''; }
  }
  /* no brain password on this device (or the AI is busy): fall back to built-in lines, still using the real progress numbers */
  const LOCAL = [
    ['什麼動物最愛運動？是「蟒蛇」，因為牠永遠在「蛇」展身體，噗！', 'happy'],
    ['為什麼貓咪不玩線上遊戲？因為牠怕「被抓到」喵！', 'happy'],
    ['什麼麵最沒力？是「泡麵」，因為牠一直在泡湯，哈哈！', 'happy'],
    ['啞鈴對老大說：我只是個小角色，你卻一直舉我，嘿嘿～', 'star'],
    ['小貓咪，喵喵喵／老大運動我加油／肌肉練好好，煩惱掰掰掰！', 'star'],
    ['老大今天，水喝了沒？／再不喝水，變成魚乾喔，だめ！', 'happy'],
    ['蹲一下，起來走一走／老大的背，謝謝你喔，噗～', 'shy'],
    ['什麼車最愛撒嬌？是「貓特」車，因為一直在喵喵叫，哈哈！', 'happy'],
    ['老大老大別發呆，伸個懶腰一起來，がんばって！', 'happy'],
    ['魚說：我最討厭考試！因為每次都被「撈」出來，噗！', 'happy'],
    ['坐太久會變成石頭喔老大，起來晃一晃好不好，もう～', 'shy'],
    ['打油詩一首：老大老大真厲害，運動完了吃布丁，やった！', 'star'],
  ];
  function localQuip() {
    const pool = LOCAL.map((x) => ({ text: x[0], emotion: x[1] }));
    try {
      let rows = []; try { rows = window.__cgRows ? window.__cgRows() : []; } catch (e) {}
      const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), today = todayKey();
      if (rows && rows.length) {
        const wk = rows.filter((r) => r.date >= day(6)), mins = wk.reduce((a, r) => a + (+r.min || 0), 0), did = rows.some((r) => r.date === today);
        pool.push({ text: wk.length ? `老大最近 7 天運動了 ${wk.length} 次，共 ${mins} 分鐘，すごい！肌肉在偷偷開心喔！` : '老大最近 7 天一次都沒運動，沙發都要把你收編了啦！', emotion: wk.length ? 'star' : 'angry' });
        pool.push({ text: did ? '今天已經有運動紀錄囉，老大好棒，えへへ，獎勵你摸摸頭！' : '老大今天還沒運動耶，動一動啦，不然我要唱歌吵你了！', emotion: did ? 'happy' : 'shy' });
      }
      const ks = JSON.parse(localStorage.getItem('kidStat') || 'null');
      if (ks) Object.keys(ks).forEach((k) => { const v = ks[k]; if (v && v.d === today) pool.push({ text: `${k}今天${v.ck ? '已經簽到' : '還沒簽到'}，連續 ${v.streak || 0} 天，英文要加油喔！`, emotion: v.ck ? 'happy' : 'shy' }); });
    } catch (e) {}
    const q = qLoad(), said = q.said || [], fresh = pool.filter((x) => said.indexOf(x.text.slice(0, 30)) < 0);
    const list = fresh.length ? fresh : pool; return list[Math.floor(Math.random() * list.length)];
  }
  let qFetching = false;
  async function qRefill() {
    if (qFetching || !tok()) return; qFetching = true;
    try {
      const q = qLoad(), recent = (q.said || []).slice(-12);
      const r = await fetch(BRAIN + '/quips', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Brain-Token': tok() }, body: JSON.stringify({ sport: sportSummary(), english: englishSummary(), recent }) });
      if (!r.ok) throw new Error('quips ' + r.status);
      const items = ((await r.json()).items || []).filter((x) => x && x.text);
      const cur = qLoad(); cur.items = (cur.items || []).concat(items).slice(-30); qSave(cur);
    } catch (e) { /* try again later */ }
    qFetching = false;
  }
  function qCan() {
    if (!cg || busy || away() || window.__cgAsleep || window.__cgStudying || window.__cgMusic || window.__cgScareBusy || window.__cgWaking) return false; /* 讀書時安靜 */
    if (document.getElementById('cg').classList.contains('closed') || document.activeElement === inp || inp.value) return false;
    if (speaking || typing || Date.now() - lastAct < 6000) return false;
    return true;
  }
  function qTick() {
    setTimeout(qTick, 22000 + Math.random() * 16000);
    if (!qCan()) return;
    const q = qLoad(); q.items = q.items || [];
    if (q.items.length < 4) qRefill();
    const it = q.items.length ? q.items.shift() : localQuip(); q.said = (q.said || []).concat(it.text.slice(0, 30)).slice(-24);
    const day = todayKey(); if (q.day !== day) { q.day = day; q.voiced = 0; }
    const voiced = voice && q.voiced < QVOICE_CAP; if (voiced) q.voiced++;
    qSave(q);
    try { say(it.text, EMO.includes(it.emotion) ? it.emotion : 'happy', !voiced, it.source); } finally {}
  }
  setTimeout(qTick, 20000);

  /* she occasionally speaks first: every ~5 min, if the viewer is active, up to 6 times per visit */
  setInterval(() => {
    if (!cg || (!sample && !tok()) || busy || away() || asked >= 6 || window.__cgAsleep || window.__cgStudying) return; /* 讀書時不主動搭話 */
    if (document.getElementById('cg').classList.contains('closed')) return;
    if (Date.now() - lastAct > 10 * 60000) return;
    asked++; ask('ask');
  }, 5 * 60000);
})();
