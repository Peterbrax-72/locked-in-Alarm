/* 3D buddy: wraps the TalkingHead library (MIT) around a Ready Player Me avatar and a Mixamo walk cycle.
   The page talks to it through a few calls: look(mood, pose), walkIn(), arrive(), leave(side), talk(text), run(on). */
import { TalkingHead } from 'talkinghead';

var BASE = new URL('./', import.meta.url).href;
var AVATAR = BASE + 'avatars/brunette.glb';
var WALK = BASE + 'animations/walking.fbx';

/* mood id used by the page -> library mood + extra face shapes (ARKit blendshape names) */
var FACES = {
  '0': { mood: 'happy', fx: { mouthSmileLeft: .45, mouthSmileRight: .45, browInnerUp: .15 } },
  '1': { mood: 'neutral', fx: { eyeBlinkLeft: .42, eyeBlinkRight: .42, mouthPressLeft: .35, mouthPressRight: .35, browDownLeft: .2, browDownRight: .2 } },
  '2': { mood: 'sad', fx: { mouthFrownLeft: .5, mouthFrownRight: .5, browInnerUp: .55 } },
  '3': { mood: 'disgust', fx: { eyeSquintLeft: .35, eyeSquintRight: .35, mouthPressLeft: .4, mouthPressRight: .4, browDownLeft: .4, browDownRight: .4 } },
  '4': { mood: 'angry', fx: { browDownLeft: .75, browDownRight: .75, mouthFrownLeft: .5, mouthFrownRight: .5, noseSneerLeft: .3, noseSneerRight: .3 } },
  '5': { mood: 'angry', fx: { browDownLeft: 1, browDownRight: 1, eyeSquintLeft: .5, eyeSquintRight: .5, mouthFrownLeft: .8, mouthFrownRight: .8, jawOpen: .1, noseSneerLeft: .6, noseSneerRight: .6 } },
  joy: { mood: 'happy', fx: { mouthSmileLeft: .9, mouthSmileRight: .9, cheekSquintLeft: .5, cheekSquintRight: .5, jawOpen: .18, browInnerUp: .2 } },
  sad: { mood: 'sad', fx: { mouthFrownLeft: .6, mouthFrownRight: .6, browInnerUp: .8, eyeLookDownLeft: .3, eyeLookDownRight: .3 } }
};
var VISEMES = ['viseme_aa', 'viseme_E', 'viseme_O', 'viseme_I', 'viseme_U', 'viseme_PP', 'viseme_FF', 'viseme_DD', 'viseme_nn'];

