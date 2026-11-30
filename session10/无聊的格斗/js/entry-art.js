/* ============================================================
   BORING FIGHT — entry splash art (v0.9.16)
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
  const { rgba, mix, shade, hash, poly, ellipse } = R;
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
    const base = c.color, acc = c.accent;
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
    if (aw) {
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

  /* -------------------------------- filth -------------------------------- */
  function filthHero(ctx, c, t, aw) {
    const base = c.color, acc = c.accent;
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
    // apron
    facet(ctx, [
      [-11.4, -55], [13.4, -53.4], [18.4, -21.4], [9.4, -14.4], [-10.4, -16.4], [-16.4, -30]
    ], 'rgba(226,214,184,.78)', { hi: '#f2e8cf', lo: 'rgba(157,143,113,.85)', lw: .45, ink: 'rgba(40,33,22,.55)' });
    // apron stains
    ctx.fillStyle = rgba(deep, .7);
    for (let i = 0; i < 6; i++) {
      const sx = -8 + (i % 3) * 9 + hash(i) * 3;
      const sy = -42 + i * 4.4;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 2.6 + hash(i + 2) * 1.4, 1 + hash(i + 4) * .8, -.3, 0, TAU);
      ctx.fill();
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

    // far arm holding a dripping lump
    arm(ctx, [-17.4, -65.4], [-25.4, -53], [-23.4, -41], [4.4, 3.4], shade(base, -.28), acc, 3.2);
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

    // head
    const hx = 2.4, hy = -81.4 + breathe;
    facet(ctx, [[hx - 8.4, hy + 1.4], [hx - 7.6, hy - 6.8], [hx - 1.4, hy - 9.4], [hx + 6.8, hy - 6.4], [hx + 8.6, hy + 1.8], [hx + 4.4, hy + 8.2], [hx - 4.4, hy + 8.6]], shade(base, -.08), { hi: shade(base, .16), lo: shade(base, -.44), lw: .5 });
    // hood rim
    facet(ctx, [[hx - 8.8, hy + 2.2], [hx - 7.4, hy - 7.6], [hx - 1.4, hy - 10.4], [hx + 7.2, hy - 7.2], [hx + 8.8, hy + 1.4], [hx + 4.2, hy + .4], [hx - 1, hy - 2], [hx - 5.6, hy + .6]], deep, { lw: .4 });
    // cook hat
    facet(ctx, [[hx - 8.4, hy - 10.2], [hx - 7.6, hy - 15.4], [hx + 1.8, hy - 17.6], [hx + 8.6, hy - 13.6], [hx + 9.2, hy - 9.8], [hx + 1, hy - 8.8]], '#e9dfc8', { hi: '#fff8e6', lo: '#aa9c7e', lw: .45, ink: 'rgba(38,32,22,.55)' });
    ctx.fillStyle = '#d3c5a7';
    ctx.fillRect(hx - 8.2, hy - 12.2, 17.2, 2.4);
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

    // flies
    for (let i = 0; i < 4; i++) {
      const fx = 2 + Math.sin(t * 2.1 + i * 2.2) * (17 + i * 3);
      const fy = -52 + Math.cos(t * 1.7 + i) * (11 + i * 2);
      ctx.fillStyle = 'rgba(18,16,11,.9)';
      ctx.fillRect(fx - .5, fy - .5, 1.1, 1.1);
      ctx.fillStyle = rgba(acc, .3);
      ctx.fillRect(fx - 1.4, fy - 1.2, .9, .9);
      ctx.fillRect(fx + .8, fy - 1.2, .9, .9);
    }

    if (aw) {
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

  /* -------------------------------- ronin -------------------------------- */
  function roninHero(ctx, c, t, aw) {
    const base = c.color, acc = c.accent;
    const dark = shade(base, -.44), deep = shade(base, -.7);
    const straw = '#b99a62', strawDark = '#6f5732';

    behindPlate(ctx, () => {
      flowRibbon(ctx, -1, -72, 49, 7.2, 3.6, t * 1.1, shade(acc, -.3), .5, 8);
    });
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
    const brim = grad(ctx, -30, 0, 26, 0, [[0, strawDark], [.45, straw], [1, '#d8bd83']]);
    ctx.fillStyle = brim;
    ctx.strokeStyle = 'rgba(36,26,14,.65)';
    ctx.lineWidth = .55;
    ctx.beginPath();
    ctx.ellipse(0, 0, 28.4, 5.6, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // crown of the hat
    facet(ctx, [[-12.4, .4], [-5.4, -9.4], [3.4, -10.4], [12.4, -.4], [1.4, 2.6]], straw, { hi: '#e0c98f', lo: strawDark, lw: .45, ink: 'rgba(36,26,14,.55)' });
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
    const base = c.color, acc = c.accent;
    const dark = shade(base, -.48), deep = shade(base, -.7);
    const hover = Math.sin(t * 1.4) * 1.2;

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
        diamondHead(ctx, c, t, 1.4, -85.4, 9.2, acc);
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
    diamondHead(ctx, c, t, 1.4, -85.4, 9.2, acc);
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

  /* ------------------------------ dispatcher ------------------------------ */
  const FORM_HERO = {
    ranger: rangerHero,
    filth: filthHero,
    ronin: roninHero,
    vector: vectorHero,
    wisp: wispHero,
    golem: golemHero,
    drifter: drifterHero
  };

  function heroFor(char) {
    if (!char) return rangerHero;
    if (char.mechanics && char.mechanics.vector) return vectorHero;
    return FORM_HERO[char.form] || rangerHero;
  }

  const AWAKEN_LABELS = {
    char_newleaf: '万刃',
    char_dung: '腐宴',
    char_ronin: '黄泉',
    char_vector: '升维'
  };
  function awakenLabel(char) {
    if (!char) return '';
    return AWAKEN_LABELS[char.id] || '';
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
      const label = '觉醒形态' + (awakenLabel(p.char) ? ' · ' + awakenLabel(p.char) : '');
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
