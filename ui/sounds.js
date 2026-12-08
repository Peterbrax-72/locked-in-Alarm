/* Unsnooze alarm sounds: all synthesised, shared by the app (live) and the Android build (rendered to files).
   build(ctx, out) returns { Name: { cycle: ms, play: function (t) } } where t is the start time on ctx. */
(function (root) {
  'use strict';
  var NAMES = ['Sunrise', 'Beacon', 'Chimes', 'Marimba', 'Digital', 'Pulse', 'Siren', 'Rise', 'Silent'];
  var CYCLE = { Sunrise: 4800, Beacon: 1500, Chimes: 3200, Marimba: 2400, Digital: 1100, Pulse: 900, Siren: 1500, Rise: 4000, Silent: 1100 };
  var INFO = { Sunrise: 'Soft bells that climb', Beacon: 'Clear triple ping', Chimes: 'Long ringing bells', Marimba: 'Warm wooden tune', Digital: 'Classic clean beeps', Pulse: 'Deep steady thump', Siren: 'Smooth sweeping tone', Rise: 'Slow swelling pad', Silent: 'Vibration only' };
  var N = { A3: 220, C4: 261.63, D4: 293.66, E4: 329.63, G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, B5: 987.77, C6: 1046.5, E6: 1318.5 };

  function impulse(c, sec, decay) {
    var len = Math.floor(c.sampleRate * sec), buf = c.createBuffer(2, len, c.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch), seed = 12345 + ch * 977;
      for (var i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;                    /* deterministic noise */
        d[i] = ((seed / 4294967296) * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  function build(c, out) {
    var dry = c.createGain(), wet = c.createGain(), conv = c.createConvolver(), bus = c.createGain();
    wet.gain.value = .2; conv.buffer = impulse(c, 1.5, 3.2);
    bus.connect(dry); bus.connect(conv); conv.connect(wet); dry.connect(out); wet.connect(out);

    /* one oscillator with a soft attack and an exponential decay */
    function osc(f, t, len, type, vol, atk, glideTo, dest) {
      var o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + len);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + (atk || .006));
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(dest || bus); o.start(t); o.stop(t + len + .05);
    }
    /* struck bell: inharmonic partials that fade at different speeds */
    function bell(f, t, len, vol) {
      var R = [1, 2.0, 2.76, 5.4, 8.93], A = [1, .5, .34, .14, .07], D = [1, .7, .5, .28, .14];
      for (var i = 0; i < R.length; i++) if (f * R[i] < 9000) osc(f * R[i], t, len * D[i], 'sine', vol * A[i] * .55, .003);
    }
    /* wooden mallet: a round note plus a short bright overtone and a tiny knock */
    function mallet(f, t, len, vol) {
      osc(f, t, len, 'sine', vol, .004); osc(f * 4, t, len * .18, 'sine', vol * .28, .002); osc(f * 10, t, .03, 'triangle', vol * .12, .001);
    }
    function pad(f, t, len, vol) {
      var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(2600, t + len * .8); lp.Q.value = .6; lp.connect(bus);
      [-7, 0, 7].forEach(function (cents) {
        var o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + len * .6); g.gain.linearRampToValueAtTime(0.0001, t + len);
        o.connect(g); g.connect(lp); o.start(t); o.stop(t + len + .05);
      });
    }

    var S = {};
    S.Sunrise = { cycle: CYCLE.Sunrise, play: function (t) {
      pad(N.C4, t, 4.4, .035);
      [[N.C5, 0], [N.E5, .45], [N.G5, .9], [N.C6, 1.35], [N.E6, 1.8], [N.G5, 2.5], [N.E5, 2.95], [N.C5, 3.4]].forEach(function (n) { bell(n[0], t + n[1], 1.7, .16); });
    } };
    S.Beacon = { cycle: CYCLE.Beacon, play: function (t) { [0, .24, .48].forEach(function (d) { bell(N.B5, t + d, .9, .22); }); } };
    S.Chimes = { cycle: CYCLE.Chimes, play: function (t) { [N.C5, N.E5, N.G5, N.C6].forEach(function (f, i) { bell(f, t + i * .26, 2.2, .18); }); bell(N.E6, t + 1.2, 1.8, .1); } };
    S.Marimba = { cycle: CYCLE.Marimba, play: function (t) { [N.G4, N.C5, N.E5, N.C5, N.G4, N.E5].forEach(function (f, i) { mallet(f, t + i * .22, .7, .3); }); } };
    S.Digital = { cycle: CYCLE.Digital, play: function (t) {
      [0, .15, .30, .45].forEach(function (d) { osc(1568, t + d, .09, 'sine', .18, .004); osc(4704, t + d, .06, 'sine', .035, .004); });
    } };
    S.Pulse = { cycle: CYCLE.Pulse, play: function (t) {
      [0, .3].forEach(function (d) { osc(150, t + d, .28, 'sine', .55, .004, 62); osc(300, t + d, .12, 'triangle', .1, .003, 120); });
    } };
    S.Siren = { cycle: CYCLE.Siren, play: function (t) {
      var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; lp.connect(bus);
      osc(620, t, .72, 'sawtooth', .1, .06, 960, lp); osc(960, t + .74, .72, 'sawtooth', .1, .06, 620, lp);
      osc(620 * 2.005, t, .72, 'triangle', .04, .06, 1920, lp); osc(1920, t + .74, .72, 'triangle', .04, .06, 1240, lp);
    } };
    S.Rise = { cycle: CYCLE.Rise, play: function (t) {
      pad(N.A3, t, 3.8, .05); pad(N.E4, t, 3.8, .035); osc(N.A4, t + 2.2, 1.6, 'sine', .08, .5, N.E5);
      bell(N.A5, t + 3.2, .8, .12);
    } };
    S.Silent = { cycle: CYCLE.Silent, play: function () {} };
    return S;
  }

  root.UnsnoozeSounds = { build: build, names: NAMES, cycle: CYCLE, info: INFO };
})(typeof window !== 'undefined' ? window : this);
