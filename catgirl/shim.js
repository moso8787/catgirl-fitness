/* Standalone (GitHub Pages) runtime shim.
   Gives the page the two things the Claude artifact host provided:
   - claude.use('db')     -> a tiny Firestore-like store kept in this browser's localStorage
   - claude.use('sample') -> AI calls straight from the browser to Gemini or DeepSeek, with the key the user pastes in
   The key is only stored in this browser (localStorage); it is never part of the site's files. */
(function () {
  const DBK = 'cgfit-db', AIK = 'cgfit-ai';
  const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

  /* ---------- db ---------- */
  let store = rd(DBK, {});            // { "workouts/<id>": {...}, "settings/plan": {...} }
  const subs = [];                    // {type:'col'|'doc', name|path, cb}
  const save = () => { if (!wr(DBK, store)) { const e = new Error('quota'); e.code = 'quota_exceeded'; throw e; } };
  const colDocs = (name) => Object.keys(store).filter((k) => k.startsWith(name + '/')).map((k) => ({ id: k.slice(name.length + 1), data: () => JSON.parse(JSON.stringify(store[k])) }));
  const fire = () => subs.forEach((s) => {
    try {
      if (s.type === 'col') s.cb({ docs: colDocs(s.name), metadata: { fromCache: false } });
      else { const v = store[s.name]; s.cb({ exists: v !== undefined, data: () => JSON.parse(JSON.stringify(v)) }); }
    } catch (e) { console.error(e); }
  });
  const docRef = (path) => ({
    set: async (o) => { store[path] = JSON.parse(JSON.stringify(o)); save(); fire(); },
    delete: async () => { delete store[path]; save(); fire(); },
    onSnapshot: (cb) => { const s = { type: 'doc', name: path, cb }; subs.push(s); setTimeout(() => { if (subs.includes(s)) { const v = store[path]; cb({ exists: v !== undefined, data: () => JSON.parse(JSON.stringify(v)) }); } }); return () => subs.splice(subs.indexOf(s), 1); },
  });
  const db = {
    doc: docRef,
    collection: (name) => ({
      doc: (id) => docRef(name + '/' + id),
      onSnapshot: (cb) => { const s = { type: 'col', name, cb }; subs.push(s); setTimeout(() => { if (subs.includes(s)) cb({ docs: colDocs(name), metadata: { fromCache: false } }); }); return () => subs.splice(subs.indexOf(s), 1); },
    }),
  };
  window.addEventListener('storage', (e) => { if (e.key === DBK) { store = rd(DBK, {}); fire(); } });

  /* backup format shared with the artifact version: {format:'cgfit-v1', workouts:[{id,...}], body:[{id,...}], plan, profile, goal, health} */
  function exportAll() {
    const w = colDocs('workouts').map((d) => ({ id: d.id, ...d.data() }));
    return { format: 'cgfit-v1', at: new Date().toISOString(), workouts: w, body: colDocs('body').map((d) => ({ id: d.id, ...d.data() })), plan: store['settings/plan'] || null, profile: store['settings/profile'] || null, goal: store['settings/goal'] || null, health: store['health/log'] || null };
  }
  function importAll(o) {
    if (!o || o.format !== 'cgfit-v1' || !Array.isArray(o.workouts)) throw new Error('這不是備份檔');
    o.workouts.forEach((r) => { if (r && r.id) { const { id, ...rest } = r; store['workouts/' + id] = rest; } });
    if (Array.isArray(o.body)) o.body.forEach((n) => { if (n && n.id && n.date) { const { id, ...rest } = n; store['body/' + id] = rest; } });
    if (o.plan && o.plan.plan) store['settings/plan'] = o.plan;
    if (o.profile) store['settings/profile'] = o.profile;
    if (o.goal) store['settings/goal'] = o.goal;
    if (o.health && o.health.days) store['health/log'] = window.HealthImport ? { ...window.HealthImport.merge(store['health/log'], o.health), at: new Date().toISOString() } : o.health;
    save(); fire();
    return o.workouts.length;
  }

  /* ---------- AI ---------- */
  const cfg = () => Object.assign({ provider: 'gemini', key: '', model: '' }, rd(AIK, {}));
  const DEF = { gemini: 'gemini-3.5-flash-lite', deepseek: 'deepseek-chat' };
  const DS_VISION = 'deepseek-flash';   // the DeepSeek model that accepts images (deepseek-chat is text only)
  const mkErr = (code, text) => { const e = { code }; if (text) e.text = text; return e; };

  async function sse(res, onChunk) {
    const rdr = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await rdr.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line.startsWith('data:')) { const d = line.slice(5).trim(); if (d && d !== '[DONE]') { try { onChunk(JSON.parse(d)); } catch (e) {} } }
      }
    }
  }

  /* image file -> {mime, data(base64)}, shrunk so phone screenshots upload quickly */
  async function readImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = new Image();
      await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = url; });
      const k = Math.min(1, 2000 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      return { mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.9).split(',')[1] };
    } catch (e) { throw mkErr('bad_image'); } finally { URL.revokeObjectURL(url); }
  }

  /* opts.images: image files sent along with the last message */
  async function run(msgs, opts, wantJson) {
    const c = cfg();
    if (!c.key) throw mkErr('not_granted');
    const imgs = await Promise.all(((opts && opts.images) || []).map(readImage));
    const model = imgs.length && c.provider === 'deepseek' ? DS_VISION : c.model || DEF[c.provider] || DEF.gemini;
    const withImgs = (i) => imgs.length && i === msgs.length - 1;
    const onText = opts && opts.onText;
    const stream = !!onText && !wantJson;
    let res;
    try {
      if (c.provider === 'deepseek') {
        const body = { model, stream, messages: msgs.map((m, i) => ({ role: m.role, content: withImgs(i) ? [...imgs.map((g) => ({ type: 'image_url', image_url: { url: 'data:' + g.mime + ';base64,' + g.data } })), { type: 'text', text: m.content }] : m.content })) };
        if (wantJson && !imgs.length) body.response_format = { type: 'json_object' };
        res = await fetch('https://api.deepseek.com/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.key }, body: JSON.stringify(body) });
      } else {
        const body = { contents: msgs.map((m, i) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [...(withImgs(i) ? imgs.map((g) => ({ inline_data: { mime_type: g.mime, data: g.data } })) : []), { text: m.content }] })) };
        if (wantJson) body.generationConfig = { responseMimeType: 'application/json' };
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + (stream ? ':streamGenerateContent?alt=sse' : ':generateContent');
        res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': c.key }, body: JSON.stringify(body) });
      }
    } catch (e) { throw mkErr('network'); }
    if (!res.ok) {
      if (res.status === 429) throw mkErr('rate_limited');
      if (res.status === 401 || res.status === 403 || res.status === 400) throw mkErr('not_granted');
      throw mkErr('bad');
    }
    let text = '';
    if (stream) {
      try {
        await sse(res, (j) => {
          const t = c.provider === 'deepseek' ? (j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content) : (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || []).map((p) => p.text || '').join('');
          if (t) { text += t; onText({ text }); }
        });
      } catch (e) { const er = mkErr('network'); if (text) er.text = text; throw er; }
    } else {
      const j = await res.json();
      text = c.provider === 'deepseek' ? (j.choices && j.choices[0] && j.choices[0].message.content) || '' : ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map((p) => p.text || '').join('');
    }
    return text;
  }
  const sample = async (msgs, opts) => ({ text: await run(msgs, opts, false) });
  sample.json = async (prompt, opts) => {
    const t = await run([{ role: 'user', content: String(prompt) }], opts, true);
    try { return JSON.parse(t); } catch (e) {
      const m = t.match(/\{[\s\S]*\}/); if (m) { try { return JSON.parse(m[0]); } catch (e2) {} }
      throw mkErr('bad');
    }
  };

  window.claude = { use: async (n) => (n === 'db' ? db : n === 'sample' ? sample : null) };

  /* ---------- settings dialog ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style');
    st.textContent = '#cgSetBtn{position:fixed;left:10px;bottom:10px;z-index:30;min-height:36px;padding:4px 12px;font-size:14px;border-radius:999px;background:rgba(16,26,44,.92)}' +
      '#cgSet{position:fixed;inset:0;z-index:40;background:rgba(5,10,20,.7);display:grid;place-items:center;padding:14px}#cgSet[hidden]{display:none}' +
      '#cgSet .box{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px;width:min(460px,100%);max-height:92vh;overflow:auto}' +
      '#cgSet h2{margin:0 0 4px}#cgSet .row{margin-top:10px}#cgSet p{margin:6px 0;font-size:13px;color:var(--mut)}';
    document.head.appendChild(st);
    const b = document.createElement('button'); b.id = 'cgSetBtn'; b.textContent = '⚙ AI 設定／備份';
    const d = document.createElement('div'); d.id = 'cgSet'; d.hidden = true;
    d.innerHTML = '<div class="box" role="dialog" aria-label="AI 設定與備份"><h2>AI 設定</h2>' +
      '<h2>貓娘大腦（建議）</h2><p>貼上貓娘大腦密碼後，聊天、記憶和聲音都走貓娘大腦（金鑰在雲端，不在這裡）。</p><label for="brT">貓娘大腦密碼</label><input id="brT" type="password" autocomplete="off" placeholder="貼上大腦密碼"><div class="row"><button id="brSave">儲存大腦密碼</button> <span class="msg" id="brMsg" role="status"></span></div><h2 style="margin-top:20px">自備金鑰（沒有大腦時用）</h2><p>金鑰只會存在這台瀏覽器裡，不會上傳到網站或 GitHub。換手機或電腦要再貼一次。</p>' +
      '<label for="aiP">用哪一家</label><select id="aiP"><option value="gemini">Google Gemini（有免費額度）</option><option value="deepseek">DeepSeek</option></select>' +
      '<label for="aiK">API 金鑰</label><input id="aiK" type="password" autocomplete="off" placeholder="貼上你的金鑰">' +
      '<label for="aiM">模型（不確定就留空）</label><input id="aiM" type="text" placeholder="gemini-3.5-flash-lite / deepseek-chat">' +
      '<div class="row"><button class="pri" id="aiSave">儲存</button><button id="aiClear">清除金鑰</button> <span class="msg" id="aiMsg" role="status"></span></div>' +
      '<h2 style="margin-top:20px">備份紀錄</h2><p>紀錄只存在這個瀏覽器。要換裝置或怕被清掉，就匯出備份。</p>' +
      '<div class="row"><button id="bkOut">匯出備份檔</button><button id="bkIn">匯入備份檔</button><input type="file" id="bkFile" accept=".json,application/json" hidden></div>' +
      '<label for="bkPaste">或把從 Claude 版複製的內容貼在這裡再按「匯入貼上的內容」</label><textarea id="bkPaste"></textarea><div class="row"><button id="bkPasteGo">匯入貼上的內容</button> <span class="msg" id="bkMsg" role="status"></span></div>' +
      '<div class="row"><button id="aiClose">關閉</button></div></div>';
    document.body.append(b, d);
    const $ = (id) => document.getElementById(id);
    const paint = () => { const c = cfg(); $('aiP').value = c.provider; $('aiK').value = c.key; $('aiM').value = c.model; };
    $('brSave').addEventListener('click', () => { try { localStorage.setItem('cg-brain-token', $('brT').value.trim()); $('brMsg').textContent = '已儲存'; } catch (e) { $('brMsg').textContent = '存不了'; } });
    b.addEventListener('click', () => { try { $('brT').value = localStorage.getItem('cg-brain-token') || ''; } catch (e) {} paint(); d.hidden = false; $('aiK').focus(); });
    $('aiClose').addEventListener('click', () => { d.hidden = true; });
    d.addEventListener('click', (e) => { if (e.target === d) d.hidden = true; });
    $('aiSave').addEventListener('click', () => { wr(AIK, { provider: $('aiP').value, key: $('aiK').value.trim(), model: $('aiM').value.trim() }); $('aiMsg').textContent = '已儲存'; });
    $('aiClear').addEventListener('click', () => { wr(AIK, { provider: $('aiP').value, key: '', model: '' }); paint(); $('aiMsg').textContent = '已清除'; });
    $('bkOut').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(exportAll())], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'workout-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000); $('bkMsg').textContent = '已匯出';
    });
    const doImport = (txt) => { try { const n = importAll(JSON.parse(txt)); $('bkMsg').textContent = '已匯入 ' + n + ' 筆紀錄'; } catch (e) { $('bkMsg').textContent = '匯入失敗：' + (e.message || '格式不對'); } };
    $('bkIn').addEventListener('click', () => $('bkFile').click());
    $('bkFile').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) doImport(await f.text()); e.target.value = ''; });
    $('bkPasteGo').addEventListener('click', () => { const t = $('bkPaste').value.trim(); if (t) doImport(t); });
  });
})();