export async function start(opt) {
  opt = opt || {};
  var host = document.createElement('div');
  host.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
  var park = document.createElement('div');            /* off-screen but laid out, so the renderer gets a real size */
  park.style.cssText = 'position:fixed;left:-9999px;top:0;width:280px;height:280px;';
  park.appendChild(host); document.body.appendChild(park);

  var head = new TalkingHead(host, {
    cameraView: 'upper', lipsyncModules: [], ttsEndpoint: '', avatarMood: 'happy', modelFPS: 30,
    modelPixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    cameraRotateEnable: false, cameraPanEnable: false, cameraZoomEnable: false,
    avatarIdleEyeContact: 0.5, avatarIdleHeadMove: 0.5, avatarSpeakingEyeContact: 0.6, avatarSpeakingHeadMove: 0.6,
    lightAmbientIntensity: 2.2, lightDirectIntensity: 28
  });
  await head.showAvatar({ url: AVATAR, body: 'F', avatarMood: 'happy', lipsyncLang: 'en' });

  var walking = false, pending = ['0', 'point'], appliedFx = [], talkT = 0, rotRaf = 0, rot = 0, walkLoaded = false, running = true, walkDelay = 0;

  function setFace(id) {
    var f = FACES[id] || FACES['0'];
    appliedFx.forEach(function (k) { head.setFixedValue(k, null); });
    appliedFx = [];
    head.setMood(f.mood);
    Object.keys(f.fx).forEach(function (k) { head.setFixedValue(k, f.fx[k], 400); appliedFx.push(k); });
  }
  function setPose(p) {
    try { head.stopPose(); } catch (e) {}
    if (p === 'point') head.playGesture('index', 3600, true, 600);
    else if (p === 'shrug') head.playGesture('shrug', 3600, false, 600);
    else if (p === 'cheer') head.playGesture('thumbup', 3600, true, 500);
    else if (p === 'crossed') { head.stopGesture(500); head.playPose('hip', null, 3600); }
    else head.stopGesture(500);
  }
  function tween(to, ms) {
    cancelAnimationFrame(rotRaf);
    var from = rot, t0 = performance.now();
    (function step(now) {
      var k = Math.min(1, (now - t0) / ms), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      rot = from + (to - from) * e;
      if (head.armature) head.armature.rotation.y = rot;
      if (k < 1) rotRaf = requestAnimationFrame(step);
    })(t0);
  }
  async function startWalk() {
    await head.playAnimation(WALK, null, 600);
    if (!walkLoaded) {
      walkLoaded = true;
      /* keep the character in place: drop the forward travel of the walk, the page slides the canvas instead */
      try {
        var it = head.animClips.find(function (c) { return c.url.indexOf('walking') >= 0; });
        var tr = it && it.clip.tracks.find(function (t) { return t.name === 'Hips.position'; });
        if (tr) { var x0 = tr.values[0], z0 = tr.values[2]; for (var i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; } }
      } catch (e) {}
    }
  }

  var api = {
    host: host,
    resize: function () { try { head.onResize(); } catch (e) {} },
    run: function (on) { if (on === running) return; running = on; try { on ? head.start() : head.stop(); } catch (e) {} },
    look: function (mood, pose) {
      pending = [mood, pose];
      if (walking) return;
      setFace(mood); setPose(pose);
    },
    reset: function () {
      walking = false; clearTimeout(walkDelay); api.hush();
      try { head.stopAnimation(); } catch (e) {}
      cancelAnimationFrame(rotRaf); rot = 0; if (head.armature) head.armature.rotation.y = 0; head.setView('upper');
    },
    walkIn: function (mood, pose) {
      pending = [mood || pending[0], pose || pending[1]];
      walking = true; clearTimeout(walkDelay);
      head.stopGesture(0); try { head.stopPose(); } catch (e) {}
      rot = Math.PI / 2; if (head.armature) head.armature.rotation.y = rot;
      head.setView('full'); setFace(pending[0]); startWalk();
    },
    arrive: function () {
      walking = false; clearTimeout(walkDelay);
      head.stopAnimation(); tween(0, 550); head.setView('upper');
      setTimeout(function () { setFace(pending[0]); setPose(pending[1]); }, 350);
    },
    leave: function (side) {
      walking = true; head.stopGesture(300);
      tween(side === 'left' ? -Math.PI / 2 : Math.PI / 2, 450); head.setView('full');
      clearTimeout(walkDelay); walkDelay = setTimeout(startWalk, 380);
    },
    talk: function (text, ms) {
      api.hush();
      ms = ms || Math.min(4500, 700 + String(text || '').length * 55);
      var end = performance.now() + ms, last = null;
      (function beat() {
        if (performance.now() > end) { api.hush(); return; }
        if (last) head.setValue(last, 0, 90);
        last = VISEMES[Math.floor(Math.random() * VISEMES.length)];
        head.setValue(last, .35 + Math.random() * .55, 70);
        if (!walking && Math.random() < .12) { try { head.speakWithHands(0, .9); } catch (e) {} }
        talkT = setTimeout(beat, 95 + Math.random() * 90);
      })();
    },
    hush: function () { clearTimeout(talkT); VISEMES.forEach(function (v) { head.setValue(v, 0, 120); }); },
    head: head
  };
  return api;
}
