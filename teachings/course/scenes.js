// What the skier does in each lesson. pose(t, mode) returns the numbers engine.js draws:
// mode 0 is always the right way; 1 (and 2) are the common mistakes.
window.SkiScenes = (() => {
  'use strict';
  const {clamp, mix, smooth, RAD} = window.SkiEngine;
  const {sin, cos, PI, floor, abs, max} = Math;
  const bump = (a, b, c, d, v) => smooth(a, b, v) * (1 - smooth(c, d, v));

  // Signed "how far into the turn": 0 when the skis are flat between turns, peaks after the fall line.
  // Turn 0 goes right, turn 1 left, and so on. A whole number q is an edge change.
  const dirOf = k => (((k % 2) + 2) % 2 === 0 ? 1 : -1);
  const wave = q => { const k = floor(q); return dirOf(k) * sin(PI * Math.pow(q - k, 1.18)); };

  // Linked turns. o.shape = heading at the end of each turn (90 = straight across the hill).
  function turns(q, o) {
    const shape = o.shape, k = floor(q + .16), r = q - k, d = dirOf(k), s = wave(q);
    const psi = shape * cos(PI * q), phi = shape * cos(PI * (q + (o.skid === undefined ? .075 : o.skid)));
    const w = o.wedge ? o.wedge(k, r) : 0, W = clamp(w / 13, 0, 1), E = (o.edge || 24) * s, we = o.wedgeEdge || 9;
    const p = {
      psi, phi, w,
      eL: mix(E, we + we * .55 * s, W), eR: mix(E, -we + we * .55 * s, W),
      bal: (o.bal === undefined ? .66 : o.bal) * clamp(s * 1.7, -1, 1),
      mag: .72 + .5 * abs(s), lean: mix(.74 * E, 3.5 * s, W), roll: mix(.22 * E, 1.5 * s, W),
      h: .86 - .075 * abs(s), a: 17 + 3 * abs(s), yaw: phi * .55,
      lead: -d * (o.lead === undefined ? .05 : o.lead) * clamp(abs(s) * 1.4, 0, 1),
      drag: (o.drag === undefined ? 1.5 : o.drag) * shape / 80 * bump(.52, .74, .92, 1.06, q - floor(q)),
      turn: abs(s) > .3 ? Math.sign(s) : 0, q, r
    };
    if (o.poles) { // swing as the old turn ends, touch as the skis go flat
      const late = o.poles.late || 0, sw = bump(-.3 + late, -.06 + late, .05 + late, .24 + late, qNear(q, late).r), t = qNear(q, late), touch = t.r > -.05 + late && t.r < .06 + late;
      const side = dirOf(t.k) > 0 ? 'R' : 'L';
      p['pole' + side] = sw; p['touch' + side] = touch;
    }
    return p;
  }
  const qNear = (q, late) => { const k = floor(q + .35 - late); return {k, r: q - k}; };
  const turnPhase = q => { const r = q - floor(q + .13); return r < .1 ? 0 : r < .36 ? 1 : r < .63 ? 2 : 3; };
  const TURN = [['Release', '松刃'], ['Entry', '入弯'], ['Fall line', '滚落线'], ['Finish', '收弯']];
  const SEC = 1.9, linked = (n, lead = .28) => ({dur: (n + lead - .02) * SEC, q: t => t / SEC - lead}); // seconds per turn
  const two = linked(2), three = linked(3);
  const phaseOf = l => (t => turnPhase(l.q(t)));
  const RIGHT = ['Right way', '正确'], stem = (k, r) => 17 * bump(-.13, .1, .5, .78, r);

  // Matching happens earlier in each of the three turns (as a share of the turn).
  const MATCH = [.72, .5, .26];

  // A straight-through list of [until, name] phases for scripted scenes.
  const steps = marks => t => { let i = 0; while (i < marks.length - 1 && t >= marks[i]) i++; return i; };

  return {
    stance: {
      dur: 5, slope: 8, v0: 3, key: .3, views: [{type: 'side', shin: true}],
      modes: [RIGHT, ['Sitting back', '重心后坐'], ['Crushing the tongue', '死压鞋舌']],
      phases: [['Stand tall', '站高'], ['Sink a little', '微微下沉'], ['Glide', '滑行'], ['Soak up a roll', '吸收起伏']], phaseAt: steps([1, 2.1, 3.6, 5]),
      pose(t, m) {
        const flex = .55 * bump(.7, 1.8, 2.2, 2.9, t) + bump(3.3, 4.05, 4.15, 4.9, t), on = smooth(.1, 1.3, t);
        const p = {v: 3, h: .875 - .1 * flex, a: 15 + 8 * flex, pitch: 31 + 9 * flex, mag: .9 + .4 * flex};
        if (m === 1) return {v: 3 + .8 * on, h: mix(.87, .7, on) - .05 * flex, a: mix(15, 4, on), pitch: mix(31, 37, on), handBackL: .45 * on, handBackR: .45 * on};
        if (m === 2) return {v: 3, h: mix(.87, .85, on) - .02 * flex, a: mix(15, 35, on), pitch: mix(31, 60, on)};
        return p;
      }
    },

    edges: {
      dur: 7.2, slope: 13, key: .82, views: [{type: 'above', size: 1.15, outside: false, maxScale: 1.15, top: 1.35}, {type: 'behind', size: 1, outside: false}],
      modes: [RIGHT, ['Leaning into the hill', '身体靠山']],
      phases: [['Edges hold', '立刃站住'], ['Flatten: slip', '放平侧滑'], ['Edge set: stop', '立刃停住'], ['Traverse', '斜滑降']], phaseAt: steps([1.2, 3.4, 4.6, 7.2]),
      pose(t, m) {
        const flat = bump(1.1, 1.7, 3.1, 3.7, t), go = smooth(4.5, 5.1, t);
        const slip = 1.15 * bump(1.3, 2, 3.2, 3.9, t), run = 1.5 * go, dir = 90 - 8 * go;
        const vx = run * sin(dir * RAD), vy = slip + run * cos(dir * RAD) + (m ? .42 * bump(3.3, 4, 7, 7.1, t) : 0);
        const psi = Math.atan2(vx, vy) / RAD, v = Math.hypot(vx, vy);
        const e = -mix(17, 3, flat) - 2 * bump(3.5, 3.9, 4.2, 4.7, t);
        // Right-hand side is downhill, so the right foot carries more.
        const p = {psi: v > .02 ? psi : 0, phi: dir, v, eL: e, eR: e, bal: -mix(.45, .28, flat), lean: mix(-9, -5, flat), roll: mix(5, 1, flat), h: .85, yaw: 66, lead: -.06};
        if (m) Object.assign(p, {eL: mix(-19, -13, flat), eR: mix(-7, -1, flat), bal: .5, lean: -17, roll: -20, stance: .36 + .17 * smooth(1.2, 3, t), yaw: 88});
        return p;
      }
    },

    wedge: {
      dur: 5.6, slope: 8, v0: 1, key: .8, views: [{type: 'above', size: 1.1, outside: false, maxScale: .75}, {type: 'behind', size: 1, outside: false}],
      modes: [RIGHT, ['Feet too close', '两脚太近']],
      phases: [['Small wedge: glide', '小犁式：滑行'], ['Push the tails out', '推开板尾'], ['Stop', '停住']], phaseAt: steps([2.4, 4.1, 5.6]),
      pose(t, m) {
        const k = smooth(2.2, 3.8, t), v = 1.3 + 1.1 * smooth(0, 1.6, t);
        const p = {w: mix(10, 25, k), eL: mix(5, 17, k), eR: -mix(5, 17, k), v: v * (1 - smooth(2.5, 4.7, t)), h: mix(.86, .77, k), a: mix(17, 22, k), mag: mix(.8, 1.3, k)};
        if (m) Object.assign(p, {stance: mix(.36, .3, k), w: mix(10, 24, k), eL: mix(4, 6, k), eR: -mix(4, 6, k), v: v * (1 - .3 * smooth(2.8, 5, t)), a: mix(15, 6, k), h: mix(.85, .78, k), bal: .1 * sin(t * 6) * k, armsOut: k});
        return p;
      }
    },

    wedgeTurn: {
      dur: two.dur, slope: 9, v0: 2.1, key: .6, views: [{type: 'above', size: 1.15}, {type: 'behind', size: 1}],
      modes: [RIGHT, ['Leaning inside', '身体倒向内侧']], phases: [['Stand tall', '站高'], ['Press outside', '踩外侧板'], ['Fall line', '滚落线'], ['Finish', '收弯']], phaseAt: phaseOf(two),
      pose(t, m) {
        const q = two.q(t), p = turns(q, {shape: m ? 30 : 64, wedge: () => 14, wedgeEdge: 9, skid: .04, bal: m ? -.42 : .55});
        if (m) { const s = wave(q); p.lean = 14 * s; p.roll = 21 * s; p.eL = 8 - 4 * s; p.eR = -8 - 4 * s; }
        return p;
      }
    },

    shape: {
      dur: three.dur, slope: 13, v0: 2.7, key: .86, compare: true, views: [{type: 'above', speed: true, pad: 2.1}],
      modes: [RIGHT, ['Cutting the turn short', '弯没收完']], phases: TURN, slips: [...TURN.slice(0, 3), ['Cut short', '没收完']], phaseAt: phaseOf(three),
      pose(t, m) { return turns(three.q(t), {shape: m ? 40 : 82, edge: m ? 16 : 24, skid: m ? .05 : .085}); }
    },

    match: {
      dur: three.dur, slope: 10, v0: 2.9, key: .5,
      views: [{type: 'above', size: 1.25, pad: 2.1, marks: matchMarks}, {type: 'behind', size: 1}],
      modes: [RIGHT, ['Wedge all the way', '全程犁式']], phases: [['Small wedge', '小犁式'], ['Press outside', '踩外侧板'], ['Match', '并板'], ['Finish parallel', '平行收弯']],
      phaseAt(t, m) { const q = three.q(t), k = floor(q + .13), r = q - k; if (r > -.13 && r < .06) return 0; if (m) return 1; const at = MATCH[clamp(k, 0, 2)]; return r < at - .14 ? 1 : r < at + .1 ? 2 : 3; },
      pose(t, m) { return turns(three.q(t), {shape: m ? 58 : 74, wedge: m ? () => 14 : (k, r) => k < 0 ? 0 : 14 * bump(-.12, .05, MATCH[clamp(k, 0, 2)] - .16, MATCH[clamp(k, 0, 2)] + .04, r), bal: m ? .24 : .6}); }
    },

    parallel: {
      dur: two.dur, slope: 11, v0: 3, key: .64, views: [{type: 'above', size: 1.15, gaps: false}, {type: 'behind', size: 1}],
      modes: [RIGHT, ['Tips draw together', '板尖靠拢']], phases: TURN, phaseAt: phaseOf(two),
      pose(t, m) { return turns(two.q(t), {shape: 76, poles: {}, wedge: m ? stem : null}); }
    },

    entry: { // one edge change, seen close up
      dur: 2.6, slope: 11, v0: 2.4, key: .47, slowest: true, views: [{type: 'above', size: 1.2, follow: true, name: ['Close-up from above', '俯视特写']}, {type: 'behind', size: 1, legs: true, name: ['Knees down', '膝盖以下']}],
      modes: [RIGHT, ['One ski goes first', '一块板先走']], phases: [['Old edges hold', '旧刃还咬着'], ['Both go flat', '双板放平'], ['Both tip in', '一起立新刃'], ['Steer together', '一起转向']],
      slips: [['Old edges hold', '旧刃还咬着'], ['One tips first', '一块先翻刃'], ['Tips close in', '板尖靠拢'], ['Inside ski catches up', '内侧板才跟上']],
      phaseAt(t) { const q = t / 2.6 * .86 - .32; return q < -.09 ? 0 : q < .07 ? 1 : q < .28 ? 2 : 3; },
      pose(t, m) { return turns(t / 2.6 * .86 - .32, {shape: 72, edge: 26, wedge: m ? stem : null}); }
    },

    garland: { // the drill: slip, let the tips drop, steer back up, never crossing the fall line
      dur: 7.6, slope: 10, key: .79, views: [{type: 'above', size: 1.5, outside: false, pad: 1.7, top: 1.15, zoom: 1.15}, {type: 'behind', size: 1, legs: true, outside: false, name: ['Knees down', '膝盖以下']}],
      modes: [RIGHT, ['Stepping one ski out', '蹬开一块板']], phases: [['Edges hold', '立刃'], ['Release both', '双板松刃'], ['Tips drop together', '板尖一起下落'], ['Steer back up', '一起转回横向']],
      slips: [['Edges hold', '立刃'], ['Only one lets go', '只松一块'], ['Tail pushed out', '板尾被蹬开'], ['Steer back up', '转回横向']],
      phaseAt(t) { const u = t % 3.8; return u < .7 ? 0 : u < 1.5 ? 1 : u < 2.4 ? 2 : 3; },
      pose(t, m) {
        const u = t % 3.8, drop = bump(1, 2.3, 2.5, 3.6, u), flat = bump(.6, 1.3, 1.9, 2.8, u);
        const phi = 84 - 44 * drop, e = -mix(16, 1.5, flat), W = m ? bump(.8, 1.5, 2.3, 3.2, u) : 0;
        return {psi: 84 - 38 * bump(1.1, 2.4, 2.6, 3.7, u), phi, v: .75 + .75 * drop, w: 14 * W, eL: mix(e, 9, W), eR: mix(e, -13, W), bal: -mix(.45, .15, flat), lean: mix(-9, -3, flat), roll: 2, h: .85, yaw: phi * .75, lead: -.05 * (1 - W)};
      }
    },

    outside: {
      dur: two.dur, slope: 11, v0: 3, key: .87, views: [{type: 'behind', size: 1, shins: true}, {type: 'behind', size: 1, legs: true, shins: true, outside: false, name: ['Knees down', '膝盖以下']}],
      modes: [RIGHT, ['A-frame', 'A 字腿'], ['Leaning inside', '倒向内侧']], phases: TURN, phaseAt: phaseOf(two),
      pose(t, m) {
        const q = two.q(t), s = wave(q), p = turns(q, {shape: 74, edge: 27, bal: m === 0 ? .72 : m === 1 ? .22 : -.3, lead: m === 1 ? .34 : .05});
        if (m === 1) { // inside leg lags: flatter ski, knees pulled in
          const k = abs(s); if (s > 0) p.eR *= 1 - .75 * k; else p.eL *= 1 - .75 * k;
          p.stance = .36 + .16 * k; p.lean *= .75;
        }
        if (m === 2) { p.lean = 21 * s; p.roll = 26 * s; p.eL *= .8; p.eR *= .8; }
        return p;
      }
    },

    pole: {
      dur: two.dur, slope: 11, v0: 3, key: .565, views: [{type: 'above', size: 1.15, gaze: true, outside: false}, {type: 'behind', size: 1, outside: false}],
      modes: [RIGHT, ['Late hand, eyes down', '点杖晚、低头']], phases: [['Touch: edges change', '点杖换刃'], ['Hands ahead', '手在前方'], ['Look to the next turn', '看向下个弯'], ['Swing the tip', '摆出杖尖']], phaseAt: phaseOf(two),
      pose(t, m) {
        const q = two.q(t), p = turns(q, {shape: 74, poles: {late: m ? .26 : 0}, wedge: m ? (k, r) => 8 * bump(-.1, .1, .4, .6, r) : null});
        const ahead = 74 * cos(PI * (q + .42));
        p.gaze = m ? {angle: p.phi, len: .95} : {angle: ahead * .8, len: 3};
        if (m) { p.headDown = 1; const back = 1.15 * bump(.2, .42, .5, .8, p.r); p[Math.round(p.q - p.r) & 1 ? 'handBackL' : 'handBackR'] = back; }
        return p;
      }
    },

    hockey: {
      dur: 4.4, slope: 11, key: .52, views: [{type: 'above', size: 1, outside: false, maxScale: .8}, {type: 'behind', size: 1.15, outside: false, turnWith: 0}],
      modes: [RIGHT, ['Whole body spins', '全身一起甩']], phases: [['Glide, stand tall', '站高滑行'], ['Turn both legs', '双腿一起转'], ['Edge set', '立刃'], ['Stopped', '停稳']], phaseAt: steps([1.3, 2, 3.1, 4.4]),
      pose(t, m) {
        const turn = smooth(1.2, 1.95, t), set = smooth(1.75, 2.5, t), v = 3 * (1 - smooth(m ? 1.9 : 1.7, m ? 4.3 : 3, t));
        const p = {psi: 0, phi: 88 * turn, v, eL: -mix(0, 25, set), eR: -mix(0, 25, set), bal: -.62 * set, lean: -15 * set, roll: 9 * set, h: mix(.89, .83, set), a: 18, yaw: 18 * turn, mag: .8 + .6 * bump(1.8, 2.3, 2.8, 3.4, t), lead: -.08 * set};
        if (m) Object.assign(p, {phi: 112 * turn, yaw: 118 * turn, lean: -21 * set, roll: -24 * set, bal: .4 * set, eL: -26 * set, eR: -12 * set, stance: .36 + .16 * set, armsOut: set, handBackL: .4 * set});
        return p;
      }
    },

    steep: { // three compact turns, then a sideslip as the way out
      dur: 7.6, slope: 17, v0: 2.6, key: .52, flat: true,
      views: [{type: 'above', size: 1.25, gaze: true, edgePoles: true, pad: 1.9, outside: false}, {type: 'behind', size: 1, outside: false}],
      modes: [RIGHT, ['Rushing the fall line', '直冲滚落线']], phases: [['Release', '松刃'], ['Entry', '入弯'], ['Fall line', '滚落线'], ['Finish across', '横过坡面收弯'], ['Sideslip out', '侧滑脱身']],
      slips: [['Rush it', '急着换向'], ['Wedge appears', '出现犁式'], ['Straight down', '直冲下去'], ['Cut short', '弯没收完']],
      phaseAt(t, m) { const q = t / 1.5 - .25; return !m && q > 3.02 ? 4 : turnPhase(q); },
      pose(t, m) {
        const q = t / 1.5 - .25;
        if (m) { const p = turns(q, {shape: 38, edge: 14, wedge: (k, r) => 15 * bump(-.13, .1, .6, .86, r), bal: .15}); p.a = 9; p.h = .77; p.gaze = {angle: p.phi, len: .9}; p.headDown = 1; return p; }
        const p = turns(Math.min(q, 3), {shape: 87, edge: 25, skid: .11, poles: q < 3.2 ? {} : null}), out = smooth(2.98, 3.25, q);
        p.gaze = {angle: 80 * cos(PI * (Math.min(q, 3) + .4)) * .7 * (1 - out), len: 2.7};
        if (out > 0) { // heading screen left: downhill is on the skier's left
          const hold = smooth(4.35, 4.7, q); p.psi = mix(p.psi, 0, out); p.phi = -87; p.v = mix(1.5, .8, out) * (1 - hold); p.eL = p.eR = mix(0, 4, out) + 13 * hold; p.bal = .4 * out; p.lean = 6 * out; p.roll = -2; p.yaw = -58;
        }
        return p;
      }
    },

    carve: {
      dur: two.dur + .4, slope: 7, v0: 3.4, key: .82, views: [{type: 'above', size: 1.15}, {type: 'behind', size: 1}],
      modes: [RIGHT, ['Pushing the tails', '推板尾'], ['Soft snow preview', '软雪预告']], phases: [['Flat', '放平'], ['Roll both ankles', '双脚踝翻刃'], ['Ride the edge', '沿刃滑'], ['Let it finish', '等弯走完']], phaseAt: t => turnPhase(t / 2.1 - .28),
      pose(t, m) {
        const q = t / 2.1 - .28;
        if (m === 1) return turns(q, {shape: 62, edge: 13, skid: .16, bal: .5, drag: .8});
        if (m === 2) return Object.assign(turns(q, {shape: 56, edge: 20, skid: .035, bal: .2, lead: .02}), {stance: .28});
        return turns(q, {shape: 52, edge: 30, skid: 0, bal: .66, drag: .5});
      }
    }
  };

  // Where each of the three turns comes out of the wedge: late, at the fall line, early.
  function matchMarks({ctx, frames, project, ps, mode, t, label, disc, C, k, box}) {
    if (mode) return;
    const l = three;
    [0, 1, 2].forEach(n => {
      const i = Math.round((n + MATCH[n] + .28) * SEC / l.dur * (frames.length - 1)); if (i > k * (frames.length - 1)) return;
      const f = frames[i], q = project([f.x * ps, f.y * ps, 0]), side = n % 2 ? 1 : -1;
      disc(ctx, q, 6, C.ok, '#fff', 2);
      label(t('match', '并板') + ' ' + (n + 1), q[0] + side * -12, q[1], {size: 11.5, color: C.ok, align: side > 0 ? 'right' : 'left', box});
    });
  }
})();
