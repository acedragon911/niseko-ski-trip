// Each pair of silent clips lasts 1.6 s of source time, encoded at ¼ speed.
// Tip positions [left x, y, right x, y] sampled every 0.1 s on a 512 × 289 frame.
(() => {
  const turns = {
    1328: {start: 8076, tips: [
      [265,89,326,107], [262,93,316,108], [238,93,298,110], [214,99,278,114],
      [202,107,262,116], [206,115,253,116], [215,119,247,114], [215,119,240,110],
      [206,117,224,108], [195,119,220,115], [180,123,226,123], [173,124,245,117],
      [178,120,258,111], [188,116,257,104], [189,111,244,99], [182,107,238,92],
    ]},
    1344: {start: 8236, tips: [
      [222,64,307,105], [228,60,311,99], [230,61,311,96], [233,66,306,96],
      [228,69,298,98], [228,77,306,103], [227,80,322,110], [221,80,323,109],
      [212,93,310,103], [213,109,291,107], [198,112,272,111], [190,122,256,122],
      [188,125,254,124], [178,116,254,116], [165,104,256,101], [164,97,255,88],
    ]},
    1458: {start: 8976, tips: [
      [229,39,320,64], [232,38,320,61], [248,41,310,55], [241,39,292,50],
      [212,39,280,52], [202,44,272,53], [216,52,261,57], [222,63,246,63],
      [214,70,233,67], [194,73,232,67], [177,76,244,73], [172,75,255,70],
      [176,65,270,60], [185,58,275,56], [190,53,272,51], [187,47,268,42],
    ]},
    1502: {start: 9017, tips: [
      [270,81,301,82], [266,73,304,75], [250,58,306,69], [234,50,302,68],
      [222,55,300,72], [206,62,290,81], [198,72,268,87], [206,84,236,97],
      [204,93,217,108], [192,98,211,104], [176,100,216,95], [168,94,217,86],
      [168,88,232,75], [172,85,251,65], [176,82,264,64], [185,84,264,72],
    ]},
  };
  const review = document.getElementById('face-turns');
  const choose = [...review.querySelectorAll('[data-clip]')];
  const captions = review.querySelectorAll('#turn-caption > div');
  const slider = review.querySelector('input');
  const bar = review.querySelector('.playbar');
  const error = review.querySelector('[role=alert]');
  const films = [...review.querySelectorAll('.pair > div')].map(panel => ({
    video: panel.querySelector('video'),
    pins: panel.querySelectorAll('.stage i'),
    clock: panel.querySelector('output')
  }));
  const [left, right] = films;
  const fps = 15;
  const focusFrame = 48;
  let atPoster = true;
  let animation = 0;
  let generation = 0;

  function mark(film, frame) {
    const {tips, start} = turns[film.clip];
    // Six output frames correspond to one tenth of a second in the source.
    const sample = Math.min(frame / 6, tips.length - 1);
    const a = tips[Math.floor(sample)], b = tips[Math.ceil(sample)];
    const coords = a.map((v, i) => v + (b[i] - v) * (sample % 1));
    film.pins.forEach((pin, i) => {
      pin.style.left = coords[2*i] / 512 * 100 + '%';
      pin.style.top = coords[2*i + 1] / 289 * 100 + '%';
    });
    const t = start + Math.round(frame / 6);
    film.clock.textContent = Math.floor(t/600) + ':' + ((t%600)/10).toFixed(1).padStart(4, '0');
  }
  function draw(frame) {
    slider.value = frame;
    films.forEach(film => mark(film, frame));
    slider.setAttribute('aria-valuetext', left.clock.textContent + ' / ' + right.clock.textContent);
  }
  function pause() {
    generation++;
    cancelAnimationFrame(animation);
    bar.classList.remove('pause');
    films.forEach(({video}) => video.pause());
  }
  function seek(frame) {
    atPoster = false;
    for (const {video,clip} of films) {
      if (!video.hasAttribute('src')) {
        video.preload = 'auto';
        video.src = 'media/clips/turn-' + clip + '.mp4';
      }
      video.currentTime = frame / fps;
    }
    draw(frame);
  }
  function tick() {
    const seconds = left.video.currentTime;
    if (!right.video.seeking && Math.abs(seconds - right.video.currentTime) > 0.1) {
      right.video.currentTime = seconds;
    }
    draw(Math.min(95, Math.round(seconds * fps)));
    animation = requestAnimationFrame(tick);
  }
  function selectClip(index) {
    pause();
    error.hidden = true;
    choose.forEach((button,i) => {
      button.setAttribute('aria-pressed', String(i === index));
      captions[i].hidden = i !== index;
    });
    left.clip = choose[index].dataset.clip;
    right.clip = '1344';
    for (const film of films) {
      const video = film.video;
      video.poster = 'media/frames/turn-' + film.clip + '.jpg';
      if (video.hasAttribute('src')) {
        video.removeAttribute('src');
        video.load();
      }
    }
    atPoster = true;
    draw(focusFrame);
  }
  choose.forEach((button,i) => button.addEventListener('click', () => selectClip(i)));
  slider.addEventListener('input', () => { pause(); seek(slider.valueAsNumber); });
  bar.querySelector('.freeze').addEventListener('click', () => {
    pause();
    seek(focusFrame);
    atPoster = true;
  });
  bar.querySelector('.toggle').addEventListener('click', async () => {
    if (bar.classList.contains('pause')) return pause();
    error.hidden = true;
    const session = ++generation;
    bar.classList.add('pause');
    if (atPoster || slider.valueAsNumber === 95) seek(0);
    try {
      await Promise.all(films.map(({video}) => video.play()));
      if (session === generation) tick();
    } catch (e) {
      if (session !== generation) return;
      pause();
      error.hidden = false;
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) pause();
  });
  observer.observe(review.querySelector('figure'));
  selectClip(0);

  const boxes = [...document.querySelectorAll('.drills input')];
  const reset = document.getElementById('clear-laps');
  const count = document.getElementById('completed');
  const key = 'niseko.turns.laps';
  function progress() {
    const checked = boxes.filter(box => box.checked).length;
    count.textContent = checked + ' / ' + boxes.length;
    reset.disabled = !checked;
    try { localStorage.setItem(key, JSON.stringify(boxes.map(box => box.checked))); } catch {}
  }
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(key)) || []; } catch {}
  boxes.forEach((box, i) => {
    box.checked = saved[i] === true;
    box.addEventListener('change', progress);
  });
  reset.addEventListener('click', () => {
    boxes.forEach(box => { box.checked = false; });
    progress();
  });
  progress();
})();
