/* ==========================================================================
   AGING, REWIRED — playback, scene sync, projector rig, lip-sync.
   The audio clock is the master in normal playback. Record mode uses a
   performance clock and the same audio envelope, so a screen capture can be
   muxed with the original WAV sample-accurately.
   ========================================================================== */
(() => {
  const stage = document.getElementById('stage');
  const screenContent = document.getElementById('screenContent');
  const screenBoot = document.getElementById('screenBoot');
  const bootTitle = document.getElementById('bootTitle');
  const screenSweep = document.getElementById('screenSweep');
  const bridgeFrame = document.getElementById('bridgeFrame');
  const alienObj = document.getElementById('alienObj');
  const audio = document.getElementById('audio');
  const start = document.getElementById('start');
  const startPlay = document.getElementById('startPlay');
  const btnPlay = document.getElementById('btnPlay');
  const btnMute = document.getElementById('btnMute');
  const btnFull = document.getElementById('btnFull');
  const btnHide = document.getElementById('btnHide');
  const scrub = document.getElementById('scrub');
  const hudTime = document.getElementById('hudTime');
  const hudDuration = document.getElementById('hudDuration');
  const hudChapter = document.getElementById('hudChapter');
  const jump = document.getElementById('jump');
  const hint = document.getElementById('hint');
  const fxWipe = document.getElementById('fxWipe');
  const clickCatch = document.getElementById('clickCatch');
  const recordSlate = document.getElementById('recordSlate');
  const recordFlash = document.getElementById('recordFlash');

  const EP = window.EPISODE || { scenes: [], duration: 673.3 };
  const SCENES = EP.scenes || [];
  const DURATION = EP.duration || 673.3;
  const AUDIO_END = EP.audioDuration || 668.76;
  const params = new URLSearchParams(location.search);
  const RECORD = params.get('record') === '1';
  const INSTANT = params.get('instant') === '1';
  const START_AT = Math.max(0, parseFloat(params.get('start') || '0') || 0);

  let playing = false;
  let started = false;
  let currentId = null;
  let currentScene = null;
  let lastHud = -1;
  let uiHidden = false;
  let hideTimer = null;
  let scrubbing = false;
  let tailMode = false;
  let tailOrigin = 0;
  let clockOrigin = 0;
  let recordStarted = false;

  // ---------------------------------------------------------------- frames
  const frames = [document.getElementById('frameA'), document.getElementById('frameB')];
  const info = new Map(frames.map(f => [f, { sceneId: null, ready: false, startT: 0 }]));
  let activeFrame = null;

  // ---------------------------------------------------------------- bridge
  let bridgeWin = null;
  let bridgeReady = false;
  let wantProjector = false;
  let projectorOpen = false;

  function setProjector(open) {
    open = Boolean(open);
    wantProjector = open;
    if (!bridgeReady || !bridgeWin || !bridgeWin.__bridge) return;
    if (projectorOpen === open) return;
    projectorOpen = open;
    try { bridgeWin.__bridge.setProjector(open); } catch (e) { /* ignore */ }
  }

  function bindBridge() {
    try {
      const w = bridgeFrame.contentWindow;
      if (!w || !w.__bridge) return false;
      bridgeWin = w;
      bridgeReady = true;
      const r = w.__bridge.projectorRect();
      if (r && r.w > 100) {
        const root = document.documentElement.style;
        root.setProperty('--proj-x', r.x.toFixed(2) + 'px');
        root.setProperty('--proj-y', r.y.toFixed(2) + 'px');
        root.setProperty('--proj-w', r.w.toFixed(2) + 'px');
        root.setProperty('--proj-h', r.h.toFixed(2) + 'px');
      }
      bridgeWin.__bridge.setProjector(wantProjector);
      projectorOpen = wantProjector;
      return true;
    } catch (e) {
      return false;
    }
  }
  function bridgePoll(tries = 0) {
    if (bindBridge()) return;
    if (tries < 450) setTimeout(() => bridgePoll(tries + 1), 100);
  }
  bridgeFrame.addEventListener('load', () => { setTimeout(bindBridge, 30); });
  bridgePoll();
  // a slow software renderer can finish the bridge late; keep checking
  setInterval(() => { if (!bridgeReady) bindBridge(); }, 500);

  // ---------------------------------------------------------------- stage fit
  function fit() {
    const s = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
    stage.style.transform = `translate(-50%, -50%) scale(${s})`;
  }
  window.addEventListener('resize', fit);
  fit();

  // ---------------------------------------------------------------- helpers
  function fmt(t) {
    t = Math.max(0, t || 0);
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    const d = Math.floor((t % 1) * 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
  }
  function fmtLong(t) {
    const m = Math.floor(t / 60);
    const s = Math.round(t % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }
  function showWipe() {
    fxWipe.classList.remove('run');
    void fxWipe.offsetWidth;
    fxWipe.classList.add('run');
    setTimeout(() => fxWipe.classList.remove("run"), 380);
  }
  function sweepScreen() {
    screenSweep.classList.remove('run');
    void screenSweep.offsetWidth;
    screenSweep.classList.add('run');
    setTimeout(() => screenSweep.classList.remove('run'), 700);
  }

  // ---------------------------------------------------------------- clock
  function clock() {
    if (RECORD) return Math.max(0, performance.now() / 1000 - clockOrigin);
    if (tailMode) return AUDIO_END + Math.max(0, performance.now() / 1000 - tailOrigin);
    return audio.currentTime || 0;
  }

  // ---------------------------------------------------------------- scenes
  function sceneAt(t) {
    let lo = 0, hi = SCENES.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const s = SCENES[mid];
      if (t < s.start) hi = mid - 1;
      else if (t >= s.end) lo = mid + 1;
      else return s;
    }
    return t < (SCENES[0]?.start || 0) ? SCENES[0] : SCENES[SCENES.length - 1];
  }

  function nextCardAfter(t) {
    let seen = false;
    for (const s of SCENES) {
      if (!seen) { if (s.id === currentId) seen = true; continue; }
      if (s.kind === 'card' && s.end > t) return s;
    }
    return null;
  }

  function frameApi(f) {
    try { return f.contentWindow && f.contentWindow.__scene; } catch (e) { return null; }
  }

  function loadFrame(f, scene, t) {
    const i = info.get(f);
    if (i.sceneId === scene.id && i.ready) return;
    i.sceneId = scene.id;
    i.startT = scene.start;
    i.ready = false;
    f.dataset.sceneId = scene.id;
    f.src = `${scene.src}?embed=1&t=${encodeURIComponent(Math.max(scene.start, t).toFixed(3))}`;
  }

  function activateFrame(f, slide = false) {
    if (!f) return;
    const old = activeFrame;
    if (slide && old && old !== f) {
      // next-slide: the incoming card pushes the old one out to the left
      f.classList.add('on', 'slide-in');
      f.style.zIndex = '4';
      old.classList.add('slide-out');
      old.style.zIndex = '3';
      setTimeout(() => {
        old.classList.remove('on', 'slide-out');
        old.style.zIndex = '';
        f.classList.remove('slide-in');
        f.style.zIndex = '';
      }, 380);
    } else {
      frames.forEach(x => x.classList.toggle('on', x === f));
    }
    activeFrame = f;
    screenBoot.classList.remove('on');
  }

  function hideFrames() {
    frames.forEach(x => x.classList.remove('on'));
    screenBoot.classList.remove('on');
  }

  function showCard(scene, t, slide = false) {
    let f = frames.find(x => {
      const i = info.get(x);
      return i.sceneId === scene.id && i.ready;
    });
    if (f) {
      activateFrame(f, slide && f !== activeFrame);
      const api = frameApi(f);
      if (api) {
        if (playing) api.playFrom(t);
        else api.seek(t);
      }
      return;
    }
    // still loading: park it and slide when its load event arrives
    f = frames.find(x => info.get(x).sceneId === scene.id);
    if (f) {
      f.dataset.pendingSlide = slide ? '1' : '0';
      bootTitle.textContent = scene.title || 'PROJECTOR';
      screenBoot.classList.add('on');
      return;
    }
    const target = (activeFrame === frames[0]) ? frames[1] : frames[0];
    target.dataset.pendingSlide = slide ? '1' : '0';
    bootTitle.textContent = scene.title || 'PROJECTOR';
    screenBoot.classList.add('on');
    loadFrame(target, scene, t);
  }

  for (const f of frames) {
    f.addEventListener('load', () => {
      const i = info.get(f);
      if (!i.sceneId) return;
      const api = frameApi(f);
      if (!api) return;
      i.ready = true;
      if (currentId === i.sceneId && stage.dataset.card === '1') {
        const slide = f.dataset.pendingSlide === '1';
        activateFrame(f, slide);
        f.dataset.pendingSlide = '0';
        if (playing) api.playFrom(clock());
        else api.seek(clock());
      } else {
        // preloaded and parked on its first frame
        api.seek(i.startT || 0);
      }
    });
  }

  function enterScene(s, t, force = false) {
    if (!s) return;
    if (!force && s.id === currentId) return;
    const prev = currentScene;
    currentId = s.id;
    currentScene = s;

    const mode = (s.modeAt != null && t >= s.modeAt) ? (s.modeAfter || s.mode) : (s.mode || 'host');
    stage.dataset.mode = mode;
    const cardVisible = s.kind === 'card' && mode !== 'close' && mode !== 'end';
    stage.dataset.card = cardVisible ? '1' : '0';
    hudChapter.textContent = s.section || 'FIELD NOTES';

    if (s.kind === 'card' && mode !== 'close' && mode !== 'end') {
      let slide = false;
      if (prev && prev.id !== s.id) {
        if (prev.mode === 'focus' || prev.mode === 'close') slide = true;
        if (prev.mode === 'host' && prev.kind === 'card' && prev.src !== s.src) slide = true;
      }
      showCard(s, t, slide);
      setProjector(true);
    } else if (s.kind === 'card') {
      // card scene while host close-up is on screen: keep it hidden but playing
      hideFrames();
      setProjector(true);
    } else if (s.kind === 'host') {
      hideFrames();
      setProjector(true); // the projector housing never retracts after the opening
      showWipe();
    } else {
      hideFrames();
      setProjector(false);
    }

    if (prev && prev.mode === 'close' && mode !== 'close' && mode !== 'end') showWipe();
  }

  function checkMode(t) {
    const s = currentScene;
    if (!s || s.modeAt == null) return;
    const m = t >= s.modeAt ? (s.modeAfter || s.mode) : s.mode;
    if (stage.dataset.mode !== m) {
      stage.dataset.mode = m;
      stage.dataset.card = (s.kind === 'card' && m !== 'close' && m !== 'end') ? '1' : '0';
    }
  }

  function maybePreload(t) {
    const next = nextCardAfter(t);
    if (!next) return;
    const lead = next.start - t;
    if (lead > 8.0 || lead < -0.15) return;
    if (frames.some(f => info.get(f).sceneId === next.id)) return;
    const target = (activeFrame === frames[0]) ? frames[1] : frames[0];
    loadFrame(target, next, next.start);
  }

  function maybeDeploy(t) {
    const next = nextCardAfter(t);
    if (!next) return;
    const lead = next.start - t;
    if (lead > 0 && lead < 0.62 && !projectorOpen) setProjector(true);
  }

  // ---------------------------------------------------------------- lip sync
  let envelope = Array.isArray(window.MOUTH_ENV) ? window.MOUTH_ENV : null;
  let alienRoot = null;
  let mouth = 'closed';
  let lastMouthAt = 0;

  function bindAlien() {
    try {
      if (alienObj.contentDocument) {
        alienRoot = alienObj.contentDocument.documentElement;
        if (alienRoot) alienRoot.dataset.mouth = 'closed';
      }
    } catch (e) { alienRoot = null; }
  }
  alienObj.addEventListener('load', bindAlien);
  setTimeout(bindAlien, 60);

  function setMouth(m) {
    mouth = m;
    if (alienRoot) alienRoot.dataset.mouth = m;
  }

  function loadEnvelope() {
    if (envelope && envelope.length) return;
    fetch('audio.wav').then(r => r.arrayBuffer()).then(ab => {
      const dv = new DataView(ab);
      if (dv.getUint32(0, false) !== 0x52494646) throw new Error('not wav');
      let p = 12, fmt = null, dataOff = 0, dataLen = 0;
      while (p + 8 <= ab.byteLength) {
        const id = String.fromCharCode(dv.getUint8(p), dv.getUint8(p + 1), dv.getUint8(p + 2), dv.getUint8(p + 3));
        const len = dv.getUint32(p + 4, true);
        if (id === 'fmt ') {
          fmt = {
            channels: dv.getUint16(p + 10, true),
            rate: dv.getUint32(p + 12, true),
            bits: dv.getUint16(p + 22, true)
          };
        } else if (id === 'data') {
          dataOff = p + 8; dataLen = len; break;
        }
        p += 8 + len + (len & 1);
      }
      if (!fmt || !dataOff) throw new Error('no fmt/data');
      const n = Math.floor(dataLen / 2);
      const samples = new Int16Array(ab, dataOff, n);
      const step = Math.max(1, Math.floor(fmt.rate * 0.04));
      const env = new Float32Array(Math.ceil(n / step));
      const ch = fmt.channels || 1;
      for (let i = 0, o = 0; o < n; i++, o += step * ch) {
        const end = Math.min(n, o + step * ch);
        let sum = 0, count = 0;
        for (let j = o; j < end; j += ch) {
          const v = samples[j] / 32768;
          sum += v * v; count++;
        }
        env[i] = Math.sqrt(sum / Math.max(1, count));
      }
      envelope = env;
    }).catch(() => { envelope = null; });
  }
  loadEnvelope();

  function mouthAt(t) {
    if (!envelope || !envelope.length) return 'closed';
    const idx = Math.min(envelope.length - 1, Math.max(0, Math.floor(t / 0.04)));
    const v = Math.max(envelope[idx] || 0, envelope[idx + 1] || 0);
    if (v > 0.145) return 'round';
    if (v > 0.098) return 'wide';
    if (v > 0.058) return 'mid';
    if (v > 0.026) return 'small';
    return 'closed';
  }

  function updateMouth(t, now) {
    if (now - lastMouthAt < 60) return;
    lastMouthAt = now;
    if (!playing) { if (mouth !== 'closed') setMouth('closed'); return; }
    const m = mouthAt(t);
    if (m !== mouth) setMouth(m);
  }

  // ---------------------------------------------------------------- audio / play
  async function play() {
    if (!started) {
      started = true;
      start.classList.add('hidden');
    }
    if (RECORD) { playing = true; updatePlayButton(); return; }
    if (clock() >= DURATION - 0.1 && !tailMode) seek(0);
    try {
      if (tailMode) {
        tailMode = false;
        if (audio.currentTime >= AUDIO_END - 0.05) seek(0);
      }
      await audio.play();
      playing = true;
      updatePlayButton();
      scheduleHide();
    } catch (e) {
      console.warn('Playback blocked', e);
      updatePlayButton();
    }
  }

  function pause() {
    if (!RECORD) audio.pause();
    if (tailMode) {
      tailMode = false;
      audio.currentTime = Math.min(AUDIO_END, clock());
    }
    playing = false;
    updatePlayButton();
    setMouth('closed');
    showUI(false);
  }

  function togglePlay() {
    if (playing) pause(); else play();
  }

  function updatePlayButton() {
    btnPlay.textContent = playing ? '❚❚' : '▶';
    btnMute.textContent = audio.muted ? '🔇' : '🔊';
  }

  function seek(t) {
    t = Math.max(0, Math.min(DURATION, t));
    if (RECORD) {
      clockOrigin = performance.now() / 1000 - t;
    } else {
      if (t <= AUDIO_END) {
        tailMode = false;
        try { audio.currentTime = t; } catch (e) { /* metadata */ }
      } else {
        tailMode = true;
        tailOrigin = performance.now() / 1000 - t;
        try { audio.currentTime = AUDIO_END; } catch (e) { /* metadata */ }
      }
    }
    lastHud = -1;
    currentId = null;
    currentScene = null;
    enterScene(sceneAt(t), t, true);
    checkMode(t);
    updateHUD(t);
  }

  audio.addEventListener('ended', () => {
    if (RECORD) return;
    tailMode = true;
    tailOrigin = performance.now() / 1000;
  });
  audio.addEventListener('play', () => { playing = true; updatePlayButton(); });
  audio.addEventListener('pause', () => {
    if (RECORD) return;
    if (tailMode) return;
    playing = false;
    updatePlayButton();
    setMouth('closed');
  });

  // ---------------------------------------------------------------- HUD
  function updateHUD(t) {
    hudTime.textContent = fmt(t);
    if (!scrubbing) scrub.value = String(Math.min(t, DURATION));
    lastHud = t;
  }

  function showUI(autoHide = true) {
    uiHidden = false;
    stage.classList.remove('ui-hidden');
    if (autoHide && playing) scheduleHide();
  }
  function hideUI() {
    uiHidden = true;
    stage.classList.add('ui-hidden');
    hint.classList.add('show');
    setTimeout(() => hint.classList.remove('show'), 2200);
  }
  function scheduleHide() {
    clearTimeout(hideTimer);
    if (!playing) return;
    hideTimer = setTimeout(() => { if (playing) hideUI(); }, 2800);
  }
  btnHide.addEventListener('click', hideUI);
  window.addEventListener('mousemove', () => {
    if (uiHidden) showUI();
    else if (playing) scheduleHide();
  });

  function buildJump() {
    const chapters = EP.chapters || [];
    jump.innerHTML = '<option value="">JUMP TO…</option>' + chapters.map(c =>
      `<option value="${c.t}">${c.label}</option>`).join('');
    hudDuration.textContent = fmtLong(DURATION);
  }
  buildJump();

  // ---------------------------------------------------------------- loop
  function loop() {
    const t = clock();
    if (playing) {
      if (t >= DURATION) {
        playing = false;
        updatePlayButton();
        if (!RECORD) audio.pause();
        setMouth('closed');
        updateHUD(DURATION);
        return requestAnimationFrame(loop);
      }
      enterScene(sceneAt(t), t);
      checkMode(t);
      maybePreload(t);
      maybeDeploy(t);
      updateHUD(t);
      updateMouth(t, performance.now());
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ---------------------------------------------------------------- controls
  btnPlay.addEventListener('click', togglePlay);
  clickCatch.addEventListener('click', (e) => {
    if (e.target.closest('.hud')) return;
    togglePlay();
  });
  startPlay.addEventListener('click', play);

  scrub.addEventListener('pointerdown', () => { scrubbing = true; });
  window.addEventListener('pointerup', () => { scrubbing = false; });
  scrub.addEventListener('input', () => seek(parseFloat(scrub.value) || 0));

  btnMute.addEventListener('click', () => { audio.muted = !audio.muted; updatePlayButton(); });
  btnFull.addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  });
  jump.addEventListener('change', () => {
    if (!jump.value) return;
    seek(parseFloat(jump.value));
    jump.value = '';
    showUI();
  });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (k === 'arrowright') { seek(clock() + 5); showUI(); }
    else if (k === 'arrowleft') { seek(clock() - 5); showUI(); }
    else if (k === 'l') { seek(clock() + 10); showUI(); }
    else if (k === 'j') { seek(clock() - 10); showUI(); }
    else if (k === 'h') { uiHidden ? showUI(false) : hideUI(); }
    else if (k === 'f') { btnFull.click(); }
    else if (k === 'm') { btnMute.click(); }
    else if (k === 'escape') { showUI(false); }
  });

  // ---------------------------------------------------------------- record mode
  function startRecord() {
    if (recordStarted) return;
    recordStarted = true;
    window.__recordState = { step: 1, t: performance.now() / 1000 };
    try {
      enterScene(sceneAt(START_AT), START_AT, true);
      recordSlate.classList.add('on');
    } catch (e) {
      window.__recordState.err = String(e && e.stack || e);
      return;
    }
    setTimeout(() => {
      window.__recordState.step = 2;
      recordFlash.style.opacity = '1';
      setTimeout(() => {
        window.__recordState.step = 3;
        recordSlate.classList.remove('on');
        recordFlash.style.opacity = '0';
        clockOrigin = performance.now() / 1000 - START_AT;
        playing = true;
        updatePlayButton();
      }, 110);
    }, 1100);
  }

  // ---------------------------------------------------------------- init
  function init() {
    if (INSTANT) stage.classList.add('instant');
    if (params.get('hud') === '0') stage.classList.add('ui-hidden');
    updatePlayButton();
    updateHUD(0);
    const at = parseFloat(params.get('t'));
    if (RECORD) {
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) { /* capture has no audio */ }
      start.classList.add('hidden');
      stage.classList.add('ui-hidden');
      recordSlate.classList.add('on');
      enterScene(sceneAt(START_AT), START_AT, true);
      checkMode(START_AT);
      // warm the first card while the slate is still up
      const firstCard = START_AT > 0 ? sceneAt(START_AT) : SCENES.find(s => s.kind === 'card');
      if (firstCard) setTimeout(() => loadFrame(frames[0], firstCard, firstCard.start), 250);
      const hold = params.get('hold') === '1';
      if (!hold) {
        const waitForBridge = setInterval(() => {
          if (bridgeReady) {
            clearInterval(waitForBridge);
            startRecord();
          }
        }, 100);
      }
    } else if (Number.isFinite(at)) {
      started = true;
      start.classList.add('hidden');
      seek(at);
      if (params.get('autoplay') === '1') play();
    } else {
      enterScene(sceneAt(0), 0, true);
    }
    if (params.get('mouth')) setTimeout(() => setMouth(params.get('mouth')), 800);
  }
  init();

  // automation hook for frame checks / capture
  window.__recordStart = function () {
    if (!recordStarted) startRecord();
  };

  window.__player = {
    seek, play, pause,
    time: clock,
    duration: DURATION,
    scene: () => currentScene && currentScene.id,
    mode: () => stage.dataset.mode,
    bridge: () => bridgeReady,
    ready: () => bridgeReady && frames.some(f => info.get(f).ready),
    recordStarted: () => recordStarted,
    envelope: () => !!envelope
  };
})();
