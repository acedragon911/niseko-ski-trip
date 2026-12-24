// Page behaviour: players for every animation, tick boxes, language switch.
(() => {
  'use strict';
  const E = window.SkiEngine, html = document.documentElement;
  const lang = () => (html.dataset.lang === 'zh' ? 'zh' : 'en');
  const t = (en, zh) => (lang() === 'zh' ? zh : en);
  const two = (en, zh) => `<span lang="en">${en}</span><span lang="zh">${zh}</span>`;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const players = [];

  function player(root) {
    const scene = window.SkiScenes[root.dataset.scene], cues = JSON.parse(root.querySelector('script').textContent);
    const id = root.dataset.scene, baked = [];
    const frames = m => baked[m] || (baked[m] = E.bake(scene, m));
    const describe = root.querySelector('figcaption').id;
    const ui = document.createElement('div');
    ui.innerHTML =
      `<div class="modes" role="group" aria-label="Right way or mistake / 正确或常见错误">${scene.modes.map((m, i) => `<button type="button" data-mode="${i}" class="${i && !/preview/.test(m[0]) ? 'no' : 'yes'}" aria-pressed="${!i}">${two(m[0], m[1])}</button>`).join('')}</div>
      <canvas role="img" aria-describedby="${describe}"></canvas>
      <ol class="phases" aria-hidden="true">${scene.phases.map(p => `<li>${two(p[0], p[1])}</li>`).join('')}</ol>
      <p class="cue"></p>
      <div class="playbar">
        <button type="button" class="toggle"><span class="play-text">${two('Play', '播放')}</span><span class="pause-text">${two('Pause', '暂停')}</span></button>
        <input type="range" min="0" max="1000" value="0" step="5" aria-label="Scrub the animation / 拖动查看动作">
        <button type="button" class="slow" aria-pressed="false">${two('Slow', '慢放')}</button>
      </div>`;
    root.prepend(...ui.childNodes);
    const canvas = root.querySelector('canvas'), slider = root.querySelector('input'), toggle = root.querySelector('.toggle'), slow = root.querySelector('.slow');
    const list = [...root.querySelectorAll('.phases li')], cue = root.querySelector('.cue'), modeButtons = [...root.querySelectorAll('.modes button')];
    const P = {id, k: scene.key, mode: 0, seen: false, wants: !reduced.matches, slow: false, hold: 0, started: false};
    let shown = '';
    P.draw = () => {
      const other = scene.compare ? frames(P.mode ? 0 : 1) : null;
      E.render(canvas, {scene, frames: frames(P.mode), other, k: P.k, mode: P.mode, t, lang: lang()});
      const ph = scene.phaseAt(Math.min(P.k, .9999) * scene.dur, P.mode), names = (P.mode && scene.slips) || scene.phases, name = names[ph], key = [ph, P.mode, lang()].join();
      if (key !== shown) {
        shown = key;
        list.forEach((li, i) => { li.classList.toggle('on', i === ph); li.hidden = !names[i]; if (names[i]) li.innerHTML = two(...names[i]); });
        const c = cues[P.mode][Math.min(ph, cues[P.mode].length - 1)];
        cue.textContent = lang() === 'zh' ? c[1] : c[0];
        canvas.setAttribute('aria-label', `${root.dataset[lang()]} · ${t(...scene.modes[P.mode])} · ${t(...name)}`);
      }
      slider.value = Math.round(P.k * 1000);
      slider.setAttribute('aria-valuetext', `${t(...name)}, ${Math.round(P.k * 100)}%`);
    };
    P.running = () => P.wants && P.seen && !document.hidden;
    P.state = () => { root.classList.toggle('playing', P.wants); wake(); };
    P.step = dt => {
      if (P.hold > 0) { P.hold -= dt; if (P.hold <= 0) P.k = 0; else return; }
      P.k += dt * (P.slow ? .3 : .75) / scene.dur * (scene.slowest ? .5 : 1);
      if (P.k >= 1) { P.k = 1; P.hold = .9; }
      P.draw();
    };
    P.see = on => {
      P.seen = on;
      if (on && P.wants && !P.started) { P.started = true; P.k = 0; }
      if (on) P.draw();
      wake();
    };
    toggle.addEventListener('click', () => { P.wants = !P.wants; if (P.wants && P.k >= 1) { P.k = 0; P.hold = 0; } P.started = true; P.state(); });
    slow.addEventListener('click', () => { P.slow = !P.slow; slow.setAttribute('aria-pressed', P.slow); });
    slider.addEventListener('input', () => { P.wants = false; P.hold = 0; P.k = slider.value / 1000; P.state(); P.draw(); });
    modeButtons.forEach((b, i) => b.addEventListener('click', () => { P.mode = i; modeButtons.forEach((x, j) => x.setAttribute('aria-pressed', i === j)); P.draw(); }));
    if ('ResizeObserver' in window) new ResizeObserver(() => P.draw()).observe(canvas);
    P.canvas = canvas; P.root = root; P.state(); P.draw(); players.push(P); root.player = P;
  }

  // One clock for the whole page; it stops when nothing on screen is playing.
  let frame = 0, last = 0;
  const tick = now => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const live = players.filter(p => p.running()); live.forEach(p => p.step(dt));
    frame = live.length ? requestAnimationFrame(tick) : 0;
  };
  const wake = () => { if (!frame && players.some(p => p.running())) { last = performance.now(); frame = requestAnimationFrame(tick); } };
  document.querySelectorAll('.anim').forEach(player);
  const watch = new IntersectionObserver(es => es.forEach(e => e.target.closest('.anim').player.see(e.isIntersecting)), {threshold: .35});
  players.forEach(p => watch.observe(p.canvas));
  document.addEventListener('visibilitychange', wake);
  reduced.addEventListener('change', () => { if (reduced.matches) players.forEach(p => { p.wants = false; p.state(); }); });

  // ---- ticks, kept on this device ----
  const KEY = 'niseko.course.done', boxes = [...document.querySelectorAll('.done input')], reset = document.getElementById('reset');
  let done = [];
  try { done = JSON.parse(localStorage.getItem(KEY)) || []; } catch {}
  if (!Array.isArray(done)) done = [];
  function progress() {
    const n = boxes.filter(b => b.checked).length, bar = document.querySelector('.progress'), pct = Math.round(n / boxes.length * 100);
    document.querySelectorAll('[data-n]').forEach(e => { e.textContent = {done: n, total: boxes.length, pct: pct + '%'}[e.dataset.n]; });
    bar.setAttribute('aria-valuemax', boxes.length); bar.setAttribute('aria-valuenow', n); bar.firstElementChild.style.width = pct + '%';
    boxes.forEach(b => document.querySelectorAll(`[href="#${b.value}"]`).forEach(a => {
      a.classList.toggle('ticked', b.checked);
      const mark = a.querySelector('.mark'); if (mark) mark.innerHTML = b.checked ? two('done', '已完成') : '';
    }));
    reset.disabled = !n;
  }
  boxes.forEach(b => {
    b.checked = done.includes(b.value);
    b.addEventListener('change', () => { try { localStorage.setItem(KEY, JSON.stringify(boxes.filter(x => x.checked).map(x => x.value))); } catch {} progress(); });
  });
  reset.addEventListener('click', () => { boxes.forEach(b => { b.checked = false; }); try { localStorage.removeItem(KEY); } catch {} progress(); });
  progress();

  // ---- language ----
  function setLang(l) {
    html.dataset.lang = l; html.lang = l === 'zh' ? 'zh-CN' : 'en';
    try { localStorage.setItem('lang', l); } catch {}
    document.title = t('Ski refresher course · Niseko', '滑雪复习课 · 二世古');
    document.querySelectorAll('.langtog button').forEach(b => b.setAttribute('aria-pressed', b.dataset.set === l));
    players.forEach(p => p.draw());
  }
  document.querySelectorAll('.langtog button').forEach(b => b.addEventListener('click', () => setLang(b.dataset.set)));
  setLang(lang());
})();
