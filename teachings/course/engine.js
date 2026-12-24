// One skier model, three cameras.
//
// Every lesson describes the same few numbers over time (heading, wedge, edge angle, weight,
// body position). This file turns them into a 3D stick-and-volume skier on a tilted snow plane
// and draws that skier from above, from behind or from the side, so the views always agree.
//
// Snow-plane axes: X = across the hill (screen right from above), Y = straight down the fall
// line (screen down), Z = away from the snow. Heading 0 = down the fall line, +90° = screen right.
// Edge, lean and roll are positive when tipped towards the skier's right.
window.SkiEngine = (() => {
  'use strict';
  const RAD = Math.PI / 180, G = 9.81;
  const {sin, cos, abs, min, max, hypot, sqrt, PI} = Math;
  const clamp = (v, a, b) => max(a, min(b, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const fwd = h => [sin(h), cos(h), 0];
  const right = h => [-cos(h), sin(h), 0]; // facing down the hill, your right hand is screen left
  const UP = [0, 0, 1];

  const C = {
    snow: '#EEF3FA', snowFlat: '#E3E7ED', cord: '#DCE5F1', track: '#A9BAD3', ink: '#0F1E3A', soft: '#4A5872',
    ski: '#1B2B4B', skiFar: '#66758F', edge: '#E2570F', press: '226,87,15', jacket: '#2450B8', jacketDark: '#18388A',
    pants: '#2B3650', pantsFar: '#59657E', boot: '#E9B52C', bootFar: '#C7A150', skin: '#F0C9A4', helmet: '#0F1E3A',
    ok: '#17663D', bad: '#B43C0C', gold: '#A16207', sky: '#CFE0F3', tree: '#5F7F7B'
  };
  const SKI = {tail: -.76, tip: .92};
  const PROFILE = [[-.76, .062], [-.7, .07], [-.35, .058], [0, .05], [.4, .06], [.7, .078], [.82, .066], [.9, .03], [.92, 0]];

  const DEFAULTS = {
    psi: 0,      // direction of travel, degrees
    phi: null,   // direction the body and skis point (defaults to psi)
    w: 0,        // wedge: each ski turned in by this much
    stance: null, eL: 0, eR: 0,
    bal: 0,      // -1 all weight on the right foot, +1 all on the left
    drag: 0,     // extra slowing while the edges bite late in the turn
    mag: 1,      // how hard the snow is pushing back
    lean: 0, roll: 0, h: .84, a: 17, pitch: 34, yaw: null, lead: 0,
    poleL: 0, poleR: 0, touchL: false, touchR: false, handBackL: 0, handBackR: 0, armsOut: 0,
    gaze: null, headDown: 0, v: null, slip: null
  };

  // Integrate the path once. Speed comes from gravity, friction, air and skidding, so a turn that
  // finishes across the hill really does slow the skier down.
  function bake(scene, mode) {
    const N = 420, dt = scene.dur / N, slope = (scene.slope || 11) * RAD, out = [];
    let x = 0, y = 0, v = scene.v0 || 3.2;
    for (let i = 0; i <= N; i++) {
      const p = Object.assign({}, DEFAULTS, scene.pose(i * dt, mode));
      if (p.phi === null) p.phi = p.psi;
      if (p.yaw === null) p.yaw = p.phi * .62;
      if (p.v !== null) v = p.v;
      const psi = p.psi * RAD, side = abs(sin((p.phi - p.psi) * RAD));
      p.x = x; p.y = y; p.speed = v;
      out.push(p);
      x += v * sin(psi) * dt; y += v * cos(psi) * dt;
      if (p.v === null) {
        const wedge = sin(p.w * RAD) * (.6 + max(abs(p.eL), abs(p.eR)) / 18);
        v += (G * sin(slope) * cos(psi) - .3 - .022 * v * v - 1.3 * side - .9 * wedge - p.drag) * dt;
        v = max(.25, v);
      }
    }
    out.box = out.reduce((b, p) => [min(b[0], p.x), min(b[1], p.y), max(b[2], p.x), max(b[3], p.y)], [0, 0, 0, 0]);
    out.vmax = out.reduce((m, p) => max(m, p.speed), 0);
    return out;
  }

  function at(frames, k) {
    const f = clamp(k, 0, 1) * (frames.length - 1), i = Math.floor(f), a = frames[i], b = frames[min(i + 1, frames.length - 1)], r = f - i;
    if (!r) return a;
    const o = {};
    for (const key in a) o[key] = typeof a[key] === 'number' && typeof b[key] === 'number' ? mix(a[key], b[key], r) : a[key];
    return o;
  }

  // ---- the skier, in snow-plane metres ----
  function skier(p, px, py) {
    const phi = p.phi * RAD, F = fwd(phi), R = right(phi), base = [px, py, 0], w = p.w * RAD;
    // Feet widen with the wedge so the tips stay close without crossing.
    const stance = p.stance !== null ? p.stance : max(.36, .14 + 2 * SKI.tip * sin(w));
    const foot = side => { // side: -1 left, +1 right
      const e = (side < 0 ? p.eL : p.eR) * RAD, hd = phi + side * w, f = fwd(hd), r = right(hd);
      const up = add([0, 0, cos(e)], r, sin(e)), lat = add([r[0] * cos(e), r[1] * cos(e), 0], UP, -sin(e));
      // lead > 0 puts the right foot ahead
      const c = add(add(add(base, R, side * stance / 2), F, side * p.lead / 2), UP, .06 * abs(sin(e)));
      const share = clamp(.5 - side * p.bal / 2, .04, .96);
      const ankle = add(add(c, up, .12), f, -.03);
      const a = p.a * RAD, shin = add([up[0] * cos(a), up[1] * cos(a), up[2] * cos(a)], f, sin(a));
      return {side, e, hd, f, r, up, lat, c, share, ankle, shin, knee: add(ankle, shin, .41)};
    };
    const L = foot(-1), Rt = foot(1), out = p.bal >= 0 ? L : Rt;
    // Hips: height and sideways lean are chosen, fore-aft follows from the length of the thigh.
    const mid = add(add(base, UP, .1), R, clamp(-p.bal, -1, 1) * stance * .12);
    const hz = p.h, hl = Math.tan(p.lean * RAD) * hz * .86;
    const rel = [out.knee[0] - mid[0], out.knee[1] - mid[1], 0], kf = dot(rel, F), kl = dot(rel, R), kz = out.knee[2];
    const back = sqrt(max(.004, .43 * .43 - (hz - kz) ** 2 - min(.12, (hl - kl) ** 2) * .5));
    const hip = add(add([mid[0], mid[1], hz], R, hl), F, kf - back);
    const yaw = p.yaw * RAD, TF = fwd(yaw), TR = right(yaw), ro = p.roll * RAD, pi = p.pitch * RAD;
    const BF = fwd(mix(phi, yaw, .3)); // bend forward mostly along the skis
    const spine = add(add([0, 0, cos(ro) * cos(pi)], TR, sin(ro)), BF, sin(pi));
    const neck = add(hip, spine, .5), acr = add([TR[0] * cos(ro), TR[1] * cos(ro), 0], UP, -sin(ro) * .8);
    const head = add(add(neck, [spine[0] * .6, spine[1] * .6, max(spine[2], .8)], .19), TF, .03 + .05 * p.headDown);
    if (p.headDown) head[2] -= .05 * p.headDown;
    const arm = side => {
      const hb = side < 0 ? p.handBackL : p.handBackR, swing = side < 0 ? p.poleL : p.poleR, touch = side < 0 ? p.touchL : p.touchR;
      const sh = add(neck, acr, side * .2);
      const hand = add(add([hip[0], hip[1], hip[2] + .12 + .06 * p.armsOut], TF, .44 - .62 * hb + .05 * swing), TR, side * (.36 + .22 * p.armsOut + .06 * hb));
      const elbow = add(add(add(sh, hand, 1).map(v => v / 2), UP, -.1), TR, side * .08);
      const grip = add(add(add(hand, TF, mix(-.52, .34, swing)), TR, side * mix(.12, .2, swing)), UP, -hand[2]);
      grip[2] = touch ? 0 : mix(.12, .07, swing);
      return {side, sh, elbow, hand, tip: grip, touch};
    };
    const com = add(hip, spine, .26);
    // Where the weight lands along the ski, measured from the middle of the foot.
    const cop = dot(add(com, base, -1), F) - .01;
    return {p, base, F, R, TF, TR, L, Rt, hip, neck, head, spine, acr, arms: [arm(-1), arm(1)], com, cop, stance, hipL: add(hip, R, -.11), hipR: add(hip, R, .11)};
  }

  const skiOutline = f => {
    const pts = [];
    const put = (s, hw) => {
      const rise = s > .72 ? (s - .72) * .42 : 0;
      pts.push(add(add(add(f.c, f.f, s), f.lat, hw * 1.18), f.up, rise));
    };
    PROFILE.forEach(([s, hw]) => put(s, hw));
    [...PROFILE].reverse().forEach(([s, hw]) => put(s, -hw));
    return pts;
  };
  const skiPoint = (f, s, lat = 0) => add(add(f.c, f.f, s), f.lat, lat);

  // ---- drawing helpers ----
  function poly(ctx, pts, fill, stroke, lw) {
    if (pts.length < 2 || pts.some(p => !p)) return;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }
  function line(ctx, pts, color, lw, dash) {
    if (pts.some(p => !p)) return;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = ctx.lineJoin = 'round';
    ctx.setLineDash(dash || []); ctx.stroke(); ctx.setLineDash([]);
  }
  function disc(ctx, p, r, fill, stroke, lw) {
    if (!p) return;
    ctx.beginPath(); ctx.arc(p[0], p[1], max(.1, r), 0, PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }
  function label(ctx, text, x, y, o = {}) {
    const size = o.size || 12;
    ctx.font = `${o.weight || 650} ${size}px Inter,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const tw = ctx.measureText(text).width, pad = o.bare ? 0 : 5;
    let left = o.align === 'center' ? x - tw / 2 - pad : o.align === 'right' ? x - tw - pad * 2 : x;
    if (o.box) left = clamp(left, o.box[0] + 3, max(o.box[0] + 3, o.box[0] + o.box[2] - tw - pad * 2 - 3));
    if (!o.bare) {
      ctx.fillStyle = o.bg || 'rgba(255,255,255,.9)';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(left, y - size * .8, tw + pad * 2, size * 1.6, 5) : ctx.rect(left, y - size * .8, tw + pad * 2, size * 1.6); ctx.fill();
    }
    ctx.fillStyle = o.color || C.ink; ctx.fillText(text, left + pad, y + .5);
  }
  function arrow(ctx, a, b, color, lw = 2) {
    if (!a || !b) return;
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]), h = 4 + lw * 2;
    line(ctx, [a, [b[0] - cos(t) * h * .6, b[1] - sin(t) * h * .6]], color, lw);
    poly(ctx, [b, [b[0] - h * cos(t - .45), b[1] - h * sin(t - .45)], [b[0] - h * cos(t + .45), b[1] - h * sin(t + .45)]], color);
  }

  // Both feet leave their own track; it widens as the ski skids across its direction of travel.
  function tracks(frames, k, scale, ox, oy) {
    const end = clamp(k, 0, 1) * (frames.length - 1), res = [[], []];
    for (let i = 0; i <= end; i += 3) {
      const p = frames[i], s = skier(p, ox + p.x * scale, oy + p.y * scale);
      const n = [cos(p.psi * RAD), -sin(p.psi * RAD), 0];
      [s.L, s.Rt].forEach((f, j) => {
        const wide = max(.035, .85 * abs(sin(f.hd - p.psi * RAD)));
        const c = add(f.c, f.f, .05); c[2] = 0;
        res[j].push([add(c, n, wide / 2), add(c, n, -wide / 2), wide, max(abs(f.e) / RAD / 25, .25)]);
      });
    }
    return res;
  }
  function drawTracks(ctx, tr, project) {
    for (const t of tr) for (let i = 1; i < t.length; i++) {
      const q = [project(t[i - 1][0]), project(t[i][0]), project(t[i][1]), project(t[i - 1][1])];
      if (q.some(p => !p)) continue;
      ctx.globalAlpha = t[i][2] < .09 ? .95 : clamp(.62 - t[i][2] * .32, .26, .6);
      poly(ctx, q, t[i][2] < .09 ? '#7F95B5' : C.track, t[i][2] < .09 ? '#7F95B5' : C.track, t[i][2] < .09 ? 1.3 : .6);
    }
    ctx.globalAlpha = 1;
  }
  function drawSki(ctx, f, project, o) {
    poly(ctx, skiOutline(f).map(project), o.far ? C.skiFar : C.ski, 'rgba(255,255,255,.75)', o.thin ? .5 : .9);
    const deg = f.e / RAD;
    if (abs(deg) > 3) { // the edge that is biting
      const s = deg > 0 ? 1 : -1;
      line(ctx, [-.66, -.3, .05, .4, .72].map(v => project(skiPoint(f, v, s * .066))), C.edge, clamp(abs(deg) / 9, 1, 3) * (o.edge || 1));
    }
  }
  const pressR = (f, p) => (.07 + .27 * f.share * p.mag);

  // ---- camera: from above ----
  function above(ctx, box, S, o) {
    const [bx, by, bh] = [box[0], box[1], box[3]], bw = box[2], chart = o.speed ? min(210, bw * .42) : 0, pw = bw - chart, {frames, k, scene, mode, t, lang} = S;
    const p = at(frames, k), flat = scene.flat;
    ctx.fillStyle = flat ? C.snowFlat : C.snow; ctx.fillRect(bx, by, bw, bh);
    const follow = o.follow, unit = follow ? min(bw / 2.6, bh / 2.95) : clamp(min(pw / 4.6, bh / 7.4), 26, 46) * (o.zoom || 1);
    const b = frames.box, m = .95;
    const wide = max(.01, b[2] - b[0]), tall = max(.01, b[3] - b[1]);
    const ps = follow ? .62 : min(o.maxScale || 9, (pw / unit - m * 2) / wide, (bh / unit - (o.pad || 2.3)) / tall);
    const project = follow
      ? q => [bx + bw / 2 + (q[0] - p.x * ps) * unit, by + bh * .47 + (q[1] - p.y * ps) * unit]
      : q => [bx + pw / 2 + (q[0] - (b[0] + b[2]) / 2 * ps) * unit, by + (o.top || .95) * unit + (q[1] - b[1] * ps) * unit];
    // corduroy runs down the fall line
    const step = .3 * unit, off = follow ? ((-p.x * ps * unit) % step) : 0;
    ctx.globalAlpha = flat ? .4 : 1;
    for (let x = bx + (bw / 2 + off) % step; x < bx + bw; x += step) line(ctx, [[x, by], [x, by + bh]], C.cord, 1);
    ctx.globalAlpha = 1;
    if (o.edgePoles) for (let y = by + 22; y < by + bh; y += 64) {
      line(ctx, [[bx + bw - 13, y], [bx + bw - 13, y + 15]], C.edge, 4); line(ctx, [[bx + 13, y + 30], [bx + 13, y + 45]], C.edge, 4);
    }
    // fall-line arrow
    const ax = bx + 15 + (o.edgePoles ? 14 : 0);
    arrow(ctx, [ax, by + bh - 64], [ax, by + bh - 20], C.soft, 2);
    label(ctx, t('Fall line', '滚落线'), ax + 7, by + bh - 28, {size: 11, color: C.soft, bg: 'rgba(238,243,250,.8)'});
    if (!follow) { // the way ahead, faintly
      const ahead = []; for (let i = Math.floor(k * (frames.length - 1)); i < frames.length; i += 6) ahead.push(project([frames[i].x * ps, frames[i].y * ps, 0]));
      if (ahead.length > 1) line(ctx, ahead, '#A3B2C9', 1.8, [2, 7]);
    }
    drawTracks(ctx, tracks(frames, k, ps, 0, 0), project);
    if (o.marks) o.marks({ctx, frames, k, project, ps, unit, mode, t, box, label: (...a) => label(ctx, ...a), disc: (...a) => disc(ctx, ...a), line: (...a) => line(ctx, ...a), C, at, skier});
    // pole-touch marks
    const seen = Math.floor(k * (frames.length - 1));
    for (let i = 1; i <= seen; i++) ['touchL', 'touchR'].forEach((key, j) => {
      if (frames[i][key] && !frames[i - 1][key]) {
        const s = skier(frames[i], frames[i].x * ps, frames[i].y * ps), q = project(s.arms[j].tip);
        disc(ctx, q, 4, '#fff', C.gold, 2.4);
      }
    });
    const s = skier(p, p.x * ps, p.y * ps);
    if (p.gaze !== null && o.gaze) {
      const h = project(add(s.head, UP, -s.head[2])), g = p.gaze.angle * RAD, len = p.gaze.len * unit;
      ctx.beginPath(); ctx.moveTo(h[0], h[1]);
      ctx.arc(h[0], h[1], len, PI / 2 - g - .24, PI / 2 - g + .24); ctx.closePath();
      ctx.fillStyle = 'rgba(233,181,44,.38)'; ctx.fill();
    }
    [s.L, s.Rt].forEach(f => drawSki(ctx, f, project, {edge: follow ? 1.7 : .9}));
    [s.L, s.Rt].forEach(f => disc(ctx, project(f.c), pressR(f, p) * unit, `rgba(${C.press},${.3 + .35 * f.share})`, `rgba(${C.press},.95)`, 1.2));
    if (follow || o.gaps) gaps(ctx, s, project, unit, t, box);
    // body: small and see-through so the feet stay readable
    ctx.globalAlpha = follow ? .3 : .74;
    s.arms.forEach(a => {
      line(ctx, [a.sh, a.elbow, a.hand].map(project), C.jacketDark, .1 * unit);
      line(ctx, [a.hand, a.tip].map(project), C.ink, max(1.2, .028 * unit));
    });
    line(ctx, [add(s.neck, s.acr, -.17), add(s.neck, s.acr, .17)].map(project), C.jacket, .2 * unit);
    disc(ctx, project(s.head), .115 * unit, C.helmet, '#fff', 1);
    const nose = add(s.head, s.TF, .12); disc(ctx, project(nose), .045 * unit, C.boot);
    ctx.globalAlpha = 1;
    if (o.outside !== false && abs(p.bal) > .22 && !follow) {
      const f = (o.outsideOf ? o.outsideOf(p) : (p.turn > 0 ? 'L' : p.turn < 0 ? 'R' : null));
      if (f) {
        const g = f === 'L' ? s.L : s.Rt, q = project(add(g.c, g.r, g.side * .62));
        if (q[0] < bx + 48 || q[0] > bx + pw - 48) q[1] -= 30; // no room beside the ski: sit above it
        if (q[0] < bx + 110 && q[1] > by + bh - 60) q[1] = by + bh - 78; // keep clear of the fall-line label
        label(ctx, t('outside', '外侧板'), q[0], q[1], {size: 11, color: C.bad, align: g.r[0] * g.side > 0 ? 'left' : 'right', box: [bx, by, pw, bh]});
      }
    }
    if (o.speed) speedChart(ctx, box, S, p);
  }

  function gaps(ctx, s, project, unit, t, box) {
    const pair = (v, name) => {
      const a = project(skiPoint(s.L, v)), b = project(skiPoint(s.Rt, v)), narrow = hypot(a[0] - b[0], a[1] - b[1]) / unit < s.stance * .72;
      const col = narrow && v > 0 ? C.bad : C.ok;
      line(ctx, [a, b], col, 3, v > 0 ? null : [5, 4]); disc(ctx, a, 3.6, col); disc(ctx, b, 3.6, col);
      label(ctx, name, (a[0] + b[0]) / 2, v > 0 ? max(a[1], b[1]) + 20 : min(a[1], b[1]) - 20, {size: 11.5, align: 'center', color: col, box});
    };
    pair(.82, t('gap at the tips', '板尖间距')); pair(-.7, t('gap at the tails', '板尾间距'));
  }

  function speedChart(ctx, box, S, p) {
    const {frames, other, k, t} = S, w = min(200, box[2] * .42) - 4, h = 104, x = box[0] + box[2] - w - 10, y = box[1] + 10;
    ctx.fillStyle = 'rgba(255,255,255,.93)'; ctx.beginPath(); ctx.rect(x, y, w, h + 20); ctx.fill();
    ctx.strokeStyle = '#D3DCE9'; ctx.lineWidth = 1; ctx.stroke();
    const top = max(frames.vmax, other ? other.vmax : 0) * 1.05;
    const pt = (fr, i) => [x + 8 + (w - 16) * i / (fr.length - 1), y + h + 14 - (h - 10) * fr[i].speed / top];
    const curve = (fr, to) => { const a = []; for (let i = 0; i <= to; i += 6) a.push(pt(fr, i)); return a; };
    if (other) line(ctx, curve(other, other.length - 1), '#9AA8BF', 1.6, [4, 4]);
    line(ctx, curve(frames, frames.length - 1), '#C9D5E6', 2);
    const now = Math.round(k * (frames.length - 1));
    if (now > 6) line(ctx, curve(frames, now), S.mode ? C.bad : C.ok, 3.2);
    disc(ctx, pt(frames, now), 4.5, S.mode ? C.bad : C.ok, '#fff', 1.5);
    label(ctx, t('Speed', '速度'), x + 6, y + 10, {bare: true, size: 11.5});
  }

  // ---- camera: from behind ----
  function behind(ctx, box, S, o) {
    const [bx, by, bw, bh] = box, {frames, k, scene, t} = S, p = at(frames, k), ps = .75;
    const slope = (scene.slope || 11) * RAD, s = skier(p, p.x * ps, p.y * ps);
    const toWorld = q => [q[0], q[1] * cos(slope) + q[2] * sin(slope), -q[1] * sin(slope) + q[2] * cos(slope)];
    const camPhi = p.phi * (o.turnWith === undefined ? 1 : o.turnWith) * RAD, th = (o.tilt || 9) * RAD + slope * cos(camPhi);
    const cf = [sin(camPhi) * cos(th), cos(camPhi) * cos(th), -sin(th)], cr = [-cos(camPhi), sin(camPhi), 0], cu = [sin(camPhi) * sin(th), cos(camPhi) * sin(th), cos(th)];
    const D = 5, legs = o.legs, unit = legs ? min(bw / 1.35, bh / 1.3) : min(bw / 1.5, bh / 2.35), focal = unit * D;
    const look = toWorld([s.base[0], s.base[1], legs ? .4 : .82]), cam = add(look, cf, -D);
    const cx = bx + bw / 2, cy = by + bh * (legs ? .5 : .5);
    const raw = q => { const r = add(q, cam, -1), d = dot(r, cf); return d < .9 ? null : [cx + focal * dot(r, cr) / d, cy - focal * dot(r, cu) / d, d]; };
    const project = q => raw(toWorld(q));
    ctx.fillStyle = scene.flat ? '#DADFE6' : C.sky; ctx.fillRect(bx, by, bw, bh);
    // far hills, fixed to the compass so they slide as the skier turns
    const horizon = [];
    for (let a = -40; a <= 40; a += 4) {
      const h = camPhi + a * RAD, dir = [sin(h), cos(h)], bump = 1.4 + 1.1 * sin(h * 5) + .7 * sin(h * 11 + 1), pt = raw([cam[0] + dir[0] * 60, cam[1] + dir[1] * 60, cam[2] - 14 + bump * 3]);
      if (pt) horizon.push(pt);
    }
    if (!scene.flat) poly(ctx, [...horizon, [bx + bw + 200, by + bh], [bx - 200, by + bh]], '#B9CDE4');
    const rim = [];
    for (let a = -44; a <= 44; a += 4) { const h = camPhi - a * RAD; rim.push(project([s.base[0] + sin(h) * 26, s.base[1] + cos(h) * 26, 0])); }
    const seenRim = rim.filter(Boolean).sort((a, b) => a[0] - b[0]);
    if (seenRim.length > 1) poly(ctx, [...seenRim, [bx + bw + 300, by + bh + 300], [bx - 300, by + bh + 300]], scene.flat ? '#E6EAEF' : C.snow);
    // trees along both sides of the run
    const trees = [];
    for (let i = -1; i < 9; i++) for (const sx of [-1, 1]) {
      const yy = (Math.floor(s.base[1] / 3) + i) * 3, q = [sx * (8.5 + ((yy * 7) % 5 + 5) % 5 * .5), yy, 0], a = project(q), b = project([q[0], q[1], 2.6]);
      if (a && b && a[2] > 6) trees.push([a, b]);
    }
    trees.sort((a, b) => b[0][2] - a[0][2]).forEach(([a, b]) => { const h = a[1] - b[1]; ctx.globalAlpha = scene.flat ? .4 : .8; poly(ctx, [[a[0] - h * .24, a[1]], b, [a[0] + h * .24, a[1]]], C.tree); });
    ctx.globalAlpha = scene.flat ? .45 : 1;
    const gx = Math.floor(s.base[0] / .5) * .5;
    for (let i = -14; i <= 14; i++) {
      const X = gx + i * .5; let prev = null;
      for (let j = -5; j <= 16; j++) { const q = project([X, s.base[1] + j, 0]); if (q && prev) line(ctx, [prev, q], C.cord, clamp(6 / q[2], .5, 2)); prev = q; }
    }
    ctx.globalAlpha = 1;
    drawTracks(ctx, tracks(frames, k, ps, 0, 0), project);
    // pressure on the snow, then skis
    [s.L, s.Rt].forEach(f => {
      const ring = [], r = pressR(f, p) * .95;
      for (let a = 0; a < 20; a++) ring.push(project(add(add([f.c[0], f.c[1], 0], f.f, cos(a * PI / 10) * r * 1.9), f.r, sin(a * PI / 10) * r)));
      poly(ctx, ring, `rgba(${C.press},${.22 + .5 * f.share})`);
    });
    [s.L, s.Rt].forEach(f => drawSki(ctx, f, project, {edge: 1.1}));
    const pole = a => { line(ctx, [a.hand, a.tip].map(project), C.ink, max(1.6, .022 * unit)); if (a.touch) disc(ctx, project(a.tip), 5, '#fff', C.gold, 2.5); };
    const W = v => v * unit;
    s.arms.forEach(a => { pole(a); line(ctx, [a.elbow, a.hand].map(project), C.jacketDark, W(.085)); disc(ctx, project(a.hand), W(.055), C.ink); });
    [[s.L, s.hipL], [s.Rt, s.hipR]].forEach(([f, hp]) => {
      line(ctx, [f.knee, hp].map(project), C.pants, W(.15));
      line(ctx, [add(f.ankle, f.shin, .16), f.knee].map(project), C.pants, W(.125));
      line(ctx, [add(f.ankle, f.up, -.05), add(f.ankle, f.shin, .2)].map(project), C.boot, W(.115));
      if (o.shins) { // extended shin lines make a mismatch obvious
        const a = project(add(f.ankle, f.shin, -.12)), b = project(add(f.ankle, f.shin, .62));
        line(ctx, [a, b], abs(p.eL - p.eR) > 7 ? C.bad : C.ok, 3.5, [7, 5]);
      }
    });
    if (!legs) {
      const sL = add(s.neck, s.acr, -.19), sR = add(s.neck, s.acr, .19);
      const quad = [sL, sR, add(s.hipR, s.R, .035), add(s.hipL, s.R, -.035)].map(project);
      poly(ctx, quad, C.jacket, C.jacket, W(.09)); ctx.lineJoin = 'round';
      line(ctx, [add(s.hipL, UP, .06), add(s.hipR, UP, .06)].map(project), C.boot, W(.035));
      s.arms.forEach(a => line(ctx, [a.sh, a.elbow].map(project), C.jacketDark, W(.095)));
      const h = project(s.head); disc(ctx, h, W(.125), C.helmet, '#fff', 1);
      const tail = project(add(s.head, UP, -.02)); line(ctx, [[h[0] - W(.115), tail[1]], [h[0] + W(.115), tail[1]]], C.boot, W(.03));
    } else line(ctx, [s.hipL, s.hipR].map(project), C.jacket, W(.2));
    weights(ctx, box, s, t, o.outside === false ? 0 : p.turn);
  }
  function weights(ctx, box, s, t, turn) {
    const [bx, by, bw, bh] = box, y = by + bh - 25, mid = bx + bw / 2, full = bw / 2 - 25;
    ctx.fillStyle = 'rgba(255,255,255,.93)'; ctx.fillRect(bx, by + bh - 36, bw, 36);
    [[s.L, -1], [s.Rt, 1]].forEach(([f, d]) => {
      ctx.fillStyle = '#DDE4EE'; ctx.fillRect(d < 0 ? mid - 2 - full : mid + 2, y - 5, full, 10);
      ctx.fillStyle = C.edge; const w = full * f.share; ctx.fillRect(d < 0 ? mid - 2 - w : mid + 2, y - 5, w, 10);
      label(ctx, d < 0 ? t('L', '左') : t('R', '右'), d < 0 ? bx + 5 : bx + bw - 5, y, {bare: true, size: 12, align: d < 0 ? 'left' : 'right'});
    });
    label(ctx, t('weight', '受力'), mid, by + bh - 10, {bare: true, size: 11, color: C.soft, align: 'center'});
    if (turn) label(ctx, t('outside', '外侧'), turn > 0 ? bx + 5 : bx + bw - 5, by + bh - 10, {bare: true, size: 11, color: C.bad, align: turn > 0 ? 'left' : 'right'});
  }

  // ---- camera: from the side ----
  function side(ctx, box, S, o) {
    const [bx, by, bw, bh] = box, {frames, k, scene, t} = S, p = at(frames, k), slope = (scene.slope || 11) * RAD;
    const s = skier(p, 0, 0), unit = min(bw / 2.35, bh / 2.55), ox = bx + bw * .46, oy = by + bh * .7;
    const project = q => { const f = dot(q, s.F), z = q[2]; return [ox + (f * cos(slope) + z * sin(slope)) * unit, oy - (-f * sin(slope) + z * cos(slope)) * unit]; };
    ctx.fillStyle = C.sky; ctx.fillRect(bx, by, bw, bh);
    const travel = p.y * .9;
    for (let i = -1; i < 9; i++) { // trees behind, moving backwards as the skier glides
      const f = i * 1.1 - 3 - (travel * .55) % 1.1, a = project(add([0, 0, .12], s.F, f)), h = unit * (.75 + .25 * abs(sin((i + Math.floor(travel * .55 / 1.1)) * 2.3)));
      ctx.globalAlpha = .45; poly(ctx, [[a[0] - h * .22, a[1]], [a[0], a[1] - h], [a[0] + h * .22, a[1]]], C.tree); ctx.globalAlpha = 1;
    }
    poly(ctx, [project(add([0, 0, 0], s.F, -4)), project(add([0, 0, 0], s.F, 4)), [bx + bw + 50, by + bh + 200], [bx - 50, by + bh + 200]], C.snow);
    for (let i = -8; i < 9; i++) { const f = i * .4 - travel % .4; line(ctx, [project(add([0, 0, -.35], s.F, f)), project(add([0, 0, -.42], s.F, f + .16))], '#C5D2E4', 2); }
    // pressure along the ski
    const c = clamp(s.cop, -.5, .5), good = abs(c) < .1;
    for (let v = -.7; v <= .84; v += .07) {
      const h = .27 * Math.exp(-(((v - c * 1.5) / .3) ** 2)), a = project(add([0, 0, -.03], s.F, v)), b = project(add([0, 0, -.03 - h], s.F, v));
      line(ctx, [a, b], good ? C.ok : C.edge, max(3, unit * .035));
    }
    const limb = (f, hp, a, far) => {
      drawSki(ctx, f, project, {far, thin: true});
      const pitch = 14 * RAD, cuffA = pitch + (p.a * RAD - pitch) * .35, cuff = add([f.up[0] * cos(cuffA), f.up[1] * cos(cuffA), f.up[2] * cos(cuffA)], f.f, sin(cuffA));
      const col = far ? C.bootFar : C.boot, sole = f.c;
      const at2 = (fo, z) => project(add(add(sole, f.f, fo), UP, z));
      const cu = (d, w) => project(add(add(f.ankle, cuff, d), f.f, w));
      line(ctx, [f.ankle, f.knee].map(project), far ? C.pantsFar : C.pants, unit * .115);
      line(ctx, [f.knee, hp].map(project), far ? C.pantsFar : C.pants, unit * .15);
      poly(ctx, [at2(-.14, .03), at2(.19, .03), at2(.18, .1), cu(.02, .09), cu(.25, .085), cu(.27, -.085), cu(0, -.1)], col, C.ink, 1);
      if (!far) {
        const tongue = cu(.24, .1), shin = project(add(f.ankle, f.shin, .27));
        const state = p.a < 9 ? 'gap' : p.a > 25 ? 'crush' : 'ok';
        if (o.shin) { disc(ctx, tongue, 6, state === 'ok' ? C.ok : C.bad, '#fff', 1.6); label(ctx, state === 'gap' ? t('shin off the tongue', '小腿离开鞋舌') : state === 'crush' ? t('jammed on the tongue', '死压鞋舌') : t('light shin contact', '小腿轻贴鞋舌'), tongue[0] + 12, tongue[1] - 2, {size: 11.5, color: state === 'ok' ? C.ok : C.bad, box}); }
      }
    };
    const arm = (a, far) => { line(ctx, [a.hand, a.tip].map(project), C.ink, 2); line(ctx, [a.sh, a.elbow, a.hand].map(project), far ? '#6E8ACB' : C.jacketDark, unit * .085); disc(ctx, project(a.hand), unit * .05, C.ink); };
    limb(s.L, s.hipL, s.arms[0], true); arm(s.arms[0], true);
    line(ctx, [add(s.hip, s.spine, .02), add(s.hip, s.spine, .44)].map(project), C.jacket, unit * .25);
    limb(s.Rt, s.hipR, s.arms[1], false);
    const h = project(s.head); disc(ctx, h, unit * .125, C.helmet, '#fff', 1);
    const gog = project(add(s.head, s.F, .1)); disc(ctx, gog, unit * .045, C.boot);
    arm(s.arms[1], false);
    // balance line: at right angles to the slope while gliding
    const cm = project(s.com), foot = project([s.com[0], s.com[1], 0]);
    line(ctx, [cm, foot], good ? C.ok : C.bad, 2.5, [6, 5]); disc(ctx, cm, 6, '#fff', good ? C.ok : C.bad, 3);
    label(ctx, t('pressure along the ski', '雪板前后受力'), bx + 8, by + bh - 14, {size: 11.5, color: C.soft});
    label(ctx, good ? t('over mid-foot', '重心在脚掌中部') : c < 0 ? t('over the tails', '重心在板尾') : t('over the tips', '重心在板尖'), foot[0], min(by + bh - 38, foot[1] + unit * .42), {size: 11.5, align: 'center', color: good ? C.ok : C.bad, box});
  }

  const VIEWS = {above, behind, side};
  const NAMES = {above: ['From above', '俯视'], behind: ['From behind', '从身后看'], side: ['From the side', '侧面看']};

  function render(canvas, S) {
    const rect = canvas.getBoundingClientRect(), dpr = min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width), h = Math.round(rect.height); if (!w || !h) return;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const views = S.scene.views, total = views.reduce((n, v) => n + (v.size || 1), 0), gap = 3; let x = 0;
    ctx.fillStyle = C.ink; ctx.fillRect(0, 0, w, h);
    views.forEach((v, i) => {
      const vw = i === views.length - 1 ? w - x : Math.round((w - gap * (views.length - 1)) * (v.size || 1) / total), box = [x, 0, vw, h];
      ctx.save(); ctx.beginPath(); ctx.rect(...box); ctx.clip();
      VIEWS[v.type](ctx, box, S, v);
      label(ctx, S.t(...(v.name || NAMES[v.type])), x + 6, 14, {size: 11.5, color: '#fff', bg: 'rgba(15,30,58,.86)'});
      ctx.restore(); x += vw + gap;
    });
  }
  return {bake, at, render, skier, clamp, mix, smooth, RAD};
})();
