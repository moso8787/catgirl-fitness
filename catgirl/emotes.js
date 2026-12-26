/* 貓娘頭旁邊的表情符號（復古線上遊戲的情緒氣泡）：10 個圖，彈出後各有動畫，跟著她目前的樣子（站、走、坐、睡、跳舞、坐邊邊）定位。
   window.__cgEmote(name)      彈出一個（驚嘆 exclaim、問號 question、愛心 heart、音符 note、汗滴 sweat、青筋 anger、貓掌 paw、小魚 fish）
   window.__cgEmoteHold(name,on) 持續型（思考 think、睡覺 zzz）
   window.__cgEmoteText(text, emo) 依她說的話挑一個 */
(() => {
  const BASE = window.__CG_BASE || '';
  const NAMES = ['exclaim', 'question', 'think', 'note', 'heart', 'anger', 'sweat', 'zzz', 'paw', 'fish'];
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const HOLD = { think: 1, zzz: 1 };
  const V = 'art2'; /* 換圖時改這個版本字串，瀏覽器才會重抓 */
  const url = (n) => `${BASE}catgirl/emotes/${n}.png?v=${V}`;
  NAMES.forEach((n) => { const i = new Image(); i.src = url(n); });

  const st = document.createElement('style');
  st.textContent = '.cg-emotes #cgZ{display:none!important}' +
    '.cgE{position:fixed;left:0;top:0;z-index:24;pointer-events:none;user-select:none;will-change:transform;contain:layout style}' +
    '.cgE img{display:block;width:100%;height:auto;-webkit-user-drag:none;transform-origin:50% 70%}' +
    '.cgE.dots{display:flex;gap:0;align-items:center}.cgE.dots i{flex:1;aspect-ratio:32/37;background-size:300% 100%;background-repeat:no-repeat}';
  document.head.appendChild(st);
  document.documentElement.classList.add('cg-emotes');

  const closed = () => { const b = document.getElementById('cg'); return !b || b.classList.contains('closed'); };
  const cgm = () => window.__catgirl;
  const SPRITES = ['cgEat', 'cgListen', 'cgDance', 'cgPerch', 'cgDoodle', 'cgWake', 'cgWalk', 'cgSleep'];
  const vis = (el) => { if (!el || el.hidden) return null; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.3) return null; const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 20 ? r : null; };
  /* her head in a sprite picture: found once per picture by scanning its transparent background (top of the opaque area, centre/width of the top 14%) */
  const headCache = {};
  function headOf(img) {
    const src = img.currentSrc || img.src; if (!src) return null;
    const c = headCache[src]; if (c !== undefined) return c;
    headCache[src] = null;
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => {
      try {
        const W = 64, H = Math.max(8, Math.round(W * im.naturalHeight / im.naturalWidth)), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H).data; let top = -1, bot = -1;
        for (let y = 0; y < H && top < 0; y++) for (let i = 0; i < W; i++) if (d[(y * W + i) * 4 + 3] > 60) { top = y; break; }
        for (let y = H - 1; y >= 0 && bot < 0; y--) for (let i = 0; i < W; i++) if (d[(y * W + i) * 4 + 3] > 60) { bot = y; break; }
        if (top < 0) return; const hh = Math.max(2, Math.round((bot - top) * 0.14)); let lo = W, hi = 0;
        for (let y = top; y < top + hh; y++) for (let i = 0; i < W; i++) if (d[(y * W + i) * 4 + 3] > 60) { if (i < lo) lo = i; if (i > hi) hi = i; }
        headCache[src] = { cx: (lo + hi) / 2 / W, top: top / H, w: Math.max(0.08, (hi - lo + 1) / W), h: (bot - top + 1) / H };
      } catch (e) { headCache[src] = null; }
    };
    im.src = src; return null;
  }
  function spriteImg(el) {
    if (el.tagName === 'IMG') return el;
    const ims = el.querySelectorAll('img'); for (const i of ims) { if (+getComputedStyle(i).opacity > 0.3 && !i.hidden && i.getBoundingClientRect().width > 20) return i; } return ims[0] || null;
  }
  /* where her head is right now: {x: centre of the head, y: top of the head, w: head width, h: her height} */
  function anchor() {
    if (closed() || document.hidden) return null;
    for (const id of SPRITES) {
      const el = document.getElementById(id), r = vis(el);
      if (!r) continue;
      const im = spriteImg(el), hd = im ? headOf(im) : null;
      if (hd && im.naturalWidth) {
        const ir = im.getBoundingClientRect(), cs = getComputedStyle(im), nat = im.naturalWidth / im.naturalHeight;
        let cw = ir.width, ch = ir.height, ox = 0, oy = 0;
        if (cs.objectFit !== 'fill' && Math.abs(ir.width / ir.height - nat) > 0.02) { if (ir.width / ir.height > nat) { cw = ir.height * nat; ox = (ir.width - cw) / 2; } else { ch = ir.width / nat; oy = (ir.height - ch) / 2; } }
        const hw = hd.w * cw, fh = hd.h * ch;
        return { x: ir.left + ox + hd.cx * cw, y: ir.top + oy + hd.top * ch, w: hw, h: fh };
      }
      return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.03, h: r.height, w: r.width * 0.3 };
    }
    const cv = document.getElementById('cgCanvas'), m = cgm();
    if (cv && m && m.model) {
      const r = cv.getBoundingClientRect(); if (!(r.width > 20)) return null;
      let bx = 0, by = 0, bw = r.width, bh = r.height;
      try { const b = m.model.getBounds(); bx = b.x; by = b.y; bw = b.width; bh = b.height; } catch (e) {}
      return { x: r.left + bx + bw * 0.5, y: r.top + by + bh * 0.02, h: bh, w: bw * 0.3 };
    }
    return null;
  }
  const sizeOf = (a) => Math.max(32, Math.min(58, a.h * 0.19));

  const act = {}; /* name -> {el, anim[], t} */
  let raf = 0;
  function loop() {
    raf = 0; const names = Object.keys(act); if (!names.length) return;
    const a = anchor();
    names.forEach((n) => {
      const o = act[n], el = o.el;
      if (!a) { el.style.opacity = '0'; return; }
      const s = sizeOf(a), w = n === 'think' ? s * 1.9 : n === 'zzz' ? Math.max(s, 46) * 1.1 : s;
      el.style.width = w + 'px'; el.style.opacity = '1';
      /* upper right of the head, a little further out for the wide ones */
      const dx = a.w * 0.5 + (n === 'zzz' || n === 'fish' ? w * 0.1 : 0), dy = -w * (n === 'think' ? 0.1 : 0.45);
      el.style.transform = `translate(${Math.round(a.x + dx)}px,${Math.round(a.y + dy)}px)`;
    });
    raf = requestAnimationFrame(loop);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };

  function mk(n) {
    const el = document.createElement('div'); el.className = 'cgE'; el.setAttribute('aria-hidden', 'true'); el.style.opacity = '0';
    if (n === 'think') {
      el.classList.add('dots');
      for (let i = 0; i < 3; i++) { const d = document.createElement('i'); d.style.backgroundImage = `url(${url('think')})`; d.style.backgroundPosition = ['0% 50%', '50% 50%', '100% 50%'][i]; d.style.opacity = '.25'; el.appendChild(d); }
    } else { const im = document.createElement('img'); im.src = url(n); im.alt = ''; im.draggable = false; el.appendChild(im); }
    document.body.appendChild(el); return el;
  }
  const kill = (n) => { const o = act[n]; if (!o) return; o.anim.forEach((a) => { try { a.cancel(); } catch (e) {} }); if (o.timer) clearTimeout(o.timer); o.el.remove(); delete act[n]; };
  const ease = 'cubic-bezier(.2,.9,.3,1.3)';
  const K = (el, frames, opt) => { const a = el.animate(frames, Object.assign({ fill: 'both' }, opt)); return a; };

  /* each emoji's motion; returns {anims, life ms (0 = until stopped)} */
  function motion(n, el) {
    const im = el.firstElementChild, A = [];
    if (calm) { A.push(K(el, [{ opacity: 0 }, { opacity: 1 }, { opacity: 1 }, { opacity: 0 }], { duration: 1600 })); return { A, life: HOLD[n] ? 0 : 1600 }; }
    switch (n) {
      case 'exclaim': A.push(K(im, [{ transform: 'scale(0) rotate(-20deg)' }, { transform: 'scale(1.45) rotate(8deg)', offset: .25 }, { transform: 'scale(1) rotate(-5deg)', offset: .4 }, { transform: 'scale(1.05) rotate(5deg)', offset: .55 }, { transform: 'scale(1) rotate(0)', offset: .7 }, { transform: 'scale(1)', opacity: 1, offset: .86 }, { transform: 'scale(.8)', opacity: 0 }], { duration: 1500 })); return { A, life: 1500 };
      case 'question': A.push(K(im, [{ transform: 'scale(0) rotate(0)' }, { transform: 'scale(1.3) rotate(-14deg)', offset: .2 }, { transform: 'scale(1) rotate(12deg)', offset: .4 }, { transform: 'scale(1) rotate(-10deg)', offset: .6 }, { transform: 'scale(1) rotate(6deg)', opacity: 1, offset: .85 }, { transform: 'scale(.85) rotate(0)', opacity: 0 }], { duration: 1900 })); return { A, life: 1900 };
      case 'heart': A.push(K(im, [{ transform: 'scale(0) translateY(6px)' }, { transform: 'scale(1.25)', offset: .18 }, { transform: 'scale(.92)', offset: .3 }, { transform: 'scale(1.22)', offset: .45 }, { transform: 'scale(.95) translateY(0)', offset: .58 }, { transform: 'scale(1.18) translateY(-4px)', opacity: 1, offset: .72 }, { transform: 'scale(1) translateY(-26px)', opacity: 0 }], { duration: 2100 })); return { A, life: 2100 };
      case 'note': A.push(K(im, [{ transform: 'scale(0) translate(0,8px) rotate(-10deg)' }, { transform: 'scale(1.2) translate(0,0) rotate(10deg)', offset: .15 }, { transform: 'scale(1) translate(-5px,-8px) rotate(-8deg)', offset: .4 }, { transform: 'scale(1) translate(5px,-18px) rotate(8deg)', opacity: 1, offset: .7 }, { transform: 'scale(.9) translate(0,-32px) rotate(-6deg)', opacity: 0 }], { duration: 2300 })); return { A, life: 2300 };
      case 'anger': A.push(K(im, [{ transform: 'scale(0)' }, { transform: 'scale(1.4)', offset: .15 }, { transform: 'scale(1) rotate(-8deg)', offset: .3 }, { transform: 'scale(1.12) rotate(8deg)', offset: .4 }, { transform: 'scale(1) rotate(-6deg)', offset: .5 }, { transform: 'scale(1.1) rotate(6deg)', offset: .6 }, { transform: 'scale(1)', opacity: 1, offset: .85 }, { transform: 'scale(.8)', opacity: 0 }], { duration: 1500 })); return { A, life: 1500 };
      case 'sweat': A.push(K(im, [{ transform: 'translateY(-10px) scale(.2,.1)', opacity: 0 }, { transform: 'translateY(0) scale(1,1)', opacity: 1, offset: .2 }, { transform: 'translateY(4px) scale(.96,1.06)', opacity: 1, offset: .5 }, { transform: 'translateY(18px) scale(.9,1.12)', opacity: 1, offset: .8 }, { transform: 'translateY(30px) scale(.8,1.15)', opacity: 0 }], { duration: 1900 })); return { A, life: 1900 };
      case 'paw': A.push(K(im, [{ transform: 'scale(2.6) rotate(-14deg)', opacity: 0 }, { transform: 'scale(.82) rotate(4deg)', opacity: 1, offset: .16 }, { transform: 'scale(1.08) rotate(0)', offset: .26 }, { transform: 'scale(1)', opacity: 1, offset: .8 }, { transform: 'scale(1)', opacity: 0 }], { duration: 1500, easing: 'ease-out' })); return { A, life: 1500 };
      case 'fish': A.push(K(im, [{ transform: 'translate(-26px,6px) rotate(-12deg) scale(0)' }, { transform: 'translate(-18px,0) rotate(-10deg) scale(1)', offset: .12 }, { transform: 'translate(-4px,-6px) rotate(8deg) scale(1)', offset: .35 }, { transform: 'translate(12px,2px) rotate(-8deg) scale(1)', offset: .6 }, { transform: 'translate(24px,-5px) rotate(10deg) scale(1)', opacity: 1, offset: .85 }, { transform: 'translate(32px,-2px) rotate(0) scale(.8)', opacity: 0 }], { duration: 2800 })); return { A, life: 2800 };
      case 'think': Array.from(el.children).forEach((d, i) => A.push(K(d, [{ opacity: .25, transform: 'scale(.8)' }, { opacity: 1, transform: 'scale(1.15)', offset: .25 }, { opacity: .25, transform: 'scale(.8)', offset: .5 }, { opacity: .25, transform: 'scale(.8)' }], { duration: 1200, iterations: Infinity, delay: i * 230 }))); A.push(K(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 250 })); return { A, life: 0 };
      case 'zzz': A.push(K(im, [{ transform: 'translate(-6px,8px) scale(.55)', opacity: 0 }, { transform: 'translate(0,0) scale(1)', opacity: 1, offset: .3 }, { transform: 'translate(6px,-10px) scale(1.08)', opacity: 1, offset: .7 }, { transform: 'translate(10px,-18px) scale(1.15)', opacity: 0 }], { duration: 2800, iterations: Infinity, easing: 'ease-in-out' })); return { A, life: 0 };
    }
    return { A, life: 1500 };
  }

  const lastAt = {};
  function show(n) {
    if (!NAMES.includes(n)) return false;
    const now = Date.now();
    if (lastAt[n] && now - lastAt[n] < (HOLD[n] ? 0 : 2500)) return false;
    if (!anchor()) return false;
    if (!HOLD[n]) { Object.keys(act).forEach((k) => { if (!HOLD[k]) kill(k); }); }
    kill(n); lastAt[n] = now;
    const el = mk(n), m = motion(n, el); const o = { el, anim: m.A, timer: 0 };
    if (m.life) o.timer = setTimeout(() => kill(n), m.life + 50);
    act[n] = o; kick(); return true;
  }
  window.__cgEmote = (n) => { try { return show(n); } catch (e) { return false; } };
  window.__cgEmoteHold = (n, on) => { try { if (on) { if (!act[n]) show(n); } else kill(n); } catch (e) {} };

  /* 依她說的話挑：貓掌＝答應、問號＝不懂、汗滴＝冷笑話後、小魚＝肚子餓或聊到吃、愛心＝開心被摸、音符＝歌、驚嘆號＝驚訝 */
  window.__cgEmoteText = (text, emo) => {
    const t = String(text || '').replace(/^[\s（(~～…]+/, '');
    kill('think');
    let pick = '';
    if (/^(好+[的喔啊呀喵耶啦嘛]?(?=[，,。！!~～…\s]|$)|沒問題|可以[喔啊呀喵啦]?(?=[，,。！!~～…\s]|$)|收到|遵命|了解|知道了|嗯嗯|OK|ok)/.test(t)) pick = 'paw';
    else if (/聽不懂|不太懂|不懂|沒聽清|咦|什麼意思/.test(t)) pick = 'question';
    else if (/太冷|好冷|尷尬|糗|(噗|哈哈).*(……|為什麼|什麼)/.test(t)) pick = 'sweat';
    else if (/餓|想吃|烤魚|小魚乾|宵夜|吃飯|好吃|甜點|炸雞|美食/.test(t)) pick = 'fish';
    else if (/好舒服|最愛|最喜歡|愛你|喜歡你|♥|❤|蹭蹭/.test(t)) pick = 'heart';
    else if (/♪|♫|🎵|哼歌|唱歌|唱首/.test(t)) pick = 'note';
    else if (/^(哇|嚇|啊+|欸|咦咦)/.test(t)) pick = 'exclaim';
    if (pick === 'anger' && emo === 'angry') pick = ''; /* the model already draws a 💢 on her forehead when she is angry */
    if (pick) setTimeout(() => show(pick), 250);
  };

  /* steady states: asleep → Zzz, music/dance → a note now and then, meal times → a little fish */
  let noteAt = 0;
  setInterval(() => {
    if (document.hidden) { kill('zzz'); return; }
    if (window.__cgAsleep) { if (!act.zzz) show('zzz'); } else kill('zzz');
    if (window.__cgMusic && !window.__cgAsleep && Date.now() - noteAt > (window.__cgListening ? 3000 : 4500)) { noteAt = Date.now(); show('note'); }
    const d = new Date(), hm = d.getHours() * 60 + d.getMinutes(), meal = (hm >= 690 && hm <= 735) ? 'l' : (hm >= 1050 && hm <= 1095) ? 'd' : '';
    if (meal && !window.__cgAsleep && document.hasFocus() && !window.__cgMusic) {
      const k = 'cg-fish-' + d.toDateString() + meal; let done = false; try { done = !!localStorage.getItem(k); } catch (e) {}
      if (!done && show('fish')) { try { localStorage.setItem(k, '1'); } catch (e) {} }
    }
  }, 1000);
})();
