/* Mounts the catgirl on a page that is not the fitness site (e.g. Home Assistant):
   adds her stylesheet and chat box, then loads the same shared scripts the fitness site uses, in the same order.
   Set before loading this file:  window.__CG_BASE = 'https://.../catgirl-fitness/'  (where the shared files live)
                                  window.__CG_HOST = { noScare, noWorkout, skip:[...], compact }  (per-page differences) */
(function () {
  if (window.__cgMounted || document.getElementById('cg')) return; window.__cgMounted = true;
  const B = window.__CG_BASE || '', H = window.__CG_HOST || {}, V = H.v || '1';
  const css = (t) => { const s = document.createElement('style'); s.textContent = t; document.head.appendChild(s); };
  /* the fitness site's base look for buttons/inputs, limited to her own widgets so the host page is not touched */
  css(':root{--cy:#22b8cf;--mut:#7f8ea6;--ink:#e7eef8;--line:#1c2a42;--card2:#0d1626}' +
    ':where(#cg,#cgMusic,#cgMusicBtn,#cgLog){font-family:system-ui,-apple-system,"Segoe UI","Noto Sans TC",sans-serif;color:var(--ink);line-height:1.5;box-sizing:border-box}' +
    ':where(#cg,#cgMusic,#cgMusicBtn,#cgLog) *{box-sizing:border-box;min-width:0}#cg [hidden],#cgMusic [hidden],#cg[hidden],#cgMusic[hidden]{display:none!important}' +
    ':where(#cg,#cgMusic) :is(input,select){width:100%;min-height:36px;padding:4px 10px;font-size:16px}:where(#cg,#cgMusic) input[type=range]{padding:0;accent-color:var(--cy);background:transparent;border:0}' +
    ':where(#cg,#cgMusic) button{min-height:36px}:where(#cg,#cgMusic,#cgLog){font-size:14px}' +
    ':where(#cg,#cgMusic) button,:where(#cgMusicBtn){font:inherit;font-size:15px;color:var(--ink);background:rgba(16,26,44,.92);border:1px solid var(--line);border-radius:10px;padding:8px 14px;cursor:pointer}' +
    ':where(#cg) button.pri{background:var(--cy);color:#05202a;border-color:var(--cy);font-weight:700}' +
    ':where(#cg,#cgMusic) input{font:inherit;color:var(--ink);background:rgba(16,26,44,.92);border:1px solid var(--line);border-radius:10px}' +
    '#cgKey{min-height:36px;padding:4px 10px;font-size:14px;border-radius:999px}' +
    (H.compact ? '#cgPanel{width:150px!important;height:210px!important}#cgChips{max-width:170px!important}#cgWalk{height:min(151px,22vh)!important}' : '') +
    /* music button sits beside the toggle on the right (the host's left edge is usually its own menu) */
    '#cgMusicBtn{left:auto!important;right:176px!important;bottom:max(10px,env(safe-area-inset-bottom))!important}#cgMusic{left:auto!important;right:10px!important;bottom:58px!important}');
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = B + 'catgirl/cg.css?v=' + V; document.head.appendChild(l);
  const d = document.createElement('div'); d.id = 'cg'; d.setAttribute('aria-label', '貓娘');
  d.innerHTML = '<div id="cgBubble" role="status" aria-live="polite" hidden></div><div id="cgLog" role="group" hidden></div>' +
    '<div id="cgPanel"><canvas id="cgCanvas" aria-label="貓娘，點她會有反應"></canvas><div id="cgStatus" role="status" hidden></div></div>' +
    '<div id="cgChips"><button data-e="happy">開心</button><button data-e="shy">害羞</button><button data-e="angry">生氣</button><button data-e="star">星星眼</button><button data-e="sleepy">睏</button><button data-e="sit">坐下</button><button data-e="reset">恢復</button></div>' +
    '<form id="cgForm" autocomplete="off"><input id="cgIn" type="text" maxlength="200" placeholder="跟貓娘說話…" aria-label="對貓娘說的話"><button type="submit" id="cgSend" class="pri">送出</button><button type="button" id="cgVoice" aria-pressed="false" aria-label="貓娘聲音">🔇</button></form>' +
    '<div style="display:flex;gap:4px"><button id="cgKey" type="button" title="輸入貓娘大腦密碼（只存在這個瀏覽器）" aria-label="貓娘大腦密碼">🔑</button><button id="cgToggle" aria-expanded="true">🐱 貓娘</button></div>';
  document.body.appendChild(d);
  /* the brain password is typed here by the person, kept only in this browser (localStorage), never sent anywhere but the brain */
  document.getElementById('cgKey').addEventListener('click', () => {
    let cur = ''; try { cur = localStorage.getItem('cg-brain-token') || ''; } catch (e) {}
    const v = window.prompt(cur ? '貓娘大腦密碼已設定。要換的話請貼上新的（留空＝不動；要清除請輸入「清除」）：' : '請貼上貓娘大腦密碼（只存在這個瀏覽器）：', '');
    if (v === null || !v.trim()) return;
    try { if (v.trim() === '清除') localStorage.removeItem('cg-brain-token'); else localStorage.setItem('cg-brain-token', v.trim()); } catch (e) {}
  });
  /* 「貓娘 ♥N」按鈕會隨好感度變寬，🎵 要跟著 🔑 的位置走，不然會疊在一起 */
  setInterval(() => { const k = document.getElementById('cgKey'), m = document.getElementById('cgMusicBtn'); if (k && m) { const r = k.getBoundingClientRect(); if (r.width) m.style.setProperty('right', (innerWidth - r.left + 6) + 'px', 'important'); } }, 1500);
  const SRC = ['catgirl/extras.js', 'lib/pixi.min.js', 'lib/live2dcubismcore.min.js', 'lib/cubism4.min.js', 'catgirl/widget.js', 'catgirl/chat.js', 'catgirl/music.js', 'catgirl/emotes.js', 'catgirl/eat.js'];
  (function next(i) {
    if (i >= SRC.length) return;
    const s = document.createElement('script'); s.src = B + SRC[i] + '?v=' + V; s.onload = () => next(i + 1); s.onerror = () => { console.warn('catgirl: failed to load ' + SRC[i]); next(i + 1); };
    document.head.appendChild(s);
  })(0);
})();
