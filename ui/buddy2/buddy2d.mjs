/* Photo-style cartoon buddy: one pose image per mood, animated with bob, sway and slides. */
const POSES = { happy: 'happy', point: 'point', bored: 'bored', sad: 'sad', annoyed: 'annoyed', angry: 'angry', hang: 'hang', swingL: 'swingL', swingR: 'swingR', pullup: 'pullup', onehand: 'onehand' };
const MOOD = { '0': 'point', '1': 'bored', '2': 'sad', '3': 'annoyed', '4': 'angry', '5': 'angry', joy: 'happy', sad: 'sad' };

export async function start() {
  const base = new URL('./', import.meta.url).href;
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;overflow:visible;pointer-events:none;';
  const body = document.createElement('div');
  body.style.cssText = 'height:100%;transform-origin:50% 100%;will-change:transform;';
  const img = document.createElement('img');
  img.alt = ''; img.draggable = false;
  img.style.cssText = 'height:100%;width:auto;display:block;user-select:none;-webkit-user-drag:none;';
  body.appendChild(img); host.appendChild(body);

  const imgs = {}, W = [];
  const wrap = document.createElement('div');
  wrap.style.cssText = 'height:100%;position:relative;display:none;transform-origin:50% 100%;';
  for (let n = 1; n <= 4; n++) {
    const w = new Image(); w.src = base + 'walk' + n + '.webp'; w.draggable = false;
    w.style.cssText = 'height:100%;width:auto;display:block;' + (n > 1 ? 'position:absolute;left:0;top:0;' : '') + 'visibility:' + (n > 1 ? 'hidden' : 'visible');
    wrap.appendChild(w); W.push(w);
  }
  body.appendChild(wrap);
  let raf = 0, faceLeft = false;
  const STEP = 170;  /* ms per frame: one full stride in 680 ms */
  const startWalk = () => {
    cancelAnimationFrame(raf); stop(); img.style.display = 'none'; wrap.style.display = 'block';
    wrap.style.transform = faceLeft ? 'scaleX(-1)' : '';
    const t0 = performance.now(); let last = -1;
    const tick = now => {
      const t = now - t0, f = Math.floor(t / STEP) % 4;
      if (f !== last) { W.forEach((w, i) => { w.style.visibility = i === f ? 'visible' : 'hidden'; }); last = f; }
      const ph = (t / STEP) % 4;                       /* 0..4 */
      const bob = Math.abs(Math.sin((ph + .25) * Math.PI / 2));  /* two bounces per cycle */
      body.style.transform = 'translateY(' + (-bob * 1.6) + '%) rotate(' + (Math.sin(ph * Math.PI / 2) * .6) + 'deg)';
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };
  const stopWalk = () => { cancelAnimationFrame(raf); wrap.style.display = 'none'; img.style.display = 'block'; body.style.transform = ''; };
  await Promise.all(Object.keys(POSES).map(k => new Promise((ok, no) => {
    const i = new Image(); i.onload = () => { imgs[k] = i; ok(); }; i.onerror = no; i.src = base + k + '.webp';
  })));

  let cur = '', anim = null, talkT = 0, running = true;
  const show = k => { if (k !== cur) { cur = k; img.src = imgs[k].src; } };
  const stop = () => { if (anim) { anim.cancel(); anim = null; } };
  const play = (frames, opts) => { stop(); try { anim = body.animate(frames, opts); } catch (e) {} };
  const walk = () => startWalk();
  const idle = lvl => { stopWalk(); return play([
    { transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-.8%) scale(1.006)' }, { transform: 'translateY(0) scale(1)' }],
    { duration: lvl === 'angry' ? 380 : 2600, iterations: Infinity, easing: 'ease-in-out' }); };

  let pending = ['0', 'point'], walking = false;
  const kind = (m, p) => (m === '1' && p === 'shrug') ? 'bored' : (MOOD[m] || 'point');
  show('point'); idle('point');

  const api = {
    host,
    resize() {},
    run(on) { running = on; if (!on) cancelAnimationFrame(raf); else if (walking) startWalk(); if (anim) { on ? anim.play() : anim.pause(); } },
    look(mood, pose) { pending = [mood, pose]; if (walking) return; const k = kind(mood, pose); show(k); idle(k); },
    reset() { walking = false; clearTimeout(talkT); stopWalk(); stop(); const k = kind(pending[0], pending[1]); show(k); idle(k); },
    walkIn(mood, pose) { pending = [mood || pending[0], pose || pending[1]]; walking = true; faceLeft = false; walk(); },
    arrive() { walking = false; const k = kind(pending[0], pending[1]); show(k); idle(k); },
    leave(side) { walking = true; faceLeft = side === 'left'; walk(); },
    talk(text, ms) {
      clearTimeout(talkT); if (walking) return;
      const k = cur, t0 = performance.now(); ms = ms || Math.min(4500, 700 + String(text || '').length * 55);
      play([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-1.5%) scale(1.02)' }, { transform: 'translateY(0) scale(1)' }],
        { duration: 420, iterations: Math.max(1, Math.round(ms / 420)), easing: 'ease-in-out' });
      talkT = setTimeout(() => { if (!walking) idle(k); }, ms);
    },
    hush() { clearTimeout(talkT); },
    /* home-screen helpers */
    face(left) { faceLeft = !!left; img.style.transform = faceLeft ? 'scaleX(-1)' : ''; if (walking) wrap.style.transform = faceLeft ? 'scaleX(-1)' : ''; },
    stand(kind) { walking = false; stopWalk(); body.style.transformOrigin = '50% 100%'; img.style.transform = faceLeft ? 'scaleX(-1)' : ''; show(kind); idle(kind); },
    /* hanging from a ledge at the top of the stage; pivots from the hands */
    hangOn(kind) { walking = false; stopWalk(); stop(); body.style.transformOrigin = '50% 0'; img.style.transform = ''; show(kind); },
    swing(deg, ms) { stop(); body.style.transformOrigin = '50% 0'; play([{ transform: 'rotate(' + (-deg) + 'deg)' }, { transform: 'rotate(' + deg + 'deg)' }], { duration: ms || 600, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }); },
    still() { stop(); body.style.transform = ''; },
    stroll(left) { api.face(left); walking = true; startWalk(); },
    jab(times) { stopWalk(); play([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-4%) scale(1.04)' }, { transform: 'translateY(0) scale(1)' }], { duration: 380, iterations: times || 3, easing: 'ease-in-out' }); },
    hop() { stopWalk(); play([{ transform: 'translateY(0)' }, { transform: 'translateY(-9%)' }, { transform: 'translateY(0)' }], { duration: 420, iterations: 2, easing: 'ease-out' }); },
    head: null
  };
  return api;
}
