/* BlackUSA — звук на WebAudio: синтез двигателя, визг шин, сигнал. Без внешних файлов. */
(function (global) {
  'use strict';
  var A = { ctx: null, ready: false, muted: false, master: null };

  A.init = function () {
    if (A.ctx) return;
    var Ctx = global.AudioContext || global.webkitAudioContext;
    if (!Ctx) return;
    try {
      A.ctx = new Ctx();
    } catch (e) { return; }
    var ctx = A.ctx;
    A.master = ctx.createGain();
    A.master.gain.value = 0.0;
    A.master.connect(ctx.destination);

    // --- двигатель ---
    A.engGain = ctx.createGain(); A.engGain.gain.value = 0;
    A.engFilter = ctx.createBiquadFilter(); A.engFilter.type = 'lowpass';
    A.engFilter.frequency.value = 400; A.engFilter.Q.value = 1.2;
    A.engGain.connect(A.engFilter); A.engFilter.connect(A.master);
    A.osc1 = ctx.createOscillator(); A.osc1.type = 'sawtooth'; A.osc1.frequency.value = 60;
    A.osc2 = ctx.createOscillator(); A.osc2.type = 'square'; A.osc2.frequency.value = 30;
    var g2 = ctx.createGain(); g2.gain.value = 0.45;
    A.osc1.connect(A.engGain); A.osc2.connect(g2); g2.connect(A.engGain);
    A.osc1.start(); A.osc2.start();

    // --- визг шин (белый шум через полосовой фильтр) ---
    var len = ctx.sampleRate * 1.5;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    A.noise = ctx.createBufferSource(); A.noise.buffer = buf; A.noise.loop = true;
    A.skidFilter = ctx.createBiquadFilter(); A.skidFilter.type = 'bandpass';
    A.skidFilter.frequency.value = 1500; A.skidFilter.Q.value = 1.4;
    A.skidGain = ctx.createGain(); A.skidGain.gain.value = 0;
    A.noise.connect(A.skidFilter); A.skidFilter.connect(A.skidGain); A.skidGain.connect(A.master);
    A.noise.start();

    // --- сигнал ---
    A.hornGain = ctx.createGain(); A.hornGain.gain.value = 0;
    A.hornGain.connect(A.master);
    A.horn1 = ctx.createOscillator(); A.horn1.type = 'square'; A.horn1.frequency.value = 420;
    A.horn2 = ctx.createOscillator(); A.horn2.type = 'square'; A.horn2.frequency.value = 526;
    var hg = ctx.createGain(); hg.gain.value = 0.35;
    A.horn1.connect(A.hornGain); A.horn2.connect(A.hornGain);
    A.horn1.start(); A.horn2.start();

    A.ready = true;
  };

  A.start = function () {
    A.init();
    if (!A.ctx) return;
    if (A.ctx.state === 'suspended') A.ctx.resume();
    A.master.gain.setTargetAtTime(A.muted ? 0 : 0.34, A.ctx.currentTime, 0.3);
  };

  A.toggleMute = function () {
    A.muted = !A.muted;
    if (A.ctx) A.master.gain.setTargetAtTime(A.muted ? 0 : 0.34, A.ctx.currentTime, 0.08);
    return A.muted;
  };

  /* p = { active, speed01, rpm01, throttle01, slip01, horn } */
  A.update = function (dt, p) {
    if (!A.ready || !A.ctx) return;
    var t = A.ctx.currentTime;
    var active = p.active ? 1 : 0;
    var rpm = p.rpm01 == null ? 0.15 : p.rpm01;
    var f = 42 + rpm * 190;
    A.osc1.frequency.setTargetAtTime(f, t, 0.04);
    A.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.04);
    A.engFilter.frequency.setTargetAtTime(260 + rpm * 1500 + (p.throttle01 || 0) * 500, t, 0.06);
    var eg = active * (0.035 + 0.075 * (p.throttle01 || 0) + 0.03 * rpm);
    A.engGain.gain.setTargetAtTime(eg, t, 0.08);
    var sg = active * Math.max(0, Math.min(1, p.slip01 || 0)) * 0.32;
    A.skidGain.gain.setTargetAtTime(sg, t, 0.05);
    A.skidFilter.frequency.setTargetAtTime(1200 + (p.speed01 || 0) * 900, t, 0.1);
    A.hornGain.gain.setTargetAtTime(active && p.horn ? 0.16 : 0, t, 0.02);
  };

  global.BlackUSAAudio = A;
})(typeof window !== 'undefined' ? window : globalThis);
