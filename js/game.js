(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const CHART = window.SOSIK_CHART;
  const DIFFS = ['easy', 'normal', 'hard'];
  const DIFF_STARS = { easy: 2, normal: 3, hard: 5 };
  const DANCE_NAMES = { 1: 'ДИСКО', 2: 'ШАФФЛ', 3: 'ХИП-ХОП', 4: 'ГОПАК', 5: 'ПРАЗДНИК' };
  const LANES = [
    { key: 'ArrowLeft', alt: 'KeyA', keyLabel: 'A', color: '#4be3ff' },
    { key: 'ArrowDown', alt: 'KeyS', keyLabel: 'S', color: '#ff3d9a' },
    { key: 'ArrowUp', alt: 'KeyW', keyLabel: 'W', color: '#ffc247' },
    { key: 'ArrowRight', alt: 'KeyD', keyLabel: 'D', color: '#c6ff45' }
  ];
  const ARROW_PATH = 'M12 2 22 12 16 12 16 22 8 22 8 12 2 12Z';
  const ROTATIONS = [-90, 180, 0, 90];
  const WINDOWS = { perfect: 0.065, great: 0.12, good: 0.19 };
  const FLEX_DURATION = 10;
  const STORE_BEST = 'sosikDance.best.v1';
  const STORE_PREFS = 'sosikDance.prefs.v1';

  const app = $('#app');
  const audio = $('#song');
  const screenMenu = $('#screen-menu');
  const screenGame = $('#screen-game');
  const highway = $('#highway');
  const notesLayer = $('#notes-layer');
  const receptorsRoot = $('#receptors');
  const dancer = $('#dancer');
  const menuDancer = $('#menu-dancer');
  const speechEl = $('#speech');
  const judgementEl = $('#judgement');
  const countdownEl = $('#countdown');
  const countdownNumber = $('#countdown-number');
  const countdownFill = $('#countdown-fill');
  const pauseEl = $('#pause-screen');
  const resultsEl = $('#results');
  const flexBtn = $('#btn-flex');
  const flexLabel = flexBtn.querySelector('span');
  const flexFill = $('#flex-fill');
  const flexPct = $('#flex-pct');
  const progressFill = $('#progress-fill');
  const progressDot = $('#progress-dot');
  const timeNow = $('#time-now');
  const timeTotal = $('#time-total');
  const scoreEl = $('#score');
  const comboEl = $('#combo');
  const multEl = $('#mult');
  const accEl = $('#acc');
  const hudCombo = $('#hud-combo');
  const danceName = $('#dance-name');
  const trackDiff = $('#track-diff');
  const songCount = $('#song-count');
  const hitHint = $('#hit-hint');
  const toastEl = $('#toast');
  const confettiEl = $('#confetti');
  const resultDancer = $('#result-dancer');

  let state = 'menu';
  let selectedDiff = 'normal';
  let rafId = 0;
  let lastPlayT = 0;
  let countdownAt = 0;
  let countdownStage = -1;
  let toastTimer = 0;
  let speechTimer = 0;
  let beatTimer = 0;
  let mute = false;
  let audioCtx = null;
  let sfxGain = null;
  let menuFrame = 0;
  let menuStyle = 3;

  const prefs = readJson(STORE_PREFS, {});
  if (prefs.diff && DIFFS.includes(prefs.diff)) selectedDiff = prefs.diff;
  mute = !!prefs.muted;
  audio.muted = mute;
  audio.volume = 0.9;

  const game = {
    diff: selectedDiff,
    chart: null,
    notes: [],
    travel: 2.1,
    receptorCenter: 300,
    noteH: 54,
    endTime: 150,
    nextSpawn: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfect: 0,
    great: 0,
    good: 0,
    miss: 0,
    judged: 0,
    total: 0,
    flex: 0,
    flexActive: false,
    flexStart: 0,
    flexUntil: 0,
    missStreak: 0,
    lastMilestone: 0,
    danceStyle: 1,
    danceFrame: 0,
    frameSrc: '',
    countdownT: 0
  };

  /* ---------------- tiny helpers ---------------- */
  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }
  function getBests() { return readJson(STORE_BEST, {}); }
  function fmtScore(n) { return Math.max(0, Math.round(n)).toLocaleString('ru-RU'); }
  function fmtAcc(n) { return (Math.round(n * 10) / 10).toFixed(1).replace('.', ',') + '%'; }
  function fmtTime(s) {
    s = Math.max(0, Math.floor(s || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }
  function arrowSvg(lane) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(' + ROTATIONS[lane] + 'deg)"><path d="' + ARROW_PATH + '"/></svg>';
  }
  function reflow(el) { void el.offsetWidth; }
  function showToast(text, ms) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms || 1600);
  }
  function showSpeech(text, ms) {
    speechEl.textContent = text;
    speechEl.classList.add('show');
    clearTimeout(speechTimer);
    speechTimer = setTimeout(() => speechEl.classList.remove('show'), ms || 1500);
  }
  function savePrefs() {
    writeJson(STORE_PREFS, { diff: selectedDiff, muted: mute });
  }

  /* ---------------- sound ---------------- */
  function initAudioCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      sfxGain = audioCtx.createGain();
      sfxGain.gain.value = 0.7;
      sfxGain.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  }
  function tone(freq, dur, type, vol, when, slideTo) {
    if (!audioCtx || mute) return;
    const t0 = audioCtx.currentTime + (when || 0);
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
  function sfxClick() { initAudioCtx(); tone(520, 0.05, 'triangle', 0.035); }
  function sfxCount(n) {
    initAudioCtx();
    if (n === 0) { tone(880, 0.16, 'triangle', 0.075); tone(1174, 0.2, 'sine', 0.05, 0.03); }
    else tone(360 + (3 - n) * 80, 0.09, 'triangle', 0.05);
  }
  function sfxHit(grade, gold) {
    initAudioCtx();
    if (grade === 'perfect') {
      tone(gold ? 1318 : 1046, 0.1, 'triangle', 0.06);
      tone(gold ? 1976 : 1568, 0.12, 'sine', 0.035, 0.02);
    } else if (grade === 'great') {
      tone(gold ? 1046 : 784, 0.09, 'triangle', 0.05);
    } else {
      tone(gold ? 784 : 523, 0.07, 'triangle', 0.04);
    }
  }
  function sfxMiss() {
    initAudioCtx();
    tone(120, 0.13, 'sawtooth', 0.055, 0, 55);
  }
  function sfxFlex() {
    initAudioCtx();
    [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.22, 'triangle', 0.06, i * 0.055));
  }
  function toggleMute(force) {
    mute = typeof force === 'boolean' ? force : !mute;
    audio.muted = mute;
    app.classList.toggle('muted', mute);
    if (sfxGain && audioCtx) sfxGain.gain.setTargetAtTime(mute ? 0 : 0.7, audioCtx.currentTime, 0.02);
    savePrefs();
    if (state !== 'menu') showToast(mute ? 'Звук выключен' : 'Звук включён', 900);
  }

  /* ---------------- static scenery ---------------- */
  function buildScenery() {
    const crowd = $('#crowd');
    const hands = ['', ' hands', '', ' hands', '', '', ' hands', '', '', ' hands', '', '', '', ' hands', '', '', '', ''];
    for (let i = 0; i < 18; i++) {
      const p = document.createElement('i');
      p.className = 'crowd-person' + (hands[i] || '');
      const w = 38 + Math.random() * 48;
      const h = 92 + Math.random() * 82;
      p.style.setProperty('--w', w.toFixed(0) + 'px');
      p.style.setProperty('--h', h.toFixed(0) + 'px');
      p.style.left = (i * 5.45 - 2 + Math.random() * 2) + '%';
      p.style.setProperty('--tilt', (Math.random() * 26 - 13).toFixed(1) + 'deg');
      crowd.appendChild(p);
    }
    const eq = $('#eq');
    for (let i = 0; i < 34; i++) {
      const bar = document.createElement('i');
      bar.style.setProperty('--peak', (22 + Math.random() * 78).toFixed(0) + '%');
      bar.style.setProperty('--dur', (0.42 + Math.random() * 0.7).toFixed(2) + 's');
      bar.style.setProperty('--delay', (-Math.random() * 1.2).toFixed(2) + 's');
      eq.appendChild(bar);
    }
  }

  function buildReceptors() {
    receptorsRoot.innerHTML = '';
    LANES.forEach((lane, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'receptor lane-' + i;
      b.dataset.lane = String(i);
      b.setAttribute('aria-label', 'Дорожка ' + (i + 1) + ', клавиша ' + lane.keyLabel);
      b.innerHTML = arrowSvg(i) + '<kbd>' + lane.keyLabel + '</kbd>';
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try { if (b.setPointerCapture) b.setPointerCapture(e.pointerId); } catch (err) { /* synthetic / older pointer */ }
        pressLane(i, true);
      });
      b.addEventListener('pointerup', () => b.classList.remove('pressed'));
      b.addEventListener('pointercancel', () => b.classList.remove('pressed'));
      b.addEventListener('pointerleave', () => b.classList.remove('pressed'));
      receptorsRoot.appendChild(b);
    });
  }

  function buildDifficultyCards() {
    const list = $('#difficulty-list');
    list.innerHTML = '';
    DIFFS.forEach((diff, idx) => {
      const info = CHART.difficulties[diff];
      const best = getBests()[diff];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'diff-card' + (diff === selectedDiff ? ' is-active' : '');
      b.dataset.diff = diff;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', diff === selectedDiff ? 'true' : 'false');
      const color = diff === 'easy' ? '#4be3ff' : diff === 'normal' ? '#ff3d9a' : '#ffc247';
      b.style.setProperty('--accent', color);
      b.innerHTML =
        '<span class="diff-index">0' + (idx + 1) + '</span>' +
        '<span class="diff-copy"><b>' + info.label + '</b><small>' + info.tag + '</small>' +
        '<span class="diff-best' + (best ? ' has' : '') + '">' + (best ? 'РЕКОРД ' + fmtScore(best.score) : 'РЕКОРДА НЕТ') + '</span></span>' +
        '<span class="diff-meta"><span class="diff-stars">' +
        Array.from({ length: 5 }, (_, k) => '<i class="' + (k < DIFF_STARS[diff] ? 'on' : '') + '"></i>').join('') +
        '</span><span class="diff-notes">' + info.count + '</span></span>';
      b.addEventListener('click', () => selectDiff(diff, true));
      list.appendChild(b);
    });
  }

  function selectDiff(diff, withSound) {
    if (!DIFFS.includes(diff)) return;
    selectedDiff = diff;
    game.diff = diff;
    $$('.diff-card').forEach((card) => {
      const on = card.dataset.diff === diff;
      card.classList.toggle('is-active', on);
      card.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    const info = CHART.difficulties[diff];
    $('#play-sub').textContent = info.label + ' · ' + info.count + ' ударов';
    const best = getBests()[diff];
    $('#menu-best').textContent = best ? fmtScore(best.score) : '—';
    menuStyle = diff === 'easy' ? 1 : diff === 'normal' ? 3 : 5;
    menuFrame = 0;
    updateMenuDancer(true);
    savePrefs();
    if (withSound) sfxClick();
  }

  function updateMenuDancer(force) {
    if (!force && state !== 'menu') return;
    const src = 'assets/sprites/dance' + menuStyle + '/' + (menuFrame + 1) + '.png';
    if (menuDancer.getAttribute('src') !== src) menuDancer.src = src;
  }

  /* ---------------- notes / track ---------------- */
  function measureHighway() {
    if (!highway || screenGame.hidden) return;
    const hw = highway.getBoundingClientRect();
    const rec = receptorsRoot.firstElementChild;
    if (!rec) return;
    const rr = rec.getBoundingClientRect();
    const center = rr.top + rr.height / 2 - hw.top;
    game.receptorCenter = center;
    const line = $('.hit-line');
    if (line) line.style.top = (center - 1) + 'px';
    const probe = document.createElement('i');
    probe.className = 'note lane-0';
    probe.style.visibility = 'hidden';
    probe.style.transform = 'translate3d(0, -300px, 0)';
    notesLayer.appendChild(probe);
    game.noteH = probe.offsetHeight || 54;
    probe.remove();
  }

  function createNoteEl(note) {
    const el = document.createElement('div');
    el.className = 'note lane-' + note.lane + (note.gold ? ' gold' : '');
    el.style.setProperty('--lane', String(note.lane));
    el.innerHTML = arrowSvg(note.lane);
    notesLayer.appendChild(el);
    note.el = el;
    note.h = el.offsetHeight || game.noteH;
    note.state = 'live';
  }

  function prepareGame(diff) {
    game.diff = diff;
    game.chart = CHART.difficulties[diff];
    game.travel = game.chart.speed;
    game.notes = game.chart.notes.map(([time, lane, gold]) => ({
      time, lane, gold: !!gold, state: 'pending', el: null, h: game.noteH
    }));
    game.total = game.notes.length;
    game.nextSpawn = 0;
    game.score = 0;
    game.combo = 0;
    game.maxCombo = 0;
    game.perfect = 0;
    game.great = 0;
    game.good = 0;
    game.miss = 0;
    game.judged = 0;
    game.flex = 0;
    game.flexActive = false;
    game.flexStart = 0;
    game.flexUntil = 0;
    game.missStreak = 0;
    game.lastMilestone = 0;
    game.danceStyle = 0;
    game.danceFrame = 0;
    game.frameSrc = '';
    game.endTime = Math.min(audio.duration || 999, game.notes[game.notes.length - 1].time + 3.2);
    notesLayer.innerHTML = '';
    app.classList.remove('flex-on');
    $$('.note').forEach((n) => n.remove());
    updateHUD(true);
    updateFlexUI(0);
  }

  function spawnNotes(t) {
    while (game.nextSpawn < game.notes.length && game.notes[game.nextSpawn].time - t < game.travel + 0.12) {
      const n = game.notes[game.nextSpawn++];
      if (n.time - t > -0.35) createNoteEl(n);
      else n.state = 'spawned-late';
    }
  }

  function positionNotes(t) {
    const base = game.receptorCenter;
    const travel = game.travel;
    const maxY = highway.clientHeight + 30;
    for (const n of game.notes) {
      if (!n.el || n.state !== 'live') continue;
      const speed = (base + n.h / 2) / travel;
      const y = (base - n.h / 2) - (n.time - t) * speed;
      if (y < maxY) n.el.style.transform = 'translate3d(0,' + y.toFixed(1) + 'px,0)';
      else n.el.style.transform = 'translate3d(0,' + (maxY + 20) + 'px,0)';
    }
  }

  function checkMisses(t) {
    for (const n of game.notes) {
      if (n.state === 'live' && t > n.time + WINDOWS.good + 0.012) {
        registerMiss(n);
      }
    }
  }

  function liveNotesInLane(lane) {
    const t = audio.currentTime || 0;
    let best = null;
    let bestAbs = Infinity;
    for (const n of game.notes) {
      if (n.lane !== lane || n.state !== 'live') continue;
      const d = n.time - t;
      if (d > 0.205 || d < -0.19) continue;
      const abs = Math.abs(d);
      if (abs < bestAbs) { bestAbs = abs; best = n; }
    }
    return { note: best, diff: bestAbs };
  }

  function pressLane(lane, fromTouch) {
    if (state !== 'playing') return;
    initAudioCtx();
    pulseReceptor(lane);
    const res = liveNotesInLane(lane);
    if (!res.note) {
      if (!fromTouch) sfxClick();
      return;
    }
    hitNote(res.note, res.diff);
  }

  function hitNote(note, diff) {
    if (note.state !== 'live') return;
    const t = audio.currentTime || 0;
    let grade = 'good';
    if (diff <= WINDOWS.perfect) grade = 'perfect';
    else if (diff <= WINDOWS.great) grade = 'great';
    note.state = 'hit';
    game.judged++;
    game[grade]++;
    game.combo++;
    game.missStreak = 0;
    if (game.combo > game.maxCombo) game.maxCombo = game.combo;
    const mult = comboMultiplier();
    const base = grade === 'perfect' ? 300 : grade === 'great' ? 200 : 100;
    let points = base * mult * (game.flexActive ? 2 : 1);
    if (note.gold) points = Math.round(points * 1.8) + 100;
    game.score += Math.round(points);

    if (!game.flexActive) {
      const gain = grade === 'perfect' ? 4.6 : grade === 'great' ? 2.9 : 1.2;
      game.flex = clamp(game.flex + gain + (note.gold ? 4 : 0), 0, 100);
    }

    if (note.el) {
      note.el.classList.add('hit');
      setTimeout(() => { if (note.el) note.el.remove(); }, 240);
    }
    pulseReceptor(note.lane, true);
    showJudgement(grade);
    const c = LANES[note.lane].color;
    burst(note.lane, c, note.gold ? 12 : 7);
    sfxHit(grade, note.gold);
    if (note.gold) {
      showSpeech('ЗОЛОТОЙ ФЛЕКС!', 1100);
      dancer.classList.remove('jump');
      reflow(dancer);
      dancer.classList.add('jump');
      setTimeout(() => dancer.classList.remove('jump'), 460);
    } else {
      dancer.classList.remove('pop');
      reflow(dancer);
      dancer.classList.add('pop');
      setTimeout(() => dancer.classList.remove('pop'), 300);
    }
    if (game.combo === 10 || game.combo === 25 || (game.combo > 0 && game.combo % 50 === 0)) {
      if (game.combo !== game.lastMilestone) {
        game.lastMilestone = game.combo;
        showSpeech(comboPhrase(), 1400);
        sfxFlex();
      }
    }
    updateHUD();
    updateFlexUI(t);
  }

  function registerMiss(note) {
    if (note.state !== 'live') return;
    note.state = 'missed';
    game.judged++;
    game.miss++;
    game.combo = 0;
    game.missStreak++;
    game.flex = clamp(game.flex - 9, 0, 100);
    if (note.el) {
      note.el.classList.add('miss');
      setTimeout(() => { if (note.el) note.el.remove(); }, 280);
    }
    const rec = receptorsRoot.children[note.lane];
    if (rec) {
      rec.classList.remove('miss');
      reflow(rec);
      rec.classList.add('miss');
      setTimeout(() => rec.classList.remove('miss'), 300);
    }
    showJudgement('miss');
    shakeScreen();
    sfxMiss();
    if (game.missStreak === 3) showSpeech('СОБЕРИСЬ, УСАТЫЙ!', 1500);
    updateHUD();
    updateFlexUI(audio.currentTime || 0);
  }

  function comboMultiplier() {
    return 1 + Math.min(6, Math.floor(game.combo / 10)) * 0.25;
  }

  function comboPhrase() {
    const phrases = ['УСЫ В ДЕЛЕ!', 'ВОТ ЭТО ФЛЕКС!', 'ДИНАСТИЯ!', 'ТАНЦУЙ, БРАТ!', 'НЕ ОСТАНАВЛИВАЙСЯ!', 'УСАТАЯ МОЩЬ!', 'КРАСАВА!'];
    return phrases[Math.floor(Math.random() * phrases.length)];
  }

  function pulseReceptor(lane, hit) {
    const rec = receptorsRoot.children[lane];
    if (!rec) return;
    rec.classList.add(hit ? 'hit' : 'pressed');
    setTimeout(() => rec.classList.remove(hit ? 'hit' : 'pressed'), hit ? 170 : 90);
  }

  function showJudgement(grade) {
    const map = { perfect: 'PERFECT', great: 'GREAT', good: 'GOOD', miss: 'МИМО' };
    judgementEl.className = 'judgement ' + grade;
    judgementEl.textContent = map[grade];
    reflow(judgementEl);
    judgementEl.classList.add('show');
    clearTimeout(judgementEl._timer);
    judgementEl._timer = setTimeout(() => judgementEl.classList.remove('show'), 520);
  }

  function burst(lane, color, count) {
    const rec = receptorsRoot.children[lane];
    if (!rec) return;
    const hr = highway.getBoundingClientRect();
    const rr = rec.getBoundingClientRect();
    const cx = rr.left - hr.left + rr.width / 2;
    const cy = rr.top - hr.top + rr.height / 2;
    for (let i = 0; i < count; i++) {
      const p = document.createElement('i');
      p.className = 'particle';
      const ang = Math.random() * Math.PI * 2;
      const dist = 28 + Math.random() * 52;
      p.style.left = cx + 'px';
      p.style.top = cy + 'px';
      p.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      p.style.setProperty('--dy', (Math.sin(ang) * dist - 18).toFixed(1) + 'px');
      p.style.setProperty('--c', color);
      p.style.background = color;
      highway.appendChild(p);
      setTimeout(() => p.remove(), 620);
    }
  }

  function shakeScreen() {
    app.classList.remove('shake');
    reflow(app);
    app.classList.add('shake');
    setTimeout(() => app.classList.remove('shake'), 300);
  }

  /* ---------------- HUD / flex ---------------- */
  function accuracy() {
    if (!game.judged) return 100;
    return ((game.perfect + game.great * 0.75 + game.good * 0.45) / game.judged) * 100;
  }

  function updateHUD(force) {
    scoreEl.textContent = fmtScore(game.score);
    comboEl.textContent = String(game.combo);
    multEl.textContent = 'x' + comboMultiplier().toFixed(1);
    accEl.textContent = fmtAcc(accuracy());
    hudCombo.classList.toggle('hot', game.combo >= 10);
    songCount.textContent = game.judged + ' / ' + game.total;
    if (force) {
      hudCombo.classList.remove('pop');
    }
  }

  function updateFlexUI(t) {
    const active = game.flexActive;
    const remaining = Math.max(0, game.flexUntil - (t || 0));
    if (active) {
      flexFill.style.width = clamp((remaining / FLEX_DURATION) * 100, 0, 100).toFixed(1) + '%';
      flexPct.textContent = '×2 · ' + Math.ceil(remaining) + 'с';
      flexBtn.disabled = true;
      flexBtn.classList.remove('ready');
      flexBtn.classList.add('is-active');
      flexLabel.textContent = 'ФЛЕКС ×2';
      hitHint.textContent = 'УСАТЫЙ ФЛЕКС ×2';
    } else {
      flexFill.style.width = clamp(game.flex, 0, 100).toFixed(1) + '%';
      flexPct.textContent = Math.floor(game.flex) + '%';
      const ready = game.flex >= 100;
      flexBtn.disabled = !ready || state !== 'playing';
      flexBtn.classList.toggle('ready', ready && state === 'playing');
      flexBtn.classList.remove('is-active');
      flexLabel.textContent = 'ФЛЕКС';
      hitHint.textContent = ready ? 'ЖМИ SPACE — ФЛЕКС' : 'ЖМИ В РИТМ';
    }
  }

  function activateFlex() {
    if (state !== 'playing' || game.flexActive || game.flex < 100) {
      if (state === 'playing' && !game.flexActive && game.flex < 100) showToast('Шкала ФЛЕКС ещё не полная', 900);
      return;
    }
    const t = audio.currentTime || 0;
    game.flex = 0;
    game.flexActive = true;
    game.flexStart = t;
    game.flexUntil = t + FLEX_DURATION;
    app.classList.add('flex-on');
    showSpeech('УСАТЫЙ ФЛЕКС!', 1700);
    showToast('ФЛЕКС ×2 · 10 СЕКУНД', 1500);
    sfxFlex();
    updateFlexUI(t);
  }

  function endFlex() {
    if (!game.flexActive) return;
    game.flexActive = false;
    game.flex = 0;
    app.classList.remove('flex-on');
    showToast('ФЛЕКС ОСТЫЛ — КОПИ СНОВА', 1200);
    updateFlexUI(audio.currentTime || 0);
  }

  /* ---------------- character ---------------- */
  function danceSectionAt(t) {
    let sec = CHART.dances[0];
    for (const s of CHART.dances) if (t >= s.t) sec = s;
    return sec;
  }

  function setDancerSrc(src) {
    if (game.frameSrc === src) return;
    game.frameSrc = src;
    dancer.src = src;
  }

  function updateDancer(t) {
    let style, base, frameDur;
    if (game.flexActive) {
      style = 5; base = game.flexStart; frameDur = 0.11;
    } else {
      const sec = danceSectionAt(t);
      style = sec.style; base = sec.t; frameDur = 0.15;
    }
    const frame = Math.floor(Math.max(0, t - base) / frameDur) % 8 + 1;
    if (style !== game.danceStyle || frame !== game.danceFrame) {
      game.danceStyle = style;
      game.danceFrame = frame;
      setDancerSrc('assets/sprites/dance' + style + '/' + frame + '.png');
      danceName.textContent = 'ТАНЕЦ ' + style + ' · ' + DANCE_NAMES[style];
    }
  }

  function beatPulse(t) {
    const period = 60 / 140;
    const idx = Math.floor((t - CHART.meta.offset) / period);
    if (idx !== game._beatIdx) {
      game._beatIdx = idx;
      app.classList.add('beat');
      clearTimeout(beatTimer);
      beatTimer = setTimeout(() => app.classList.remove('beat'), 250);
    }
  }

  /* ---------------- countdown / loop ---------------- */
  function startGame(diff) {
    if (!DIFFS.includes(diff)) diff = selectedDiff;
    initAudioCtx();
    sfxClick();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    state = 'countdown';
    app.dataset.state = 'countdown';
    screenMenu.hidden = true;
    screenGame.hidden = false;
    pauseEl.hidden = true;
    resultsEl.hidden = true;
    countdownEl.hidden = false;
    app.classList.remove('flex-on', 'shake', 'beat', 'muted');
    app.classList.toggle('muted', mute);
    audio.pause();
    audio.currentTime = 0;
    selectDiff(diff, false);
    game.diff = diff;
    prepareGame(diff);
    trackDiff.textContent = game.chart.label;
    timeNow.textContent = '0:00';
    timeTotal.textContent = fmtTime(audio.duration || 150);
    setDancerSrc('assets/sprites/dance1/1.png');
    game.danceStyle = 0;
    game.danceFrame = 0;
    countdownAt = performance.now();
    countdownStage = -1;
    game.songStarted = false;
    clearTimeout(game.goTimer);
    countdownFill.style.width = '0%';
    countdownEl.querySelector('.countdown-kicker').textContent = 'ДИНАСТИЯ НАЧИНАЕТСЯ';
    countdownEl.querySelector('.countdown-tip').textContent = game.chart.label + ' · СТРЕЛКИ / WASD / ТАП';
    requestAnimationFrame(() => {
      measureHighway();
      updateMenuDancer(false);
    });
    startLoop();
  }

  function startLoop() {
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(frame);
  }

  function frame(now) {
    if (state === 'countdown') {
      updateCountdown(now);
      rafId = requestAnimationFrame(frame);
      return;
    }
    if (state !== 'playing') { rafId = 0; return; }
    updatePlay();
    rafId = requestAnimationFrame(frame);
  }

  function updateCountdown(now) {
    const elapsed = (now - countdownAt) / 1000;
    const stage = elapsed < 1 ? 3 : elapsed < 2 ? 2 : elapsed < 3 ? 1 : 0;
    if (stage !== countdownStage) {
      countdownStage = stage;
      countdownNumber.textContent = stage > 0 ? String(stage) : 'ТАНЦУЙ!';
      countdownNumber.classList.toggle('go', stage === 0);
      countdownNumber.classList.remove('tick');
      reflow(countdownNumber);
      countdownNumber.classList.add('tick');
      if (stage > 0) sfxCount(stage); else sfxCount(0);
    }
    countdownFill.style.width = clamp((elapsed / 3.15) * 100, 0, 100).toFixed(1) + '%';
    if (elapsed >= 3.15 && !game.songStarted) {
      game.songStarted = true;
      beginSong();
      game.goTimer = setTimeout(() => { countdownEl.hidden = true; }, 480);
    }
  }

  function beginSong() {
    audio.currentTime = 0;
    state = 'playing';
    app.dataset.state = 'playing';
    lastPlayT = 0;
    game._beatIdx = -999;
    updateFlexUI(0);
    const p = audio.play();
    if (p && p.catch) {
      p.catch(() => {
        state = 'waiting-audio';
        showToast('Нажми на экран, чтобы включить музыку', 5000);
        const retry = () => {
          if (state !== 'waiting-audio') return;
          audio.play().then(() => { state = 'playing'; startLoop(); }).catch(() => {});
        };
        document.addEventListener('pointerdown', retry, { once: true });
      });
    }
  }

  function updatePlay() {
    const t = audio.currentTime || 0;
    if (t < lastPlayT - 1) {
      lastPlayT = t;
    }
    lastPlayT = t;
    spawnNotes(t);
    positionNotes(t);
    checkMisses(t);
    updateDancer(t);
    beatPulse(t);
    updateFlexUI(t);
    if (game.flexActive && t >= game.flexUntil) endFlex();
    const duration = audio.duration || 150;
    progressFill.style.width = clamp((t / duration) * 100, 0, 100).toFixed(2) + '%';
    progressDot.style.left = clamp((t / duration) * 100, 0, 100).toFixed(2) + '%';
    timeNow.textContent = fmtTime(t);
    if (audio.ended || t >= game.endTime) finishGame();
  }

  /* ---------------- pause / finish / menu ---------------- */
  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    app.dataset.state = 'paused';
    audio.pause();
    cancelAnimationFrame(rafId);
    rafId = 0;
    app.classList.remove('beat');
    $('#pause-score').textContent = fmtScore(game.score);
    $('#pause-combo').textContent = String(game.maxCombo);
    $('#pause-acc').textContent = fmtAcc(accuracy());
    pauseEl.hidden = false;
    updateFlexUI(audio.currentTime || 0);
  }

  function resumeGame() {
    if (state !== 'paused') return;
    pauseEl.hidden = true;
    state = 'playing';
    app.dataset.state = 'playing';
    initAudioCtx();
    audio.play().catch(() => {});
    lastPlayT = audio.currentTime || 0;
    startLoop();
  }

  function rankFor(acc, misses) {
    if (acc >= 97 && misses <= 2) return 'S';
    if (acc >= 92) return 'A';
    if (acc >= 84) return 'B';
    if (acc >= 72) return 'C';
    return 'D';
  }

  function finishGame() {
    if (state === 'results') return;
    state = 'results';
    app.dataset.state = 'results';
    audio.pause();
    cancelAnimationFrame(rafId);
    rafId = 0;
    app.classList.remove('flex-on', 'beat');
    const acc = game.judged ? accuracy() : 0;
    const rank = game.judged === 0 ? 'D' : rankFor(acc, game.miss);
    const bests = getBests();
    const old = bests[game.diff];
    const isRecord = game.judged > 0 && game.score > 0 && (!old || game.score > old.score);
    if (isRecord) {
      bests[game.diff] = { score: game.score, acc: Math.round(acc * 10) / 10, combo: game.maxCombo, at: Date.now() };
      writeJson(STORE_BEST, bests);
    }
    const finalBest = getBests()[game.diff];

    $('#rank').textContent = rank;
    $('#result-score').textContent = fmtScore(game.score);
    $('#result-acc').textContent = fmtAcc(acc);
    $('#result-combo').textContent = String(game.maxCombo);
    $('#result-perfect').textContent = String(game.perfect);
    $('#result-great').textContent = String(game.great);
    $('#result-good').textContent = String(game.good);
    $('#result-miss').textContent = String(game.miss);
    $('#result-best').textContent = finalBest ? fmtScore(finalBest.score) : '0';
    $('#new-record').hidden = !isRecord;

    const titles = {
      S: ['КРАСАВА!', 'Усы на месте, династия в восторге.'],
      A: ['УСАТЫЙ ФЛЕКС!', 'Ещё чуть-чуть — и усы снимут шляпу.'],
      B: ['НОРМАЛЬНО!', 'Ритм пойман, но усы просят больше.'],
      C: ['ТАНЕЦ ЗАСЧИТАН', 'Главное — не стоять на месте.'],
      D: ['УСЫ ПОВИСЛИ', 'Попробуй ещё раз — династия верит в тебя.']
    };
    const copy = titles[rank];
    $('#result-title').textContent = copy[0];
    $('#result-sub').textContent = copy[1];
    const pose = rank === 'S' ? 'dance5/6.png' : rank === 'A' ? 'dance5/7.png' : rank === 'B' ? 'dance3/8.png' : rank === 'C' ? 'dance2/1.png' : 'dance4/1.png';
    resultDancer.src = 'assets/sprites/' + pose;

    resultsEl.hidden = false;
    buildConfetti(rank === 'S' ? 70 : rank === 'A' ? 48 : rank === 'B' ? 24 : 0);
    updateMenuBest();
    updateFlexUI(0);
  }

  function buildConfetti(count) {
    confettiEl.innerHTML = '';
    const colors = ['#ff3d9a', '#4be3ff', '#ffc247', '#c6ff45', '#8b5cff', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const p = document.createElement('i');
      p.style.left = (Math.random() * 100).toFixed(1) + '%';
      p.style.setProperty('--c', colors[i % colors.length]);
      p.style.setProperty('--x', (Math.random() * 260 - 130).toFixed(0) + 'px');
      p.style.setProperty('--dur', (2.2 + Math.random() * 2.4).toFixed(2) + 's');
      p.style.setProperty('--delay', (Math.random() * 0.8).toFixed(2) + 's');
      p.style.setProperty('--rot', (Math.random() * 360).toFixed(0) + 'deg');
      p.style.background = colors[i % colors.length];
      confettiEl.appendChild(p);
    }
  }

  function updateMenuBest() {
    const best = getBests()[selectedDiff];
    $('#menu-best').textContent = best ? fmtScore(best.score) : '—';
    buildDifficultyCards();
    selectDiff(selectedDiff, false);
  }

  function goMenu() {
    state = 'menu';
    app.dataset.state = 'menu';
    app.classList.remove('flex-on', 'shake', 'beat');
    audio.pause();
    cancelAnimationFrame(rafId);
    rafId = 0;
    screenGame.hidden = true;
    screenMenu.hidden = false;
    pauseEl.hidden = true;
    resultsEl.hidden = true;
    countdownEl.hidden = true;
    updateMenuBest();
    game.frameSrc = '';
    updateMenuDancer(true);
    updateFlexUI(0);
  }

  /* ---------------- UI events ---------------- */
  function bindEvents() {
    $('#btn-play').addEventListener('click', () => { initAudioCtx(); startGame(selectedDiff); });
    $('#btn-pause').addEventListener('click', pauseGame);
    $('#btn-resume').addEventListener('click', resumeGame);
    $('#btn-restart').addEventListener('click', () => startGame(game.diff));
    $('#btn-menu').addEventListener('click', goMenu);
    $('#btn-again').addEventListener('click', () => startGame(game.diff));
    $('#btn-result-menu').addEventListener('click', goMenu);
    flexBtn.addEventListener('click', activateFlex);
    $('#btn-sound-menu').addEventListener('click', () => toggleMute());
    $('#btn-sound-game').addEventListener('click', () => toggleMute());

    document.addEventListener('keydown', (e) => {
      const code = e.code;
      if (code === 'KeyM') { e.preventDefault(); toggleMute(); return; }
      if (state === 'menu') {
        if (code === 'Enter' || code === 'NumpadEnter') { e.preventDefault(); startGame(selectedDiff); return; }
        if (code === 'ArrowLeft' || code === 'ArrowRight') {
          e.preventDefault();
          const idx = DIFFS.indexOf(selectedDiff);
          const next = (idx + (code === 'ArrowRight' ? 1 : DIFFS.length - 1)) % DIFFS.length;
          selectDiff(DIFFS[next], true);
        }
        return;
      }
      if (state === 'countdown') {
        if (code === 'Escape') goMenu();
        return;
      }
      if (state === 'paused') {
        if (code === 'Escape' || code === 'KeyP') { e.preventDefault(); resumeGame(); }
        return;
      }
      if (state === 'results') {
        if (code === 'Enter' || code === 'NumpadEnter') { e.preventDefault(); startGame(game.diff); }
        if (code === 'Escape') { e.preventDefault(); goMenu(); }
        return;
      }
      if (state !== 'playing') return;
      if (code === 'Escape' || code === 'KeyP') { e.preventDefault(); pauseGame(); return; }
      if (code === 'Space') { e.preventDefault(); if (!e.repeat) activateFlex(); return; }
      const lane = LANES.findIndex((l) => l.key === code || l.alt === code);
      if (lane >= 0) {
        e.preventDefault();
        if (!e.repeat) pressLane(lane, false);
      }
    }, { passive: false });

    document.addEventListener('pointerdown', () => initAudioCtx(), { once: true });
    window.addEventListener('resize', () => {
      if (state === 'playing' || state === 'paused') {
        requestAnimationFrame(measureHighway);
      }
    });
    if (window.ResizeObserver) {
      new ResizeObserver(() => {
        if (state === 'playing' || state === 'paused') measureHighway();
      }).observe(highway);
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state === 'playing') pauseGame();
    });
    audio.addEventListener('ended', () => {
      if (state === 'playing') finishGame();
    });
    audio.addEventListener('error', () => {
      showToast('Не удалось загрузить трек. Проверь assets/dinastija.mp3', 5000);
    });
  }

  function init() {
    buildScenery();
    buildReceptors();
    buildDifficultyCards();
    selectDiff(selectedDiff, false);
    app.classList.toggle('muted', mute);
    bindEvents();
    audio.load();
    setInterval(() => {
      if (state !== 'menu' || document.hidden) return;
      menuFrame = (menuFrame + 1) % 8;
      updateMenuDancer(false);
    }, 150);
    // preload sprites so the dancer never flashes
    for (let s = 1; s <= 5; s++) {
      for (let f = 1; f <= 8; f++) {
        const img = new Image();
        img.src = 'assets/sprites/dance' + s + '/' + f + '.png';
      }
    }
    for (let f = 1; f <= 6; f++) {
      const img = new Image();
      img.src = 'assets/sprites/idle/' + f + '.png';
    }
    window.SOSIK = {
      start: (d) => startGame(d || selectedDiff),
      finish: () => finishGame(),
      menu: () => goMenu(),
      select: (d) => selectDiff(d, false),
      toggleMute,
      game,
      get state() { return state; },
      chart: CHART
    };
  }

  init();
})();

