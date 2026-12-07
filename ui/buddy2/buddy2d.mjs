/* Photo-style cartoon buddy: one pose image per mood, animated with bob, sway and slides. */
const POSES = { happy: 'happy', point: 'point', bored: 'bored', sad: 'sad', annoyed: 'annoyed', angry: 'angry' };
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

  const imgs = {};
  await Promise.all(Object.keys(POSES).map(k => new Promise((ok, no) => {
    const i = new Image(); i.onload = () => { imgs[k] = i; ok(); }; i.onerror = no; i.src = base + k + '.webp';
  })));

  let cur = '', anim = null, talkT = 0, running = true;
  const show = k => { if (k !== cur) { cur = k; img.src = imgs[k].src; } };
  const stop = () => { if (anim) { anim.cancel(); anim = null; } };
  const play = (frames, opts) => { stop(); try { anim = body.animate(frames, opts); } catch (e) {} };
  const walk = () => play([
    { transform: 'translateY(0) rotate(-1.6deg)' }, { transform: 'translateY(-3.5%) rotate(0deg)' },
    { transform: 'translateY(0) rotate(1.6deg)' }, { transform: 'translateY(-3.5%) rotate(0deg)' },
    { transform: 'translateY(0) rotate(-1.6deg)' }], { duration: 640, iterations: Infinity });
  const idle = lvl => play([
    { transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-.8%) scale(1.006)' }, { transform: 'translateY(0) scale(1)' }],
    { duration: lvl === 'angry' ? 380 : 2600, iterations: Infinity, easing: 'ease-in-out' });

  let pending = ['0', 'point'], walking = false;
  const kind = (m, p) => (m === '1' && p === 'shrug') ? 'bored' : (MOOD[m] || 'point');
  show('point'); idle('point');

  const api = {
    host,
    resize() {},
    run(on) { running = on; if (anim) { on ? anim.play() : anim.pause(); } },
    look(mood, pose) { pending = [mood, pose]; if (walking) return; const k = kind(mood, pose); show(k); idle(k); },
    reset() { walking = false; clearTimeout(talkT); stop(); const k = kind(pending[0], pending[1]); show(k); idle(k); },
    walkIn(mood, pose) { pending = [mood || pending[0], pose || pending[1]]; walking = true; show(kind(pending[0], pending[1]) === 'angry' ? 'angry' : kind(pending[0], pending[1])); walk(); },
    arrive() { walking = false; const k = kind(pending[0], pending[1]); show(k); idle(k); },
    leave() { walking = true; walk(); },
    talk(text, ms) {
      clearTimeout(talkT); if (walking) return;
      const k = cur, t0 = performance.now(); ms = ms || Math.min(4500, 700 + String(text || '').length * 55);
      play([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-1.5%) scale(1.02)' }, { transform: 'translateY(0) scale(1)' }],
        { duration: 420, iterations: Math.max(1, Math.round(ms / 420)), easing: 'ease-in-out' });
      talkT = setTimeout(() => { if (!walking) idle(k); }, ms);
    },
    hush() { clearTimeout(talkT); },
    head: null
  };
  return api;
}
