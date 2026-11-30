/* ============================================================
   BORING FIGHT — entry splash art (v0.9.5)
   进场立绘：每一名角色在倒计时阶段从两侧滑入的大幅立绘。
   Same flat-geometric language as the fighters, but drawn as a
   three-quarter view with a near / far side, foreground weapon and
   a layered backdrop so the figure reads with depth and perspective.
   Everything is derived from the character data: no new save fields.
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const R = SF.Render;
  if (!R) return;
  const { rgba, mix, shade, hash, poly, ellipse, roundRect } = R;
  const TAU = Math.PI * 2;
  const INK = 'rgba(3,6,9,.74)';
  const FONT_DISPLAY = '"Bahnschrift SemiCondensed", "Bahnschrift", "Arial Narrow", "Microsoft YaHei UI", sans-serif';
  const FONT_MONO = '"Cascadia Code", Consolas, monospace';
  // The portraits are expensive to shade (dozens of gradients per figure).
  // They are static by design, so each size/character/awakened combination is
  // rendered once into an offscreen canvas and then composited with the slide
  // transform. That keeps the countdown at full frame rate even with a full
  // hunter squad on screen.
  const PORTRAIT_CACHE = new Map();
  const CACHE_PAD_X = 54;
  const CACHE_TOP = 116;
  const CACHE_BOTTOM = 5;

  /* ------------------------------- helpers ------------------------------- */
  function grad(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([p, c]) => g.addColorStop(p, c));
    return g;
  }

  // A faceted plate: lit on the upper-left, falling into the character's
  // shadow colour on the lower-right. The thin bright edge is what makes the
  // flat shapes read as planes instead of stickers.
  function facet(ctx, pts, base, opts) {
    opts = opts || {};
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    });
    const hi = opts.hi != null ? opts.hi : shade(base, .26);
    const lo = opts.lo != null ? opts.lo : shade(base, -.4);
    const g = grad(ctx, minX, minY, maxX, maxY, [[0, hi], [.52, base], [1, lo]]);
    ctx.fillStyle = g;
    ctx.strokeStyle = opts.ink || INK;
    ctx.lineWidth = opts.lw == null ? .62 : opts.lw;
    ctx.lineJoin = 'round';
    poly(ctx, pts);
    ctx.fill();
    if (opts.stroke !== false) ctx.stroke();
    if (opts.edge) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if (i < 2 || (i === 2 && opts.edgeTop !== false)) {
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
        }
      }
      ctx.strokeStyle = opts.edge;
      ctx.lineWidth = .5;
      ctx.stroke();
    }
    return { minX, minY, maxX, maxY };
  }

  // Tapered cloth ribbon that trails to the character's left (away from the
  // direction they face). Three segments keep it geometric.
  function flowRibbon(ctx, x0, y0, len, w0, w1, phase, color, alpha, sag) {
    const wave = Math.sin(phase) * len * .1;
    const wave2 = Math.cos(phase * 1.3) * len * .14;
    const endY = y0 + (sag || 0);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x0, y0 - w0 * .5);
    ctx.bezierCurveTo(x0 - len * .3, y0 - w0 * .9 + wave, x0 - len * .62, endY - w0 * .5 + wave2, x0 - len, endY - w1 * .5 + wave2 * .6);
    ctx.lineTo(x0 - len, endY + w1 * .5 + wave2 * .6);
    ctx.bezierCurveTo(x0 - len * .6, endY + w0 * .3 + wave2, x0 - len * .28, y0 + w0 * .8 + wave, x0, y0 + w0 * .5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba(shade(color, -.3), .6);
    ctx.lineWidth = .35;
    ctx.stroke();
    ctx.restore();
  }

  function knife(ctx, x, y, angle, len, wd, fill, edge, glow) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    if (glow) {
      ctx.shadowColor = edge || fill;
      ctx.shadowBlur = glow;
    }
    ctx.fillStyle = fill;
    ctx.strokeStyle = INK;
    ctx.lineWidth = .3;
    poly(ctx, [[0, -wd * .5], [len * .74, -wd * .42], [len, 0], [len * .74, wd * .42], [0, wd * .5], [len * .13, 0]]);
    ctx.fill();
    ctx.stroke();
    // bright cutting edge
    ctx.strokeStyle = edge || '#f4ffe0';
    ctx.lineWidth = .28;
    ctx.beginPath();
    ctx.moveTo(len * .1, 0);
    ctx.lineTo(len * .96, 0);
    ctx.stroke();
    // grip
    ctx.fillStyle = shade(fill, -.55);
    ctx.fillRect(-len * .15, -wd * .22, len * .17, wd * .44);
    ctx.restore();
  }

  function katana(ctx, x, y, angle, len, wd, steel, accent, glow) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    if (glow) {
      ctx.shadowColor = accent;
      ctx.shadowBlur = glow;
    }
    // blade, very slightly curved by drawing two edges
    ctx.fillStyle = steel;
    ctx.strokeStyle = INK;
    ctx.lineWidth = .32;
    ctx.beginPath();
    ctx.moveTo(0, -wd * .5);
    ctx.quadraticCurveTo(len * .55, -wd * .95, len, -wd * .1);
    ctx.lineTo(len, wd * .05);
    ctx.quadraticCurveTo(len * .52, -wd * .1, 0, wd * .5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = .3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * .55, -wd * .42, len, -wd * .04);
    ctx.stroke();
    // tsuba + grip
    poly(ctx, [[0, -2.1], [1.4, -.7], [2.8, 0], [1.4, .7], [0, 2.1], [-1.4, .7], [-2.8, 0], [-1.4, -.7]]);
    ctx.fillStyle = shade(accent, -.22);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = .3;
    ctx.stroke();
    ctx.fillStyle = '#2a2017';
    ctx.fillRect(-8.4, -wd * .3, 8.2, wd * .6);
    ctx.strokeStyle = rgba(accent, .5);
    ctx.lineWidth = .3;
    for (let i = -3; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-8.4 + (i + 3) * 1.17, -wd * .28);
      ctx.lineTo(-7.8 + (i + 3) * 1.17, wd * .28);
      ctx.stroke();
    }
    ctx.restore();
  }

  function boot(ctx, x, y, dir, w, color, accent) {
    facet(ctx, [[x - w * .5, y - .9], [x + w * .42, y - 1.5], [x + w * .75, y - .1], [x - w * .35, y + .35]], color, { lw: .45 });
    ctx.strokeStyle = rgba(accent, .8);
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.moveTo(x - w * .32, y - .15);
    ctx.lineTo(x + w * .62, y - .12);
    ctx.stroke();
  }

  function leg(ctx, hip, knee, ankle, widths, color, accent) {
    const [w1, w2] = widths;
    const pts = [
      [hip[0] - w1, hip[1]], [hip[0] + w1, hip[1]],
      [knee[0] + w2 * .92, knee[1]], [ankle[0] + w2 * .7, ankle[1]],
      [ankle[0] - w2 * .7, ankle[1]], [knee[0] - w2 * .92, knee[1]]
    ];
    facet(ctx, pts, color, { lw: .5 });
    // knee facet
    facet(ctx, [[knee[0] - w2 * .8, knee[1] - 1], [knee[0] + w2 * .55, knee[1] - 2], [knee[0] + w2 * .9, knee[1] + 2.6], [knee[0] - w2 * .3, knee[1] + 3]], shade(color, .1), { lw: .35, stroke: false });
    // shin highlight
    ctx.strokeStyle = rgba(accent, .34);
    ctx.lineWidth = .5;
    ctx.beginPath();
    ctx.moveTo(knee[0] + w2 * .25, knee[1] + 1);
    ctx.lineTo(ankle[0] + w2 * .2, ankle[1] - 1);
    ctx.stroke();
  }

  function arm(ctx, shoulder, elbow, hand, widths, color, accent, glove) {
    const [w1, w2] = widths;
    facet(ctx, [
      [shoulder[0] - w1, shoulder[1]], [shoulder[0] + w1, shoulder[1]],
      [elbow[0] + w2 * 1.02, elbow[1]], [hand[0] + w2 * .8, hand[1]],
      [hand[0] - w2 * .8, hand[1]], [elbow[0] - w2 * 1.02, elbow[1]]
    ], color, { lw: .55 });
    // elbow bevel
    facet(ctx, [[elbow[0] - w2, elbow[1] - 1.4], [elbow[0] + w2 * .7, elbow[1] - 1.8], [elbow[0] + w2 * 1.05, elbow[1] + 1.2], [elbow[0] - w2 * .7, elbow[1] + 1.6]], shade(color, .08), { lw: .3, stroke: false });
    // forearm vine / accent
    ctx.strokeStyle = rgba(accent, .42);
    ctx.lineWidth = .48;
    ctx.beginPath();
    ctx.moveTo(elbow[0] + w2 * .2, elbow[1] - .6);
    ctx.lineTo(hand[0] + w2 * .12, hand[1] + .4);
    ctx.stroke();
    // glove
    const gr = glove == null ? 3.3 : glove;
    facet(ctx, [[hand[0] - gr, hand[1] - gr], [hand[0] + gr * 1.1, hand[1] - gr * 1.1], [hand[0] + gr * 1.25, hand[1] + gr * .8], [hand[0] - gr * .8, hand[1] + gr]], shade(color, -.28), { lw: .45 });
  }

  function headHooded(ctx, c, t, opts) {
    opts = opts || {};
    const base = c.color, acc = c.accent;
    const hx = opts.x == null ? 2 : opts.x;
    const hy = opts.y == null ? -84 : opts.y;
    const r = opts.r || 8.4;
    const faceShift = opts.faceShift == null ? 1.6 : opts.faceShift;
    // hood shell: a faceted cowl with a raised peak
    facet(ctx, [
      [hx - r * 1.16, hy + r * .3], [hx - r * .96, hy - r * .74], [hx - r * .25, hy - r * 1.12],
      [hx + r * .78, hy - r * .78], [hx + r * 1.1, hy + r * .08], [hx + r * .62, hy + r * .92],
      [hx - r * .5, hy + r * .98]
    ], shade(base, -.18), { hi: shade(base, .1), lo: shade(base, -.46), lw: .55 });
    // face plate, turned toward the viewer / centre
    facet(ctx, [
      [hx + faceShift - r * .5, hy - r * .78], [hx + faceShift + r * .48, hy - r * .72],
      [hx + faceShift + r * .8, hy - r * .1], [hx + faceShift + r * .44, hy + r * .58],
      [hx + faceShift - r * .32, hy + r * .6], [hx + faceShift - r * .62, hy - r * .1]
    ], shade(base, .16), { hi: shade(base, .4), lo: shade(base, -.12), lw: .4 });
    // brow ridge and cheek plane give the face a 3/4 angle
    ctx.strokeStyle = rgba(shade(base, -.34), .8);
    ctx.lineWidth = .5;
    ctx.beginPath();
    ctx.moveTo(hx + faceShift - r * .46, hy - r * .34);
    ctx.lineTo(hx + faceShift + r * .55, hy - r * .42);
    ctx.stroke();
    facet(ctx, [[hx + faceShift - r * .56, hy - r * .12], [hx + faceShift + r * .05, hy - r * .2], [hx + faceShift + r * .1, hy + r * .48], [hx + faceShift - r * .4, hy + r * .52]], shade(base, -.02), { hi: shade(base, .18), lo: shade(base, -.22), lw: .25, stroke: false });
    // nose ridge
    ctx.strokeStyle = rgba(shade(base, .3), .6);
    ctx.lineWidth = .35;
    ctx.beginPath();
    ctx.moveTo(hx + faceShift + r * .18, hy - r * .34);
    ctx.lineTo(hx + faceShift + r * .34, hy + r * .08);
    ctx.stroke();
    // mask
    facet(ctx, [
      [hx + faceShift - r * .55, hy + r * .06], [hx + faceShift + r * .7, hy - r * .02],
      [hx + faceShift + r * .5, hy + r * .68], [hx + faceShift - r * .1, hy + r * .82],
      [hx + faceShift - r * .58, hy + r * .5]
    ], shade(base, -.34), { lw: .35, stroke: false });
    // visor slit
    ctx.save();
    ctx.translate(hx + faceShift + r * .08, hy - r * .2);
    ctx.rotate(-.06);
    ctx.fillStyle = 'rgba(4,7,10,.9)';
    ctx.fillRect(-r * .52, -r * .14, r * 1.08, r * .3);
    ctx.shadowColor = acc;
    ctx.shadowBlur = 4;
    ctx.fillStyle = acc;
    ctx.fillRect(-r * .44, -r * .06, r * .38, r * .12);
    ctx.fillRect(r * .02, -r * .08, r * .42, r * .12);
    ctx.restore();
    // cowl rim
    ctx.strokeStyle = rgba(acc, .7);
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.moveTo(hx - r * .9, hy - r * .2);
    ctx.quadraticCurveTo(hx - r * .2, hy - r * 1.06, hx + r * .82, hy - r * .62);
    ctx.stroke();
    // shoulder-level scarf knot
    if (opts.scarf !== false) {
      ctx.fillStyle = rgba(acc, .88);
      ctx.beginPath();
      ctx.ellipse(hx - r * .2, hy + r * 1.14, r * .82, r * .3, -.16, 0, TAU);
      ctx.fill();
    }
  }

  function diamondHead(ctx, c, t, x, y, r, acc) {
    const base = c.color;
    facet(ctx, [[x, y - r * 1.28], [x + r, y - r * .12], [x, y + r * 1.1], [x - r, y - r * .12]], shade(base, .12), { hi: '#f4f2ff', lo: shade(base, -.5), lw: .5 });
    facet(ctx, [[x, y - r * .7], [x + r * .48, y - r * .08], [x, y + r * .6], [x - r * .48, y - r * .08]], shade(base, -.25), { lw: .25, stroke: false });
    ctx.save();
    ctx.strokeStyle = acc;
    ctx.shadowColor = acc;
    ctx.shadowBlur = 5;
    ctx.lineWidth = .7;
    ctx.beginPath();
    ctx.moveTo(x - r * .15, y - r * .05);
    ctx.lineTo(x + r * .68, y - r * .18);
    ctx.stroke();
    ctx.restore();
  }

  function shard(ctx, x, y, r, angle, color, alpha, glow) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
    }
    ctx.fillStyle = color;
    poly(ctx, [[0, -r], [r * .52, 0], [0, r], [-r * .52, 0]]);
    ctx.fill();
    ctx.restore();
  }

  function halo(ctx, x, y, rx, ry, color, alpha, t, dashed) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.08);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = .55;
    if (dashed) {
      ctx.setLineDash([3.2, 4.6]);
      ctx.lineDashOffset = -t * 9;
    }
    ellipse(ctx, 0, 0, rx, ry);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = alpha * .45;
    ellipse(ctx, 0, 0, rx * .86, ry * .86);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------ backdrop ------------------------------ */
  function portraitBackdrop(ctx, c, t, aw) {
    const base = c.color, acc = c.accent;
    // Deep pool behind the silhouette so the figure survives a bright arena.
    const pool = ctx.createRadialGradient(0, -54, 3, 2, -48, 68);
    pool.addColorStop(0, 'rgba(3,6,10,.82)');
    pool.addColorStop(.5, 'rgba(4,8,13,.56)');
    pool.addColorStop(1, 'rgba(4,8,13,0)');
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.ellipse(2, -45, 64, 82, 0, 0, TAU);
    ctx.fill();
    // geometric depth planes: three flat shards at different distances
    for (let i = 0; i < 4; i++) {
      const a = -.5 + i * 1.7 + t * .02;
      const rx = 34 + i * 8;
      const ry = 50 + i * 10;
      ctx.fillStyle = rgba(i % 2 ? acc : base, .035 + i * .012);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * rx, -48 + Math.sin(a) * ry);
      ctx.lineTo(Math.cos(a + 1.1) * rx * .9, -48 + Math.sin(a + 1.1) * ry * .9);
      ctx.lineTo(Math.cos(a + 1.5) * rx * .7, -48 + Math.sin(a + 1.5) * ry * .7);
      ctx.closePath();
      ctx.fill();
    }
    // perspective rays converge toward a point above the shoulder
    ctx.save();
    ctx.strokeStyle = rgba(acc, .055);
    ctx.lineWidth = .3;
    for (let i = 0; i < 11; i++) {
      const a = -.95 + i * .19;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 12, -62 + Math.sin(a) * 12);
      ctx.lineTo(Math.cos(a) * 74, -50 + Math.sin(a) * 84);
      ctx.stroke();
    }
    ctx.restore();
    // A faint floor grid converges under the feet. It is the cheapest way to
    // tell the eye that the figure stands in a room, not on a flat card.
    ctx.save();
    ctx.strokeStyle = rgba(acc, .045);
    ctx.lineWidth = .3;
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 13, 3);
      ctx.lineTo(i * 3.4, -30);
      ctx.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const yy = 1 - i * 8.6;
      const half = 31 - i * 8;
      ctx.beginPath();
      ctx.moveTo(-half, yy);
      ctx.lineTo(half, yy);
      ctx.stroke();
    }
    ctx.restore();
    // big broken ring behind the shoulders
    halo(ctx, 0, -56, 38, 47, rgba(acc, aw ? .26 : .13), 1, t, aw);
    // vertical light shaft
    const shaft = grad(ctx, 0, -112, 0, -4, [[0, rgba(acc, 0)], [.42, rgba(acc, aw ? .055 : .03)], [1, rgba(acc, 0)]]);
    ctx.fillStyle = shaft;
    poly(ctx, [[-15, -30], [12, -30], [30, -112], [-26, -112]]);
    ctx.fill();
    // drifting dust
    for (let i = 0; i < 16; i++) {
      const seed = hash(i + (c.handle ? c.handle.length * 7 : 3));
      const px = (seed - .5) * 78 + Math.sin(t * .3 + i) * 3;
      const py = -8 - ((seed * 97 + t * (3 + (i % 4))) % 96);
      const a = .08 + .16 * hash(i * 3.1);
      ctx.fillStyle = rgba(i % 3 ? acc : base, a);
      ctx.fillRect(px, py, .55 + hash(i) * .9, .55 + hash(i + 9) * .9);
    }
  }

  function floorShadow(ctx, c, t) {
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 33);
    g.addColorStop(0, 'rgba(0,0,0,.62)');
    g.addColorStop(.55, 'rgba(0,0,0,.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(2, 1, 31, 4.4, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba(c.accent, .34);
    ctx.lineWidth = .35;
    ctx.beginPath();
    ctx.ellipse(2, .6, 23, 2.6, 0, 0, TAU);
    ctx.stroke();
    // four tick marks around the landing spot
    for (let i = 0; i < 4; i++) {
      const a = t * .25 + i * TAU / 4;
      ctx.fillStyle = rgba(c.accent, .32);
      ctx.fillRect(Math.cos(a) * 27 - .5, Math.sin(a) * 3.6 - .5, 1, 1);
    }
  }

  /* --------------------------- arena silhouettes --------------------------- */
  // A darker, slightly larger cut-out of the same pose sits behind the hero.
  // It is not a blur: the duplicate shares the pose but is offset like a
  // printed shadow plate, which gives the composition a second depth plane.
  function behindPlate(ctx, draw) {
    ctx.save();
    ctx.translate(-3.4, -1.6);
    ctx.globalAlpha = .22;
    ctx.filter = 'none';
    draw();
    ctx.restore();
  }

  /* -------------------------------- ranger -------------------------------- */
  function rangerHero(ctx, c, t, aw) {
    // 枯影 is not a green ninja with a few dead leaves: the awakened palette
    // itself drains to autumn grey-green and bone.
    const isShade = aw && c.id === 'char_newleaf';
    const base = isShade ? mix(c.color, '#3b4034', .64) : c.color;
    const acc = isShade ? '#d6cf9a' : c.accent;
    const dark = shade(base, -.4), deep = shade(base, -.66);
    const isNinja = c.id === 'char_newleaf' || /飞刀|忍者|刀/.test((c.tags || []).join('') + (c.title || ''));
    const ranged = c.normal && c.normal.style === 'projectile';
    const phase = t * 1.2;

    behindPlate(ctx, () => {
      ctx.globalAlpha = .24;
      flowRibbon(ctx, -1, -72, 45, 6.2, 3.2, phase * .9, shade(acc, -.22), .55, 7);
      flowRibbon(ctx, -2, -68, 33, 4.2, 2.2, phase * .7 + 1.2, base, .4, 5);
    });

    // A wing of blades sits behind the torso: the bases are hidden by the
    // body, only the tips spread out like a second silhouette. The awakened
    // form grows the far wing too, so the fan reads as a blade halo rather
    // than a sunburst around the head.
    const wing = (n, x0, y0, dx, dy, ang, len0, color) => {
      for (let i = 0; i < n; i++) {
        knife(ctx, x0 + dx * i, y0 + dy * i, ang, len0 + i * 1.8, 2.6, color, acc, aw ? 4.5 : 2.4);
      }
    };
    if (aw && c.id === 'char_newleaf') {
      // 枯影: the blade wings have died. They hang down like broken branches.
      wing(4, -5.4, -57.4, -4.2, -5.4, -2.3, 22, '#c8d3b0');
      wing(4, 8.4, -58.4, 4.2, -5.2, -0.9, 22, '#c8d3b0');
      wing(3, -8.4, -48.4, -4.8, -3.4, -2.65, 19, '#7f8a6b');
    } else if (aw) {
      wing(4, -5.4, -56.4, -4.6, -6.2, -1.95, 24, '#f4ffe0');
      wing(4, 8.4, -56.4, 4.4, -6.2, -1.2, 24, '#f4ffe0');
    } else if (isNinja || ranged) {
      wing(4, -4.4, -56.4, -4.4, -6, -1.9, 22, '#e8f6d6');
    } else {
      wing(3, -4.4, -58.4, -4.6, -6.4, -1.85, 28, '#e5e0d2');
    }

    // scarves streaming away from the facing direction, sagging behind
    flowRibbon(ctx, -2, -74, 39 + Math.sin(t * 1.4) * 2.4, 5.4, 2.8, phase * .9, acc, .92, 8);
    flowRibbon(ctx, 3, -70, 29, 3.8, 1.8, phase * .7 + 1.3, shade(acc, -.25), .72, 6);
    flowRibbon(ctx, -4, -78, 23, 2.2, 1.1, phase * .5 + 2.1, '#f4ffe0', .32, 3);

    // far leg (behind, compressed by the turn)
    leg(ctx, [-9.2, -42], [-14.4, -23], [-12.4, -4.2], [4.7, 4.1], deep, acc);
    boot(ctx, -16.4, 0, -1, 5.8, shade(base, -.32), acc);
    // near leg, planted forward and larger
    leg(ctx, [3.6, -43], [10.8, -22.6], [8.8, -3.4], [5.8, 5.2], base, acc);
    boot(ctx, 7.2, 0, 1, 7.4, shade(base, -.16), acc);

    // coat tails behind the torso
    facet(ctx, [
      [-11, -52], [2, -55], [10, -42], [23, -25], [12, -11], [5, -22], [-7, -17], [-17, -28]
    ], shade(base, -.2), { hi: shade(base, .05), lo: deep, lw: .5 });
    // torso: chest turned toward the centre, waist tucked behind
    facet(ctx, [
      [-12.6, -71.6], [4.2, -75], [15.2, -67], [12.8, -54.6], [8.4, -44.6], [-1.8, -42.6], [-11.2, -47.4], [-15.2, -58.8]
    ], base, { hi: shade(base, .34), lo: dark, lw: .62 });
    // far-side plane: the turn away from the viewer sits in shadow
    facet(ctx, [[-14.6, -59.2], [-12.6, -71.4], [-8.4, -68.4], [-6.4, -45.6], [-11.2, -47.2]], shade(base, -.34), { hi: shade(base, -.12), lo: deep, lw: .28, stroke: false });
    // neck / collar shadow on the chest
    ctx.fillStyle = 'rgba(2,5,8,.28)';
    ctx.beginPath();
    ctx.ellipse(1.4, -72.4, 7.2, 2.6, -.12, 0, TAU);
    ctx.fill();
    // lit chest plane
    facet(ctx, [
      [2.2, -72.4], [13.2, -65.6], [10.8, -53.6], [4.4, -46.4], [-1.2, -52], [-2.6, -65]
    ], shade(base, .12), { hi: shade(base, .4), lo: shade(base, -.12), lw: .4, stroke: false });
    // chest slash / clan mark
    ctx.save();
    ctx.strokeStyle = rgba(acc, .95);
    ctx.shadowColor = acc;
    ctx.shadowBlur = 4;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(.8, -67.8);
    ctx.lineTo(10.8, -57.8);
    ctx.stroke();
    ctx.restore();
    // belt
    facet(ctx, [[-10.8, -48.4], [9.6, -46.2], [9, -42.2], [-10, -44.2]], deep, { lw: .4 });
    ctx.fillStyle = rgba(acc, .9);
    ctx.fillRect(-1.6, -47.8, 4.6, 3.5);
    // collar / scarf knot bridging neck and shoulders
    facet(ctx, [[-8.4, -74.8], [2.4, -78], [10.6, -74.4], [6.4, -70], [-2.4, -69.4]], shade(base, -.26), { hi: shade(base, .02), lo: deep, lw: .45 });
    // far shoulder
    facet(ctx, [
      [-12.2, -71.8], [-21.2, -67.6], [-19.2, -60.2], [-11.4, -62.8], [-8.4, -68.4]
    ], shade(base, -.26), { hi: shade(base, .02), lo: deep, lw: .45 });
    // far arm, mostly behind the torso
    arm(ctx, [-13.4, -68.6], [-20.6, -57.8], [-14.2, -47.2], [3.7, 3], shade(base, -.3), acc, 2.9);

    // head
    headHooded(ctx, c, t, { x: 2.2, y: -84, r: 8.6 });

    // near shoulder plate
    facet(ctx, [
      [5.2, -74.4], [16.6, -71], [20.4, -63.8], [10.4, -61.4], [3.2, -67.2]
    ], shade(base, .04), { hi: shade(base, .36), lo: dark, lw: .5 });
    // shoulder spike, a small forward-swept horn
    facet(ctx, [[14.2, -72.4], [23.4, -73.8], [19.4, -67.6]], shade(base, .1), { hi: shade(base, .4), lo: dark, lw: .35 });
    // cast shadow under the pauldron
    ctx.fillStyle = 'rgba(2,5,8,.26)';
    poly(ctx, [[5.4, -62.6], [19.2, -60.4], [18.4, -58.4], [4.4, -60.4]]);
    ctx.fill();
    // rim light on the lit (left) edge of the body
    ctx.save();
    ctx.strokeStyle = rgba(acc, .38);
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.moveTo(-13.4, -66.4);
    ctx.lineTo(-12.4, -52.4);
    ctx.lineTo(-9.4, -45.4);
    ctx.stroke();
    ctx.restore();

    // near arm, big foreground, bent so the hand is in front of the chest
    arm(ctx, [8.6, -69.6], [21.8, -58.6], [18.4, -46], [5.2, 3.9], base, acc, 3.8);

    // weapon and prop
    if (isNinja) {
      // a kunai held fore-shortened toward the viewer
      knife(ctx, 18, -46.6, -.5, 27, 3.8, '#eff9df', acc, 5);
      // a second blade under the off hand
      knife(ctx, -13.2, -46, 2.35, 18, 2.8, shade(base, .3), acc, 1.8);
    } else if (ranged) {
      knife(ctx, 18, -46.2, -.42, 25, 3.6, '#f4ffe0', acc, 4);
      knife(ctx, -13.2, -46, 2.35, 18, 2.8, shade(base, .3), acc, 1.8);
    } else {
      katana(ctx, 18.2, -46.6, -.98, 42, 3.6, shade(base, .55), acc, aw ? 5 : 2.5);
      knife(ctx, -13.2, -46, 2.35, 17, 2.6, shade(base, .3), acc, 1.6);
    }

    if (aw) {
      if (c.id === 'char_newleaf') {
        // 枯影: an autumn shadow composed of dead leaves, mirror silhouettes
        // and a blade that has already been used too many times.
        ctx.save();
        // two flat shadow copies offset behind the shoulder line
        for (let i = 2; i >= 1; i--) {
          ctx.save();
          ctx.globalAlpha = .16 / i;
          ctx.fillStyle = '#050d08';
          facet(ctx, [
            [-16.4 - i * 7, -76], [8.4 - i * 7, -79], [21.4 - i * 7, -66],
            [17.4 - i * 7, -45], [2.4 - i * 7, -38], [-13.4 - i * 7, -47]
          ], '#050d08', { lw: .3, stroke: false });
          ctx.restore();
        }
        // a torn shadow cloak over the green body: the silhouette changes
        // first, the leaves are only the decoration.
        ctx.save();
        ctx.globalAlpha = .62;
        ctx.fillStyle = '#07110b';
        ctx.strokeStyle = rgba(acc, .32);
        ctx.lineWidth = .4;
        poly(ctx, [
          [-13.4, -74.4], [4.4, -79.4], [18.4, -70.4], [22.4, -52],
          [15.4, -26], [9.4, -34], [3.4, -20], [-2.4, -32], [-10.4, -24],
          [-20.4, -30], [-18.4, -55]
        ]);
        ctx.fill();
        ctx.stroke();
        // tattered hood rim around the face
        ctx.fillStyle = '#050d08';
        poly(ctx, [[-10.4, -91.4], [-4.4, -99.4], [6.4, -99.4], [12.4, -90.4], [8.4, -82.4], [6.4, -90.4], [-6.4, -90.4], [-8.4, -82.4]]);
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // dim halo of falling leaves
        halo(ctx, 2.2, -62, 28, 37, rgba(acc, .16), 1, t, true);
        // a black blade, its edge still catching the leaf-light
        ctx.save();
        ctx.translate(21.4, -45.4);
        ctx.rotate(-.52);
        ctx.fillStyle = 'rgba(4,10,7,.95)';
        poly(ctx, [[0, -2.4], [34, -1.2], [41, 0], [34, 1.2], [0, 2.4], [6, 0]]);
        ctx.fill();
        ctx.strokeStyle = rgba(acc, .9);
        ctx.lineWidth = .6;
        ctx.beginPath();
        ctx.moveTo(3, 0); ctx.lineTo(40, 0);
        ctx.stroke();
        ctx.restore();
        // withered leaf crown
        for (let i = 0; i < 6; i++) {
          const a = -2.9 + i * .47;
          const x = 2.2 + Math.cos(a) * 10.4;
          const y = -93.2 + Math.sin(a) * 4.6;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(a + 1.57);
          ctx.fillStyle = rgba(i % 2 ? '#7d7650' : '#a58a52', .92);
          ctx.beginPath();
          ctx.ellipse(0, -2.6, 1.6, 3.8, i * .2, 0, TAU);
          ctx.fill();
          // dry vein
          ctx.strokeStyle = 'rgba(40,32,18,.55)';
          ctx.lineWidth = .25;
          ctx.beginPath();
          ctx.moveTo(0, -5.8); ctx.lineTo(0, .6);
          ctx.stroke();
          ctx.restore();
        }
        // one pale mask eye, the other lost to shadow
        ctx.fillStyle = 'rgba(221,255,207,.95)';
        ctx.fillRect(6.2, -84.2, 3.4, 1.2);
        ctx.fillStyle = 'rgba(4,10,7,.9)';
        ctx.fillRect(1.4, -84.6, 3.6, 1.8);
        // drifting dead leaves
        for (let i = 0; i < 14; i++) {
          const tt = (t * .18 + i * .11) % 1;
          const lx = -38 + i * 5.4 + Math.sin(t * .7 + i) * 3;
          const ly = -10 - tt * 86;
          ctx.fillStyle = rgba(i % 4 === 0 ? acc : '#8c8050', .5 - tt * .4);
          ctx.beginPath();
          ctx.ellipse(lx, ly, 1.4, .7, tt * 6 + i, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else {
      // awakened mantle: a second, larger shoulder + chest crest
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      facet(ctx, [[2.6, -73.4], [19.2, -69.6], [23.4, -61.6], [10.4, -58.4], [1.2, -64.8]], rgba(acc, .32), { hi: rgba(acc, .52), lo: rgba(acc, .1), lw: .3, stroke: false });
      // spectral sword behind the head
      katana(ctx, -27, -69, -.35, 38, 2.6, '#dfffe2', acc, 8);
      ctx.restore();
      // leaf crown
      for (let i = 0; i < 5; i++) {
        const a = -2.8 + i * .55;
        const x = 2.2 + Math.cos(a) * 10.6;
        const y = -93.4 + Math.sin(a) * 4.4;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + 1.57);
        ctx.fillStyle = rgba(i % 2 ? acc : '#f4ffe0', .88);
        ctx.beginPath();
        ctx.ellipse(0, -2.6, 1.7, 4, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      }
    }
  }

  /* -------------------------------- filth -------------------------------- */
  function filthHero(ctx, c, t, aw) {
    // 欲望主厨 trades the toxic green underlight for banquet gold: a richer
    // coat, a clean apron and gold trim everywhere the old form was sickly.
    const isChef = aw && c.id === 'char_dung';
    const base = isChef ? '#6b4328' : c.color;
    const acc = isChef ? '#ffd36e' : c.accent;
    const dark = shade(base, -.44), deep = shade(base, -.68);
    const breathe = Math.sin(t * 1.6) * .7;

    behindPlate(ctx, () => {
      ctx.fillStyle = rgba(acc, .1);
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(-9 + i * 9, -31 - i * 3 + breathe, 17, 5.4, .1, 0, TAU);
        ctx.fill();
      }
    });

    // stink haze behind the body
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const haze = ctx.createRadialGradient(2, -48, 3, 2, -46, 48);
    haze.addColorStop(0, rgba(acc, aw ? .14 : .08));
    haze.addColorStop(1, rgba(acc, 0));
    ctx.fillStyle = haze;
    ctx.beginPath();
    ctx.ellipse(2, -46, 42, 50, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // short legs
    leg(ctx, [-11, -32], [-16, -18], [-14.4, -3], [5.6, 4.8], deep, acc);
    boot(ctx, -18, 0, -1, 5.4, shade(base, -.3), acc);
    leg(ctx, [11, -32], [16, -18], [14.4, -3], [6.2, 5.2], base, acc);
    boot(ctx, 15.6, 0, 1, 6.2, shade(base, -.2), acc);

    // huge stained work coat / belly
    facet(ctx, [
      [-13.4, -68.6], [5.4, -72.4], [20.4, -65.8], [25.6, -50.4], [22.6, -30.2],
      [14.4, -18.4], [-2.4, -16.4], [-18.4, -22.4], [-24.8, -40.2], [-22.4, -58.6]
    ], base, { hi: shade(base, .28), lo: dark, lw: .62 });
    // belly plane
    facet(ctx, [
      [1.4, -63], [18.6, -60], [21.4, -44], [12.4, -27], [-2.4, -28], [-6.4, -45]
    ], shade(base, .1), { hi: shade(base, .34), lo: shade(base, -.18), lw: .4, stroke: false });
    // far-side belly in shadow, and a cast shadow under the head
    facet(ctx, [[-13.4, -68.6], [-22.4, -58.6], [-24.8, -40.2], [-18.4, -22.4], [-14.4, -28.4], [-17.4, -48.4]], shade(base, -.32), { hi: shade(base, -.1), lo: deep, lw: .3, stroke: false });
    ctx.fillStyle = 'rgba(2,5,8,.26)';
    ctx.beginPath();
    ctx.ellipse(2.4, -71.4, 9.4, 3.2, -.06, 0, TAU);
    ctx.fill();
    // apron edge shadow
    ctx.fillStyle = 'rgba(30,24,16,.28)';
    poly(ctx, [[-11.4, -55], [13.4, -53.4], [12.8, -50.8], [-10.8, -52.4]]);
    ctx.fill();
    // apron: a pristine banquet white for 欲望主厨, a stained work apron before
    facet(ctx, [
      [-11.4, -55], [13.4, -53.4], [18.4, -21.4], [9.4, -14.4], [-10.4, -16.4], [-16.4, -30]
    ], isChef ? '#f3ead6' : 'rgba(226,214,184,.78)', {
      hi: isChef ? '#fffaf0' : '#f2e8cf',
      lo: isChef ? 'rgba(198,174,132,.85)' : 'rgba(157,143,113,.85)',
      lw: .45, ink: 'rgba(40,33,22,.55)'
    });
    // apron stains (the awakened chef keeps a clean apron)
    if (!isChef) {
      ctx.fillStyle = rgba(deep, .7);
      for (let i = 0; i < 6; i++) {
        const sx = -8 + (i % 3) * 9 + hash(i) * 3;
        const sy = -42 + i * 4.4;
        ctx.beginPath();
        ctx.ellipse(sx, sy, 2.6 + hash(i + 2) * 1.4, 1 + hash(i + 4) * .8, -.3, 0, TAU);
        ctx.fill();
      }
    }
    // apron sigil
    ctx.save();
    ctx.strokeStyle = rgba(acc, aw ? .8 : .34);
    ctx.lineWidth = .7;
    if (aw) {
      ctx.shadowColor = acc;
      ctx.shadowBlur = 5;
    }
    poly(ctx, [[0, -45], [5, -40], [0, -35], [-5, -40]]);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -40, 3, 0, TAU);
    ctx.stroke();
    ctx.restore();
    // belt
    facet(ctx, [[-16, -58], [18, -56], [17.4, -52.4], [-15.4, -54.4]], deep, { lw: .4 });
    // rim light along the near (right) flank
    ctx.save();
    ctx.strokeStyle = rgba(acc, .3);
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.moveTo(25.2, -56.4);
    ctx.lineTo(23.4, -38.4);
    ctx.lineTo(18.4, -22.4);
    ctx.stroke();
    ctx.restore();

    // far arm: a dripping lump before, a small gold plate after
    arm(ctx, [-17.4, -65.4], [-25.4, -53], [-23.4, -41], [4.4, 3.4], shade(base, -.28), acc, 3.2);
    if (isChef) {
      ctx.fillStyle = 'rgba(255,246,218,.88)';
      ctx.strokeStyle = rgba(acc, .9);
      ctx.lineWidth = .55;
      ctx.beginPath();
      ctx.ellipse(-25.4, -38.4, 6.4, 2.4, -.15, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = shade(acc, -.18);
      ctx.beginPath();
      ctx.ellipse(-25.4, -40, 2.8, 1.6, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba('#6b3a24', .6);
      ctx.lineWidth = .4;
      ctx.beginPath();
      ctx.moveTo(-27.8, -40.6);
      ctx.lineTo(-23.4, -40.2);
      ctx.stroke();
    } else {
      ctx.fillStyle = shade(base, -.16);
      ctx.beginPath();
      ctx.ellipse(-25.4, -38.4, 5.6, 5.2, .2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = .45;
      ctx.stroke();
      ctx.fillStyle = rgba(acc, .65);
      ctx.fillRect(-27.8, -36.6, 1.2, 1.2);
      // drips
      for (let i = 0; i < 3; i++) {
        const dy = ((t * 5 + i * 2.6) % 8);
        ctx.fillStyle = rgba(acc, .4 - dy * .04);
        ctx.fillRect(-27 + i * 1.6, -33 + dy, .9, 1.6);
      }
    }

    // head
    const hx = 2.4, hy = -81.4 + breathe;
    facet(ctx, [[hx - 8.4, hy + 1.4], [hx - 7.6, hy - 6.8], [hx - 1.4, hy - 9.4], [hx + 6.8, hy - 6.4], [hx + 8.6, hy + 1.8], [hx + 4.4, hy + 8.2], [hx - 4.4, hy + 8.6]], shade(base, -.08), { hi: shade(base, .16), lo: shade(base, -.44), lw: .5 });
    // hood rim
    facet(ctx, [[hx - 8.8, hy + 2.2], [hx - 7.4, hy - 7.6], [hx - 1.4, hy - 10.4], [hx + 7.2, hy - 7.2], [hx + 8.8, hy + 1.4], [hx + 4.2, hy + .4], [hx - 1, hy - 2], [hx - 5.6, hy + .6]], deep, { lw: .4 });
    // cook hat
    facet(ctx, [[hx - 8.4, hy - 10.2], [hx - 7.6, hy - 15.4], [hx + 1.8, hy - 17.6], [hx + 8.6, hy - 13.6], [hx + 9.2, hy - 9.8], [hx + 1, hy - 8.8]], '#e9dfc8', { hi: '#fff8e6', lo: '#aa9c7e', lw: .45, ink: 'rgba(38,32,22,.55)' });
    ctx.fillStyle = isChef ? '#ffd36e' : '#d3c5a7';
    ctx.fillRect(hx - 8.2, hy - 12.2, 17.2, 2.4);
    if (isChef) {
      ctx.fillStyle = 'rgba(255,250,225,.8)';
      ctx.fillRect(hx - 8.2, hy - 12.2, 17.2, .6);
    }
    // eyes + grin
    ctx.save();
    ctx.shadowColor = acc;
    ctx.shadowBlur = aw ? 8 : 4;
    ctx.fillStyle = acc;
    ctx.fillRect(hx - 4.6, hy - 1.2, 2.2, 1.5);
    ctx.fillRect(hx + 3.2, hy - 1.6, 2.2, 1.5);
    ctx.restore();
    // bulbous nose and a smug cheek line
    facet(ctx, [[hx + .2, hy + .8], [hx + 2.8, hy + 1.2], [hx + 2.4, hy + 3.8], [hx + .2, hy + 3.2]], shade(base, -.24), { hi: shade(base, .02), lo: shade(base, -.44), lw: .3 });
    ctx.strokeStyle = 'rgba(247,227,176,.92)';
    ctx.lineWidth = .75;
    ctx.beginPath();
    ctx.arc(hx + .6, hy + 3.6, 3.8, .2, Math.PI - .2);
    ctx.stroke();
    // stubble
    ctx.fillStyle = rgba(deep, .5);
    ctx.fillRect(hx - 4.2, hy + 6.4, 9.6, .8);

    // near shoulder slab, larger because it is closest to the viewer
    facet(ctx, [[8.4, -70.4], [22.4, -67.4], [26.4, -59.4], [15.4, -56.4], [7.4, -62.4]], shade(base, .06), { hi: shade(base, .34), lo: shade(base, -.22), lw: .5 });
    // near arm with ladle
    arm(ctx, [20.4, -62.4], [30.4, -52.4], [31.4, -41.4], [5.4, 4.2], shade(base, .04), acc, 4);
    ctx.save();
    ctx.translate(31.4, -41.4);
    ctx.rotate(-.42);
    ctx.strokeStyle = '#c8a66b';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(5.4, -25.4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(60,40,20,.55)';
    ctx.lineWidth = .35;
    ctx.beginPath();
    ctx.moveTo(-.8, 0);
    ctx.lineTo(4.6, -25.4);
    ctx.stroke();
    ctx.fillStyle = '#6a4a2c';
    ctx.beginPath();
    ctx.ellipse(6.2, -27.4, 5.4, 2.8, -.36, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = .45;
    ctx.stroke();
    ctx.fillStyle = rgba(acc, .62);
    ctx.beginPath();
    ctx.ellipse(6.2, -27.6, 3.4, 1.5, -.36, 0, TAU);
    ctx.fill();
    // dripping from the ladle
    for (let i = 0; i < 2; i++) {
      const dy = ((t * 7 + i * 3.2) % 7);
      ctx.fillStyle = rgba(acc, .5 - dy * .05);
      ctx.fillRect(7.4 + i, -24 + dy, .9, 1.5);
    }
    ctx.restore();

    // flies (the awakened chef has no flies, only steam and gold)
    if (!isChef) {
      for (let i = 0; i < 4; i++) {
        const fx = 2 + Math.sin(t * 2.1 + i * 2.2) * (17 + i * 3);
        const fy = -52 + Math.cos(t * 1.7 + i) * (11 + i * 2);
        ctx.fillStyle = 'rgba(18,16,11,.9)';
        ctx.fillRect(fx - .5, fy - .5, 1.1, 1.1);
        ctx.fillStyle = rgba(acc, .3);
        ctx.fillRect(fx - 1.4, fy - 1.2, .9, .9);
        ctx.fillRect(fx + .8, fy - 1.2, .9, .9);
      }
    }

    if (aw) {
      if (c.id === 'char_dung') {
        // 欲望主厨: banquet gold, a cutlery crown, and three desire orbs.
        const gold = '#ffd36e';
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        halo(ctx, hx + .4, hy - 9.4, 25, 18, rgba(gold, .5), 1, t, true);
        // rising steam
        for (let i = 0; i < 4; i++) {
          const sx = -18 + i * 12;
          ctx.strokeStyle = rgba('#ffeccb', .16);
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(sx, -16);
          ctx.bezierCurveTo(sx - 8, -36, sx + 8, -52, sx + 2, -76);
          ctx.stroke();
        }
        // cutlery crown
        for (let i = 0; i < 5; i++) {
          const x = hx - 9 + i * 4.5;
          ctx.strokeStyle = rgba(gold, .9);
          ctx.fillStyle = rgba(gold, .9);
          ctx.lineWidth = .65;
          if (i % 2 === 0) {
            // fork
            for (let f = -1; f <= 1; f++) {
              ctx.beginPath();
              ctx.moveTo(x + f * 1.2, hy - 16);
              ctx.lineTo(x + f * 1.2, hy - 22);
              ctx.stroke();
            }
            ctx.beginPath();
            ctx.moveTo(x, hy - 16); ctx.lineTo(x, hy - 23);
            ctx.stroke();
          } else {
            // knife / spoon silhouette
            ctx.beginPath();
            ctx.moveTo(x, hy - 16);
            ctx.lineTo(x + 1.4, hy - 24);
            ctx.lineTo(x + 2.8, hy - 16);
            ctx.closePath();
            ctx.fill();
          }
        }
        // three desires: appetite, lust, dominion
        const orbs = [
          { x: hx - 24, y: -52, color: '#ffd36e', kind: 'fork' },
          { x: hx + 1, y: -101, color: '#ff9b9b', kind: 'heart' },
          { x: hx + 26, y: -50, color: '#ffcf6b', kind: 'crown' }
        ];
        orbs.forEach((o, i) => {
          const bob = Math.sin(t * 1.7 + i * 2.1) * 1.8;
          ctx.shadowColor = o.color;
          ctx.shadowBlur = 7;
          ctx.fillStyle = rgba(o.color, .28);
          ctx.beginPath();
          ctx.arc(o.x, o.y + bob, 4.6, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = rgba(o.color, .85);
          ctx.lineWidth = .5;
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = o.color;
          ctx.fillStyle = o.color;
          ctx.lineWidth = 1;
          ctx.save();
          ctx.translate(o.x, o.y + bob);
          if (o.kind === 'fork') {
            ctx.beginPath();
            ctx.moveTo(-2.4, -3); ctx.lineTo(-2.4, 3);
            ctx.moveTo(0, -3); ctx.lineTo(0, 3);
            ctx.moveTo(2.4, -3); ctx.lineTo(2.4, 3);
            ctx.stroke();
          } else if (o.kind === 'heart') {
            ctx.beginPath();
            ctx.moveTo(0, 3.4);
            ctx.bezierCurveTo(-5.4, 0, -3.6, -4.4, 0, -1.8);
            ctx.bezierCurveTo(3.6, -4.4, 5.4, 0, 0, 3.4);
            ctx.fill();
          } else {
            poly(ctx, [[-3.4, 2], [-3.4, -2.8], [-1.4, 0], [0, -3.4], [1.4, 0], [3.4, -2.8], [3.4, 2]]);
            ctx.fill();
          }
          ctx.restore();
        });
        // gold apron sigil and a plate ring at the feet
        ctx.strokeStyle = rgba(gold, .8);
        ctx.lineWidth = .8;
        poly(ctx, [[2.4, -45], [7.4, -40], [2.4, -35], [-2.6, -40]]);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(2.4, -40, 3.2, 0, TAU);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const a = t * .8 + i * TAU / 3;
          const px = 2 + Math.cos(a) * 30;
          const py = -38 + Math.sin(a) * 8;
          ctx.strokeStyle = rgba('#fff0cc', .55);
          ctx.lineWidth = .6;
          ctx.beginPath();
          ctx.ellipse(px, py, 7.4, 2.2, a, 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
        // warm banquet glow on the apron / shoulders
        facet(ctx, [[12.4, -70.4], [16.4, -77.4], [20.4, -67.4]], rgba(gold, .35), { hi: rgba(gold, .6), lo: rgba(gold, .08), lw: .3 });
        facet(ctx, [[-16.4, -69.4], [-20.4, -75.4], [-22.4, -66]], rgba(gold, .28), { hi: rgba(gold, .5), lo: rgba(gold, .04), lw: .3 });
      } else {
      // toxic halo behind the hat
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      halo(ctx, hx + .4, hy - 10.4, 19, 15, rgba(acc, .5), 1, t, true);
      ctx.restore();
      // toxic crown
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) {
        const x = hx - 9 + i * 4.4;
        const hgt = 8 + (i % 2) * 5;
        const flame = grad(ctx, x, hy - 16, x, hy - 16 - hgt, [[0, rgba(acc, .85)], [1, rgba(acc, 0)]]);
        ctx.fillStyle = flame;
        poly(ctx, [[x - 2.4, hy - 16], [x + 2.4, hy - 16], [x + Math.sin(t * 3 + i) * 1.6, hy - 16 - hgt]]);
        ctx.fill();
      }
      ctx.restore();
      // floating rot orbs
      for (let i = 0; i < 3; i++) {
        const a = t * .55 + i * TAU / 3;
        const ox = 2 + Math.cos(a) * (25 + i * 2);
        const oy = -52 + Math.sin(a) * 15;
        ctx.save();
        ctx.shadowColor = acc;
        ctx.shadowBlur = 6;
        ctx.fillStyle = rgba(acc, .3);
        ctx.beginPath();
        ctx.arc(ox, oy, 3.4 + (i % 2), 0, TAU);
        ctx.fill();
        ctx.strokeStyle = rgba(acc, .8);
        ctx.lineWidth = .4;
        ctx.stroke();
        ctx.fillStyle = rgba(acc, .9);
        ctx.fillRect(ox - 1, oy - 1, 2, 2);
        ctx.restore();
      }
      // toxic puddle
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(acc, .16);
      ctx.beginPath();
      ctx.ellipse(2, 0, 29, 5, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(acc, .55);
      ctx.lineWidth = .35;
      ctx.beginPath();
      ctx.ellipse(2, 0, 22, 3.4, 0, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const a = hash(i + 4) * TAU;
        ctx.fillStyle = rgba(acc, .35);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 17, Math.sin(a) * .9, 1 + hash(i) * 1.2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      // sludge shoulder spikes
      facet(ctx, [[12.4, -70.4], [16.4, -77.4], [20.4, -67.4]], rgba(acc, .28), { hi: rgba(acc, .5), lo: rgba(acc, .05), lw: .3 });
      facet(ctx, [[-16.4, -69.4], [-20.4, -75.4], [-22.4, -66]], rgba(acc, .2), { hi: rgba(acc, .4), lo: rgba(acc, .02), lw: .3 });
      }
    }
  }

  /* -------------------------------- ronin -------------------------------- */
  function roninHero(ctx, c, t, aw) {
    // 最后剑豪: the burning orange ronin becomes a cold, lacquered sword
    // master. The accent turns bone-white, the coat slate, the hat black.
    const isSwordSaint = aw && c.id === 'char_ronin';
    const base = isSwordSaint ? '#4a5558' : c.color;
    const acc = isSwordSaint ? '#e8fff2' : c.accent;
    const dark = shade(base, -.44), deep = shade(base, -.7);
    const straw = isSwordSaint ? '#3a3a36' : '#b99a62';
    const strawDark = isSwordSaint ? '#222220' : '#6f5732';

    behindPlate(ctx, () => {
      flowRibbon(ctx, -1, -72, 49, 7.2, 3.6, t * 1.1, shade(acc, -.3), .5, 8);
    });
    // 最后剑豪: a halo of seven blades behind the body, drawn before the
    // silhouette so only the tips fan out around the shoulders and hat.
    if (isSwordSaint) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) {
        const a = -2.62 + i * .44;
        const cx = 2.4, cy = -58;
        const x0 = cx + Math.cos(a) * 18;
        const y0 = cy + Math.sin(a) * 15;
        katana(ctx, x0, y0, a, 26, 2.2, 'rgba(236,255,242,.72)', i % 2 ? '#f4fff2' : acc, 4);
      }
      ctx.restore();
    }
    // burnt scarf, tied below the hat brim
    flowRibbon(ctx, 1, -70, 45 + Math.sin(t) * 2.4, 4.8, 2.2, t * 1.2, acc, .84, 12);
    flowRibbon(ctx, 4, -66, 31, 3, 1.5, t * 1.2 + 1.2, shade(acc, -.3), .55, 9);

    // legs hidden by the coat, only the wrapped shins show
    leg(ctx, [-7.4, -38], [-10.6, -20], [-9.4, -4], [4.4, 3.6], deep, acc);
    boot(ctx, -13, 0, -1, 5.4, shade(base, -.34), acc);
    leg(ctx, [4.6, -38], [8.8, -19], [7.8, -3.6], [5, 4.2], base, acc);
    boot(ctx, 5.6, 0, 1, 6.2, shade(base, -.2), acc);

    // long ragged coat
    facet(ctx, [
      [-15.4, -73], [8.4, -76], [19.4, -66.4], [18.4, -38], [23.4, -10.4],
      [13.4, -3], [8.4, -13.4], [1.4, -5.4], [-3.6, -15.4], [-13.4, -9.4],
      [-21.4, -15.4], [-19.4, -37], [-22.4, -56]
    ], base, { hi: shade(base, .2), lo: dark, lw: .62 });
    // far side of the coat turns away from the light
    facet(ctx, [[-15.4, -73], [-21.4, -56], [-19.4, -37], [-21.4, -15.4], [-13.4, -9.4], [-11.4, -30.4], [-10.4, -58.4]], shade(base, -.3), { hi: shade(base, -.08), lo: deep, lw: .3, stroke: false });
    // head / hat cast shadow on the shoulders
    ctx.fillStyle = 'rgba(2,5,8,.3)';
    ctx.beginPath();
    ctx.ellipse(1.4, -71.6, 12.4, 3.4, -.04, 0, TAU);
    ctx.fill();
    // inner robe
    facet(ctx, [[-5.4, -68], [5.4, -67], [8.4, -29], [1.4, -22], [-6.4, -30]], deep, { hi: shade(base, -.18), lo: shade(base, -.76), lw: .4 });
    // sash
    facet(ctx, [[-18, -53.4], [14, -52.4], [13.4, -47.4], [-17.4, -48.4]], acc, { hi: shade(acc, .28), lo: shade(acc, -.32), lw: .4, ink: 'rgba(35,20,10,.6)' });
    // torn coat highlight
    ctx.strokeStyle = rgba(acc, .3);
    ctx.lineWidth = .45;
    ctx.beginPath();
    ctx.moveTo(-12, -64);
    ctx.lineTo(-15, -40);
    ctx.lineTo(-9, -30);
    ctx.stroke();
    // cool rim light on the lit shoulder / sleeve
    ctx.save();
    ctx.strokeStyle = rgba('#f4e9d4', .22);
    ctx.lineWidth = .6;
    ctx.beginPath();
    ctx.moveTo(-10.4, -70.4);
    ctx.lineTo(-17.4, -64.4);
    ctx.lineTo(-18.4, -58.4);
    ctx.stroke();
    ctx.restore();

    // far shoulder / sleeve
    facet(ctx, [[-12.4, -72], [-22.4, -67.4], [-20.4, -58.4], [-13.4, -61.4]], shade(base, -.24), { hi: shade(base, 0), lo: deep, lw: .45 });
    arm(ctx, [-13.4, -70.4], [-21.4, -58], [-16.4, -47.4], [3.8, 3], shade(base, -.28), acc, 3);

    // head: low-brim hat hides the face
    const hx = 2.4, hy = -82.6;
    facet(ctx, [[hx - 7.4, hy + 2.4], [hx - 6.6, hy - 6.4], [hx + .6, hy - 8.6], [hx + 7.4, hy - 5.2], [hx + 7.8, hy + 3.2], [hx + 2.4, hy + 7.4], [hx - 3.4, hy + 7.4]], shade(base, -.1), { hi: shade(base, .12), lo: shade(base, -.48), lw: .5 });
    // face cloth
    facet(ctx, [[hx - 7.2, hy + 2.4], [hx + 7.2, hy + 1.2], [hx + 5.4, hy + 7], [hx - 3.6, hy + 7.6]], deep, { lw: .35, stroke: false });
    // collar / neck wrap below the face
    facet(ctx, [[hx - 9.4, hy + 6.4], [hx + 8.4, hy + 5.4], [hx + 7.4, hy + 10.4], [hx - 5.4, hy + 11.4]], shade(base, -.3), { hi: shade(base, -.05), lo: deep, lw: .35 });
    // glowing eye
    ctx.save();
    ctx.strokeStyle = acc;
    ctx.shadowColor = acc;
    ctx.shadowBlur = aw ? 9 : 5;
    ctx.lineWidth = .9;
    ctx.beginPath();
    ctx.moveTo(hx + 1.4, hy + 1.2);
    ctx.lineTo(hx + 6.2, hy + .6);
    ctx.stroke();
    ctx.restore();
    // hat brim in perspective: far side lower, near side sweeps toward viewer
    ctx.save();
    ctx.translate(hx + .4, hy - 5.4);
    ctx.rotate(-.075);
    const brim = grad(ctx, -30, 0, 26, 0, [[0, strawDark], [.45, straw], [1, isSwordSaint ? '#8b8d89' : '#d8bd83']]);
    ctx.fillStyle = brim;
    ctx.strokeStyle = 'rgba(36,26,14,.65)';
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.ellipse(0, 0, 28.4, 5.6, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // crown of the hat
    facet(ctx, [[-12.4, .4], [-5.4, -9.4], [3.4, -10.4], [12.4, -.4], [1.4, 2.6]], straw, { hi: isSwordSaint ? '#a9aba5' : '#e0c98f', lo: strawDark, lw: .45, ink: 'rgba(36,26,14,.55)' });
    // scorched notch
    ctx.fillStyle = 'rgba(27,20,12,.9)';
    poly(ctx, [[-27.4, .8], [-21.4, -.8], [-23.4, 2.2]]);
    ctx.fill();
    // woven straw texture on the brim
    ctx.strokeStyle = 'rgba(74,55,28,.32)';
    ctx.lineWidth = .3;
    for (let i = 0; i < 6; i++) {
      const yy = -2.4 + i * 1.1;
      ctx.beginPath();
      ctx.moveTo(-24.4 + i, yy);
      ctx.quadraticCurveTo(0, yy + 1.6, 24.4 - i, yy);
      ctx.stroke();
    }
    // brim rim light
    ctx.strokeStyle = rgba(acc, .55);
    ctx.lineWidth = .5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 27.6, 5, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.restore();

    // scabbard behind the hip
    ctx.save();
    ctx.translate(-14.4, -34.4);
    ctx.rotate(.42);
    ctx.strokeStyle = shade(base, -.5);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -23.4);
    ctx.stroke();
    ctx.strokeStyle = rgba(acc, .45);
    ctx.lineWidth = .4;
    ctx.beginPath();
    ctx.moveTo(-.6, -3);
    ctx.lineTo(3.4, -4);
    ctx.stroke();
    ctx.restore();

    // near arm
    arm(ctx, [9.4, -68.4], [21.4, -55.4], [18.4, -43.4], [5, 3.7], base, acc, 3.6);
    // katana held low, crossing the body toward the outside
    katana(ctx, 18.2, -44.2, 2.26, 48, 3.8, '#e1dbcc', acc, aw ? 6 : 2.5);

    if (aw) {
      if (c.id === 'char_ronin') {
        // 最后剑豪: a quiet ring of seven spectral blades and a cracked halo.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // cracked, almost extinguished halo
        ctx.strokeStyle = rgba(acc, .62);
        ctx.lineWidth = 1.1;
        ctx.setLineDash([7, 4, 2, 4]);
        ctx.lineDashOffset = -t * 9;
        ctx.beginPath();
        ctx.ellipse(hx + .4, hy - 4.4, 27, 20, 0, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        // one cold horizontal cut across the composition
        const cut = grad(ctx, -40, hy - 10, 42, hy - 2, [[0, 'rgba(255,250,235,0)'], [.5, 'rgba(255,250,235,.5)'], [1, rgba(acc, 0)]]);
        ctx.strokeStyle = cut;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-44, hy - 9);
        ctx.quadraticCurveTo(0, hy - 7, 44, hy - 1);
        ctx.stroke();
        // sword shadows arrayed behind the shoulders
        for (let i = 0; i < 4; i++) {
          const sx = -22 + i * 14;
          ctx.strokeStyle = rgba('#eafff2', .18);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, -20);
          ctx.lineTo(sx - 5, -78);
          ctx.stroke();
        }
        ctx.restore();
      } else {
      // burning halo behind the hat
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      halo(ctx, hx + .4, hy - 4.4, 25, 19, rgba(acc, .55), 1, t, true);
      for (let i = 0; i < 16; i++) {
        const a = t * .3 + i * TAU / 16;
        const rr = 26 + Math.sin(t * 2 + i) * 2;
        const x = hx + .4 + Math.cos(a) * rr;
        const y = hy - 4.4 + Math.sin(a) * rr * .78;
        ctx.fillStyle = rgba(acc, .3 + .45 * Math.abs(Math.sin(t * 3 + i)));
        poly(ctx, [[x, y - 1.4], [x + .8, y], [x, y + 1.4], [x - .8, y]]);
        ctx.fill();
      }
      ctx.restore();
      // spectral second blade
      katana(ctx, -20, -46, -.35, 42, 2.4, 'rgba(223,255,232,.72)', acc, 8);
      // ember cracks on the coat
      ctx.save();
      ctx.strokeStyle = rgba(acc, .65);
      ctx.shadowColor = acc;
      ctx.shadowBlur = 4;
      ctx.lineWidth = .5;
      ctx.beginPath();
      ctx.moveTo(-8, -66);
      ctx.lineTo(-4, -58);
      ctx.lineTo(-9, -50);
      ctx.lineTo(-5, -42);
      ctx.moveTo(9, -64);
      ctx.lineTo(5, -55);
      ctx.lineTo(10, -47);
      ctx.stroke();
      ctx.restore();
      // floating embers
      for (let i = 0; i < 12; i++) {
        const rise = (t * .34 + i * .17) % 1;
        const ex = -24 + i * 4.4 + Math.sin(t * 2 + i) * 2.4;
        const ey = -8 - rise * 84;
        ctx.fillStyle = rgba(acc, .6 - rise * .5);
        ctx.fillRect(ex, ey, .9, 1.4);
      }
      }
    } else {
      // ordinary embers
      for (let i = 0; i < 4; i++) {
        const rise = (t * .34 + i * .21) % 1;
        ctx.fillStyle = rgba(acc, .45 - rise * .4);
        ctx.fillRect(-15 + i * 7, -8 - rise * 60, .8, 1.2);
      }
    }
  }

  /* -------------------------------- vector -------------------------------- */
  function vectorHero(ctx, c, t, aw) {
    // 相位神: the purple duelist resolves into a white-cyan phase body, with
    // the original accent kept only as a secondary glitch colour.
    const isPhase = aw && c.id === 'char_vector';
    const base = isPhase ? '#7fd8e8' : c.color;
    const acc = isPhase ? '#f2ffff' : c.accent;
    const dark = shade(base, -.48), deep = shade(base, -.7);
    const hover = Math.sin(t * 1.4) * 1.2;
    const headChar = isPhase ? Object.assign({}, c, { color: base }) : c;

    behindPlate(ctx, () => {
      // two offset dimension echoes
      for (let i = 1; i <= 2; i++) {
        ctx.save();
        ctx.translate(-i * 5.6, -i * .7);
        ctx.globalAlpha = .26 / i;
        facet(ctx, [[-16.4, -72], [14.4, -74.4], [20.4, -56.4], [10.4, -40.4], [-10.4, -41], [-20.4, -56]], base, { lw: .3, stroke: false });
        ctx.globalAlpha = .5 / i;
        ctx.strokeStyle = acc;
        ctx.lineWidth = 1;
        poly(ctx, [[-16.4, -72], [14.4, -74.4], [20.4, -56.4], [10.4, -40.4], [-10.4, -41], [-20.4, -56]], false);
        ctx.stroke();
        diamondHead(ctx, headChar, t, 1.4, -85.4, 9.2, acc);
        ctx.restore();
      }
    });
    // perspective floor grid, anchored to the figure's vanishing point
    ctx.save();
    ctx.strokeStyle = rgba(acc, .12);
    ctx.lineWidth = .28;
    for (let i = 0; i < 9; i++) {
      const x = -44 + i * 11;
      ctx.beginPath();
      ctx.moveTo(x, 1);
      ctx.lineTo(x * .12, -50);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const k = i / 6;
      const yy = 1 - k * 48;
      const spread = 44 * (1 - k) + 4;
      ctx.beginPath();
      ctx.moveTo(-spread, yy);
      ctx.lineTo(spread, yy);
      ctx.stroke();
    }
    ctx.restore();
    // floating geometry behind
    for (let i = 0; i < 9; i++) {
      const a = t * .18 + i * TAU / 9;
      const rr = 27 + (i % 3) * 9;
      shard(ctx, Math.cos(a) * rr - 4, -57 + Math.sin(a) * rr * 1.15, 1.6 + (i % 2), a, rgba(i % 2 ? acc : base, .24), 1);
    }
    // ground coordinate ring (no feet)
    ctx.save();
    ctx.globalAlpha = .6;
    ctx.strokeStyle = rgba(acc, .3);
    ctx.lineWidth = .35;
    ctx.beginPath();
    ctx.ellipse(0, -1, 25, 3.4, 0, 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      ctx.fillStyle = rgba(acc, .4);
      ctx.fillRect(Math.cos(a) * 25 - .4, Math.sin(a) * 3.4 - .4, .8, .8);
    }
    ctx.restore();

    const y0 = hover;
    ctx.save();
    ctx.translate(0, y0);

    // legs as two prisms, ending in sharp points above the ground
    facet(ctx, [[-10.4, -39], [0, -40], [-2.4, -18.4], [-8.4, -14.4]], deep, { lw: .45 });
    facet(ctx, [[1.4, -40], [11.4, -38.4], [9.4, -16.4], [3.4, -14]], shade(base, -.35), { lw: .45 });
    ctx.strokeStyle = rgba(acc, .4);
    ctx.lineWidth = .5;
    ctx.beginPath();
    ctx.moveTo(-6, -35);
    ctx.lineTo(-5, -18);
    ctx.moveTo(6, -35);
    ctx.lineTo(7, -18);
    ctx.stroke();

    // torso hexagon
    facet(ctx, [
      [-15.4, -70.4], [12.4, -72.4], [20.4, -56.4], [10.4, -40.4], [-10.4, -41], [-20.4, -55.4]
    ], base, { hi: shade(base, .38), lo: dark, lw: .62 });
    // far-side prism plane
    facet(ctx, [[-15.4, -70.4], [-20.4, -55.4], [-10.4, -41], [-8.4, -45.4], [-13.4, -56.4]], shade(base, -.34), { hi: shade(base, -.1), lo: deep, lw: .3, stroke: false });
    // shadow under the floating head
    ctx.fillStyle = 'rgba(2,5,8,.26)';
    ctx.beginPath();
    ctx.ellipse(1.4, -71.4, 7.8, 2.2, 0, 0, TAU);
    ctx.fill();
    // inset plate
    facet(ctx, [
      [-8.4, -66.4], [7.4, -67.4], [10.4, -55.4], [3.4, -45.4], [-7.4, -46.4], [-11.4, -56.4]
    ], shade(base, .08), { hi: shade(base, .35), lo: shade(base, -.2), lw: .4, stroke: false });
    // central vector axis + nodes
    ctx.save();
    ctx.strokeStyle = acc;
    ctx.shadowColor = acc;
    ctx.shadowBlur = aw ? 7 : 3.5;
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(-1.6, -67);
    ctx.lineTo(-1.6, -44);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const ny = -63.4 + i * 7.4;
      ctx.fillStyle = i === 1 ? '#f6fffb' : rgba(acc, .95);
      poly(ctx, [[-1.6, ny - 2.1], [-.1 + 1.5, ny], [-1.6, ny + 2.1], [-3.1, ny]]);
      ctx.fill();
    }
    ctx.restore();
    // shoulder chevrons
    facet(ctx, [[-12.4, -70.4], [-27.4, -65.4], [-13.4, -61.4]], shade(base, -.28), { hi: shade(base, .05), lo: deep, lw: .4 });
    facet(ctx, [[10.4, -71.4], [26.4, -66.4], [12.4, -62.4]], shade(base, -.16), { hi: shade(base, .2), lo: dark, lw: .4 });
    // lit prism edge
    ctx.save();
    ctx.strokeStyle = 'rgba(230,240,255,.34)';
    ctx.lineWidth = .7;
    ctx.beginPath();
    ctx.moveTo(-6.4, -70.4);
    ctx.lineTo(-13.4, -56.4);
    ctx.lineTo(-10.4, -43.4);
    ctx.stroke();
    ctx.restore();

    // far arm
    arm(ctx, [-12.4, -67.4], [-22.4, -57], [-18.4, -45.4], [3.4, 2.8], shade(base, -.3), acc, 2.8);

    // head
    // a short energy neck keeps the floating head attached to the silhouette
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const neck = grad(ctx, 0, -77, 0, -69, [[0, rgba(acc, .05)], [.5, rgba(acc, .45)], [1, rgba(acc, .06)]]);
    ctx.fillStyle = neck;
    poly(ctx, [[-2.4, -77], [2.4, -77], [4.4, -69], [-4.4, -69]]);
    ctx.fill();
    ctx.restore();
    diamondHead(ctx, headChar, t, 1.4, -85.4, 9.2, acc);
    // crown of direction chevrons
    for (let i = -2; i <= 2; i++) {
      const cx = 1.4 + i * 4;
      const cy = -96.4 - (i === 0 ? 2.6 : Math.abs(i) * .8);
      ctx.strokeStyle = rgba(acc, .95);
      ctx.lineWidth = .62;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 1.8, cy + 2.2);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + 1.8, cy + 2.2);
      ctx.stroke();
    }

    // near arm, extended forward with an arrowhead
    arm(ctx, [12.4, -66.4], [25.4, -56.4], [30.4, -45.4], [4.6, 3.6], base, acc, 3.4);
    ctx.save();
    ctx.translate(31.4, -45.4);
    ctx.rotate(-.14);
    ctx.shadowColor = acc;
    ctx.shadowBlur = aw ? 9 : 4;
    ctx.fillStyle = '#f6fffb';
    poly(ctx, [[7.4, 0], [0, -3.4], [1.4, 0], [0, 3.4]]);
    ctx.fill();
    ctx.fillStyle = rgba(acc, .9);
    ctx.fillRect(-1.6, -.8, 1.8, 1.6);
    if (aw) {
      ctx.strokeStyle = rgba(acc, .7);
      ctx.lineWidth = .7;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(22, 0);
      ctx.stroke();
    }
    ctx.restore();

    // floating near shards, larger for perspective
    shard(ctx, 20.4, -20.4, 2.4, t * .8, rgba(acc, .8), 1, 4);
    shard(ctx, -19.4, -34.4, 1.8, -t * .6, rgba(base, .8), 1, 2);
    ctx.restore();

    if (aw) {
      if (c.id === 'char_vector') {
        // 相位神: phase copies, scan-line glitches and the command string.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        halo(ctx, 1.4, -55, 34, 44, rgba('#f2ffff', .2), 1, t, true);
        // three offset phase outlines of the same silhouette
        for (let i = 1; i <= 3; i++) {
          const ox = -i * 6.2;
          ctx.globalAlpha = .3 / i;
          ctx.strokeStyle = i % 2 ? '#f2ffff' : acc;
          ctx.lineWidth = 1.1;
          poly(ctx, [[-16.4 + ox, -72], [12.4 + ox, -74.4], [20.4 + ox, -56.4], [10.4 + ox, -40.4], [-10.4 + ox, -41], [-20.4 + ox, -56]], false);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(1.4 + ox, -77);
          ctx.lineTo(10.4 + ox, -86);
          ctx.lineTo(1.4 + ox, -95);
          ctx.lineTo(-7.4 + ox, -86);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        // scan glitches across the body
        for (let i = 0; i < 9; i++) {
          const yy = -34 - i * 6.2;
          const ww = 26 + hash(i + 4) * 18;
          const off = Math.sin(t * 6 + i * 2.1) * 6;
          ctx.fillStyle = rgba(i % 3 === 0 ? '#f2ffff' : acc, .06 + .08 * Math.abs(Math.sin(t * 5 + i)));
          ctx.fillRect(-ww * .5 + off, yy, ww, 1.1);
        }
        // command string
        ctx.font = `700 8px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = rgba('#f2ffff', .62 + .2 * Math.sin(t * 2.2));
        ctx.fillText('↑↑↓↓←→←→', 1.4, -106);
        // crown of arrows, brighter than the base crown
        for (let i = -2; i <= 2; i++) {
          const cx = 1.4 + i * 4.4;
          const cy = -100.4 - (i === 0 ? 2.4 : Math.abs(i) * .8);
          ctx.strokeStyle = i === 0 ? '#f2ffff' : rgba(acc, .95);
          ctx.lineWidth = .8;
          ctx.beginPath();
          ctx.moveTo(cx - 1.8, cy + 2.2);
          ctx.lineTo(cx, cy);
          ctx.lineTo(cx + 1.8, cy + 2.2);
          ctx.stroke();
        }
        // coordinate squares orbit
        for (let i = 0; i < 8; i++) {
          const a = t * .6 + i * TAU / 8;
          const xx = Math.cos(a) * 31;
          const yy = -55 + Math.sin(a) * 15;
          ctx.strokeStyle = rgba(i % 2 ? '#f2ffff' : acc, .8);
          ctx.lineWidth = .7;
          ctx.strokeRect(xx - 1.6, yy - 1.6, 3.2, 3.2);
        }
        ctx.restore();
      } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // orbit ring of tetrahedra
      for (let i = 0; i < 7; i++) {
        const a = t * .5 + i * TAU / 7;
        const rx = 31 + i % 2 * 4;
        const ry = 11;
        const x = Math.cos(a) * rx;
        const y = -55 + Math.sin(a) * ry;
        const s = Math.cos(a) * .5 + .5;
        ctx.globalAlpha = .3 + s * .6;
        shard(ctx, x, y, 1.4 + s * 1.5, a, rgba(acc, .9), 1, 4);
      }
      ctx.globalAlpha = 1;
      // coordinate grid planes
      ctx.strokeStyle = rgba(acc, .08);
      ctx.lineWidth = .3;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(-30 + i * 5, -22);
        ctx.lineTo(-40 + i * 5, -84);
        ctx.stroke();
      }
      ctx.restore();
      // extra crown plate
      facet(ctx, [[-4, -94], [6, -94], [10, -90], [0, -92.4], [-8, -89]], rgba(acc, .26), { hi: rgba(acc, .45), lo: rgba(acc, .06), lw: .3 });
      }
    }
  }

  /* -------------------------------- wisp -------------------------------- */
  function wispHero(ctx, c, t, aw) {
    const base = c.color, acc = c.accent;
    const dark = shade(base, -.46), deep = shade(base, -.72);
    const hover = Math.sin(t * 1.7) * 1.4;

    behindPlate(ctx, () => {
      // a second, translucent body shell floats behind, slightly larger
      ctx.fillStyle = rgba(base, .18);
      ctx.beginPath();
      ctx.ellipse(-2, -52, 25, 31, .1, 0, TAU);
      ctx.fill();
    });
    for (let i = 0; i < 5; i++) {
      const a = t * .55 + i * TAU / 5;
      shard(ctx, Math.cos(a) * (25 + (i % 2) * 7), -56 + Math.sin(a) * (20 + (i % 2) * 5), 1.5 + (i % 2), a, rgba(acc, .38), 1, 3);
    }

    ctx.save();
    ctx.translate(0, hover);
    // translucent tail veil down to the ground
    const veil = grad(ctx, 0, -38, 0, 0, [[0, rgba(base, .5)], [.55, rgba(base, .18)], [1, rgba(base, 0)]]);
    ctx.fillStyle = veil;
    ctx.beginPath();
    ctx.moveTo(-15.4, -40);
    ctx.bezierCurveTo(-20.4, -24, -11.4, -15.4, -6.4, -2);
    ctx.bezierCurveTo(-2.4, -13.4, 1.4, -20, 5.4, -6.4);
    ctx.bezierCurveTo(8.4, -18, 16.4, -24, 13.4, -42);
    ctx.closePath();
    ctx.fill();
    // three bone-less tendrils inside the veil
    for (let i = 0; i < 3; i++) {
      const x0 = -8 + i * 7;
      const sway = Math.sin(t * 1.4 + i * 1.7) * 3.4;
      ctx.strokeStyle = rgba(i % 2 ? acc : base, .44);
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, -35);
      ctx.quadraticCurveTo(x0 + sway, -19, x0 - 2 + sway * 1.3, -4 + (i % 2) * 2);
      ctx.stroke();
    }
    // outer shell: a soft, asymmetric blob rather than a crystal
    facet(ctx, [
      [1.4, -75.4], [10.4, -73.4], [17.4, -67.4], [20.4, -58.4], [17.4, -48.4],
      [12.4, -39.4], [5.4, -33.4], [-2.4, -34.4], [-9.4, -39.4], [-15.4, -47.4],
      [-19.4, -56.4], [-16.4, -66.4], [-9.4, -71.4]
    ], base, { hi: shade(base, .34), lo: dark, lw: .62 });
    // inner shell, lit from the upper left
    facet(ctx, [
      [-6.4, -68.4], [6.4, -69.4], [13.4, -61.4], [11.4, -50.4], [4.4, -42.4],
      [-4.4, -43.4], [-11.4, -51.4], [-12.4, -60.4]
    ], shade(base, .12), { hi: shade(base, .36), lo: shade(base, -.16), lw: .35, stroke: false });
    // a couple of floating facet plates inside the body
    for (let i = 0; i < 3; i++) {
      const a = t * .5 + i * 2.1;
      const x = Math.cos(a) * 9;
      const y = -53 + Math.sin(a) * 7;
      ctx.fillStyle = rgba(acc, .16);
      poly(ctx, [[x, y - 2.4], [x + 2, y], [x, y + 2.4], [x - 2, y]]);
      ctx.fill();
    }
    // mask: a dark bone-white guard across the upper body
    facet(ctx, [
      [-14.4, -61.4], [-9.4, -66.4], [4.4, -68.4], [15.4, -64.4], [12.4, -56.4],
      [5.4, -52.4], [-3.4, -53.4], [-10.4, -56.4]
    ], deep, { hi: shade(base, -.22), lo: shade(base, -.82), lw: .5 });
    // mask rim
    ctx.strokeStyle = rgba(acc, .6);
    ctx.lineWidth = .5;
    ctx.beginPath();
    ctx.moveTo(-12.4, -60.4);
    ctx.quadraticCurveTo(-2.4, -66.4, 13.4, -62.4);
    ctx.stroke();
    // eyes
    ctx.save();
    ctx.shadowColor = acc;
    ctx.shadowBlur = aw ? 9 : 4.5;
    ctx.fillStyle = acc;
    poly(ctx, [[-9.4, -61.4], [-2.4, -59.4], [-8.4, -55.8]]);
    ctx.fill();
    poly(ctx, [[8.4, -60.8], [1.4, -59.4], [7.4, -55.4]]);
    ctx.fill();
    // eye slits under the mask
    ctx.strokeStyle = rgba(acc, .7);
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.moveTo(-7.4, -54.4);
    ctx.lineTo(-2.4, -53.4);
    ctx.moveTo(6.4, -54.4);
    ctx.lineTo(1.4, -53.4);
    ctx.stroke();
    ctx.restore();
    // front tendril arm
    ctx.strokeStyle = rgba(acc, .74);
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(17.4, -57.4);
    ctx.quadraticCurveTo(30.4 + Math.sin(t * 2) * 2, -54.4, 28.4, -43.4);
    ctx.stroke();
    ctx.strokeStyle = rgba(base, .5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(19.4, -53.4);
    ctx.quadraticCurveTo(31.4, -48.4, 30.4, -40.4);
    ctx.stroke();
    ctx.restore();

    if (aw) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      halo(ctx, 0, -55, 28, 31, rgba(acc, .48), 1, t, true);
      // outer spectral shell
      ctx.strokeStyle = rgba(acc, .5);
      ctx.lineWidth = .6;
      ctx.beginPath();
      ctx.ellipse(0, -55, 23, 27, .08, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = rgba(acc, .24);
      ctx.beginPath();
      ctx.ellipse(0, -55, 29, 34, .08, 0, TAU);
      ctx.stroke();
      // extra eyes around the shell
      for (let i = 0; i < 6; i++) {
        const a = t * .6 + i * TAU / 6;
        const x = Math.cos(a) * 22;
        const y = -55 + Math.sin(a) * 26;
        ctx.fillStyle = rgba(acc, .6);
        poly(ctx, [[x, y - 1.4], [x + 1.2, y], [x, y + 1.4], [x - 1.2, y]]);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* -------------------------------- golem -------------------------------- */
  function golemHero(ctx, c, t, aw) {
    const base = c.color, acc = c.accent;
    const dark = shade(base, -.44), deep = shade(base, -.68);

    behindPlate(ctx, () => {
      facet(ctx, [[-31, -72], [16, -79], [37, -54], [22, -26], [-26, -24], [-40, -50]], shade(base, -.3), { lw: .2, stroke: false });
    });
    // rubble at the feet
    for (let i = 0; i < 7; i++) {
      const a = hash(i + 2) * 6.28;
      const x = Math.cos(a) * (24 + hash(i) * 11);
      const y = 2 - hash(i + 5) * 3;
      facet(ctx, [[x - 2, y - 1.2], [x + 1.8, y - 2.2], [x + 3, y + .4], [x - .6, y + 1.4]], shade(base, -.3), { hi: shade(base, .04), lo: deep, lw: .3, ink: rgba(3,6,9,.55) });
    }
    // far leg, planted back and compressed
    leg(ctx, [-15, -34], [-20, -18], [-20.4, -2], [7.4, 5.8], deep, acc);
    boot(ctx, -23, 0, -1, 8.4, shade(base, -.32), acc);
    // near leg, forward and heavier
    leg(ctx, [9, -34], [14, -17], [12, -2], [9, 7], shade(base, -.28), acc);
    boot(ctx, 11, 0, 1, 10, shade(base, -.18), acc);

    // huge torso, wider on the near side
    facet(ctx, [
      [-27.4, -72.4], [4.4, -80.4], [25.4, -73.4], [31.4, -58.4], [24.4, -37.4], [14.4, -27],
      [-12.4, -25.4], [-25.4, -34], [-32.4, -54.4]
    ], base, { hi: shade(base, .2), lo: dark, lw: .7 });
    // far side of the chest in shadow
    facet(ctx, [[-25.4, -70.4], [-8.4, -74.4], [-7.4, -40.4], [-17.4, -32.4], [-27.4, -42.4], [-29.4, -58.4]], shade(base, -.2), { hi: shade(base, 0), lo: deep, lw: .4, stroke: false });
    // near chest plate, catching the light
    facet(ctx, [[-4.4, -71.4], [14.4, -73.4], [23.4, -60.4], [16.4, -43.4], [2.4, -41.4], [-6.4, -54.4]], shade(base, .06), { hi: shade(base, .3), lo: shade(base, -.24), lw: .5 });
    // stacked belly slab
    facet(ctx, [[-16.4, -43.4], [12.4, -41.4], [18.4, -31.4], [8.4, -25.4], [-12.4, -26.4], [-19.4, -34.4]], shade(base, -.05), { hi: shade(base, .16), lo: shade(base, -.4), lw: .45 });
    // cracks
    ctx.save();
    ctx.strokeStyle = rgba(acc, aw ? .98 : .7);
    ctx.shadowColor = acc;
    ctx.shadowBlur = aw ? 9 : 4;
    ctx.lineWidth = .9;
    ctx.beginPath();
    ctx.moveTo(-14, -65);
    ctx.lineTo(-6, -58);
    ctx.lineTo(-12, -50);
    ctx.lineTo(-3, -44);
    ctx.lineTo(1, -35);
    ctx.moveTo(8, -62);
    ctx.lineTo(14, -53);
    ctx.lineTo(9, -45);
    ctx.stroke();
    ctx.restore();
    // rock crown / backpack slabs
    facet(ctx, [[-25, -72], [-18, -85], [-8, -78], [-13, -69]], shade(base, .04), { hi: shade(base, .26), lo: shade(base, -.36), lw: .45 });
    facet(ctx, [[-10, -80], [-1, -91], [7, -82], [1, -74]], shade(base, -.06), { hi: shade(base, .14), lo: shade(base, -.42), lw: .4 });
    facet(ctx, [[-19, -86], [-12, -94], [-5, -87], [-11, -80]], shade(base, .02), { hi: shade(base, .22), lo: shade(base, -.32), lw: .35 });

    // tiny head set forward into the shoulders
    const hx = 9, hy = -82.4;
    facet(ctx, [[hx - 6, hy + 2.4], [hx - 5, hy - 5.4], [hx, hy - 7.4], [hx + 5.6, hy - 4.4], [hx + 6.6, hy + 2.4], [hx + 1.4, hy + 5.4], [hx - 3.4, hy + 5.4]], shade(base, .08), { hi: shade(base, .3), lo: shade(base, -.34), lw: .45 });
    ctx.save();
    ctx.shadowColor = acc;
    ctx.shadowBlur = aw ? 8 : 3;
    ctx.fillStyle = acc;
    ctx.fillRect(hx - 3.2, hy - 1, 2.4, .9);
    ctx.fillRect(hx + 1.6, hy - 1, 2.4, .9);
    ctx.restore();

    // near arm / huge fist in the foreground
    arm(ctx, [23.4, -68.4], [32.4, -51.4], [30.4, -36.4], [6.8, 5.4], base, acc, 5.4);
    facet(ctx, [[25.4, -41.4], [38.4, -42.4], [41.4, -32.4], [33.4, -23.4], [24.4, -28.4], [22.4, -35.4]], shade(base, .08), { hi: shade(base, .34), lo: shade(base, -.3), lw: .55 });
    // knuckle facets
    ctx.strokeStyle = rgba(deep, .7);
    ctx.lineWidth = .5;
    ctx.beginPath();
    ctx.moveTo(30, -38);
    ctx.lineTo(39.4, -37.4);
    ctx.moveTo(28, -33);
    ctx.lineTo(36.4, -32.4);
    ctx.stroke();
    // far fist, tucked behind
    facet(ctx, [[-25, -53], [-35, -55], [-38, -46], [-30, -40], [-23, -45]], shade(base, -.24), { hi: shade(base, .01), lo: shade(base, -.52), lw: .5 });

    if (aw) {
      // floating monolith shards
      for (let i = 0; i < 5; i++) {
        const a = t * .4 + i * TAU / 5;
        const x = Math.cos(a) * 33;
        const y = -62 + Math.sin(a) * 18;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a);
        facet(ctx, [[-3.4, -4.4], [4, -2.6], [3.4, 3.4], [-3.6, 4]], shade(base, .1), { hi: shade(base, .32), lo: shade(base, -.4), lw: .35, ink: rgba(3,6,9,.6) });
        ctx.restore();
      }
      // magma glow under the plates
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(4, -50, 3, 4, -50, 34);
      glow.addColorStop(0, rgba(acc, .18));
      glow.addColorStop(1, rgba(acc, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(4, -50, 34, 38, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgba(acc, .14);
      ctx.beginPath();
      ctx.ellipse(0, 0, 38, 6.4, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  /* -------------------------------- drifter -------------------------------- */
  function drifterHero(ctx, c, t, aw) {
    const base = c.color, acc = c.accent;
    const dark = shade(base, -.46), deep = shade(base, -.72);

    behindPlate(ctx, () => {
      flowRibbon(ctx, -1, -72, 51, 6.4, 3.2, t * 1.1, shade(acc, -.3), .5, 8);
    });
    flowRibbon(ctx, 0, -74, 44 + Math.sin(t * 1.2) * 2, 5.6, 2.8, t * 1.1, acc, .84, 7);
    flowRibbon(ctx, 3, -69, 31, 3.4, 1.7, t * 1.1 + 1.2, shade(acc, -.25), .52, 5);

    // cloak cone, with the near shoulder raised and the hem cut by the wind
    facet(ctx, [
      [-16.4, -71.4], [5.4, -77], [18.4, -68.4], [22.4, -38.4], [28.4, -2.4],
      [8.4, -14.4], [-2.4, -2.4], [-10.4, -15.4], [-27.4, -3.4], [-21.4, -36.4]
    ], base, { hi: shade(base, .28), lo: dark, lw: .62 });
    // shadow side of the cloak
    facet(ctx, [[-16.4, -69.4], [-6.4, -72.4], [-8.4, -33.4], [-20.4, -37.4], [-24.4, -24.4], [-27.4, -3.4], [-10.4, -15.4]], shade(base, -.22), { hi: shade(base, -.02), lo: deep, lw: .35, stroke: false });
    // lit near plane
    facet(ctx, [[2.4, -73.4], [14.4, -69.4], [19.4, -40.4], [27.4, -2.4], [8.4, -14.4], [2.4, -36.4]], shade(base, .1), { hi: shade(base, .32), lo: shade(base, -.18), lw: .4, stroke: false });
    // inner robe
    facet(ctx, [[-4.4, -64], [7.4, -63], [9.4, -13.4], [1.4, -19.4], [-5.4, -13.4]], deep, { hi: shade(base, -.2), lo: shade(base, -.8), lw: .35, stroke: false });
    // sash
    facet(ctx, [[-15, -47.4], [14, -46.4], [13.4, -41.4], [-14.4, -42.4]], rgba(acc, .8), { hi: shade(acc, .22), lo: shade(acc, -.35), lw: .35, ink: 'rgba(30,20,10,.55)' });
    // cloth folds with lit edges
    ctx.strokeStyle = rgba(acc, .32);
    ctx.lineWidth = .45;
    ctx.beginPath();
    ctx.moveTo(-11.4, -63.4);
    ctx.lineTo(-17.4, -30.4);
    ctx.moveTo(7.4, -59.4);
    ctx.lineTo(15.4, -25.4);
    ctx.moveTo(-18.4, -18.4);
    ctx.lineTo(-21.4, -6.4);
    ctx.stroke();
    // hidden foot peeking out of the hem
    boot(ctx, 9.4, .4, 1, 4.8, shade(base, -.35), acc);

    // hood
    const hx = 3, hy = -82;
    facet(ctx, [
      [hx - 12.6, hy + 8.6], [hx - 11.4, hy - 5.4], [hx - 3.4, hy - 12.4], [hx + 6.4, hy - 10.4],
      [hx + 12.4, hy - 2.4], [hx + 10.4, hy + 6.4], [hx + 3.4, hy + 3.4], [hx - 2.4, hy + 2.4]
    ], dark, { hi: shade(base, .08), lo: deep, lw: .5 });
    // hood rim, lit on the near side
    ctx.strokeStyle = rgba(acc, .62);
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.moveTo(hx - 10.4, hy - 1.4);
    ctx.quadraticCurveTo(hx - 3.4, hy - 12.4, hx + 7.4, hy - 8.4);
    ctx.stroke();
    // dark face cavity
    facet(ctx, [[hx - 6.4, hy + 1.4], [hx + 5.6, hy - 2.4], [hx + 6.4, hy + 6.4], [hx - 2.4, hy + 8.4]], 'rgba(8,10,13,.8)', { hi: 'rgba(23,27,31,.9)', lo: 'rgba(3,5,8,.95)', lw: .35 });
    // narrow face plate
    facet(ctx, [[hx - 2.4, hy + 1.4], [hx + 5.4, hy - .6], [hx + 6.4, hy + 5.4], [hx + .4, hy + 7.4], [hx - 1.6, hy + 4.4]], shade(base, .16), { hi: shade(base, .4), lo: shade(base, -.14), lw: .3 });
    // visor
    ctx.save();
    ctx.translate(hx + 1.4, hy + 2.4);
    ctx.shadowColor = acc;
    ctx.shadowBlur = aw ? 8 : 3.4;
    ctx.fillStyle = acc;
    ctx.fillRect(-2.4, -.6, 1.9, 1.1);
    ctx.fillRect(1.2, -.8, 1.9, 1.1);
    ctx.restore();
    // scarf at the throat
    ctx.fillStyle = rgba(acc, .8);
    ctx.beginPath();
    ctx.ellipse(hx + 1.4, hy + 9.4, 8.4, 2.4, -.08, 0, TAU);
    ctx.fill();

    // staff, big foreground diagonal on the near side
    const cast = Math.sin(t * .8) * .02;
    ctx.save();
    ctx.translate(28.4, -4.4);
    ctx.rotate(-.075 + cast);
    // shaft (light on the near edge, dark on the far edge)
    ctx.strokeStyle = shade(base, -.34);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(2.4, -69.4);
    ctx.stroke();
    ctx.strokeStyle = rgba(acc, .8);
    ctx.lineWidth = .65;
    ctx.beginPath();
    ctx.moveTo(.8, 0);
    ctx.lineTo(3.2, -69);
    ctx.stroke();
    // runic bands
    ctx.strokeStyle = rgba(acc, .45);
    ctx.lineWidth = .45;
    for (let i = 0; i < 4; i++) {
      const y = -12 - i * 15;
      ctx.beginPath();
      ctx.moveTo(-.6, y);
      ctx.lineTo(3.4, y - 1.2);
      ctx.stroke();
    }
    // glowing tip
    ctx.save();
    ctx.shadowColor = acc;
    ctx.shadowBlur = aw ? 11 : 5;
    ctx.fillStyle = rgba(acc, .16);
    ctx.beginPath();
    ctx.arc(2.4, -70.4, 5.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = acc;
    poly(ctx, [[2.4, -75.4], [6.4, -70.4], [2.4, -65.4], [-1.6, -70.4]]);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    poly(ctx, [[2.4, -73.4], [4.4, -70.4], [2.4, -67.4], [.4, -70.4]]);
    ctx.fill();
    ctx.restore();
    ctx.restore();

    // front arm reaching to the staff
    arm(ctx, [13.4, -65.4], [24.4, -53.4], [29.4, -44.4], [4.6, 3.5], base, acc, 3.4);

    // floating threads / motes
    for (let i = 0; i < 5; i++) {
      const a = t * .4 + i * 1.7;
      ctx.fillStyle = rgba(acc, .3);
      ctx.fillRect(Math.sin(a) * 24 + Math.cos(a * .7) * 5, -28 - (i * 9) % 44, .8, .8);
    }

    if (aw) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      halo(ctx, 2, -55, 28, 35, rgba(acc, .44), 1, t, true);
      // second and third staff echoes
      for (let i = 1; i <= 2; i++) {
        ctx.save();
        ctx.globalAlpha = .2 / i;
        ctx.strokeStyle = acc;
        ctx.lineWidth = .8;
        ctx.beginPath();
        ctx.moveTo(28.4 - i * 7, -4.4);
        ctx.lineTo(30.8 - i * 7, -73.8);
        ctx.stroke();
        ctx.restore();
      }
      // spectral cloak lining
      ctx.strokeStyle = rgba(acc, .26);
      ctx.lineWidth = .6;
      ctx.beginPath();
      ctx.moveTo(-16.4, -71.4);
      ctx.lineTo(-2.4, -2.4);
      ctx.lineTo(8.4, -14.4);
      ctx.stroke();
      // ground rune
      ctx.strokeStyle = rgba(acc, .34);
      ctx.lineWidth = .5;
      ctx.beginPath();
      ctx.ellipse(2, -1, 31, 5, 0, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = t * .5 + i * TAU / 6;
        ctx.fillStyle = rgba(acc, .4);
        ctx.fillRect(Math.cos(a) * 29 - .5, Math.sin(a) * 4.6 - .5, 1, 1);
      }
      ctx.restore();
    }
  }

  /* -------------------------------- boxer -------------------------------- */
  // 拳击手 / 极限人. The base splash is a dim club ring: hanging lamp, frayed
  // ropes, a torn championship poster, and a single dropped vial in the
  // shadow. The awakened splash turns the same pose into a flower sea with a
  // champion belt and a peaceful, closed-eyed expression.
  function boxerHero(ctx, c, t, aw) {
    const base = c.color, acc = c.accent;
    const dark = shade(base, -.46), deep = shade(base, -.7);
    const skin = mix(base, '#e8b58b', .82);
    const skinDark = shade(skin, -.32);
    const skinLit = shade(skin, .24);
    const gold = aw ? '#ffe3a0' : acc;
    // red leather gloves before awakening, champion gold after
    const gloveCol = aw ? acc : shade(base, -.14);
    const breathe = Math.sin(t * 1.5) * .7;

    // A boxing glove reads as a fist, not a ball: rounded knuckles, a flat
    // wrist cuff and a thumb bump on the lower edge.
    const boxGlove = (gx, gy, r, angle, col, glow) => {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(angle);
      if (glow) {
        ctx.shadowColor = glow;
        ctx.shadowBlur = aw ? 12 : 4;
      }
      // cuff
      ctx.fillStyle = deep;
      ctx.strokeStyle = 'rgba(32,18,10,.55)';
      ctx.lineWidth = .5;
      roundRect(ctx, -r * .78, r * .52, r * 1.56, r * .6, r * .22);
      ctx.fill();
      ctx.stroke();
      // main fist
      const g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, shade(col, .32));
      g.addColorStop(.52, col);
      g.addColorStop(1, shade(col, -.42));
      ctx.fillStyle = g;
      ctx.strokeStyle = 'rgba(32,18,10,.55)';
      ctx.lineWidth = .55;
      ctx.beginPath();
      ctx.moveTo(-r * .9, r * .5);
      ctx.bezierCurveTo(-r * 1.28, -r * .22, -r * .82, -r * 1.06, -r * .06, -r * 1.08);
      ctx.bezierCurveTo(r * .76, -r * 1.08, r * 1.28, -r * .6, r * 1.2, r * .06);
      ctx.bezierCurveTo(r * 1.14, r * .56, r * .62, r * .74, r * .06, r * .62);
      ctx.lineTo(-r * .38, r * .64);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // thumb
      ctx.fillStyle = shade(col, -.18);
      ctx.strokeStyle = 'rgba(32,18,10,.5)';
      ctx.lineWidth = .45;
      ctx.beginPath();
      ctx.ellipse(r * .55, r * .4, r * .4, r * .27, .32, 0, TAU);
      ctx.fill();
      ctx.stroke();
      // knuckle seam + three finger creases
      ctx.strokeStyle = rgba(deep, .55);
      ctx.lineWidth = .55;
      ctx.beginPath();
      ctx.moveTo(-r * .55, -r * .35);
      ctx.quadraticCurveTo(0, -r * .74, r * .55, -r * .3);
      ctx.stroke();
      ctx.strokeStyle = rgba(deep, .3);
      ctx.lineWidth = .35;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * r * .28, -r * .62);
        ctx.quadraticCurveTo(i * r * .3 + r * .08, -r * .2, i * r * .26, r * .06);
        ctx.stroke();
      }
      // tape + highlight
      ctx.fillStyle = 'rgba(255,248,228,.72)';
      ctx.fillRect(-r * .78, r * .52, r * 1.56, r * .13);
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.beginPath();
      ctx.ellipse(-r * .3, -r * .4, r * .32, r * .16, -.45, 0, TAU);
      ctx.fill();
      ctx.restore();
    };

    // ring ropes behind the figure
    ctx.save();
    ctx.strokeStyle = rgba(aw ? gold : '#bdb4a2', aw ? .2 : .14);
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const yy = -62 + i * 13;
      ctx.beginPath();
      ctx.moveTo(-54, yy + 5);
      ctx.quadraticCurveTo(0, yy - 2, 54, yy + 7);
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(aw ? gold : '#a89d8b', .25);
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-47, -86); ctx.lineTo(-47, 1);
    ctx.moveTo(49, -92); ctx.lineTo(49, 1);
    ctx.stroke();
    ctx.restore();

    // torn championship poster in the far plane
    ctx.save();
    ctx.translate(-30, -74);
    ctx.rotate(-.05);
    ctx.fillStyle = rgba(aw ? '#f0e2bf' : '#b7ab92', aw ? .28 : .17);
    ctx.strokeStyle = rgba(deep, .5);
    ctx.lineWidth = .5;
    poly(ctx, [[-14, -12], [15, -15], [17, 1], [13, 17], [-1, 12], [-8, 18], [-16, 4]]);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = rgba(deep, aw ? .42 : .5);
    ctx.beginPath();
    ctx.arc(1, -6, 4.2, 0, TAU);
    ctx.fill();
    ctx.fillRect(-2.4, -2, 7, 11);
    ctx.strokeStyle = rgba(aw ? gold : '#6c6152', .55);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-9, 11); ctx.lineTo(10, 9);
    ctx.stroke();
    ctx.fillStyle = rgba(aw ? gold : '#6c6152', .75);
    ctx.font = `700 4.6px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(aw ? '极限' : '09', 1, 15);
    ctx.restore();

    // hanging lamp / spotlight
    ctx.save();
    ctx.strokeStyle = 'rgba(40,34,24,.75)';
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(4, -112); ctx.lineTo(4, -97);
    ctx.stroke();
    ctx.fillStyle = aw ? 'rgba(255,230,170,.5)' : 'rgba(214,202,175,.22)';
    ctx.beginPath();
    ctx.moveTo(-6, -97); ctx.lineTo(14, -97); ctx.lineTo(9, -92); ctx.lineTo(-1, -92);
    ctx.closePath();
    ctx.fill();
    const cone = grad(ctx, 4, -92, 4, -6, [[0, rgba(gold, aw ? .1 : .05)], [1, rgba(gold, 0)]]);
    ctx.fillStyle = cone;
    poly(ctx, [[-4, -92], [12, -92], [34, -6], [-32, -6]]);
    ctx.fill();
    ctx.restore();

    // far leg and boot
    leg(ctx, [-9.4, -42], [-14.4, -22], [-13.4, -4], [4.8, 4.2], deep, acc);
    boot(ctx, -16.4, 0, -1, 6, shade(base, -.32), acc);
    // near leg and boxing boot
    leg(ctx, [5.4, -42], [10.4, -21], [9.4, -3.4], [5.8, 5], skinDark, acc);
    // boot (larger, laced)
    facet(ctx, [[4.6, -6.4], [12.4, -7.4], [17.4, -1.4], [15.4, -3.4], [5.4, -2.4]], shade(base, -.2), { hi: shade(base, .16), lo: deep, lw: .45 });
    ctx.strokeStyle = 'rgba(248,240,220,.65)';
    ctx.lineWidth = .55;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(7 + i * 2.4, -6.2);
      ctx.lineTo(9 + i * 2.4, -3.8);
      ctx.stroke();
    }
    // red trunks
    facet(ctx, [
      [-13.4, -52], [13.4, -52], [16.4, -33], [8.4, -28], [0, -32], [-8.4, -28], [-16.4, -34]
    ], base, { hi: shade(base, .24), lo: dark, lw: .55 });
    // waistband
    facet(ctx, [[-13.8, -53.4], [13.8, -53.4], [13.4, -49.8], [-13.4, -49.8]], gold, { hi: shade(gold, .25), lo: shade(gold, -.35), lw: .4, ink: 'rgba(45,30,10,.55)' });
    ctx.strokeStyle = 'rgba(255,249,233,.65)';
    ctx.lineWidth = .45;
    ctx.beginPath();
    ctx.moveTo(-15, -38); ctx.lineTo(-5, -34);
    ctx.moveTo(15, -38); ctx.lineTo(5, -34);
    ctx.stroke();

    // torso: bare, lean, a little hunched
    facet(ctx, [
      [-12.4, -78.4], [3.4, -82.4], [15.4, -75.4], [18.4, -61.4], [13.4, -49.4],
      [-2.4, -47.4], [-13.4, -54.4], [-16.4, -66.4]
    ], skin, { hi: skinLit, lo: skinDark, lw: .55 });
    // far side shadow plane
    facet(ctx, [[-12.4, -78.4], [-16.4, -66.4], [-13.4, -54.4], [-8.4, -56.4], [-9.4, -70.4]], shade(skin, -.2), { hi: shade(skin, -.04), lo: skinDark, lw: .25, stroke: false });
    // chest / abs
    ctx.strokeStyle = rgba(skinDark, .55);
    ctx.lineWidth = .5;
    ctx.beginPath();
    ctx.moveTo(1.4, -77.4); ctx.lineTo(1.4, -57.4);
    ctx.moveTo(-8.4, -70.4); ctx.quadraticCurveTo(1.4, -67.4, 11.4, -70.4);
    ctx.moveTo(-6.4, -64.4); ctx.quadraticCurveTo(1.4, -62.4, 9.4, -64.4);
    ctx.moveTo(-5.4, -59.4); ctx.quadraticCurveTo(1.4, -57.4, 8.4, -59.4);
    ctx.stroke();
    ctx.strokeStyle = rgba(skinLit, .7);
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.moveTo(-10.4, -77.4); ctx.quadraticCurveTo(-2.4, -79.4, 4.4, -77.4);
    ctx.stroke();
    // a faded old scar
    ctx.strokeStyle = rgba(skinDark, .5);
    ctx.beginPath();
    ctx.moveTo(-6.4, -74.4); ctx.lineTo(-2.4, -70.4);
    ctx.stroke();

    // old photo in the waistband
    ctx.save();
    ctx.translate(-3.4, -51.4);
    ctx.rotate(-.1);
    ctx.fillStyle = 'rgba(235,226,204,.92)';
    ctx.fillRect(-3.6, -3.4, 7.2, 5.8);
    ctx.strokeStyle = 'rgba(50,36,22,.55)';
    ctx.lineWidth = .4;
    ctx.strokeRect(-3.6, -3.4, 7.2, 5.8);
    ctx.fillStyle = 'rgba(90,66,42,.75)';
    ctx.beginPath(); ctx.arc(-1.2, -1.6, 1.2, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(1.6, -1.8, 1.2, 0, TAU); ctx.fill();
    ctx.fillRect(-2.2, .2, 2.2, 1.6);
    ctx.fillRect(1, .2, 2.2, 1.6);
    ctx.restore();

    // far arm: guard across the chest, glove at the jaw
    arm(ctx, [-12.4, -75.4], [-21.4, -64.4], [-12.4, -78.4], [4.4, 3.4], shade(skin, -.14), acc, 3.2);
    boxGlove(-8.4, -80.4, 4.8, .28, gloveCol, null);
    ctx.fillStyle = 'rgba(255,246,224,.55)';
    ctx.fillRect(-13.4, -83.4, 10, 1.2);
    // track marks on the far forearm
    ctx.fillStyle = rgba(deep, .35);
    ctx.fillRect(-19.4, -66.4, .9, .9);
    ctx.fillRect(-17.8, -63.4, .9, .9);
    ctx.fillRect(-18.8, -60.4, .9, .9);

    // head
    const hx = 3.4, hy = -91.4 + breathe;
    facet(ctx, [[hx - 7.4, hy + 2.4], [hx - 6.4, hy - 6.4], [hx + 1.4, hy - 9.4], [hx + 8.4, hy - 5.4], [hx + 8.8, hy + 3.2], [hx + 3.4, hy + 8.4], [hx - 3.4, hy + 8.2]], skin, { hi: skinLit, lo: skinDark, lw: .5 });
    // cropped hair
    facet(ctx, [[hx - 7.8, hy - .6], [hx - 6.2, hy - 8.4], [hx + 1.4, hy - 10.4], [hx + 8.4, hy - 6.4], [hx + 8.8, hy - 1.4], [hx + 4.4, hy - 5.4], [hx - 2.6, hy - 4.4], [hx - 5.4, hy - .6]], shade(base, -.62), { hi: shade(base, -.32), lo: deep, lw: .4 });
    // brow tape (the awakened form has a calm flower/laurel line instead)
    if (!aw) {
      ctx.fillStyle = rgba(gold, .92);
      ctx.fillRect(hx - 6.8, hy - 1.2, 13.4, 1.5);
    } else {
      ctx.strokeStyle = rgba(gold, .72);
      ctx.lineWidth = .7;
      ctx.beginPath();
      ctx.moveTo(hx - 6.8, hy - 1.4);
      ctx.quadraticCurveTo(hx, hy - 3.4, hx + 6.8, hy - 1.4);
      ctx.stroke();
      for (let i = -2; i <= 2; i++) {
        ctx.fillStyle = rgba(i % 2 ? '#ff9fb0' : gold, .85);
        ctx.beginPath();
        ctx.ellipse(hx + i * 2.6, hy - 2.4 - Math.abs(i) * .2, 1, .6, i, 0, TAU);
        ctx.fill();
      }
    }
    // hollow eyes (closed, peaceful when awakened)
    if (aw) {
      ctx.strokeStyle = rgba(skinDark, .9);
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.moveTo(hx - 5.4, hy + 1.2); ctx.quadraticCurveTo(hx - 3.4, hy + 2.4, hx - 1.4, hy + 1.2);
      ctx.moveTo(hx + 2.4, hy + 1.2); ctx.quadraticCurveTo(hx + 4.4, hy + 2.4, hx + 6.2, hy + 1.2);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(24,14,10,.8)';
      ctx.beginPath(); ctx.ellipse(hx - 3.4, hy + 1.2, 1.9, 1.2, -.08, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(hx + 4.4, hy + 1.0, 1.9, 1.2, .08, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba(acc, .8);
      ctx.fillRect(hx - 4.2, hy + .7, 1.2, .5);
      ctx.fillRect(hx + 3.4, hy + .6, 1.2, .5);
    }
    // broken nose / cheek bruise
    facet(ctx, [[hx + .4, hy + 1.6], [hx + 2.6, hy + 2.2], [hx + 1.6, hy + 4.4], [hx - .6, hy + 3.4]], shade(skin, -.12), { hi: skinLit, lo: skinDark, lw: .25 });
    ctx.fillStyle = rgba('#9b5b62', .28);
    ctx.beginPath(); ctx.ellipse(hx - 5.2, hy + 4.6, 2.4, 1.4, -.2, 0, TAU); ctx.fill();
    // mouth
    ctx.strokeStyle = 'rgba(75,38,32,.7)';
    ctx.lineWidth = .6;
    ctx.beginPath();
    ctx.moveTo(hx - 2.4, hy + 6.2);
    if (aw) ctx.quadraticCurveTo(hx + 1.4, hy + 7.4, hx + 4.4, hy + 6.0);
    else ctx.quadraticCurveTo(hx + 1.4, hy + 6.2, hx + 4.2, hy + 6.4);
    ctx.stroke();
    // swollen ear
    ctx.fillStyle = shade(skin, -.08);
    ctx.beginPath(); ctx.ellipse(hx - 7.2, hy + 1.4, 2.2, 3.2, -.2, 0, TAU); ctx.fill();

    // near shoulder / arm / glove, huge in the foreground
    arm(ctx, [10.4, -78.4], [23.4, -69.4], [30.4, -59.4], [5.4, 4.2], skin, acc, 4.2);
    // shoulder cap
    facet(ctx, [[9.4, -78.4], [20.4, -82.4], [24.4, -74.4], [14.4, -70.4]], skinLit, { hi: '#fff0dd', lo: skin, lw: .4 });
    // near glove, large in the foreground but still clearly a fist on a wrist
    boxGlove(28.4, -58.4, 6.8, -.28, gloveCol, gold);
    // wrapped wrist connecting the glove to the forearm
    ctx.strokeStyle = 'rgba(250,242,220,.7)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(19.4, -64.4);
    ctx.lineTo(25.4, -60.4);
    ctx.stroke();
    ctx.strokeStyle = rgba(deep, .75);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(20.4, -63.4);
    ctx.lineTo(24.4, -60.6);
    ctx.stroke();

    // debris at the feet: a dropped vial, a torn ticket
    ctx.save();
    ctx.translate(-23.4, -1.4);
    ctx.rotate(.3);
    ctx.strokeStyle = 'rgba(206,233,231,.65)';
    ctx.fillStyle = 'rgba(154,207,205,.2)';
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.rect(-1.4, -5.4, 2.8, 5.4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(74,108,104,.7)';
    ctx.fillRect(-1.4, -5.6, 2.8, 1);
    ctx.strokeStyle = 'rgba(194,221,216,.55)';
    ctx.beginPath();
    ctx.moveTo(.4, 0); ctx.lineTo(3.4, .8);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.translate(17.4, -.6);
    ctx.rotate(-.12);
    ctx.fillStyle = 'rgba(226,214,188,.55)';
    poly(ctx, [[-5, -2.4], [5, -3], [5.4, 1.4], [-3.4, 1.8], [-5.2, .4]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(80,64,44,.4)';
    ctx.lineWidth = .4;
    ctx.stroke();
    ctx.restore();

    if (aw) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // flower sea at the feet
      for (let i = 0; i < 26; i++) {
        const a = hash(i + 2) * TAU;
        const rr = 12 + hash(i + 7) * 42;
        const fx = Math.cos(a) * rr;
        const fy = -1 + Math.sin(a) * 3.2 - hash(i + 5) * 2.4;
        const size = 1.6 + hash(i + 11) * 2.4;
        const col = i % 3 === 0 ? '#ffe3a0' : i % 3 === 1 ? '#ff9fb0' : '#f7c9d6';
        for (let p = 0; p < 5; p++) {
          const pa = p * TAU / 5 + a;
          ctx.fillStyle = rgba(col, .55);
          ctx.beginPath();
          ctx.ellipse(fx + Math.cos(pa) * size, fy + Math.sin(pa) * size * .8, size * .72, size * .38, pa, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,250,220,.85)';
        ctx.beginPath();
        ctx.arc(fx, fy, size * .38, 0, TAU);
        ctx.fill();
      }
      // rising petals
      for (let i = 0; i < 16; i++) {
        const rise = (t * .16 + i * .12) % 1;
        const px = -36 + i * 4.8 + Math.sin(t * .8 + i) * 2.6;
        const py = -4 - rise * 92;
        ctx.fillStyle = rgba(i % 2 ? '#ff9fb0' : '#ffe3a0', .55 - rise * .45);
        ctx.beginPath();
        ctx.ellipse(px, py, 1.3, .7, rise * 5 + i, 0, TAU);
        ctx.fill();
      }
      // halo behind the head
      halo(ctx, hx + .4, hy - 4.4, 26, 21, rgba(gold, .36), 1, t, true);
      // flower crown
      for (let i = 0; i < 7; i++) {
        const a = -2.8 + i * .5;
        const fx = hx + Math.cos(a) * 9.2;
        const fy = hy - 8.4 + Math.sin(a) * 3.4;
        for (let p = 0; p < 5; p++) {
          const pa = p * TAU / 5 + a;
          ctx.fillStyle = rgba(i % 2 ? '#ffe3a0' : '#ff9fb0', .9);
          ctx.beginPath();
          ctx.ellipse(fx + Math.cos(pa) * 1.9, fy + Math.sin(pa) * 1.9, 1.7, .95, pa, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,248,220,.95)';
        ctx.beginPath(); ctx.arc(fx, fy, .9, 0, TAU); ctx.fill();
      }
      // champion belt: a bright plate over the waistband
      facet(ctx, [[-11.4, -54.4], [11.4, -54.4], [10.4, -48.4], [-10.4, -48.4]], gold, { hi: '#fff6d0', lo: shade(gold, -.4), lw: .4, ink: 'rgba(55,35,10,.6)' });
      ctx.fillStyle = 'rgba(255,250,226,.95)';
      poly(ctx, [[0, -55], [5, -51.4], [0, -47.8], [-5, -51.4]]);
      ctx.fill();
      ctx.fillStyle = 'rgba(120,75,20,.8)';
      poly(ctx, [[0, -53.4], [2.6, -51.4], [0, -49.4], [-2.6, -51.4]]);
      ctx.fill();
      // warm dress light on the near glove
      ctx.strokeStyle = rgba(gold, .55);
      ctx.lineWidth = .7;
      ctx.beginPath();
      ctx.ellipse(28.4, -58.4, 9.2, 8, -.28, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  /* ---------------------------------- tide ---------------------------------- */
  // v19: 波澜. 立绘 composition: a still figure standing on a dark pool — the
  // ebb-tide hair trails off to her left, the coat splits into two long hems,
  // and the long katana hangs down until its tip touches the water. 镜海
  // (awakened) turns the palette to polished steel and the pool into a mirror
  // that carries a quiet second self behind her.
  function tideHero(ctx, c, t, aw) {
    const isMirror = aw && c.id === 'char_bolan';
    const base = isMirror ? '#587d90' : c.color;
    const acc = isMirror ? '#f0ffff' : c.accent;
    const dark = shade(base, -.48), deep = shade(base, -.74);
    const light = shade(base, .26);
    const sway = Math.sin(t * 1.05) * 1.4;
    const drip = (t * .8) % 1;

    function drawFigure(ghost) {
      // Ebb-tide hair: three strands falling behind the back, drawn first so
      // the coat covers their roots. Long, but never a wing.
      flowRibbon(ctx, -5 + sway * .4, -77, 30 + Math.sin(t * 1.2) * 2.4, 5.6, 2.2, t * 1.15, deep, ghost ? .5 : .92, 22);
      flowRibbon(ctx, -1 + sway * .3, -73, 24 + Math.sin(t * 1.35) * 1.8, 4, 1.6, t * 1.05 + .8, shade(base, -.34), ghost ? .42 : .86, 18);
      flowRibbon(ctx, 3, -70, 17, 2.8, 1.1, t * .95 + 1.6, rgba(acc, .9), ghost ? .3 : .62, 14);

      // legs: long and slim, with pale shin wraps and pointed shoes on the water
      leg(ctx, [-6.2, -38], [-6.8, -20], [-6.2, -5], [3.8, 2.8], deep, acc);
      leg(ctx, [5, -38], [6.6, -20], [7.6, -5], [4.2, 3.2], base, acc);
      facet(ctx, [[-9.2, -15.6], [-3.2, -16.6], [-2.8, -12.2], [-8.6, -11.2]], shade(acc, -.4), { lw: .28, stroke: false });
      facet(ctx, [[2.2, -16.8], [8.4, -17.8], [8.8, -13.4], [2.6, -12.4]], shade(acc, -.34), { lw: .28, stroke: false });
      // shoes
      facet(ctx, [[-9.4, -.6], [-2.2, -1.4], [-1.2, .4], [-9.8, 1.2]], shade(base, -.38), { hi: shade(base, -.12), lo: deep, lw: .4 });
      facet(ctx, [[4.2, -1.2], [11.4, -.4], [12.4, 1.2], [3.4, .6]], shade(base, -.28), { hi: shade(base, 0), lo: deep, lw: .4 });

      // long split coat: narrow waist, hems raised above the ankle so the legs
      // and the water line both stay visible.
      facet(ctx, [
        [-12.4, -71], [7, -72.4], [14, -64], [12.4, -42],
        [20.4, -13], [11.4, -9.4], [5, -19], [1.4, -10],
        [-3.2, -20], [-11.4, -10.4], [-18.4, -15.4], [-14.4, -40], [-17, -56]
      ], base, { hi: light, lo: dark, lw: .6 });
      // the far side of the coat falls away from the light
      facet(ctx, [[-12.4, -71], [-17, -56], [-14.4, -40], [-18.4, -15.4], [-11.4, -10.4], [-9.6, -30.4], [-8.8, -58.4]], shade(base, -.32), { hi: shade(base, -.06), lo: deep, lw: .3, stroke: false });
      // inner panel down the front
      facet(ctx, [[-2.6, -64], [5, -64.6], [6.6, -30], [1.2, -24], [-4.4, -30]], deep, { hi: shade(base, -.16), lo: shade(base, -.8), lw: .4 });
      // pale water-silk band along the right hem
      ctx.save();
      ctx.strokeStyle = rgba(acc, ghost ? .3 : .7);
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.moveTo(12.4, -42);
      ctx.lineTo(20.4, -13);
      ctx.stroke();
      ctx.restore();
      // chest brooch: a small water diamond, the focal point of the front
      ctx.save();
      ctx.fillStyle = rgba(acc, ghost ? .35 : .95);
      poly(ctx, [[1.2, -58], [3.6, -54.6], [1.2, -51.2], [-1.2, -54.6]], true);
      ctx.fill();
      ctx.restore();
      // head / collar shadow on the shoulders
      ctx.fillStyle = 'rgba(2,6,10,.3)';
      ctx.beginPath();
      ctx.ellipse(.6, -70.4, 10.4, 2.8, -.04, 0, TAU);
      ctx.fill();

      // high collar standing behind the neck (kept below the jaw)
      facet(ctx, [[-7.6, -71.4], [-9.6, -79.4], [1.2, -75.4], [10.4, -79], [8.4, -70.4], [1.2, -72.8]], shade(base, -.2), { hi: shade(base, .08), lo: deep, lw: .45 });
      // sash across the waist with two hanging ends
      facet(ctx, [[-12.4, -49], [10.4, -50], [10, -46], [-12, -45]], shade(acc, -.24), { hi: shade(acc, .14), lo: shade(acc, -.5), lw: .4, ink: 'rgba(10,26,32,.55)' });
      facet(ctx, [[-8.4, -45.4], [-5.6, -33.4], [-8.4, -34.4], [-10.4, -45.4]], shade(acc, -.56), { lw: .3, stroke: false });
      facet(ctx, [[-3.2, -45.4], [-1.2, -29.4], [-4.2, -30.4], [-5.2, -45.4]], shade(acc, -.66), { lw: .3, stroke: false });

      // far shoulder and sleeve
      facet(ctx, [[-8.6, -72], [-16.4, -66.4], [-14.6, -56.4], [-9.4, -60.4]], shade(base, -.24), { hi: shade(base, .02), lo: deep, lw: .45 });
      arm(ctx, [-9.4, -69.4], [-15.4, -58], [-11.6, -46.4], [3.2, 2.4], shade(base, -.28), acc, 2.8);

      // head: oval face under a cap of wet hair, one calm cyan eye
      const hx = 1.2, hy = -82;
      // neck
      facet(ctx, [[hx - 2.4, hy + 5], [hx + 2.4, hy + 5], [hx + 3, hy + 9], [hx - 3, hy + 9]], shade(base, -.36), { lw: .3, stroke: false });
      // the face is drawn 12% larger than a strict proportion would be: at
      // 立绘 scale the extra few pixels are what keeps the eye readable.
      ctx.save();
      ctx.translate(hx, hy);
      ctx.scale(1.12, 1.12);
      ctx.translate(-hx, -hy);
      // face
      facet(ctx, [
        [hx - 6.6, hy + 1], [hx - 6, hy - 6], [hx + .6, hy - 8.2],
        [hx + 6.4, hy - 5], [hx + 6.8, hy + 2.4], [hx + 2.4, hy + 7.4], [hx - 3.6, hy + 7]
      ], shade(base, .18), { hi: shade(base, .44), lo: shade(base, -.1), lw: .45 });
      // hair: wet, pointed fringe over the brow, plus a long side lock
      facet(ctx, [
        [hx - 7.2, hy + 1.4], [hx - 6.8, hy - 6.4], [hx - .4, hy - 9], [hx + 6.6, hy - 5.4],
        [hx + 7, hy - 1.2], [hx + 3, hy - 4.6], [hx + 1.2, hy - 1.4], [hx - 1.6, hy - 4.2],
        [hx - 3.6, hy - .4], [hx - 5.6, hy - 2.6]
      ], deep, { hi: shade(base, -.3), lo: shade(base, -.86), lw: .45 });
      facet(ctx, [[hx - 7.6, hy - .2], [hx - 9.2, hy + 8], [hx - 5.2, hy + 7], [hx - 4.2, hy + 1]], deep, { lw: .3, stroke: false });
      // brow + eye
      ctx.save();
      ctx.strokeStyle = rgba(deep, .9);
      ctx.lineWidth = .5;
      ctx.beginPath();
      ctx.moveTo(hx + 1, hy - 1.6);
      ctx.lineTo(hx + 5.4, hy - 2.2);
      ctx.stroke();
      ctx.strokeStyle = acc;
      ctx.shadowColor = acc;
      ctx.shadowBlur = aw ? 9 : 5;
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.moveTo(hx + 1.2, hy + .9);
      ctx.lineTo(hx + 5.6, hy + .3);
      ctx.stroke();
      ctx.restore();
      // collar rim lit by the water
      ctx.strokeStyle = rgba(acc, ghost ? .2 : .6);
      ctx.lineWidth = .5;
      ctx.beginPath();
      ctx.moveTo(hx - 6.6, hy + 7.2);
      ctx.quadraticCurveTo(hx, hy + 10, hx + 6.6, hy + 6.8);
      ctx.stroke();
      ctx.restore();

      // near arm + long katana hanging down to the water
      arm(ctx, [7.6, -69.4], [15.4, -55.4], [13.4, -41.4], [4.2, 3], base, acc, 3.2);
      ctx.save();
      ctx.translate(13.4, -41.4);
      ctx.rotate(.72);
      // grip
      ctx.strokeStyle = '#1d272d';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-1.4, .6);
      ctx.lineTo(9.4, 5.4);
      ctx.stroke();
      // tsuba
      ctx.strokeStyle = rgba(acc, .9);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(9.6, 1.4);
      ctx.lineTo(11.4, 7.4);
      ctx.stroke();
      ctx.restore();
      katana(ctx, 19.4, -31.4, 1.02, 40, 3.6, isMirror ? '#eefcff' : '#e4f2f4', acc, isMirror ? 8 : 4);
      // a droplet leaving the tip
      ctx.fillStyle = rgba(acc, (1 - drip) * (ghost ? .3 : .8));
      ctx.beginPath();
      ctx.arc(56 + drip * 2, -4 - (1 - drip) * 5, .9 + drip * .7, 0, TAU);
      ctx.fill();
    }

    // 镜海: a second, mirrored self standing half a step behind her. It is not
    // a blur — it is the same pose flipped in the water, drawn faint, which is
    // what "镜海" means for this character.
    if (isMirror) {
      ctx.save();
      ctx.translate(-33, -1.2);
      ctx.scale(-1, 1);
      ctx.globalAlpha = .2;
      drawFigure(true);
      ctx.restore();
    }
    behindPlate(ctx, () => {
      // the shadow plate is a dark, shorter echo of the hair — a pale ribbon
      // here would read as a wing, not as hair.
      flowRibbon(ctx, -5, -77, 26, 5.4, 2.2, t * 1.1, shade(base, -.52), .5, 18);
    });
    drawFigure(false);

    // the pool she stands on: flat rings, a few highlights, and (when 镜海 is
    // active) a bright mirror line that reads as the edge of the water.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const ph = (t * .22 + i * .33) % 1;
      const rx = 16 + ph * 30;
      ctx.strokeStyle = rgba(acc, (1 - ph) * (isMirror ? .4 : .26));
      ctx.lineWidth = .5;
      ctx.beginPath();
      ctx.ellipse(1.4, .4, rx, rx * .16, 0, 0, TAU);
      ctx.stroke();
    }
    if (isMirror) {
      ctx.strokeStyle = rgba(acc, .65);
      ctx.lineWidth = .7;
      ctx.beginPath();
      ctx.moveTo(-27, .2);
      ctx.lineTo(29, -.4);
      ctx.stroke();
      // the reflection of the blade, broken by the surface
      ctx.strokeStyle = rgba(acc, .22);
      ctx.lineWidth = .5;
      ctx.beginPath();
      ctx.moveTo(22, 1.2);
      ctx.lineTo(48, 3.4);
      ctx.stroke();
    }
    ctx.restore();

    // floating droplets: the 能量值 motif, rising off the pool
    for (let i = 0; i < 9; i++) {
      const seed = hash(i * 2.7 + 1);
      const ph = (t * (.18 + seed * .2) + seed) % 1;
      const dx = (seed - .5) * 62 + Math.sin(t * .8 + i) * 3;
      const dy = -4 - ph * (46 + seed * 30);
      const r = .5 + seed * 1.1;
      ctx.fillStyle = rgba(i % 3 ? acc : base, (1 - ph) * (isMirror ? .34 : .5));
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, TAU);
      ctx.fill();
      if (i % 4 === 0) {
        ctx.strokeStyle = rgba(acc, (1 - ph) * .3);
        ctx.lineWidth = .3;
        ctx.beginPath();
        ctx.arc(dx, dy, r * 1.9, 0, TAU);
        ctx.stroke();
      }
    }

    if (isMirror) {
      // a quiet halo of standing water behind the shoulders
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(acc, .3);
      ctx.lineWidth = .6;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -t * 8;
      ctx.beginPath();
      ctx.ellipse(1.4, -60, 30, 22, 0, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // crest lines across the composition, like still water rings
      for (let i = 0; i < 2; i++) {
        ctx.strokeStyle = rgba('#f2ffff', .18 - i * .06);
        ctx.lineWidth = .6;
        ctx.beginPath();
        ctx.moveTo(-34, -20 - i * 22);
        ctx.quadraticCurveTo(0, -22 - i * 22, 34, -18 - i * 22);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // v21: 福音 / 无能上帝 entry splash. The base form is a standing saint in
  // ivory and gold, holding a scripture and pointing upward; the awakened
  // form slumps on a blood-red throne under a cracked halo.
  function saintHero(ctx, c, t, aw) {
    const base = aw ? '#8d2f32' : (c.color || '#e6d7ae');
    const acc = aw ? '#ffcf6e' : (c.accent || '#ffd36e');
    const dark = shade(base, -.46), deep = shade(base, -.72), light = shade(base, .28);
    const sway = Math.sin(t * 1.1) * .9;
    const breathe = Math.sin(t * 1.6) * .5;

    // ---- inner backdrop -------------------------------------------------
    ctx.save();
    // stained-glass arch / blood sun
    const glow = ctx.createRadialGradient(0, -72, 4, 0, -58, 62);
    glow.addColorStop(0, rgba(acc, aw ? .32 : .24));
    glow.addColorStop(.55, rgba(aw ? '#a51f2a' : acc, aw ? .12 : .08));
    glow.addColorStop(1, rgba(acc, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(-76, -128, 152, 130);
    ctx.strokeStyle = rgba(acc, aw ? .32 : .24);
    ctx.lineWidth = .8;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(0, -70, 26 + i * 12, Math.PI * 1.06, Math.PI * 1.94);
      ctx.stroke();
    }
    // descending rays
    ctx.globalAlpha = aw ? .3 : .2;
    ctx.strokeStyle = rgba(acc, .8);
    for (let i = 0; i < 7; i++) {
      const x = -60 + i * 20;
      ctx.beginPath();
      ctx.moveTo(x * .25, -118);
      ctx.lineTo(x, -12);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // awakened throne
    if (aw) {
      facet(ctx, [[-34, -70], [-28, -100], [-20, -108], [20, -108], [28, -100], [34, -70], [38, -2], [-38, -2]], '#3a0a0f', { hi: '#64141b', lo: '#120306', lw: .7 });
      // throne spires
      [[-30, -100], [-14, -106], [14, -106], [30, -100]].forEach(([x, y], i) => {
        facet(ctx, [[x - 2.4, y + 8], [x, y - 10], [x + 2.4, y + 8]], shade(acc, -.4), { hi: acc, lo: '#5b3a15', lw: .4 });
      });
      // blood running down the throne
      ctx.fillStyle = 'rgba(115,8,16,.75)';
      for (let i = 0; i < 3; i++) {
        const x = -18 + i * 18;
        ctx.beginPath();
        ctx.moveTo(x, -92);
        ctx.quadraticCurveTo(x + 2, -66, x, -36 - i * 8);
        ctx.quadraticCurveTo(x - 2, -66, x, -92);
        ctx.fill();
      }
      // broken crown floating above the head
      ctx.save();
      ctx.translate(0, -112 + breathe);
      ctx.strokeStyle = rgba(acc, .9);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, 13, Math.PI * .08, Math.PI * .86);
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const a = Math.PI * (.18 + i * .26);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 13, Math.sin(a) * 13);
        ctx.lineTo(Math.cos(a) * 19, Math.sin(a) * 19 - 3);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    // ---- figure ---------------------------------------------------------
    // If awakened, the figure sits; otherwise it stands.
    const sitting = !!aw;
    const hipY = sitting ? -36 : -40;
    const shoulderY = sitting ? -70 : -78;
    const headY = sitting ? -84 : -91;
    const headR = 8.6;
    const lean = sitting ? 3.2 : 0;

    // far arm / hand resting on the book or the throne
    arm(ctx, [-10, shoulderY + 2], [-16, hipY + 4], [-12, hipY + 12], [3.4, 2.8], shade(base, -.2), acc, 3.2);

    // legs
    if (sitting) {
      leg(ctx, [-7, hipY + 2], [-8, hipY + 15], [-9, hipY + 27], [4.8, 3.8], dark, acc);
      leg(ctx, [7, hipY + 2], [10, hipY + 14], [14, hipY + 25], [4.8, 3.8], base, acc);
      // throne seat under the figure
      facet(ctx, [[-28, hipY + 2], [28, hipY + 4], [24, hipY + 14], [-24, hipY + 12]], '#2a070a', { hi: '#5c1117', lo: '#100205', lw: .6 });
    } else {
      leg(ctx, [-7, hipY], [-8, hipY + 20], [-9, -5], [4.8, 3.8], dark, acc);
      leg(ctx, [7, hipY], [9, hipY + 19], [12, -5], [4.8, 3.8], base, acc);
      // shoes
      facet(ctx, [[-13, -1], [-3, -2], [-2, 1], [-14, 1.6]], '#2c2117', { hi: '#5a432d', lo: '#140d08', lw: .3 });
      facet(ctx, [[4, -2], [15, -1], [16, 1.4], [3, .8]], '#2c2117', { hi: '#5a432d', lo: '#140d08', lw: .3 });
    }

    // long robe
    const hemY = sitting ? hipY + 30 : -2;
    facet(ctx, [
      [-15 + lean, shoulderY], [15 + lean, shoulderY], [19, shoulderY + 14],
      [23, hipY - 6], [27 + sway, hemY], [10, hemY + 1], [4, hipY + 2],
      [-3, hemY + 2], [-12, hemY + 1], [-24 + sway, hemY - 3],
      [-20, hipY - 8], [-17, shoulderY + 18]
    ], base, { hi: light, lo: dark, lw: .68 });
    // shadow side
    facet(ctx, [[-15 + lean, shoulderY], [-17, shoulderY + 18], [-20, hipY - 8], [-24 + sway, hemY - 3], [-12, hemY + 1], [-7, hipY - 4], [-6, shoulderY + 20]], shade(base, -.3), { hi: shade(base, -.06), lo: deep, lw: .3, stroke: false });
    // gold stole / trim
    facet(ctx, [[-1, shoulderY + 1], [7, shoulderY + 2], [11, hipY - 2], [4, hipY + 5], [-2, hipY - 1]], acc, { hi: '#fff1bf', lo: shade(acc, -.32), lw: .35 });
    // red sash
    facet(ctx, [[-16, hipY - 10], [16, hipY - 8], [15, hipY - 3], [-15, hipY - 5]], aw ? '#260508' : '#8d2f36', { hi: '#c4565e', lo: '#4b1018', lw: .35 });
    // awakened blood / cracks
    if (aw) {
      ctx.strokeStyle = 'rgba(255,207,110,.52)';
      ctx.lineWidth = .55;
      for (let i = 0; i < 4; i++) {
        const x = -12 + i * 8;
        ctx.beginPath();
        ctx.moveTo(x, shoulderY + 8);
        ctx.lineTo(x + 2, hipY - 2);
        ctx.lineTo(x - 1, hemY - 4);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(130,8,16,.8)';
      for (let i = 0; i < 3; i++) {
        const x = -9 + i * 10;
        ctx.beginPath();
        ctx.moveTo(x, hipY - 2);
        ctx.quadraticCurveTo(x + 1.4, hipY + 12, x, hipY + 22 + i * 4);
        ctx.quadraticCurveTo(x - 1.4, hipY + 12, x, hipY - 2);
        ctx.fill();
      }
    }

    // shoulders
    facet(ctx, [[-17 + lean, shoulderY + 3], [17 + lean, shoulderY + 2], [14 + lean, shoulderY - 5], [-14 + lean, shoulderY - 4]], light, { hi: shade(light, .14), lo: dark, lw: .45 });
    // collar
    facet(ctx, [[-7 + lean, shoulderY - 2], [7 + lean, shoulderY - 2], [4 + lean, shoulderY - 8], [-4 + lean, shoulderY - 7]], deep, { hi: shade(deep, .2), lo: shade(deep, -.3), lw: .3 });

    // head
    const hx = lean + 1, hy = headY + breathe;
    facet(ctx, [[hx - 6.4, hy - 2], [hx - 4.4, hy - 8.6], [hx + 4.6, hy - 8.8], [hx + 6.8, hy - 2.4], [hx + 4.6, hy + 6.2], [hx - 3.6, hy + 6.4]], aw ? '#b68d6d' : '#e7c29d', { hi: aw ? '#d2aa86' : '#f6d8b6', lo: aw ? '#7d5a42' : '#b98c68', lw: .5 });
    // hair
    facet(ctx, [[hx - 7, hy - 1], [hx - 5.2, hy - 9.4], [hx + 4.8, hy - 9.6], [hx + 7.2, hy - 1.8], [hx + 4.2, hy - 4.6], [hx - 4.4, hy - 4.2]], aw ? '#2b1113' : '#4a3525', { hi: aw ? '#5a2a2c' : '#6a5038', lo: '#1a100b', lw: .4 });
    // calm eyes / blood tears
    ctx.strokeStyle = aw ? '#3a080b' : '#3a291b';
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.moveTo(hx - 4.1, hy + .1); ctx.lineTo(hx - 1.3, hy - .1);
    ctx.moveTo(hx + 1.1, hy - .1); ctx.lineTo(hx + 3.9, hy + .1);
    ctx.stroke();
    if (aw) {
      ctx.strokeStyle = 'rgba(140,8,16,.85)';
      for (let s = -1; s <= 1; s += 2) {
        ctx.beginPath();
        ctx.moveTo(hx + s * 2.6, hy + 2.4);
        ctx.lineTo(hx + s * 2.9, hy + 8.6);
        ctx.stroke();
      }
    }
    // gold circlet
    ctx.strokeStyle = rgba(acc, .92);
    ctx.lineWidth = .65;
    ctx.beginPath();
    ctx.arc(hx, hy - 1.2, 7.6, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.fillStyle = rgba(acc, aw ? .7 : .9);
    poly(ctx, [[hx - 1.4, hy - 9.6], [hx, hy - 12.2], [hx + 1.4, hy - 9.6], [hx, hy - 8.4]], true);
    ctx.fill();

    // halo
    ctx.save();
    ctx.translate(hx, hy - 14);
    ctx.strokeStyle = rgba(acc, aw ? .58 : .9);
    ctx.lineWidth = 1.1;
    ctx.shadowColor = acc;
    ctx.shadowBlur = 14;
    if (aw) {
      for (let i = 0; i < 7; i++) {
        const a0 = i / 7 * TAU + .2;
        ctx.beginPath(); ctx.arc(0, 0, 12.4, a0, a0 + .42); ctx.stroke();
      }
    } else {
      ctx.beginPath(); ctx.arc(0, 0, 12.2, 0, TAU); ctx.stroke();
      ctx.globalAlpha = .45;
      ctx.lineWidth = .55;
      ctx.beginPath(); ctx.arc(0, 0, 15.4, 0, TAU); ctx.stroke();
    }
    ctx.restore();

    // near arm with the scripture
    arm(ctx, [12 + lean, shoulderY + 6], [18, shoulderY + 20], [14, shoulderY + 30], [3.8, 3.1], light, acc, 3.2);
    // scripture
    ctx.save();
    ctx.translate(12, shoulderY + 31);
    ctx.rotate(-.18);
    facet(ctx, [[-8, -6], [8, -6], [9, 6], [-9, 6]], aw ? '#4a0c10' : '#6b3f25', { hi: aw ? '#7a2228' : '#a76a3d', lo: '#2d160c', lw: .45 });
    facet(ctx, [[-7, -5], [0, -5], [0, 5], [-7, 5]], '#efe5c9', { hi: '#fff9e9', lo: '#c9bb9e', lw: .25 });
    facet(ctx, [[0, -5], [7, -5], [7, 5], [0, 5]], '#e7dcc2', { hi: '#fff9e9', lo: '#c9bb9e', lw: .25 });
    ctx.strokeStyle = rgba(acc, .95);
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.moveTo(0, -5); ctx.lineTo(0, 5);
    ctx.moveTo(3, -2.6); ctx.lineTo(3, 3.2);
    ctx.moveTo(1.6, .2); ctx.lineTo(4.4, .2);
    ctx.stroke();
    ctx.restore();

    // pointing hand on the free side
    arm(ctx, [-12 + lean, shoulderY + 8], [-22, shoulderY + 18], [-30, shoulderY + 22], [3.4, 2.8], base, acc, 3.0);
    ctx.save();
    ctx.strokeStyle = aw ? '#b68d6d' : '#e7c29d';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-31, shoulderY + 22);
    ctx.lineTo(-39, shoulderY + 15);
    ctx.stroke();
    ctx.restore();

    // foreground motes / ash
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      const a = t * .4 + i * 1.7;
      const x = Math.cos(a) * (22 + (i % 4) * 12);
      const y = -34 + Math.sin(a * 1.2) * 34 - (i % 3) * 7;
      ctx.globalAlpha = .18 + .2 * Math.sin(t * 2 + i);
      ctx.fillStyle = i % 3 === 0 ? '#fff6d8' : acc;
      ctx.fillRect(x, y, 1.2, 1.2);
    }
    ctx.restore();
  }


  /* ------------------------------ dispatcher ------------------------------ */
  const FORM_HERO = {
    ranger: rangerHero,
    filth: filthHero,
    ronin: roninHero,
    vector: vectorHero,
    wisp: wispHero,
    golem: golemHero,
    drifter: drifterHero,
    boxer: boxerHero,
    tide: tideHero,
    saint: saintHero
  };

  function heroFor(char) {
    if (!char) return rangerHero;
    if (char.mechanics && char.mechanics.vector) return vectorHero;
    if (char.mechanics && char.mechanics.boxer) return boxerHero;
    return FORM_HERO[char.form] || rangerHero;
  }

  const AWAKEN_LABELS = {
    char_newleaf: '枯影',
    char_dung: '欲望主厨',
    char_ronin: '最后剑豪',
    char_vector: '相位神',
    char_boxer: '极限人',
    char_bolan: '镜海',
    char_gospel: '无能上帝'
  };
  function awakenLabel(char) {
    if (!char) return '';
    return char.awakenName || AWAKEN_LABELS[char.id] || '';
  }

  function drawPortraitArt(ctx, char, time, aw) {
    portraitBackdrop(ctx, char, time, aw);
    // floor shadow and backdrop exist in the same unit space
    floorShadow(ctx, char, time);
    const hero = heroFor(char);
    hero(ctx, char, time, aw);
    // contact glow after the body so it appears to light the floor
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 30);
    g.addColorStop(0, rgba(char.accent, aw ? .2 : .1));
    g.addColorStop(1, rgba(char.accent, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function portraitCache(char, h, aw) {
    const key = [
      char.id, char.form, char.color, char.accent, aw ? 1 : 0, Math.round(h),
      char.title || '', (char.tags || []).join(','),
      char.normal && char.normal.style, char.normal && char.normal.enabled ? 1 : 0,
      char.mechanics ? JSON.stringify(char.mechanics) : ''
    ].join('|');
    let hit = PORTRAIT_CACHE.get(key);
    if (hit) return hit;
    const dpr = Math.min(1.5, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const u = h / 100;
    const wUnits = CACHE_PAD_X * 2;
    const hUnits = CACHE_TOP + CACHE_BOTTOM;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(wUnits * u * dpr));
    canvas.height = Math.max(2, Math.round(hUnits * u * dpr));
    const c = canvas.getContext('2d');
    c.setTransform(u * dpr, 0, 0, u * dpr, CACHE_PAD_X * u * dpr, CACHE_TOP * u * dpr);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    // render the pose at a fixed timestamp: the portrait itself is static, the
    // slide and the small mote overlay supply the motion.
    drawPortraitArt(c, char, 0.8, aw);
    hit = { canvas, w: wUnits * u, h: hUnits * u, u };
    PORTRAIT_CACHE.set(key, hit);
    if (PORTRAIT_CACHE.size > 12) PORTRAIT_CACHE.delete(PORTRAIT_CACHE.keys().next().value);
    return hit;
  }

  function drawEntryPortrait(ctx, char, opts) {
    if (!ctx || !char) return;
    opts = opts || {};
    const h = Math.max(60, opts.height || 420);
    const s = h / 100;
    const dir = opts.dir === -1 ? -1 : 1;
    const time = opts.time == null ? 0 : opts.time;
    const aw = !!opts.awakened || !!char.awakened;
    const alpha = opts.alpha == null ? 1 : opts.alpha;
    if (alpha <= .005) return;
    const img = portraitCache(char, h, aw);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(opts.x || 0, opts.y || 0);
    ctx.scale(dir, 1);
    // The cached plate spans [-CACHE_PAD_X, +CACHE_PAD_X] × [-CACHE_TOP, +CACHE_BOTTOM]
    // in the portrait's own units; (0, 0) is the point between the feet.
    ctx.drawImage(img.canvas, -CACHE_PAD_X * s, -CACHE_TOP * s, img.w, img.h);
    // a few live motes keep the cached plate from feeling like a sticker
    ctx.scale(dir, 1);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const seed = hash(i * 3.7 + 1);
      const px = (seed - .5) * 66 + Math.sin(time * .55 + i) * 2.6;
      const py = -8 - ((seed * 93 + time * (7 + i * 1.5)) % 96);
      ctx.fillStyle = rgba(i % 2 ? char.accent : char.color, .18 + .16 * Math.abs(Math.sin(time * 1.6 + i)));
      const sz = 1.2 + hash(i + 8) * 1.8;
      ctx.fillRect(px, py, sz, sz * .7);
    }
    if (aw) {
      ctx.strokeStyle = rgba(char.accent, .3 + .12 * Math.sin(time * 2.2));
      ctx.lineWidth = 1.4;
      ctx.setLineDash([6, 8]);
      ctx.lineDashOffset = -time * 26;
      ctx.beginPath();
      ctx.ellipse(0, 1, 31, 4.4, 0, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  /* ------------------------------- overlay ------------------------------- */
  function panel(ctx, side, w, h, color, fade) {
    fade = fade == null ? 1 : fade;
    if (fade <= .01) return 0;
    const sign = side === 'left' ? 1 : -1;
    const edge = w * (side === 'left' ? .345 : .655);
    const far = side === 'left' ? 0 : w;
    const g = ctx.createLinearGradient(side === 'left' ? 0 : w, 0, side === 'left' ? w * .38 : w * .62, 0);
    g.addColorStop(0, `rgba(3,6,10,${.82 * fade})`);
    g.addColorStop(.55, `rgba(3,6,10,${.42 * fade})`);
    g.addColorStop(1, 'rgba(3,6,10,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    if (side === 'left') {
      ctx.moveTo(0, 0);
      ctx.lineTo(w * .30, 0);
      ctx.lineTo(w * .345, h);
      ctx.lineTo(0, h);
    } else {
      ctx.moveTo(w, 0);
      ctx.lineTo(w * .70, 0);
      ctx.lineTo(w * .655, h);
      ctx.lineTo(w, h);
    }
    ctx.closePath();
    ctx.fill();
    // aggressive diagonal accent
    ctx.strokeStyle = rgba(color, .28 * fade);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w * .30, 0);
    ctx.lineTo(w * .345, h);
    ctx.stroke();
    ctx.strokeStyle = rgba(color, .1 * fade);
    ctx.beginPath();
    ctx.moveTo(w * .305, 0);
    ctx.lineTo(w * .35, h);
    ctx.stroke();
    // depth ticks
    ctx.strokeStyle = `rgba(255,255,255,${.055 * fade})`;
    ctx.lineWidth = .6;
    for (let i = 0; i < 5; i++) {
      const y = h * (.18 + i * .16);
      const x0 = side === 'left' ? 0 : w;
      const x1 = side === 'left' ? w * (.05 + i * .015) : w - w * (.05 + i * .015);
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y + h * .018);
      ctx.stroke();
    }
    return edge;
  }

  function drawNameBlock(ctx, p, side, w, h) {
    const right = side === 'right';
    const x = right ? w * .955 : w * .045;
    const y = h * .085;
    ctx.save();
    ctx.textAlign = right ? 'right' : 'left';
    ctx.textBaseline = 'top';
    // kicker
    ctx.font = `600 ${Math.max(7, Math.min(10, h * .013))}px ${FONT_MONO}`;
    ctx.fillStyle = rgba(p.char.accent, .92);
    const kicker = `${p.tag || ''}${p.tag ? '  ·  ' : ''}${p.char.handle || ''}`;
    ctx.fillText(kicker.toUpperCase(), x, y);
    // name
    const nameSize = Math.max(26, Math.min(48, h * .062));
    ctx.font = `700 ${nameSize}px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#f2efe5';
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = 12;
    ctx.fillText(p.char.name, x, y + h * .022);
    ctx.shadowBlur = 0;
    // accent rule
    const ruleW = Math.min(w * .13, 150);
    const ruleY = y + h * .022 + nameSize * 1.12;
    ctx.fillStyle = rgba(p.char.accent, .9);
    ctx.fillRect(right ? x - ruleW : x, ruleY, ruleW, 1.6);
    ctx.fillStyle = rgba(p.char.color, .5);
    ctx.fillRect(right ? x - ruleW - 34 : x + ruleW + 4, ruleY + .3, 28, 1);
    // title
    ctx.font = `500 ${Math.max(8, Math.min(12, h * .016))}px "Microsoft YaHei UI", sans-serif`;
    ctx.fillStyle = 'rgba(196,201,206,.9)';
    ctx.fillText(p.char.title || '', x, ruleY + 7);
    // awakened badge
    if (p.awaken) {
      const awakeName = awakenLabel(p.char);
      // The large name right above already spells the awakened identity, so
      // the badge only repeats it when it carries extra information (a custom
      // form label that differs from the name).
      const label = '觉醒形态' + (awakeName && awakeName !== p.char.name ? ' · ' + awakeName : '');
      ctx.font = `600 ${Math.max(7, Math.min(10, h * .014))}px "Microsoft YaHei UI", sans-serif`;
      const tw = ctx.measureText(label).width;
      const bw = tw + 14;
      const bx = right ? x - bw : x;
      const by = ruleY + h * .034;
      ctx.fillStyle = rgba(p.char.accent, .16);
      ctx.strokeStyle = rgba(p.char.accent, .62);
      ctx.lineWidth = .8;
      ctx.beginPath();
      const r = 2;
      ctx.moveTo(bx + r, by);
      ctx.lineTo(bx + bw - r, by);
      ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
      ctx.lineTo(bx + bw, by + 16 - r);
      ctx.quadraticCurveTo(bx + bw, by + 16, bx + bw - r, by + 16);
      ctx.lineTo(bx + r, by + 16);
      ctx.quadraticCurveTo(bx, by + 16, bx, by + 16 - r);
      ctx.lineTo(bx, by + r);
      ctx.quadraticCurveTo(bx, by, bx + r, by);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(242,239,229,.94)';
      ctx.fillText(label, bx + 7, by + 3.4);
      // spark
      ctx.fillStyle = rgba(p.char.accent, .95);
      poly(ctx, [[right ? x - bw - 10 : x + bw + 10, by + 8 - 3], [right ? x - bw - 7 : x + bw + 13, by + 8], [right ? x - bw - 10 : x + bw + 10, by + 8 + 3], [right ? x - bw - 13 : x + bw + 7, by + 8]]);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTag(ctx, p, x, y, align) {
    ctx.save();
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.max(7, Math.min(10, 10))}px ${FONT_MONO}`;
    ctx.fillStyle = 'rgba(3,6,10,.62)';
    const label = p.char.name;
    const tw = ctx.measureText(label).width;
    const bw = tw + 12;
    const bx = align === 'right' ? x - bw : align === 'left' ? x : x - bw / 2;
    ctx.fillRect(bx, y - 7, bw, 14);
    ctx.strokeStyle = rgba(p.char.accent, .5);
    ctx.lineWidth = .8;
    ctx.strokeRect(bx, y - 7, bw, 14);
    ctx.fillStyle = 'rgba(242,239,229,.94)';
    ctx.fillText(label, bx + 6, y + .5);
    ctx.restore();
  }

  function drawEntryOverlay(ctx, o) {
    if (!ctx || !o) return;
    const w = o.w || 0, h = o.h || 0;
    if (w < 100 || h < 100) return;
    const time = o.time == null ? 0 : o.time;
    const enter = Math.max(0, Math.min(1, o.enter == null ? 1 : o.enter));
    const exit = Math.max(0, Math.min(1, o.exit == null ? 0 : o.exit));
    if (exit >= 1) return;
    const left = (o.left || []).filter((p) => p && p.char);
    const right = (o.right || []).filter((p) => p && p.char);
    if (!left.length && !right.length) return;
    const accent = (left[0] && left[0].char.accent) || '#d8ff5f';
    const fade = 1 - exit;
    // names arrive slightly after the figures so the slide reads first
    const nameFade = fade * Math.max(0, Math.min(1, (enter - .18) / .55));

    ctx.save();
    // left / right dark wedges
    const leftEdge = panel(ctx, 'left', w, h, accent, fade);
    const rightEdge = panel(ctx, 'right', w, h, accent, fade);
    // thin cinematic bars top / bottom
    ctx.fillStyle = `rgba(0,0,0,${.5 * fade})`;
    ctx.fillRect(0, 0, w, h * .008);
    ctx.fillRect(0, h - h * .008, w, h * .008);

    // giant watermark glyph + number behind the figures
    const drawGlyph = (p, x, y, size, alpha) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.char.color;
      ctx.font = `700 ${size}px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((p.char.name || '?').slice(0, 1), x, y);
      ctx.restore();
    };
    const drawNo = (p, x, y, size, alpha, align) => {
      const no = (String(p.char.handle || '').match(/\d+/) || ['01'])[0];
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.char.accent;
      ctx.font = `700 ${size}px ${FONT_MONO}`;
      ctx.textAlign = align || 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(no, x, y);
      ctx.restore();
    };

    if (left.length) {
      drawGlyph(left[0], w * .17, h * .52, h * .55, .035 * fade);
      drawNo(left[0], w * .045, h * .48, h * .2, .05 * fade, 'left');
    }
    if (right.length) {
      drawGlyph(right[0], w * .83, h * .52, h * .55, .035 * fade);
      drawNo(right[0], w * .955, h * .48, h * .2, .05 * fade, 'right');
    }

    // mode line at the very top, above the countdown
    if (o.modeLabel) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = `600 ${Math.max(7, Math.min(10, h * .014))}px ${FONT_MONO}`;
      ctx.fillStyle = `rgba(196,201,206,${.62 * fade})`;
      ctx.fillText(String(o.modeLabel).toUpperCase(), w * .5, h * .045);
      ctx.restore();
    }

    const renderSide = (items, side) => {
      if (!items.length) return;
      const rightSide = side === 'right';
      let layout;
      if (items.length === 1) {
        layout = [{ ...items[0], x: rightSide ? w * .825 : w * .175, y: h * .93, h: Math.min(h * .65, 720), primary: true }];
      } else {
        const mainH = Math.min(h * .60, 640);
        const xs = rightSide ? [.87, .705, .56] : [.13, .295, .44];
        const hs = [1, .78, .63];
        const ys = [.925, .875, .822];
        layout = items.slice(0, 3).map((p, i) => ({
          ...p,
          x: w * xs[i],
          y: h * ys[i],
          h: Math.min(mainH * hs[i], 700),
          primary: i === 0
        })).reverse(); // draw the small, far ones first
      }
      layout.forEach((p, i) => {
        const idx = items.length > 1 ? (items.length - 1 - i) : 0;
        const stagger = idx * .07;
        const k = Math.max(0, Math.min(1, (enter - stagger) / (1 - .07 * (items.length - 1))));
        const eK = Math.max(0, Math.min(1, (exit - idx * .03) / .9));
        const sideSign = rightSide ? 1 : -1;
        const ease = 1 - Math.pow(1 - k, 3);
        const alpha = Math.min(1, k * 1.5) * (1 - eK) * fade;
        if (alpha <= .01) return;
        const artW = p.h * .62;
        const offX = sideSign * ((1 - ease) * artW * 1.45 + eK * artW * 1.6);
        const rot = sideSign * ((1 - ease) * -.08 + eK * .1);
        ctx.save();
        ctx.translate(p.x + offX, p.y);
        ctx.rotate(rot);
        ctx.translate(-sideSign * 0, 0);
        // speed streaks while sliding
        if (ease < .96) {
          ctx.save();
          ctx.globalAlpha = (1 - ease) * .28 * fade;
          ctx.strokeStyle = p.char.accent;
          ctx.lineWidth = 1.2;
          for (let s = 0; s < 4; s++) {
            const yy = -p.h * (.25 + s * .18);
            ctx.beginPath();
            ctx.moveTo(sideSign * artW * .55, yy);
            ctx.lineTo(sideSign * artW * (0.9 + s * .35), yy);
            ctx.stroke();
          }
          ctx.restore();
        }
        drawEntryPortrait(ctx, p.char, {
          x: 0, y: 0, height: p.h, dir: rightSide ? -1 : 1, time, alpha
        });
        ctx.restore();
        // name plates stay screen-aligned
        if (p.primary) {
          if (nameFade > .01) {
            ctx.save();
            ctx.globalAlpha = nameFade;
            drawNameBlock(ctx, p, side, w, h);
            ctx.restore();
          }
        } else {
          ctx.save();
          ctx.globalAlpha = alpha;
          drawTag(ctx, p, p.x + offX, p.y + h * .035, 'center');
          ctx.restore();
        }
      });
    };
    renderSide(left, 'left');
    renderSide(right, 'right');
    ctx.restore();
  }

  SF.EntryArt = {
    drawEntryPortrait,
    drawEntryOverlay,
    awakenLabel,
    heroFor,
    formHeroes: Object.keys(FORM_HERO)
  };
  R.drawEntryPortrait = drawEntryPortrait;
  R.drawEntryOverlay = drawEntryOverlay;
})(window.SF);
