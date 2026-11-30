/* ============================================================
   BORING FIGHT — canvas renderer (stage, fighters, portraits)
   ============================================================ */
window.SF = window.SF || {};
(function (SF) {
  'use strict';
  const D = SF.DATA;
  const U = SF.Util;
  const TILE = D.TILE;
  const TAU = Math.PI * 2;

  /* ------------------------------- color ------------------------------- */
  function normHex(hex) {
    let h = String(hex || '#ffffff').trim();
    if (h[0] !== '#') h = '#' + h;
    if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    if (!/^#[0-9a-f]{6}$/i.test(h)) h = '#ffffff';
    return h;
  }
  function rgb(hex) {
    const h = normHex(hex);
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  function rgba(hex, a) {
    const c = rgb(hex);
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  }
  function mix(hexA, hexB, t) {
    const a = rgb(hexA), b = rgb(hexB);
    return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  function shade(hex, amt) {
    return amt >= 0 ? mix(hex, '#ffffff', amt) : mix(hex, '#05070a', -amt);
  }
  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r == null ? 8 : r, Math.abs(w) / 2, Math.abs(h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function ellipse(ctx, x, y, rx, ry, rot) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(.01, rx), Math.max(.01, ry), rot || 0, 0, TAU);
  }
  function poly(ctx, points, close) {
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    if (close !== false) ctx.closePath();
  }

  /* ---------------------------- relic icons ---------------------------- */
  // v15: small line-art icons for relics. Every path is authored in a 24×24
  // box and is shared by the DOM preview (SVG) and the canvas HUD, so a relic
  // looks the same everywhere. A relic without a known icon keeps its glyph.
  const RELIC_ICON_PATHS = {
    magnifier: [
      { d: 'M10.4 4.1a6.35 6.35 0 1 0 .1 12.7 6.35 6.35 0 0 0-.1-12.7Z', w: 1.8 },
      { d: 'M15 15.1 20.2 20.3', w: 2.3 },
      { d: 'M7.7 9.3a3.6 3.6 0 0 1 3.1-2', w: 1.1 }
    ],
    feather: [
      { d: 'M19 4.1c-5.9.4-10.9 3.4-13.1 8.5-1 2.4-1.2 5-1.2 6.6 4.6-.4 8.6-1.8 11.2-4.4C18.3 12.4 19.6 8.1 19 4.1Z', w: 1.6 },
      { d: 'M5.2 19.2 15.4 8.9', w: 1.4 },
      { d: 'M9.1 14.5h4.7M11.5 11.5h4.3', w: 1.1 }
    ],
    iron: [
      { d: 'M12 3.2 19 6v5.4c0 4.4-2.9 7.5-7 8.8-4.1-1.3-7-4.4-7-8.8V6Z', w: 1.7 },
      { d: 'M12 8.2v5.6M9.2 10.9h5.6', w: 1.3 }
    ],
    prism: [
      { d: 'M12 3.6 20.4 19.2H3.6Z', w: 1.6 },
      { d: 'M3.8 12h16.4', w: 1.1 },
      { d: 'M12 3.6 9 19.2', w: 1 }
    ],
    cocoon: [
      { d: 'M12 3.6c3 0 5.4 3.8 5.4 8.4S15 20.4 12 20.4 6.6 16.6 6.6 12 9 3.6 12 3.6Z', w: 1.6 },
      { d: 'M8.4 8.4h7.2M7.7 12h8.6M8.4 15.6h7.2', w: 1.1 }
    ],
    hourglass: [
      { d: 'M7 4h10M7 20h10', w: 1.7 },
      { d: 'M8 4.2v3c0 2.3 4 3.2 4 4.8s-4 2.5-4 4.8v3', w: 1.4 },
      { d: 'M16 4.2v3c0 2.3-4 3.2-4 4.8s4 2.5 4 4.8v3', w: 1.4 }
    ],
    bell: [
      { d: 'M6.4 16.7h11.2l-1.4-2.3V10a4.1 4.1 0 0 0-8.2 0v4.4Z', w: 1.6 },
      { d: 'M10.4 19.1a1.8 1.8 0 0 0 3.2 0', w: 1.4 },
      { d: 'M12 3.2v2', w: 1.4 }
    ],
    magnet: [
      { d: 'M7.5 4.5v7a4.5 4.5 0 0 0 9 0v-7', w: 2 },
      { d: 'M7.5 4.5h3M13.5 4.5h3', w: 2 }
    ],
    claw: [
      { d: 'M7 5c-1 4-1 9 1.5 13M12 4.5c-.6 4.5-.2 9 1.8 13M17 5.5c-1.2 4-1 8.4.6 12', w: 1.7 },
      { d: 'M5 19.5h14', w: 1.2 }
    ],
    lamp: [
      { d: 'M12 3.5c2.8 3 4 5 4 7.4a4 4 0 0 1-8 0c0-2.4 1.2-4.4 4-7.4Z', w: 1.6 },
      { d: 'M12 9.2c1.2 1.4 1.7 2.3 1.7 3.4a1.7 1.7 0 0 1-3.4 0c0-1.1.5-2 1.7-3.4Z', w: 1.1 },
      { d: 'M8.5 20.5h7', w: 1.6 }
    ],
    boot: [
      { d: 'M8.5 4.4h4.2v7.2l4.6 2.5c.8.4 1.2 1 1.2 1.9v1.4c0 1.2-.9 1.9-2.1 1.9H6.6c-1.2 0-2.1-.8-2.1-2V4.4', w: 1.6 },
      { d: 'M4.6 17.3h14', w: 1.2 }
    ],
    pad: [
      { d: 'M4.5 8.3h15v7.1a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3Z', w: 1.6 },
      { d: 'M9 5.2v2.6M12 4.2v3.6M15 5.2v2.6', w: 1.3 }
    ],
    permit: [
      { d: 'M6 3.5h8l4 4v13H6Z', w: 1.6 },
      { d: 'M14 3.5v4h4', w: 1.3 },
      { d: 'M8.6 11h6.8M8.6 14h6.8M8.6 17h4', w: 1.1 }
    ],
    spool: [
      { d: 'M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15Z', w: 1.5 },
      { d: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z', w: 1.3 },
      { d: 'M12 12 18.8 5.6h2.2', w: 1.1 }
    ],
    bud: [
      { d: 'M12 20.5V9.4', w: 1.6 },
      { d: 'M12 13c-3.4 0-5.6-1.6-6.2-4.4 3.4-.4 5.6 1 6.2 4.4Z', w: 1.4 },
      { d: 'M12 10.5c.4-3 2.3-4.6 5.5-4.8.2 3-1.7 4.7-5.5 4.8Z', w: 1.4 },
      { d: 'M7.2 20.5h9.6', w: 1.2 }
    ],
    loop: [
      { d: 'M18.5 12a6.5 6.5 0 1 1-2-4.7', w: 1.7 },
      { d: 'M16.9 4.6v3.6h3.6', w: 1.4 }
    ],
    octopus: [
      { d: 'M12 3.8c3.2 0 5.4 2.6 5.4 6 0 2.4-1.8 4-5.4 4S6.6 12.2 6.6 9.8c0-3.4 2.2-6 5.4-6Z', w: 1.5 },
      { d: 'M7.2 13.4c-1.6 1.8-2 4-1.2 6M10.4 13.6c-.6 2.4-.4 4.4.6 6M13.6 13.6c.6 2.4.4 4.4-.6 6M16.8 13.4c1.6 1.8 2 4 1.2 6', w: 1.3 },
      { dot: [9.7, 9.1, .9] }, { dot: [14.3, 9.1, .9] }
    ],
    pulse: [
      { d: 'M3.4 12h3.3l2-5 3.1 10 2.4-6 1.5 1h5', w: 1.7 },
      { d: 'M20.6 9.4v5.2', w: 1.2 }
    ],
    meteor: [
      { d: 'M13.4 3.6 15.3 8.8l5.4.4-4.1 3.5 1.3 5.2-4.5-2.9-4.5 2.9 1.3-5.2L6 9.2l5.4-.4Z', w: 1.4 },
      { d: 'M5.4 19.6c-1-1.4-1.5-2.8-1.6-4.4M8.2 21c-1.4-1-2.5-2.2-3.2-3.6', w: 1.2 }
    ],
    shield: [
      { d: 'M12 3.2 19 6v5.4c0 4.4-2.9 7.5-7 8.8-4.1-1.3-7-4.4-7-8.8V6Z', w: 1.7 },
      { d: 'M8.8 11.9 11.3 14.4 15.4 9.8', w: 1.4 }
    ],
    gear: [
      { d: 'M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z', w: 1.5 },
      { d: 'M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9', w: 1.5 }
    ],
    rune: [
      { d: 'M9 3.5v17M15 3.5v17M9 8.5 15 5M9 15 15 18.5M9 11.2h6', w: 1.5 }
    ],
    snowflake: [
      { d: 'M12 3.4v17.2M4.6 7.7l14.8 8.6M19.4 7.7 4.6 16.3', w: 1.5 },
      { d: 'M12 7.2 14 5.2M12 7.2 10 5.2M12 16.8l2 2M12 16.8l-2 2', w: 1.1 }
    ],
    star: [
      { d: 'M12 3.6 14.6 9l5.9.7-4.4 4 1.2 5.8L12 16.6 6.7 19.5 7.9 13.7 3.5 9.7 9.4 9Z', w: 1.5 }
    ],
    photo: [
      { d: 'M4.4 5.2h15.2v13.6H4.4Z', w: 1.6 },
      { d: 'M6.8 16.2 10.2 11l2.6 3.2 1.8-2 2.6 4', w: 1.2 },
      { dot: [8.6, 8.4, 1.1] }
    ],
    // v19 relic icons: 潮信歌 (a tide crest), 腐烂水果 (an apple with a bite
    // and a rot hole), 仙人球 (a ribbed cactus ball with spines).
    tide: [
      { d: 'M3 15.4c1.9 0 1.9-2.4 3.8-2.4s1.9 2.4 3.8 2.4 1.9-2.4 3.8-2.4 1.9 2.4 3.8 2.4', w: 1.6 },
      { d: 'M3 19.2c1.9 0 1.9-2.4 3.8-2.4s1.9 2.4 3.8 2.4 1.9-2.4 3.8-2.4 1.9 2.4 3.8 2.4', w: 1.4 },
      { d: 'M16.2 10.4c1.4-1.6 1.1-3.5-.6-4.4-1.3-.7-2.6-.2-3.2 1', w: 1.5 },
      { dot: [8.2, 6.4, .9] }
    ],
    fruit: [
      { d: 'M12 8.6c-1.2-1-2.6-1.6-4.1-1.4C5.4 7.6 4 9.6 4 12.1c0 3.9 3.1 8 5.4 8 1 0 1.7-.4 2.6-.4s1.6.4 2.6.4c2.3 0 5.4-4.1 5.4-8 0-2.5-1.4-4.5-3.9-4.9-1.5-.2-2.9.4-4.1 1.4Z', w: 1.5 },
      { d: 'M12 8.4V5.2c0-1 .5-1.9 1.4-2.4', w: 1.4 },
      { d: 'M13.4 5.6c1.5-.8 3-.6 4.2.4-.8 1.5-2.3 1.9-3.8 1.2', w: 1.2 },
      { dot: [9.6, 12.9, 1.5] }, { dot: [9.6, 12.9, .55] }
    ],
    cactus: [
      { d: 'M12 4.4c3.9 0 6.9 3.4 6.9 7.6S15.9 19.6 12 19.6 5.1 16.2 5.1 12 8.1 4.4 12 4.4Z', w: 1.5 },
      { d: 'M12 4.6v14.8M8.4 6.2c-1.1 3.6-1.1 8 0 11.6M15.6 6.2c1.1 3.6 1.1 8 0 11.6', w: 1 },
      { d: 'M12 2.4v2M6.2 4.4 7.4 6M17.8 4.4 16.6 6M4 9.4l2 .6M20 9.4l-2 .6M4.6 15.4l2-.6M19.4 15.4l-2-.6', w: 1 }
    ],
    // v20: 杏子曲奇 — a round cookie with a bite, three chocolate chips and a
    // small apricot wedge in the middle.
    cookie: [
      { d: 'M12 3.9c4.7 0 8.1 3.5 8.1 8.1 0 4.7-3.4 8.1-8.1 8.1S3.9 16.7 3.9 12 7.3 3.9 12 3.9Z', w: 1.6 },
      { d: 'M17.9 6.2c1.2-.9 2.4-1.1 3.4-.6-1 .9-1.7 2-1.9 3.2', w: 1.2 },
      { dot: [8.5, 9.1, 1] }, { dot: [14.6, 8.2, .85] }, { dot: [9.6, 14.9, .8] }, { dot: [15.2, 14.2, .95] },
      { d: 'M10.9 11.1c1.1-1.1 2.6-1 3.3.2.6 1.1.1 2.4-1.1 2.8-1 .3-2-.2-2.4-1.1', w: 1.1 }
    ],
    // v21: 黯淡十字 — a long cross with a cracked lower arm and a small glow.
    cross: [
      { d: 'M12 2.8v18.4M7.2 8.2h9.6', w: 2.1 },
      { d: 'M9.6 15.9l4.8 4.8M14.4 15.9l-4.8 4.8', w: 1.1 },
      { d: 'M10.4 4.2h3.2', w: 1.2 }
    ]
  };

  function relicIconPaths(id) {
    return RELIC_ICON_PATHS[id] || null;
  }
  function safeIconColor(relic) {
    const c = String((relic && relic.color) || '').trim();
    return /^#[0-9a-f]{3,8}$/i.test(c) ? c : '#b9c4cf';
  }
  // Inline SVG for DOM lists. Returns null when the relic has no known icon,
  // so callers can fall back to the glyph. The stroke follows currentColor,
  // so every existing container (which already sets its relic colour) picks
  // up the right tint without an extra parameter.
  function relicIconSVG(relic, size, cls) {
    if (!relic) return null;
    const id = D.relicIconOf(relic);
    const paths = id && relicIconPaths(id);
    if (!paths) return null;
    const px = Math.max(8, Math.round(Number(size) || 20));
    const body = paths.map((p) => {
      if (p.dot) return `<circle cx="${p.dot[0]}" cy="${p.dot[1]}" r="${p.dot[2]}" fill="currentColor"/>`;
      return `<path d="${p.d}" fill="none" stroke="currentColor" stroke-width="${p.w || 1.5}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }).join('');
    return `<svg class="relic-icon ${cls || ''}" viewBox="0 0 24 24" width="${px}" height="${px}" aria-hidden="true" focusable="false">${body}</svg>`;
  }
  // Canvas version used by the battlefield / portraits. Returns false when no
  // icon is available (the caller draws the glyph instead).
  function drawRelicIcon(ctx, relic, x, y, size) {
    const id = relic && D.relicIconOf(relic);
    const paths = id && relicIconPaths(id);
    if (!paths) return false;
    const color = normHex(safeIconColor(relic));
    const s = Math.max(4, Number(size) || 16) / 24;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.translate(-12, -12);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    paths.forEach((p) => {
      if (p.dot) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.dot[0], p.dot[1], p.dot[2], 0, TAU);
        ctx.fill();
        return;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = p.w || 1.5;
      if (typeof Path2D === 'function') ctx.stroke(new Path2D(p.d));
      else {
        ctx.beginPath();
        ctx.stroke();
      }
    });
    ctx.restore();
    return true;
  }

  /* ------------------------------ backgrounds ------------------------------- */
  function vignette(ctx, w, h, strength) {
    const g = ctx.createRadialGradient(w * .5, h * .46, h * .18, w * .5, h * .5, Math.max(w, h) * .72);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${strength == null ? .48 : strength})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function drawNeonBackground(ctx, w, h, time, camX, scale, mini) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#050810');
    g.addColorStop(.42, '#08131c');
    g.addColorStop(.7, '#10262b');
    g.addColorStop(1, '#071014');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // distant moon / halo
    const moonX = w * .72 - camX * .012;
    const moonY = h * .21;
    const mg = ctx.createRadialGradient(moonX, moonY, 1, moonX, moonY, h * .34);
    mg.addColorStop(0, 'rgba(164,245,218,.22)');
    mg.addColorStop(.2, 'rgba(95,196,178,.09)');
    mg.addColorStop(1, 'rgba(95,196,178,0)');
    ctx.fillStyle = mg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(180,255,226,.14)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(moonX, moonY, h * .17, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(180,255,226,.06)';
    ctx.beginPath(); ctx.arc(moonX, moonY, h * .23, 0, TAU); ctx.stroke();

    // stars
    for (let i = 0; i < 36; i++) {
      const x = ((hash(i * 4.7) * 1.3 * w - camX * .01) % (w + 60) + w + 60) % (w + 60) - 30;
      const y = h * (.04 + hash(i * 9.1) * .4);
      const a = .08 + hash(i * 2.7) * .22;
      ctx.fillStyle = `rgba(210,255,242,${a})`;
      ctx.fillRect(x, y, hash(i + 9) > .82 ? 2 : 1, 1);
    }

    // distant city layer
    const horizon = h * .73;
    drawSkyline(ctx, {
      base: horizon, height: h, width: w, camX, factor: .045, seed: 11, maxH: h * .22,
      color: '#0c1921', window: 'rgba(124,196,197,.31)', windowSize: 1.3, step: 31
    });
    // haze between layers
    const haze = ctx.createLinearGradient(0, horizon - h * .2, 0, horizon + 20);
    haze.addColorStop(0, 'rgba(23,72,72,0)');
    haze.addColorStop(.7, 'rgba(35,104,95,.12)');
    haze.addColorStop(1, 'rgba(8,22,24,.4)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, horizon - h * .22, w, h * .26);

    // mid layer with neon
    drawSkyline(ctx, {
      base: horizon + h * .055, height: h, width: w, camX, factor: .11, seed: 27, maxH: h * .29,
      color: '#0a171f', window: 'rgba(252,212,122,.48)', windowSize: 1.6, step: 43,
      signs: true
    });

    // Large hand-painted neon billboards on the mid layer.
    const boards = [
      { x: .16, y: .18, w: 48, h: 68, c: '#ff705d', dir: 1 },
      { x: .55, y: .12, w: 64, h: 38, c: '#6fe3ff', dir: -1 },
      { x: .88, y: .19, w: 38, h: 52, c: '#d8ff5f', dir: 1 }
    ];
    boards.forEach((b, idx) => {
      const bx = ((b.x * w - camX * .15 + time * 1.2) % (w + 180) + w + 180) % (w + 180) - 90;
      const by = h * b.y;
      ctx.save();
      ctx.globalAlpha = .68;
      ctx.shadowColor = b.c;
      ctx.shadowBlur = 11;
      ctx.strokeStyle = rgba(b.c, .23);
      ctx.lineWidth = 1.4;
      ctx.strokeRect(bx, by, b.w, b.h);
      ctx.fillStyle = 'rgba(5,10,14,.82)';
      ctx.fillRect(bx + 2, by + 2, b.w - 4, b.h - 4);
      ctx.shadowBlur = 0;
      ctx.fillStyle = rgba(b.c, .42);
      // abstract stacked glyph grid
      for (let gy = 8; gy < b.h - 9; gy += 13) {
        for (let gx = 8; gx < b.w - 8; gx += 12) {
          if (hash(idx * 29 + gx + gy) > .48) ctx.fillRect(bx + gx, by + gy, 5 + hash(gx) * 3, 2);
        }
      }
      ctx.fillStyle = rgba(b.c, .55);
      ctx.fillRect(bx + 9, by + b.h - 10, b.w - 18, 1.5);
      ctx.restore();
      // support struts
      ctx.strokeStyle = 'rgba(97,127,130,.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx + b.w * .12, by + b.h);
      ctx.lineTo(bx + b.w * .12, horizon + h * .055);
      ctx.moveTo(bx + b.w * .88, by + b.h);
      ctx.lineTo(bx + b.w * .88, horizon + h * .055);
      ctx.stroke();
    });

    // MAGLEV / light rail in the distance
    const railY = h * .61;
    ctx.save();
    ctx.strokeStyle = 'rgba(119,194,190,.14)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-20, railY);
    ctx.lineTo(w + 20, railY);
    ctx.stroke();
    const trainX = ((time * 34 - camX * .2) % (w + 420)) - 300;
    for (let i = 0; i < 5; i++) {
      const cx = trainX + i * 54;
      if (cx < -60 || cx > w + 60) continue;
      ctx.shadowColor = '#ffb877';
      ctx.shadowBlur = 14;
      ctx.fillStyle = 'rgba(255,174,106,.2)';
      ctx.fillRect(cx, railY - 9, 40, 7);
      ctx.fillStyle = 'rgba(255,224,178,.65)';
      for (let j = 0; j < 3; j++) ctx.fillRect(cx + 5 + j * 12, railY - 7, 7, 2);
    }
    ctx.restore();

    // distant bridge / cable
    ctx.strokeStyle = 'rgba(126,190,184,.12)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-20, h * .36);
    ctx.bezierCurveTo(w * .24, h * .41, w * .62, h * .31, w + 20, h * .37);
    ctx.stroke();
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      const x = t * (w + 40) - 20;
      const y = h * .36 + Math.sin(t * Math.PI) * h * .025;
      ctx.strokeStyle = 'rgba(126,190,184,.055)';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + h * .05); ctx.stroke();
    }

    // vertical neon accents
    const signs = [
      { x: .13, y: .57, w: 5, h: .12, c: '#ff6d5a' },
      { x: .83, y: .49, w: 4, h: .16, c: '#5ce8ff' },
      { x: .58, y: .62, w: 3, h: .07, c: '#d8ff5f' }
    ];
    signs.forEach((s, i) => {
      const x = ((s.x * w - camX * .1) % (w + 80) + w + 80) % (w + 80) - 40;
      ctx.save();
      ctx.shadowColor = s.c;
      ctx.shadowBlur = 16;
      ctx.fillStyle = rgba(s.c, .6);
      ctx.fillRect(x, h * s.y, s.w, h * s.h);
      ctx.restore();
      ctx.fillStyle = 'rgba(6,11,16,.75)';
      for (let yy = h * s.y + 7; yy < h * s.y + h * s.h - 4; yy += 9) ctx.fillRect(x - 2, yy, s.w + 4, 3);
    });

    // low fog
    const fog = ctx.createLinearGradient(0, h * .62, 0, h);
    fog.addColorStop(0, 'rgba(15,38,42,0)');
    fog.addColorStop(.55, 'rgba(17,47,48,.2)');
    fog.addColorStop(1, 'rgba(4,9,12,.74)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, h * .58, w, h * .42);

    if (!mini) {
      // rain
      ctx.save();
      ctx.lineWidth = 1;
      for (let i = 0; i < 54; i++) {
        const speed = 37 + hash(i) * 74;
        const x = ((hash(i * 3.1) * w + time * 12 + i * 37) % (w + 80)) - 40;
        const y = ((hash(i * 7.3) * h + time * speed) % (h + 80)) - 40;
        const len = 6 + hash(i * 2.2) * 16;
        ctx.strokeStyle = `rgba(155,224,221,${.045 + hash(i + 1) * .09})`;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * .34, y + len);
        ctx.stroke();
      }
      ctx.restore();
      // floating glass dust
      ctx.fillStyle = 'rgba(181,255,230,.13)';
      for (let i = 0; i < 16; i++) {
        const x = ((hash(i * 5.7) * w + Math.sin(time * .22 + i) * 30) % w + w) % w;
        const y = (hash(i * 8.1) * h * .62 + Math.cos(time * .35 + i) * 22 + h * .1) % (h * .8);
        ctx.fillRect(x, y, 1.2, 1.2);
      }
    }
    vignette(ctx, w, h, .6);
  }

  function drawSkyline(ctx, o) {
    const step = o.step;
    const offset = (o.camX * o.factor) % step;
    const start = -step - offset;
    for (let i = 0, n = Math.ceil((o.width + step * 2) / step) + 2; i < n; i++) {
      const x = start + i * step;
      const seed = o.seed + i * 13.7;
      const bw = step * (.45 + hash(seed) * .5);
      const bh = o.maxH * (.3 + hash(seed + 3) * .7);
      const y = o.base - bh;
      ctx.fillStyle = o.color;
      ctx.fillRect(x, y, bw, bh + 4);
      if (hash(seed + 5) > .3) {
        for (let wy = y + 9; wy < o.base - 7; wy += 13) {
          for (let wx = x + 5; wx < x + bw - 4; wx += 11) {
            if (hash(wx * .3 + wy) > .32) continue;
            ctx.fillStyle = o.window;
            ctx.fillRect(wx, wy, o.windowSize, o.windowSize * 1.6);
          }
        }
      }
      if (hash(seed + 9) > .63) {
        ctx.strokeStyle = rgba('#9ad2cb', .18);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + bw * .5, y);
        ctx.lineTo(x + bw * .5, y - 12 - hash(seed + 2) * 22);
        ctx.stroke();
        if (hash(seed + 18) > .6) {
          ctx.save();
          ctx.shadowColor = hash(seed + 19) > .5 ? '#ff7b67' : '#75e6ff';
          ctx.shadowBlur = 9;
          ctx.fillStyle = hash(seed + 19) > .5 ? 'rgba(255,109,90,.7)' : 'rgba(110,215,255,.65)';
          ctx.fillRect(x + bw * .5 - 1, y - 12 - hash(seed + 2) * 22, 2, 3);
          ctx.restore();
        }
      }
      if (hash(seed + 7) > .52) {
        const c = hash(seed + 8) > .5 ? 'rgba(255,109,90,.32)' : 'rgba(110,215,255,.28)';
        ctx.save();
        ctx.shadowColor = c; ctx.shadowBlur = 8;
        ctx.fillStyle = c;
        ctx.fillRect(x + 2, y + 2, bw - 4, 1.4);
        ctx.restore();
      }
      if (o.signs && hash(seed + 11) > .7) {
        const sx = x + bw - 7;
        const sh = Math.min(30, bh * .34);
        ctx.save();
        ctx.shadowColor = hash(seed + 12) > .5 ? '#ff6d5a' : '#6ed7ff';
        ctx.shadowBlur = 12;
        ctx.fillStyle = hash(seed + 12) > .5 ? 'rgba(255,109,90,.42)' : 'rgba(110,215,255,.36)';
        ctx.fillRect(sx, y + 14, 3, sh);
        ctx.restore();
      }
    }
  }

  function drawGroveBackground(ctx, w, h, time, camX, scale, mini) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#08120f');
    g.addColorStop(.35, '#12251e');
    g.addColorStop(.68, '#2a3a29');
    g.addColorStop(1, '#0e1713');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // pale sun
    const sx = w * .67 - camX * .008;
    const sy = h * .27;
    const sun = ctx.createRadialGradient(sx, sy, 3, sx, sy, h * .34);
    sun.addColorStop(0, 'rgba(255,245,204,.42)');
    sun.addColorStop(.16, 'rgba(249,231,166,.15)');
    sun.addColorStop(.6, 'rgba(166,205,149,.04)');
    sun.addColorStop(1, 'rgba(166,205,149,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,246,208,.62)';
    ellipse(ctx, sx, sy, h * .062, h * .062);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,238,.15)';
    ellipse(ctx, sx, sy, h * .1, h * .1);
    ctx.fill();

    // mountain silhouettes
    const mountain = (base, amp, color, factor, seed, step) => {
      const shift = (camX * factor) % (step * 4);
      ctx.beginPath();
      ctx.moveTo(-step * 4, h);
      for (let x = -step * 4; x <= w + step * 4; x += step) {
        const n = Math.sin((x + seed) * .012) * .5 + Math.sin((x + seed) * .032) * .25 + hash((x + seed) * .07);
        ctx.lineTo(x - shift, base - n * amp);
      }
      ctx.lineTo(w + step * 4, h);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };
    mountain(h * .71, h * .14, '#18261f', .035, 10, 74);
    mountain(h * .78, h * .17, '#111d18', .08, 41, 93);

    // light shafts
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 4; i++) {
      const x = w * (.16 + i * .19) - camX * .02;
      const grad = ctx.createLinearGradient(x, 0, x + w * .12, h * .8);
      grad.addColorStop(0, 'rgba(245,242,192,.07)');
      grad.addColorStop(1, 'rgba(245,242,192,0)');
      ctx.fillStyle = grad;
      poly(ctx, [[x, 0], [x + w * .14, 0], [x + w * .34, h * .9], [x + w * .05, h * .9]]);
      ctx.fill();
    }
    ctx.restore();

    // floating islands far
    for (let i = 0; i < 4; i++) {
      const bx = (w * (.12 + i * .24) - camX * .06) % (w + 200) - 100;
      const by = h * (.34 + hash(i + 7) * .18);
      ctx.fillStyle = 'rgba(19,34,26,.8)';
      ellipse(ctx, bx, by, 36 + hash(i) * 24, 8 + hash(i + 3) * 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(36,64,43,.65)';
      poly(ctx, [[bx - 32, by], [bx + 31, by], [bx + 14, by + 28 + hash(i) * 12], [bx - 6, by + 20]]);
      ctx.fill();
      ctx.strokeStyle = 'rgba(137,190,122,.13)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(bx - 35, by + 2); ctx.lineTo(bx + 38, by + 2); ctx.stroke();
    }

    // trees / branches from edges
    drawGroveTree(ctx, -10, h * .82, h * .46, .9, '#0c1712', camX * .14, 1);
    drawGroveTree(ctx, w + 30, h * .86, h * .54, 1.15, '#0a1410', camX * .11, -1);
    drawBranch(ctx, w * .1 - camX * .16, h * .1, 1, '#101d16');
    drawBranch(ctx, w * .88 - camX * .1, h * .02, -1, '#0d1812');

    // mote particles
    for (let i = 0; i < (mini ? 14 : 34); i++) {
      const x = ((hash(i * 8.2) * w + Math.sin(time * .21 + i) * 35) % w + w) % w;
      const y = ((hash(i * 3.9) * h * .75 + time * (6 + hash(i) * 8) + Math.cos(time * .3 + i) * 10) % (h * .8));
      const a = .12 + hash(i + 2) * .35;
      ctx.fillStyle = `rgba(246,240,187,${a})`;
      ellipse(ctx, x, y, 1.1 + hash(i + 4) * 1.4, 1.1 + hash(i + 4) * 1.4);
      ctx.fill();
    }

    // foreground haze
    const fog = ctx.createLinearGradient(0, h * .58, 0, h);
    fog.addColorStop(0, 'rgba(23,44,31,0)');
    fog.addColorStop(.65, 'rgba(27,52,35,.2)');
    fog.addColorStop(1, 'rgba(6,13,9,.72)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, h * .55, w, h * .45);

    if (!mini) {
      // drifting leaves
      for (let i = 0; i < 12; i++) {
        const x = ((hash(i * 3.7) * w + time * 10) % (w + 80)) - 40;
        const y = ((hash(i * 6.3) * h + Math.sin(time * .5 + i) * 25) % (h * .8));
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(time * .7 + i);
        ctx.fillStyle = 'rgba(166,190,120,.12)';
        ellipse(ctx, 0, 0, 3.2, 1.2);
        ctx.fill();
        ctx.restore();
      }
    }
    vignette(ctx, w, h, .58);
  }

  function drawGroveTree(ctx, x, baseY, height, widthScale, color, sway, dir) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineWidth = 16 * widthScale;
    ctx.beginPath();
    ctx.moveTo(x, baseY + 120);
    ctx.bezierCurveTo(x + 18 * dir + sway, baseY, x + 40 * dir + sway, baseY - height * .45, x + 28 * dir + sway * 1.4, baseY - height);
    ctx.stroke();
    ctx.lineWidth = 5 * widthScale;
    for (let i = 0; i < 4; i++) {
      const yy = baseY - height * (.45 + i * .14);
      const xx = x + 22 * dir + sway + i * 3;
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      ctx.quadraticCurveTo(xx + 70 * dir, yy - 25, xx + 115 * dir, yy - 60 - i * 12);
      ctx.stroke();
      const leafX = xx + 110 * dir, leafY = yy - 58 - i * 12;
      ctx.fillStyle = 'rgba(49,82,53,.6)';
      ellipse(ctx, leafX, leafY, 34, 12, dir * .25);
      ctx.fill();
      ctx.fillStyle = 'rgba(86,118,65,.35)';
      ellipse(ctx, leafX - 8 * dir, leafY - 4, 20, 6, dir * .25);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBranch(ctx, x, y, dir, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 30 * dir, y - 10);
    ctx.bezierCurveTo(x + 50 * dir, y + 30, x + 130 * dir, y + 15, x + 190 * dir, y + 80);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = 'rgba(26,47,30,.9)';
      ellipse(ctx, x + (80 + i * 38) * dir, y + (22 + i * 18), 28, 9, dir * .3);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFoundryBackground(ctx, w, h, time, camX, scale, mini) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0b0a0c');
    g.addColorStop(.45, '#17100f');
    g.addColorStop(.78, '#271511');
    g.addColorStop(1, '#0e0908');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // furnace glow
    const fx = w * .2 - camX * .02;
    const fy = h * .76;
    const fg = ctx.createRadialGradient(fx, fy, 10, fx, fy, h * .65);
    fg.addColorStop(0, 'rgba(255,125,57,.27)');
    fg.addColorStop(.3, 'rgba(200,73,35,.09)');
    fg.addColorStop(1, 'rgba(200,73,35,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, w, h);

    // huge background fan / grate
    const gx = w * .7 - camX * .03;
    const gy = h * .42;
    ctx.save();
    ctx.strokeStyle = 'rgba(129,93,72,.16)';
    ctx.lineWidth = 2;
    for (let r = h * .12; r < h * .31; r += h * .045) {
      ctx.beginPath(); ctx.arc(gx, gy, r, 0, TAU); ctx.stroke();
    }
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * TAU;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * h * .04, gy + Math.sin(a) * h * .04);
      ctx.lineTo(gx + Math.cos(a) * h * .31, gy + Math.sin(a) * h * .31);
      ctx.stroke();
    }
    ctx.restore();

    // steel beams
    ctx.fillStyle = 'rgba(15,16,18,.76)';
    const beams = [.12, .34, .58, .83];
    beams.forEach((p, i) => {
      const x = w * p - (camX * .06) % (w * .9);
      ctx.fillRect(x, 0, 9 + (i % 2) * 5, h * .84);
      ctx.fillStyle = 'rgba(115,80,63,.12)';
      ctx.fillRect(x + 2, 0, 2, h * .8);
      ctx.fillStyle = 'rgba(15,16,18,.76)';
    });
    // cross braces
    ctx.strokeStyle = 'rgba(84,58,48,.22)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const x = w * (.16 + i * .32);
      ctx.beginPath();
      ctx.moveTo(x, h * .1); ctx.lineTo(x + w * .2, h * .55);
      ctx.moveTo(x + w * .2, h * .1); ctx.lineTo(x, h * .55);
      ctx.stroke();
    }

    // pipes
    ctx.strokeStyle = 'rgba(51,41,38,.85)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-30, h * .28);
    ctx.lineTo(w * .38, h * .28);
    ctx.quadraticCurveTo(w * .42, h * .28, w * .42, h * .32);
    ctx.lineTo(w * .42, h * .51);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(127,82,55,.12)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(51,41,38,.7)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(w + 30, h * .16);
    ctx.lineTo(w * .64, h * .16);
    ctx.quadraticCurveTo(w * .6, h * .16, w * .6, h * .2);
    ctx.lineTo(w * .6, h * .43);
    ctx.stroke();

    // chains
    for (let c = 0; c < 3; c++) {
      const x = w * (.47 + c * .15) - camX * .08;
      const len = h * (.16 + hash(c + 2) * .2);
      ctx.strokeStyle = 'rgba(93,75,66,.28)';
      ctx.lineWidth = 2;
      for (let y = 0; y < len; y += 8) {
        ctx.beginPath();
        ctx.ellipse(x + Math.sin(y * .5 + c) * 1.5, y, 2.5, 4, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(135,98,67,.2)';
      ctx.beginPath(); ctx.arc(x, len + 8, 6, 0, TAU); ctx.fill();
    }

    // floor scaffolds
    ctx.strokeStyle = 'rgba(100,72,55,.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h * .82); ctx.lineTo(w, h * .82);
    ctx.moveTo(0, h * .865); ctx.lineTo(w, h * .865);
    for (let x = 20; x < w; x += 72) { ctx.moveTo(x, h * .82); ctx.lineTo(x, h * .9); }
    ctx.stroke();

    // smoke
    for (let i = 0; i < 5; i++) {
      const x = w * (.16 + i * .16) - camX * .03 + Math.sin(time * .2 + i) * 20;
      const y = h * (.55 - ((time * 8 + i * 70) % (h * .32)) / h);
      const r = 40 + i * 18;
      const sg = ctx.createRadialGradient(x, y, 0, x, y, r);
      sg.addColorStop(0, 'rgba(120,105,88,.035)');
      sg.addColorStop(1, 'rgba(120,105,88,0)');
      ctx.fillStyle = sg;
      ellipse(ctx, x, y, r, r * .6);
      ctx.fill();
    }

    // embers
    for (let i = 0; i < (mini ? 8 : 26); i++) {
      const x = ((hash(i * 7.1) * w + time * (3 + hash(i) * 9)) % (w + 80)) - 40;
      const y = h - ((hash(i * 2.9) * h + time * (18 + hash(i + 2) * 30)) % (h * .9));
      ctx.fillStyle = `rgba(255,${120 + Math.floor(hash(i) * 70)},70,${.1 + hash(i + 5) * .35})`;
      ctx.fillRect(x, y, 1.3, 1.3);
    }
    vignette(ctx, w, h, .64);
  }

  function drawBackground(ctx, project, arena, viewW, viewH, time, camX, scale, mini) {
    if (arena.background === 'grove') drawGroveBackground(ctx, viewW, viewH, time, camX, scale, mini);
    else if (arena.background === 'foundry') drawFoundryBackground(ctx, viewW, viewH, time, camX, scale, mini);
    else drawNeonBackground(ctx, viewW, viewH, time, camX, scale, mini);
  }

  /* -------------------------------- tiles -------------------------------- */
  function matOf(project, id) {
    return project.materials.find((m) => m.id === id) || D.makeMaterial({ id: 'fallback', color: '#28313a', topColor: '#6e7a83', edgeColor: '#c1d1ca' });
  }

  function drawTile(ctx, project, arena, x, y, id, time, layer) {
    const m = matOf(project, id);
    const px = x * TILE, py = y * TILE;
    const above = y > 0 ? arena.tiles[y - 1][x] : null;
    const left = x > 0 ? arena.tiles[y][x - 1] : null;
    const right = x < arena.width - 1 ? arena.tiles[y][x + 1] : null;
    const topOpen = !above || above !== id && matOf(project, above).oneWay;
    const edge = m.edgeColor;
    const isTemp = id === 'temp';

    if (m.oneWay) {
      const th = Math.max(10, TILE * .3);
      ctx.save();
      ctx.shadowColor = rgba(edge, .35);
      ctx.shadowBlur = 10;
      ctx.fillStyle = m.color;
      roundRect(ctx, px + 1, py + 1, TILE - 2, th, 3);
      ctx.fill();
      ctx.restore();
      const grad = ctx.createLinearGradient(0, py, 0, py + th);
      grad.addColorStop(0, rgba(edge, .8));
      grad.addColorStop(.4, rgba(m.topColor, .55));
      grad.addColorStop(1, rgba(m.color, .08));
      ctx.fillStyle = grad;
      roundRect(ctx, px + 1, py + 1, TILE - 2, th, 3);
      ctx.fill();
      ctx.strokeStyle = rgba(edge, .85);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + 2, py + 1.5);
      ctx.lineTo(px + TILE - 2, py + 1.5);
      ctx.stroke();
      // hanging glass fringe
      ctx.strokeStyle = rgba(edge, .2);
      for (let i = 0; i < 3; i++) {
        const gx = px + 9 + i * 11;
        ctx.beginPath(); ctx.moveTo(gx, py + th); ctx.lineTo(gx + 1, py + th + 5 + hash(x * 5 + y * 3 + i) * 8); ctx.stroke();
      }
      if (m.destructible) drawCracks(ctx, px, py + th * .5, TILE, th, edge, x + y * 17);
      if (left === null) { ctx.strokeStyle = rgba(edge, .35); ctx.beginPath(); ctx.moveTo(px + .5, py + 2); ctx.lineTo(px + .5, py + th); ctx.stroke(); }
      return;
    }

    // solid body
    ctx.fillStyle = m.color;
    ctx.fillRect(px, py, TILE, TILE);
    // ambient top-light bleed makes large slabs legible against the skyline
    const bodyLight = ctx.createLinearGradient(0, py, 0, py + TILE * .58);
    bodyLight.addColorStop(0, rgba(m.topColor, .15));
    bodyLight.addColorStop(1, rgba(m.topColor, 0));
    ctx.fillStyle = bodyLight;
    ctx.fillRect(px, py, TILE, TILE);
    // subtle brick / panel texture
    ctx.save();
    ctx.globalAlpha = .14;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    const inset = 6;
    if ((x + y) % 2 === 0) {
      ctx.beginPath();
      ctx.moveTo(px + inset, py + TILE * .38);
      ctx.lineTo(px + TILE - inset, py + TILE * .38);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(px + TILE * .63, py + TILE * .43);
    ctx.lineTo(px + TILE * .63, py + TILE - inset);
    ctx.stroke();
    if (m.destructible) {
      ctx.globalAlpha = .24;
      for (let i = 0; i < 2; i++) {
        const sx = px + 10 + hash(x * 3 + y * 11 + i) * (TILE - 20);
        ctx.beginPath();
        ctx.moveTo(sx, py + 3);
        ctx.lineTo(sx + (hash(x + i) - .5) * 14, py + TILE * .35);
        ctx.lineTo(sx + (hash(y + i) - .5) * 18, py + TILE * .7);
        ctx.stroke();
      }
    }
    ctx.restore();

    // top surface lip
    if (!above) {
      ctx.save();
      ctx.shadowColor = rgba(edge, .58);
      ctx.shadowBlur = 15;
      const grad = ctx.createLinearGradient(0, py, 0, py + 17);
      grad.addColorStop(0, rgba(edge, 1));
      grad.addColorStop(.36, rgba(m.topColor, .92));
      grad.addColorStop(1, rgba(m.topColor, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, TILE, 17);
      ctx.restore();
      ctx.fillStyle = rgba(edge, 1);
      ctx.fillRect(px, py, TILE, 2.2);
      ctx.fillStyle = rgba(m.topColor, .25);
      ctx.fillRect(px, py + 2, TILE, 5);
      ctx.fillStyle = rgba(edge, .08);
      ctx.fillRect(px, py + 8, TILE, 1);
    } else {
      ctx.fillStyle = rgba(edge, .11);
      ctx.fillRect(px, py, TILE, 1);
    }
    // side lip when exposed
    if (!left) {
      ctx.fillStyle = rgba(edge, .22);
      ctx.fillRect(px, py, 1.5, TILE);
    }
    if (!right) {
      ctx.fillStyle = rgba(edge, .14);
      ctx.fillRect(px + TILE - 1.5, py, 1.5, TILE);
    }

    // effects
    const eff = m.effect;
    const ev = Number(m.effectValue) || 0;
    const pulse = .5 + .5 * Math.sin(time * 2.4 + x * .8 + y * .5);
    if (eff === 'heal') {
      ctx.save();
      ctx.globalAlpha = .26 + pulse * .22;
      ctx.strokeStyle = '#c9ffd2';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 2; i++) {
        const gx = px + 14 + i * 18 + Math.sin(time + i) * 3;
        const gy = py + 18 + Math.cos(time * .7 + i) * 3;
        ctx.beginPath(); ctx.moveTo(gx - 3, gy); ctx.lineTo(gx + 3, gy); ctx.moveTo(gx, gy - 3); ctx.lineTo(gx, gy + 3); ctx.stroke();
      }
      ctx.restore();
    } else if (eff === 'damage') {
      if (!above) {
        ctx.fillStyle = rgba(m.topColor, .9);
        for (let i = 0; i < 4; i++) {
          const bx = px + 4 + i * 11;
          poly(ctx, [[bx, py], [bx + 5, py - 13 - (i % 2) * 4], [bx + 10, py]]);
          ctx.fill();
        }
      }
      ctx.fillStyle = rgba(m.topColor, .15 + pulse * .1);
      ctx.fillRect(px, py + 13, TILE, TILE - 13);
    } else if (eff === 'ice') {
      ctx.save();
      ctx.globalAlpha = .2 + pulse * .1;
      ctx.strokeStyle = '#e4ffff';
      ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        const sx = px + 8 + i * 13;
        ctx.beginPath(); ctx.moveTo(sx, py + TILE - 7); ctx.lineTo(sx + 9, py + 15); ctx.stroke();
      }
      ctx.restore();
      if (!above) {
        ctx.fillStyle = 'rgba(255,255,255,.17)';
        ctx.fillRect(px + 4, py + 3, 13, 1.5);
      }
    } else if (eff === 'bounce') {
      ctx.save();
      ctx.strokeStyle = rgba('#ffe0b4', .45 + pulse * .3);
      ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        const yy = py + 22 + i * 11;
        ctx.beginPath();
        ctx.moveTo(px + 11, yy + 7);
        ctx.lineTo(px + TILE / 2, yy);
        ctx.lineTo(px + TILE - 11, yy + 7);
        ctx.stroke();
      }
      ctx.restore();
    } else if (eff === 'slow') {
      ctx.save();
      ctx.globalAlpha = .22 + pulse * .12;
      ctx.fillStyle = '#f0ffa2';
      for (let i = 0; i < 3; i++) {
        const bx = px + 10 + i * 12;
        const by = py + 22 + ((time * 14 + i * 15) % 20);
        ctx.beginPath(); ctx.arc(bx, by, 2.4, 0, TAU); ctx.fill();
      }
      ctx.restore();
    } else if (eff === 'conveyor') {
      ctx.save();
      ctx.strokeStyle = rgba('#fff1c8', .32 + pulse * .18);
      ctx.lineWidth = 2;
      const dir = m.effectDir === -1 ? -1 : 1;
      for (let i = 0; i < 2; i++) {
        const sx = px + 12 + i * 17;
        const sy = py + 32;
        ctx.beginPath();
        ctx.moveTo(sx - 4 * dir, sy - 4);
        ctx.lineTo(sx + 2 * dir, sy);
        ctx.lineTo(sx - 4 * dir, sy + 4);
        ctx.stroke();
      }
      ctx.restore();
    } else if (eff === 'launch') {
      ctx.save();
      ctx.globalAlpha = .18 + pulse * .13;
      ctx.strokeStyle = '#c4f7ff';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) {
        const lx = px + 11 + i * 13;
        ctx.beginPath();
        ctx.moveTo(lx, py + TILE - 10);
        ctx.bezierCurveTo(lx + 5, py + TILE * .6, lx - 5, py + TILE * .35, lx, py + 8);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (isTemp) {
      ctx.save();
      ctx.globalAlpha = .32 + pulse * .25;
      ctx.strokeStyle = m.edgeColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + TILE / 2, py + 6);
      ctx.lineTo(px + TILE - 8, py + TILE / 2);
      ctx.lineTo(px + TILE / 2, py + TILE - 6);
      ctx.lineTo(px + 8, py + TILE / 2);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawCracks(ctx, px, py, w, h, color, seed) {
    ctx.save();
    ctx.strokeStyle = rgba(color, .3);
    ctx.lineWidth = 1;
    ctx.beginPath();
    let x = px + 12, y = py + 4;
    ctx.moveTo(x, y);
    for (let i = 0; i < 3; i++) {
      x += 7 + hash(seed + i) * 8;
      y += 4 + hash(seed + i + 4) * 4;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawTiles(ctx, project, arena, time, view, opts) {
    const startX = Math.max(0, Math.floor((view.camX - 20) / TILE));
    const endX = Math.min(arena.width - 1, Math.ceil((view.camX + view.viewW / view.scale + 20) / TILE));
    // gaps (sky behind) get a subtle ambient glow near edges
    for (let y = 0; y < arena.height; y++) {
      for (let x = startX; x <= endX; x++) {
        const id = arena.tiles[y][x];
        if (!id) continue;
        drawTile(ctx, project, arena, x, y, id, time);
      }
    }
    // terrain block outline silhouettes for unlit edges are already drawn
    if (opts && opts.showGrid) {
      ctx.save();
      ctx.lineWidth = Math.max(.5, 1 / view.scale);
      ctx.strokeStyle = 'rgba(180,205,200,.075)';
      const tile = TILE;
      const xStart = Math.max(0, Math.floor((view.camX - 10) / TILE)) * TILE;
      const xEnd = Math.min(arena.width * TILE, (view.camX + view.viewW / view.scale + 10));
      ctx.beginPath();
      for (let x = xStart; x <= xEnd; x += tile) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, arena.height * TILE);
      }
      for (let y = 0; y <= arena.height * TILE; y += tile) {
        ctx.moveTo(xStart, y);
        ctx.lineTo(xEnd, y);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  /* ------------------------------ stage scene ------------------------------ */
  function computeView(project, arena, opts) {
    const viewW = opts.viewW;
    const viewH = opts.viewH;
    const arenaW = arena.width * TILE;
    const arenaH = arena.height * TILE;
    let scale;
    let offsetX;
    let offsetY;
    let camX = opts.cameraX || 0;
    let camY = 0;
    if (opts.game) {
      scale = opts.gameScale != null ? opts.gameScale : viewH / arenaH;
      offsetX = 0;
      const viewWorldH = viewH / scale;
      if (arenaH <= viewWorldH) {
        camY = 0;
        offsetY = opts.bottomAlign === false ? (viewH - arenaH * scale) / 2 : viewH - arenaH * scale;
      } else {
        camY = U.clamp(opts.cameraY || 0, 0, arenaH - viewWorldH);
        offsetY = 0;
      }
      camX = U.clamp(camX, 0, Math.max(0, arenaW - viewW / scale));
    } else {
      const pad = opts.pad == null ? 18 : opts.pad;
      scale = Math.min((viewW - pad * 2) / arenaW, (viewH - pad * 2) / arenaH);
      scale = Math.max(.05, scale);
      offsetX = (viewW - arenaW * scale) / 2;
      offsetY = (viewH - arenaH * scale) / 2;
      camX = 0;
    }
    return { scale, offsetX, offsetY, camX, camY, viewW, viewH, arenaW, arenaH };
  }

  function drawStage(ctx, project, arena, opts) {
    opts = opts || {};
    const viewW = opts.viewW || ctx.canvas.clientWidth || 800;
    const viewH = opts.viewH || ctx.canvas.clientHeight || 450;
    const time = opts.time == null ? performance.now() / 1000 : opts.time;
    const view = computeView(project, arena, Object.assign({}, opts, { viewW, viewH }));
    ctx.clearRect(0, 0, viewW, viewH);
    drawBackground(ctx, project, arena, viewW, viewH, time, view.camX, view.scale, !!opts.mini);
    // Push the distant city back and let the authored collision layers pop.
    const depthGrad = ctx.createLinearGradient(0, viewH * .24, 0, viewH);
    depthGrad.addColorStop(0, 'rgba(3,8,11,0)');
    depthGrad.addColorStop(.5, 'rgba(3,8,11,.14)');
    depthGrad.addColorStop(1, 'rgba(3,8,11,.36)');
    ctx.fillStyle = depthGrad;
    ctx.fillRect(0, viewH * .24, viewW, viewH * .76);
    if (opts.editor) {
      // halo behind the arena
      ctx.save();
      const pad = 8 * view.scale;
      const g = ctx.createLinearGradient(0, view.offsetY - 20, 0, view.offsetY + view.arenaH * view.scale + 20);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,.4)');
      ctx.fillStyle = g;
      ctx.fillRect(view.offsetX - 14, view.offsetY - 24, view.arenaW * view.scale + 28, view.arenaH * view.scale + 48);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(view.offsetX - view.camX * view.scale, view.offsetY - view.camY * view.scale);
    ctx.scale(view.scale, view.scale);
    // arena underlay tint
    ctx.fillStyle = 'rgba(3,6,9,.22)';
    ctx.fillRect(0, 0, view.arenaW, view.arenaH);
    drawTiles(ctx, project, arena, time, { camX: view.camX, viewW, viewH, scale: view.scale }, opts);
    if (opts.showSpawns) drawSpawns(ctx, arena, time, opts.spawnTool);
    if (opts.hover && opts.hover.inside && opts.selectedMaterial) drawHover(ctx, arena, project, opts.hover, opts);
    ctx.restore();

    if (opts.editor) {
      ctx.save();
      ctx.strokeStyle = 'rgba(174,214,196,.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(view.offsetX) - .5, Math.round(view.offsetY) - .5, Math.round(view.arenaW * view.scale) + 1, Math.round(view.arenaH * view.scale) + 1);
      ctx.restore();
    } else {
      // soft top/bottom screen grading for HUD readability
      const topG = ctx.createLinearGradient(0, 0, 0, viewH * .22);
      topG.addColorStop(0, 'rgba(3,6,9,.45)');
      topG.addColorStop(1, 'rgba(3,6,9,0)');
      ctx.fillStyle = topG;
      ctx.fillRect(0, 0, viewW, viewH * .22);
    }
    return view;
  }

  function drawHover(ctx, arena, project, hover, opts) {
    const size = opts.brushSize || 1;
    const m = opts.selectedMaterial === '__erase' ? null : matOf(project, opts.selectedMaterial);
    const color = m ? m.edgeColor : '#ff6d5a';
    const startX = hover.tx - Math.floor((size - 1) / 2);
    const startY = hover.ty - Math.floor((size - 1) / 2);
    const w = size * TILE, h = size * TILE;
    ctx.save();
    ctx.globalAlpha = .36;
    ctx.fillStyle = m ? m.color : 'rgba(255,109,90,.2)';
    ctx.fillRect(startX * TILE, startY * TILE, w, h);
    ctx.globalAlpha = .9;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(startX * TILE + .5, startY * TILE + .5, w - 1, h - 1);
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawSpawns(ctx, arena, time, active) {
    const list = [
      { id: 'p1', label: 'P1', color: '#d8ff5f' },
      { id: 'p2', label: 'P2', color: '#ff6d5a' },
      { id: 'e2', label: 'E2', color: '#f7c96b' },
      { id: 'e3', label: 'E3', color: '#cda1ff' }
    ];
    const pulse = .5 + .5 * Math.sin(time * 3);
    list.forEach((sp) => {
      const pos = arena.spawns[sp.id];
      if (!pos) return;
      const x = pos.x * TILE, y = pos.y * TILE;
      ctx.save();
      ctx.globalAlpha = active ? 1 : .85;
      const glow = ctx.createRadialGradient(x, y - 12, 2, x, y - 12, active ? 34 : 24);
      glow.addColorStop(0, rgba(sp.color, .22));
      glow.addColorStop(1, rgba(sp.color, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(x - 40, y - 50, 80, 80);
      ctx.strokeStyle = rgba(sp.color, .45 + pulse * .18);
      ctx.lineWidth = 1.5;
      ellipse(ctx, x, y - 2, 15 + pulse * 2, 4.5 + pulse * .6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 8);
      ctx.lineTo(x, y - 34 - pulse * 3);
      ctx.stroke();
      roundRect(ctx, x - 26, y - 67 - pulse * 3, 52, 22, 5);
      ctx.fillStyle = 'rgba(7,10,13,.9)';
      ctx.fill();
      ctx.strokeStyle = rgba(sp.color, .48);
      ctx.stroke();
      ctx.fillStyle = sp.color;
      ctx.font = '600 9px "Cascadia Code", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sp.label, x, y - 56 - pulse * 3);
      ctx.restore();
    });
  }

  /* ------------------------------- fighters ------------------------------- */
  function drawRibbon(ctx, x, y, len, width, phase, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha == null ? .9 : alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - len * .35, y + Math.sin(phase) * width * 1.5, x - len * .64, y + Math.cos(phase * .8) * width * 2.4, x - len, y + Math.sin(phase * .6) * width * 1.5);
    ctx.stroke();
    ctx.restore();
  }

  function drawLegs(ctx, w, h, phase, moving, dark, accent) {
    const hipY = -h * .36;
    const legLen = h * .36;
    const swing = moving ? Math.sin(phase) * w * .14 : 0;
    const lift = moving ? Math.max(0, Math.cos(phase)) * Math.min(5, h * .06) : 0;
    ctx.save();
    ctx.strokeStyle = dark;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(4, w * .16);
    ctx.beginPath();
    ctx.moveTo(-w * .14, hipY);
    ctx.lineTo(-w * .13 + swing * .45, hipY + legLen * .55);
    ctx.lineTo(-w * .16 + swing, hipY + legLen - lift);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(2.4, w * .07);
    ctx.beginPath();
    ctx.moveTo(-w * .16 + swing, hipY + legLen - lift - 1);
    ctx.lineTo(-w * .24 + swing, hipY + legLen - lift + 1);
    ctx.stroke();
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(4, w * .16);
    ctx.beginPath();
    ctx.moveTo(w * .12, hipY);
    ctx.lineTo(w * .13 - swing * .45, hipY + legLen * .55);
    ctx.lineTo(w * .17 - swing, hipY + legLen - Math.max(0, -Math.cos(phase)) * Math.min(5, h * .06));
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.moveTo(w * .17 - swing, hipY + legLen - 1);
    ctx.lineTo(w * .24 - swing, hipY + legLen + 1);
    ctx.stroke();
    ctx.restore();
  }

  function drawFace(ctx, w, h, headY, headR, dark, accent, state) {
    ctx.save();
    // face plate / visor
    ctx.fillStyle = dark;
    roundRect(ctx, -headR * .8, headY - headR * .2, headR * 1.6, headR * .62, headR * .25);
    ctx.fill();
    ctx.fillStyle = accent;
    const squint = state === 'hurt' ? .45 : 1;
    const eyeY = headY + headR * .04;
    if (state === 'attack' || state === 'cast') {
      poly(ctx, [[-headR * .52, eyeY - 1], [headR * .42, eyeY - headR * .16], [headR * .42, eyeY + headR * .02], [-headR * .4, eyeY + headR * .1]]);
      ctx.fill();
    } else {
      roundRect(ctx, -headR * .45, eyeY - headR * .06 * squint, headR * .32, headR * .12 * squint, 2);
      ctx.fill();
      roundRect(ctx, headR * .12, eyeY - headR * .06 * squint, headR * .32, headR * .12 * squint, 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRanger(ctx, c, w, h, phase, time, moving, action, actionT) {
    const dark = shade(c.color, -.46);
    const light = shade(c.color, .2);
    const accent = c.accent;
    const lean = action === 'attack' ? Math.sin(Math.min(1, actionT * 5) * Math.PI) * .07 : 0;
    // scarf
    drawRibbon(ctx, -w * .1, -h * .64, w * (.58 + Math.sin(time * 2) * .06), Math.max(2.4, w * .08), phase * .5 + time, accent, .62);
    drawRibbon(ctx, -w * .04, -h * .6, w * .42, Math.max(1.5, w * .045), phase * .4 + time + 1.2, shade(accent, -.25), .45);
    drawLegs(ctx, w, h, phase, moving, dark, accent);
    // body
    const bodyGrad = ctx.createLinearGradient(-w * .3, -h * .8, w * .3, -h * .2);
    bodyGrad.addColorStop(0, light);
    bodyGrad.addColorStop(.55, c.color);
    bodyGrad.addColorStop(1, dark);
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = 'rgba(4,8,10,.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-w * .26, -h * .66);
    ctx.quadraticCurveTo(-w * .34, -h * .38, -w * .22, -h * .24);
    ctx.lineTo(w * .22, -h * .24);
    ctx.quadraticCurveTo(w * .35, -h * .43, w * .24, -h * .67);
    ctx.quadraticCurveTo(w * .06, -h * .77, -w * .26, -h * .66);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // chest accent slash
    ctx.strokeStyle = rgba(accent, .7);
    ctx.lineWidth = Math.max(1.5, w * .045);
    ctx.beginPath();
    ctx.moveTo(-w * .15, -h * .58);
    ctx.lineTo(w * .17, -h * .4);
    ctx.stroke();
    // neck
    ctx.fillStyle = dark;
    ctx.fillRect(-w * .08, -h * .73, w * .16, h * .06);
    // head
    const headR = w * .23;
    const headY = -h * .83 + Math.sin(time * 2.2) * .7;
    ctx.fillStyle = shade(c.color, .08);
    ctx.strokeStyle = 'rgba(4,8,10,.55)';
    ctx.beginPath();
    ctx.arc(0, headY, headR, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // hood / hair fin
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(-headR * .9, headY - headR * .1);
    ctx.quadraticCurveTo(-headR * .6, headY - headR * 1.36, headR * .2, headY - headR * 1.15);
    ctx.quadraticCurveTo(headR * .96, headY - headR * .8, headR * .82, headY - headR * .05);
    ctx.quadraticCurveTo(headR * .3, headY - headR * .75, -headR * .9, headY - headR * .1);
    ctx.fill();
    drawFace(ctx, w, h, headY, headR, dark, accent, action === 'hurt' ? 'hurt' : action);
    // front arm + weapon
    const armSwing = action === 'attack' ? Math.min(1, actionT * 7) : 0;
    ctx.save();
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(3, w * .1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * .15, -h * .58);
    ctx.quadraticCurveTo(w * .35, -h * .48 + Math.sin(phase) * 2, w * (.3 + armSwing * .15), -h * .35 + armSwing * 4);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(2, w * .05);
    ctx.beginPath();
    ctx.moveTo(w * .28, -h * .4);
    ctx.lineTo(w * .44 + armSwing * .2, -h * .54 + armSwing * .1);
    ctx.stroke();
    if (action === 'attack' && armSwing > .1) {
      ctx.strokeStyle = rgba(accent, .7 * armSwing);
      ctx.shadowColor = accent;
      ctx.shadowBlur = 8;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * .5, -h * .57);
      ctx.lineTo(w * 1.15, -h * .72);
      ctx.stroke();
    }
    ctx.restore();
  }

  // v16: 拳击手. A low, compact guard, bare taped torso, oversized gloves and
  // boxing boots. The 3/4 read is carried by the far glove tucked behind the
  // head and the near glove thrown far forward during a punch.
  function drawBoxer(ctx, c, w, h, phase, time, moving, action, actionT) {
    const base = c.color;
    const dark = shade(base, -.46);
    const deep = shade(base, -.7);
    const accent = c.accent;
    const skin = mix(base, '#e8b58b', .82);
    const skinLit = shade(skin, .22);
    const skinDark = shade(skin, -.3);
    // red leather gloves before awakening; gold champion gloves after
    const gloveColor = c.awakened ? accent : shade(base, -.16);
    const attacking = action === 'attack' || action === 'cast';
    const punch = attacking ? Math.min(1, actionT * 9) : 0;
    const step = moving ? Math.sin(phase) * w * .09 : 0;
    const guardDrop = punch * h * .07;

    const glove = (gx, gy, r, dir, extend) => {
      ctx.save();
      ctx.translate(gx, gy);
      // wrist cuff
      ctx.fillStyle = deep;
      ctx.strokeStyle = 'rgba(3,6,8,.55)';
      ctx.lineWidth = 1.1;
      roundRect(ctx, -r * .55, r * .55, r * 1.1, r * .62, r * .25);
      ctx.fill();
      ctx.stroke();
      // main glove
      const g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, shade(gloveColor, .28));
      g.addColorStop(.55, gloveColor);
      g.addColorStop(1, shade(gloveColor, -.38));
      ctx.fillStyle = g;
      ctx.strokeStyle = 'rgba(3,6,8,.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.03, r * .9, dir * -.12, 0, TAU);
      ctx.fill();
      ctx.stroke();
      // knuckle seam + thumb
      ctx.strokeStyle = rgba(deep, .55);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-r * .45, -r * .18);
      ctx.quadraticCurveTo(0, -r * .42, r * .5, -r * .12);
      ctx.stroke();
      ctx.fillStyle = shade(gloveColor, -.18);
      ctx.beginPath();
      ctx.ellipse(dir * r * .55, r * .3, r * .36, r * .27, dir * .35, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(deep, .5);
      ctx.stroke();
      // tape band + highlight
      ctx.fillStyle = 'rgba(255,248,225,.72)';
      ctx.fillRect(-r * .5, r * .5, r, r * .12);
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.beginPath();
      ctx.ellipse(-r * .28, -r * .3, r * .3, r * .18, -.5, 0, TAU);
      ctx.fill();
      if (extend) {
        ctx.strokeStyle = rgba(gloveColor, .5);
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(-dir * (r * 1.3 + i * 3), -r * .35 + i * r * .32);
          ctx.lineTo(-dir * (r * 2.1 + i * 5), -r * .42 + i * r * .34);
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    // shadow / stance
    ctx.save();
    ctx.strokeStyle = deep;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(4, w * .14);
    ctx.beginPath();
    ctx.moveTo(-w * .13, -h * .35);
    ctx.lineTo(-w * .2 + step * .35, -h * .18);
    ctx.lineTo(-w * .24 + step, -h * .025);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * .12, -h * .35);
    ctx.lineTo(w * .19 - step * .3, -h * .17);
    ctx.lineTo(w * .22 - step, -h * .015);
    ctx.stroke();
    // boots
    const boot = (bx, by, dir) => {
      ctx.fillStyle = shade(base, -.18);
      ctx.strokeStyle = 'rgba(3,6,8,.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(bx, by, w * .12, h * .045, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx - dir * w * .08, by - h * .02);
      ctx.lineTo(bx + dir * w * .09, by - h * .02);
      ctx.stroke();
      // laces
      ctx.strokeStyle = 'rgba(245,240,224,.55)';
      ctx.lineWidth = .7;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(bx + i * 2 - 1.6, by - h * .01);
        ctx.lineTo(bx + i * 2 + 1.6, by - h * .035);
        ctx.stroke();
      }
    };
    boot(-w * .24 + step, -h * .005, -1);
    boot(w * .24 - step, -h * .0, 1);
    ctx.restore();

    // trunks: high waist, loose legs
    const trunk = ctx.createLinearGradient(-w * .28, -h * .48, w * .28, -h * .2);
    trunk.addColorStop(0, shade(base, .18));
    trunk.addColorStop(.55, base);
    trunk.addColorStop(1, dark);
    ctx.fillStyle = trunk;
    ctx.strokeStyle = 'rgba(3,6,8,.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-w * .26, -h * .46);
    ctx.lineTo(w * .26, -h * .46);
    ctx.lineTo(w * .3, -h * .25);
    ctx.lineTo(w * .14, -h * .2);
    ctx.lineTo(0, -h * .25);
    ctx.lineTo(-w * .14, -h * .2);
    ctx.lineTo(-w * .3, -h * .26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // waistband
    ctx.fillStyle = accent;
    ctx.fillRect(-w * .27, -h * .5, w * .54, Math.max(2, h * .035));
    ctx.fillStyle = rgba(deep, .42);
    ctx.fillRect(-w * .27, -h * .468, w * .54, Math.max(1, h * .012));
    // side stripe
    ctx.strokeStyle = rgba(accent, .75);
    ctx.lineWidth = Math.max(1.2, w * .026);
    ctx.beginPath();
    ctx.moveTo(-w * .27, -h * .4);
    ctx.lineTo(-w * .3, -h * .26);
    ctx.moveTo(w * .27, -h * .4);
    ctx.lineTo(w * .3, -h * .26);
    ctx.stroke();

    // torso: bare, lean, slightly hunched
    const torso = ctx.createLinearGradient(-w * .25, -h * .78, w * .25, -h * .4);
    torso.addColorStop(0, skinLit);
    torso.addColorStop(.55, skin);
    torso.addColorStop(1, skinDark);
    ctx.fillStyle = torso;
    ctx.strokeStyle = 'rgba(3,6,8,.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-w * .23, -h * .48);
    ctx.quadraticCurveTo(-w * .3, -h * .62, -w * .2, -h * .72);
    ctx.quadraticCurveTo(0, -h * .8, w * .19, -h * .72);
    ctx.quadraticCurveTo(w * .31, -h * .62, w * .24, -h * .47);
    ctx.quadraticCurveTo(0, -h * .39, -w * .23, -h * .48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // far-side shadow plane
    ctx.fillStyle = 'rgba(20,10,8,.18)';
    ctx.beginPath();
    ctx.moveTo(-w * .23, -h * .48);
    ctx.quadraticCurveTo(-w * .3, -h * .62, -w * .2, -h * .71);
    ctx.lineTo(-w * .12, -h * .67);
    ctx.lineTo(-w * .12, -h * .44);
    ctx.lineTo(-w * .2, -h * .45);
    ctx.closePath();
    ctx.fill();
    // chest / abs lines
    ctx.strokeStyle = rgba(skinDark, .65);
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(0, -h * .69);
    ctx.lineTo(0, -h * .52);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w * .14, -h * .6);
    ctx.quadraticCurveTo(0, -h * .56, w * .14, -h * .6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w * .09, -h * .56);
    ctx.quadraticCurveTo(0, -h * .54, w * .09, -h * .56);
    ctx.moveTo(-w * .085, -h * .51);
    ctx.quadraticCurveTo(0, -h * .49, w * .085, -h * .51);
    ctx.stroke();
    // collarbone
    ctx.strokeStyle = rgba(skinLit, .75);
    ctx.beginPath();
    ctx.moveTo(-w * .15, -h * .7);
    ctx.quadraticCurveTo(-w * .05, -h * .72, 0, -h * .69);
    ctx.moveTo(w * .15, -h * .7);
    ctx.quadraticCurveTo(w * .05, -h * .72, 0, -h * .69);
    ctx.stroke();
    // small old photo tucked into the waistband
    ctx.save();
    ctx.translate(-w * .12, -h * .47);
    ctx.rotate(-.12);
    ctx.fillStyle = 'rgba(231,222,199,.92)';
    ctx.fillRect(-w * .045, -h * .03, w * .09, h * .055);
    ctx.strokeStyle = 'rgba(50,38,25,.55)';
    ctx.lineWidth = .5;
    ctx.strokeRect(-w * .045, -h * .03, w * .09, h * .055);
    ctx.fillStyle = rgba(deep, .8);
    ctx.beginPath();
    ctx.arc(0, -h * .01, w * .018, 0, TAU);
    ctx.fill();
    ctx.fillRect(-w * .025, -h * .005, w * .05, h * .022);
    ctx.restore();

    // far arm: guard, glove tucked beside the jaw
    ctx.save();
    ctx.strokeStyle = skinDark;
    ctx.lineWidth = Math.max(3, w * .09);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * .19, -h * .68);
    ctx.quadraticCurveTo(-w * .36, -h * .6, -w * .31, -h * .76);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245,240,224,.42)';
    ctx.lineWidth = Math.max(1.2, w * .03);
    ctx.beginPath();
    ctx.moveTo(-w * .28, -h * .7);
    ctx.lineTo(-w * .3, -h * .76);
    ctx.stroke();
    // track marks on the forearm, small and quiet
    ctx.fillStyle = rgba(deep, .32);
    for (let i = 0; i < 3; i++) ctx.fillRect(-w * .34 + i * 2.2, -h * .68 + i * 2.2, 1, 1);
    ctx.restore();
    glove(-w * .29, -h * .8, w * .14, -1, false);

    // head: cropped hair, taped brow, hollow eyes
    const hy = -h * .83 + Math.sin(time * 2.1) * .5;
    const hr = w * .19;
    ctx.fillStyle = skin;
    ctx.strokeStyle = 'rgba(3,6,8,.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, hy, hr * .92, hr * 1.04, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // jaw shadow
    ctx.fillStyle = rgba(skinDark, .38);
    ctx.beginPath();
    ctx.ellipse(0, hy + hr * .55, hr * .62, hr * .34, 0, 0, Math.PI);
    ctx.fill();
    // hair cap
    ctx.fillStyle = shade(base, -.62);
    ctx.beginPath();
    ctx.moveTo(-hr * .95, hy - hr * .18);
    ctx.quadraticCurveTo(-hr * .8, hy - hr * 1.2, hr * .1, hy - hr * 1.1);
    ctx.quadraticCurveTo(hr * .95, hy - hr * .95, hr * .92, hy - hr * .15);
    ctx.quadraticCurveTo(hr * .3, hy - hr * .55, -hr * .95, hy - hr * .18);
    ctx.fill();
    // brow tape
    ctx.fillStyle = rgba(accent, .92);
    ctx.fillRect(-hr * .82, hy - hr * .28, hr * 1.55, hr * .16);
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    ctx.fillRect(-hr * .82, hy - hr * .28, hr * 1.55, hr * .04);
    // eyes: dark sockets, a tired glint
    ctx.fillStyle = 'rgba(24,13,10,.78)';
    ctx.beginPath();
    ctx.ellipse(-hr * .38, hy + hr * .1, hr * .21, hr * .13, -.1, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(hr * .38, hy + hr * .1, hr * .21, hr * .13, .1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba(accent, .85);
    ctx.fillRect(-hr * .44, hy + hr * .07, hr * .1, hr * .04);
    ctx.fillRect(hr * .32, hy + hr * .07, hr * .1, hr * .04);
    // broken nose + mouth
    ctx.strokeStyle = rgba(skinDark, .8);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hr * .08, hy - hr * .02);
    ctx.lineTo(-hr * .06, hy + hr * .28);
    ctx.lineTo(hr * .1, hy + hr * .3);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(80,40,35,.72)';
    ctx.beginPath();
    ctx.moveTo(-hr * .22, hy + hr * .52);
    ctx.quadraticCurveTo(0, hy + hr * .58, hr * .24, hy + hr * .5);
    ctx.stroke();
    // taped hand wraps on the far wrist
    ctx.fillStyle = 'rgba(245,240,224,.5)';
    ctx.fillRect(-hr * .9, hy - hr * .9, hr * .3, hr * .14);

    // near arm: guard -> straight punch
    const shoulderX = w * .2, shoulderY = -h * .68;
    const handX = w * (.34 + punch * .34);
    const handY = -h * (.76 - punch * .2) + guardDrop;
    ctx.save();
    ctx.strokeStyle = skin;
    ctx.lineWidth = Math.max(3.4, w * .105);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.quadraticCurveTo(w * .36, -h * .66, handX, handY);
    ctx.stroke();
    // lit edge of the arm
    ctx.strokeStyle = rgba(skinLit, .55);
    ctx.lineWidth = Math.max(1.4, w * .035);
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY - h * .02);
    ctx.quadraticCurveTo(w * .35, -h * .66, handX, handY - h * .02);
    ctx.stroke();
    // shoulder muscle
    ctx.fillStyle = rgba(skinLit, .32);
    ctx.beginPath();
    ctx.ellipse(w * .22, -h * .68, w * .11, h * .05, -.35, 0, TAU);
    ctx.fill();
    ctx.restore();
    glove(handX + w * .03, handY, w * (.15 + punch * .03), 1, punch > .05);
    // shoulder tape
    ctx.fillStyle = rgba(accent, .8);
    ctx.fillRect(w * .16, -h * .73, w * .1, h * .02);
  }

  // v19: 波澜 / Bolan. A still figure standing on a water line: ebb-tide hair
  // drifting behind her, a high-collared split coat, and a long katana held
  // low. Deep-sea blue body with a glacier-cyan edge, so the silhouette still
  // reads as water in one flat colour.
  function drawTide(ctx, c, w, h, phase, time, moving, action, actionT) {
    const base = c.color;
    const dark = shade(base, -.5);
    const deep = shade(base, -.74);
    const light = shade(base, .3);
    const accent = c.accent;
    const attacking = action === 'attack' || action === 'cast';
    const swing = attacking ? Math.min(1, actionT * 6.5) : 0;
    const sway = Math.sin(time * 1.5) * w * .015;

    // The tide line she stands on: two flattened ripples that breathe.
    ctx.save();
    ctx.globalAlpha = .55;
    ctx.strokeStyle = rgba(accent, .55);
    ctx.lineWidth = Math.max(1, w * .032);
    for (let i = 0; i < 2; i++) {
      const y = -h * (.035 + i * .045);
      const len = w * (.78 + i * .34 + Math.sin(time * 1.3 + i * 1.2) * .06);
      ctx.beginPath();
      ctx.moveTo(-len, y);
      ctx.quadraticCurveTo(0, y - h * .028 - i * 1.4, len, y);
      ctx.stroke();
    }
    ctx.restore();

    // Ebb-tide hair: one wide veil behind the shoulders with two lit strands
    // over it. A veil reads as hair at battle size; thin ribbons read as arms.
    const hairSway = Math.sin(time * 1.35) * w * .06;
    ctx.save();
    const hair = ctx.createLinearGradient(0, -h * .82, -w * .9, -h * .42);
    hair.addColorStop(0, shade(base, -.3));
    hair.addColorStop(.55, deep);
    hair.addColorStop(1, shade(base, -.88));
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.moveTo(-w * .02, -h * .83);
    ctx.quadraticCurveTo(-w * .5 + hairSway, -h * .78, -w * (.78 + Math.sin(time * 1.2) * .05), -h * .52);
    ctx.quadraticCurveTo(-w * .62, -h * .3, -w * .34, -h * .2);
    ctx.quadraticCurveTo(-w * .3, -h * .45, -w * .12, -h * .6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(4,14,20,.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = rgba(accent, .5);
    ctx.lineWidth = Math.max(1, w * .028);
    ctx.beginPath();
    ctx.moveTo(-w * .06, -h * .78);
    ctx.quadraticCurveTo(-w * .44 + hairSway, -h * .7, -w * .64, -h * .5);
    ctx.stroke();
    ctx.strokeStyle = rgba(base, .6);
    ctx.beginPath();
    ctx.moveTo(-w * .04, -h * .73);
    ctx.quadraticCurveTo(-w * .38 + hairSway, -h * .58, -w * .5, -h * .38);
    ctx.stroke();
    ctx.restore();

    // Legs: dark stockings, a pale shin cuff and pointed shoes on the water.
    const legSwing = moving ? Math.sin(phase) * w * .1 : 0;
    ctx.save();
    ctx.strokeStyle = deep;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(3.4, w * .12);
    ctx.beginPath();
    ctx.moveTo(-w * .12, -h * .36);
    ctx.lineTo(-w * .13 + legSwing * .4, -h * .17);
    ctx.lineTo(-w * .16 + legSwing, -h * .035);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * .1, -h * .36);
    ctx.lineTo(w * .12 - legSwing * .4, -h * .16);
    ctx.lineTo(w * .15 - legSwing, -h * .03);
    ctx.stroke();
    ctx.strokeStyle = rgba(accent, .55);
    ctx.lineWidth = Math.max(1.6, w * .05);
    ctx.beginPath();
    ctx.moveTo(-w * .19 + legSwing * .8, -h * .12);
    ctx.lineTo(-w * .1 + legSwing, -h * .115);
    ctx.moveTo(w * .09 - legSwing, -h * .11);
    ctx.lineTo(w * .18 - legSwing, -h * .105);
    ctx.stroke();
    ctx.fillStyle = '#16282f';
    ctx.beginPath();
    ctx.moveTo(-w * .26 + legSwing, -h * .005);
    ctx.lineTo(-w * .05 + legSwing, -h * .02);
    ctx.lineTo(-w * .04 + legSwing, h * .012);
    ctx.lineTo(-w * .27 + legSwing, h * .016);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w * .03 - legSwing, -h * .018);
    ctx.lineTo(w * .25 - legSwing, -h * .004);
    ctx.lineTo(w * .26 - legSwing, h * .014);
    ctx.lineTo(w * .02 - legSwing, h * .01);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Long split coat: narrow at the waist, flaring into two sharp hems with
    // a notched split down the middle.
    const coat = ctx.createLinearGradient(-w * .3, -h * .8, w * .32, -h * .2);
    coat.addColorStop(0, light);
    coat.addColorStop(.48, base);
    coat.addColorStop(1, dark);
    ctx.fillStyle = coat;
    ctx.strokeStyle = 'rgba(3,8,12,.62)';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(-w * .2, -h * .72);
    ctx.quadraticCurveTo(-w * .31, -h * .5, -w * .26, -h * .3);
    ctx.lineTo(-w * .41 + sway, -h * .05);
    ctx.lineTo(-w * .13, -h * .15);
    ctx.lineTo(w * .01, -h * .03);
    ctx.lineTo(w * .15, -h * .16);
    ctx.lineTo(w * .4 + sway, -h * .04);
    ctx.quadraticCurveTo(w * .33, -h * .46, w * .22, -h * .72);
    ctx.quadraticCurveTo(w * .01, -h * .81, -w * .2, -h * .72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dark inner panel down the front, with the wet edge catching the light.
    ctx.fillStyle = rgba(deep, .76);
    ctx.beginPath();
    ctx.moveTo(-w * .04, -h * .66);
    ctx.lineTo(-w * .12, -h * .17);
    ctx.lineTo(w * .01, -h * .06);
    ctx.lineTo(w * .1, -h * .2);
    ctx.lineTo(w * .07, -h * .63);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba(accent, .38);
    ctx.lineWidth = 1;
    ctx.stroke();

    // Sash across the waist plus a short hanging end.
    ctx.fillStyle = rgba(shade(accent, -.22), .82);
    ctx.fillRect(-w * .26, -h * .5, w * .52, Math.max(2, h * .024));
    ctx.beginPath();
    ctx.moveTo(-w * .18, -h * .49);
    ctx.quadraticCurveTo(-w * .3, -h * .36, -w * .26, -h * .26);
    ctx.lineTo(-w * .2, -h * .31);
    ctx.quadraticCurveTo(-w * .22, -h * .4, -w * .14, -h * .48);
    ctx.fill();

    // High collar standing behind the neck.
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(-w * .17, -h * .71);
    ctx.lineTo(-w * .24, -h * .88);
    ctx.lineTo(-w * .03, -h * .79);
    ctx.lineTo(w * .19, -h * .86);
    ctx.lineTo(w * .15, -h * .69);
    ctx.quadraticCurveTo(0, -h * .76, -w * .17, -h * .71);
    ctx.fill();
    ctx.strokeStyle = 'rgba(3,8,12,.5)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Rear arm, hanging loose inside the sleeve.
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(3, w * .095);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * .18, -h * .62);
    ctx.quadraticCurveTo(-w * .33, -h * .5, -w * .29, -h * .34);
    ctx.stroke();

    // Head: a pale oval under a cap of hair, with a calm cyan eye.
    const headY = -h * .835 + Math.sin(time * 2.1) * .7;
    const headR = w * .2;
    ctx.fillStyle = shade(base, .16);
    ctx.strokeStyle = 'rgba(3,8,12,.55)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.ellipse(0, headY, headR * .9, headR * 1.02, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // hair cap with a wet, pointy fringe
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.moveTo(-headR * .98, headY - headR * .06);
    ctx.quadraticCurveTo(-headR * .8, headY - headR * 1.3, headR * .1, headY - headR * 1.16);
    ctx.quadraticCurveTo(headR * 1.02, headY - headR * .92, headR * .9, headY - headR * .1);
    ctx.lineTo(headR * .5, headY - headR * .5);
    ctx.lineTo(headR * .2, headY - headR * .22);
    ctx.lineTo(-headR * .1, headY - headR * .62);
    ctx.lineTo(-headR * .45, headY - headR * .24);
    ctx.quadraticCurveTo(-headR * .8, headY - headR * .3, -headR * .98, headY - headR * .06);
    ctx.fill();
    // the eye
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.lineWidth = Math.max(1.5, w * .032);
    ctx.beginPath();
    ctx.moveTo(headR * .16, headY + headR * .04);
    ctx.lineTo(headR * .66, headY - headR * .02);
    ctx.stroke();
    ctx.restore();

    // Front arm + long katana. The blade sweeps up during an attack.
    ctx.save();
    ctx.translate(w * .17, -h * .55);
    ctx.rotate(-.34 - swing * 1.05);
    ctx.strokeStyle = shade(base, -.16);
    ctx.lineWidth = Math.max(3, w * .095);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * .21, h * .03);
    ctx.stroke();
    // grip
    ctx.strokeStyle = '#222b30';
    ctx.lineWidth = Math.max(2.2, w * .052);
    ctx.beginPath();
    ctx.moveTo(w * .17, h * .028);
    ctx.lineTo(w * .38, h * .012);
    ctx.stroke();
    // guard
    ctx.strokeStyle = rgba(accent, .85);
    ctx.lineWidth = Math.max(1.4, w * .034);
    ctx.beginPath();
    ctx.moveTo(w * .37, -h * .025);
    ctx.lineTo(w * .37, h * .048);
    ctx.stroke();
    // blade: long, very slightly curved, with a wet cyan edge
    const bladeLen = w * 1.02;
    const blade = ctx.createLinearGradient(w * .34, 0, w * .34 + bladeLen, 0);
    blade.addColorStop(0, '#8ea6ac');
    blade.addColorStop(.5, '#e9f6f6');
    blade.addColorStop(1, '#ffffff');
    ctx.fillStyle = blade;
    ctx.strokeStyle = 'rgba(16,28,32,.5)';
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(w * .36, h * .022);
    ctx.quadraticCurveTo(w * .36 + bladeLen * .6, -h * .012, w * .36 + bladeLen, -h * .05);
    ctx.lineTo(w * .36 + bladeLen * .74, -h * .085);
    ctx.quadraticCurveTo(w * .36 + bladeLen * .4, -h * .05, w * .36, h * .05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // glowing water edge along the spine
    ctx.strokeStyle = rgba(accent, .8);
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(w * .38, h * .012);
    ctx.quadraticCurveTo(w * .36 + bladeLen * .6, -h * .026, w * .36 + bladeLen * .96, -h * .06);
    ctx.stroke();
    // the cut itself
    if (attacking && swing > .1) {
      ctx.strokeStyle = rgba(accent, .8 * swing);
      ctx.shadowColor = accent;
      ctx.shadowBlur = 16;
      ctx.lineWidth = Math.max(1.6, w * .05);
      ctx.beginPath();
      ctx.moveTo(w * .36 + bladeLen * .5, -h * .045);
      ctx.quadraticCurveTo(w * .36 + bladeLen * 1.25, -h * .16, w * .36 + bladeLen * 1.8, -h * .2);
      ctx.stroke();
      // a second, thinner trail below the cut
      ctx.strokeStyle = rgba('#f2ffff', .5 * swing);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w * .36 + bladeLen * .7, h * .01);
      ctx.quadraticCurveTo(w * .36 + bladeLen * 1.3, -h * .08, w * .36 + bladeLen * 1.7, -h * .12);
      ctx.stroke();
    }
    ctx.restore();

    // A few droplets shed from the coat while she moves.
    if (moving) {
      for (let i = 0; i < 2; i++) {
        const ph = (phase * .5 + i * .5) % 1;
        ctx.fillStyle = rgba(accent, (1 - ph) * .5);
        ctx.beginPath();
        ctx.arc(-w * .18 - i * 2, -h * (.3 + ph * .2), 1 + (1 - ph), 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawRonin(ctx, c, w, h, phase, time, moving, action, actionT) {
    const dark = shade(c.color, -.5);
    const deep = shade(c.color, -.72);
    const accent = c.accent;
    const swordSaint = c.id === 'char_ronin' && c.awakened;
    const straw = swordSaint ? '#3a3a36' : '#b99a62';
    const strawDark = swordSaint ? '#222220' : '#7b6136';
    const attacking = action === 'attack' || action === 'cast';
    const swing = attacking ? Math.min(1, actionT * 6.5) : 0;
    const sway = Math.sin(time * 1.7) * w * .012;

    // A burnt scarf drifting behind the shoulders. It is the main diegetic
    // hint that this character walked out of a fire.
    drawRibbon(ctx, -w * .12, -h * .72, w * (.78 + Math.sin(time * 1.8) * .1), Math.max(2.5, w * .09), phase * .5 + time, accent, .58);
    drawRibbon(ctx, -w * .04, -h * .66, w * .58, Math.max(1.6, w * .045), phase * .4 + time + 1.1, shade(accent, -.35), .34);

    // Legs: wrapped shins, one foot slightly forward.
    const legSwing = moving ? Math.sin(phase) * w * .1 : 0;
    ctx.save();
    ctx.strokeStyle = deep;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(4, w * .15);
    ctx.beginPath();
    ctx.moveTo(-w * .14, -h * .36);
    ctx.lineTo(-w * .15 + legSwing * .4, -h * .16);
    ctx.lineTo(-w * .19 + legSwing, -h * .025);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * .13, -h * .36);
    ctx.lineTo(w * .14 - legSwing * .4, -h * .15);
    ctx.lineTo(w * .2 - legSwing, -h * .02);
    ctx.stroke();
    // straw sandals
    ctx.strokeStyle = shade(straw, -.25);
    ctx.lineWidth = Math.max(2.2, w * .055);
    ctx.beginPath();
    ctx.moveTo(-w * .28 + legSwing, -h * .02); ctx.lineTo(-w * .1 + legSwing, -h * .02);
    ctx.moveTo(w * .11 - legSwing, -h * .015); ctx.lineTo(w * .3 - legSwing, -h * .015);
    ctx.stroke();
    ctx.restore();

    // Ragged long coat. The hem is deliberately cut into a torn zig-zag.
    const coat = ctx.createLinearGradient(-w * .4, -h * .8, w * .35, -h * .15);
    coat.addColorStop(0, shade(c.color, .12));
    coat.addColorStop(.55, c.color);
    coat.addColorStop(1, dark);
    ctx.fillStyle = coat;
    ctx.strokeStyle = 'rgba(3,6,8,.62)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-w * .2, -h * .74);
    ctx.quadraticCurveTo(-w * .38, -h * .6, -w * .36 + sway, -h * .25);
    ctx.lineTo(-w * .25 + sway, -h * .31);
    ctx.lineTo(-w * .21 + sway, -h * .17);
    ctx.lineTo(-w * .08, -h * .23);
    ctx.lineTo(w * .03, -h * .14);
    ctx.lineTo(w * .14, -h * .24);
    ctx.lineTo(w * .29 + sway, -h * .19);
    ctx.quadraticCurveTo(w * .36, -h * .5, w * .2, -h * .73);
    ctx.quadraticCurveTo(0, -h * .82, -w * .2, -h * .74);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner robe and the torn front edge.
    ctx.fillStyle = rgba(deep, .72);
    ctx.beginPath();
    ctx.moveTo(-w * .05, -h * .66);
    ctx.lineTo(-w * .12, -h * .24);
    ctx.lineTo(w * .04, -h * .17);
    ctx.lineTo(w * .12, -h * .28);
    ctx.lineTo(w * .08, -h * .64);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba(accent, .34);
    ctx.lineWidth = 1;
    ctx.stroke();

    // Sash / belt, tied with a short hanging end.
    ctx.fillStyle = rgba(accent, .72);
    ctx.fillRect(-w * .26, -h * .5, w * .52, Math.max(2.4, h * .03));
    ctx.beginPath();
    ctx.moveTo(-w * .2, -h * .49);
    ctx.quadraticCurveTo(-w * .3, -h * .38, -w * .24, -h * .3);
    ctx.lineTo(-w * .19, -h * .34);
    ctx.quadraticCurveTo(-w * .23, -h * .41, -w * .17, -h * .48);
    ctx.fill();

    // Head: a low-brimmed traveller's hat hides most of the face.
    const headY = -h * .8;
    const headR = w * .2;
    ctx.fillStyle = shade(c.color, -.12);
    ctx.beginPath();
    ctx.ellipse(0, headY, headR * .92, headR * 1.02, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(3,6,8,.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // face cloth
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.moveTo(-headR * .92, headY + headR * .1);
    ctx.quadraticCurveTo(0, headY + headR * 1.05, headR * .95, headY + headR * .1);
    ctx.quadraticCurveTo(0, headY + headR * .42, -headR * .92, headY + headR * .1);
    ctx.fill();
    // ember eye under the brim
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10;
    ctx.lineWidth = Math.max(1.6, w * .035);
    ctx.beginPath();
    ctx.moveTo(headR * .18, headY + headR * .02);
    ctx.lineTo(headR * .7, headY - headR * .03);
    ctx.stroke();
    ctx.restore();

    // Wide straw hat, with a scorched notch on one side.
    ctx.fillStyle = strawDark;
    ctx.beginPath();
    ctx.moveTo(-w * .62, headY - headR * .36);
    ctx.quadraticCurveTo(-w * .1, headY - headR * .6, w * .62, headY - headR * .36);
    ctx.quadraticCurveTo(w * .3, headY + headR * .12, w * .18, headY + headR * .05);
    ctx.lineTo(w * .05, headY - headR * .22);
    ctx.lineTo(-w * .12, headY + headR * .03);
    ctx.quadraticCurveTo(-w * .34, headY + headR * .1, -w * .62, headY - headR * .36);
    ctx.fill();
    ctx.fillStyle = straw;
    ctx.beginPath();
    ctx.moveTo(-w * .28, headY - headR * .46);
    ctx.lineTo(-w * .02, headY - headR * 1.18);
    ctx.lineTo(w * .27, headY - headR * .46);
    ctx.quadraticCurveTo(0, headY - headR * .28, -w * .28, headY - headR * .46);
    ctx.fill();
    ctx.strokeStyle = 'rgba(45,32,18,.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-w * .28, headY - headR * .46);
    ctx.quadraticCurveTo(0, headY - headR * .3, w * .27, headY - headR * .46);
    ctx.stroke();

    // Rear arm, hanging loose. The coat sleeve is empty and tattered.
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(3, w * .1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * .18, -h * .62);
    ctx.quadraticCurveTo(-w * .34, -h * .5, -w * .3, -h * .34);
    ctx.stroke();

    // Front arm + broken katana. During an attack the blade sweeps from low
    // behind to a long horizontal cut.
    const armLift = attacking ? swing : 0;
    ctx.save();
    ctx.translate(w * .18, -h * .54);
    ctx.rotate(-.42 - armLift * 1.15);
    ctx.strokeStyle = shade(c.color, -.12);
    ctx.lineWidth = Math.max(3, w * .1);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * .2, h * .04);
    ctx.stroke();
    // grip
    ctx.strokeStyle = '#2a2222';
    ctx.lineWidth = Math.max(2.2, w * .055);
    ctx.beginPath();
    ctx.moveTo(w * .18, h * .035);
    ctx.lineTo(w * .4, h * .015);
    ctx.stroke();
    // blade
    const bladeLen = w * .82;
    const blade = ctx.createLinearGradient(w * .35, 0, w * .35 + bladeLen, 0);
    blade.addColorStop(0, '#7d817b');
    blade.addColorStop(.55, '#e8eee6');
    blade.addColorStop(1, '#ffffff');
    ctx.fillStyle = blade;
    ctx.strokeStyle = 'rgba(20,25,27,.55)';
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(w * .36, h * .02);
    ctx.lineTo(w * .36 + bladeLen, -h * .02);
    ctx.lineTo(w * .36 + bladeLen * .78, -h * .055);
    ctx.lineTo(w * .36 + bladeLen * .62, -h * .03);
    // a visible chip in the edge
    ctx.lineTo(w * .36 + bladeLen * .56, -h * .008);
    ctx.lineTo(w * .36, h * .045);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (attacking && swing > .08) {
      ctx.strokeStyle = rgba(accent, .72 * swing);
      ctx.shadowColor = accent;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w * .36 + bladeLen * .5, -h * .04);
      ctx.lineTo(w * .36 + bladeLen * 1.55, -h * .12);
      ctx.stroke();
    }
    ctx.restore();

    // Embers coming off the coat. Three is enough to read without noise.
    for (let i = 0; i < 3; i++) {
      const rise = (time * .8 + i * .37) % 1;
      const ex = -w * .28 + i * w * .23 + Math.sin(time * 2 + i) * 3;
      const ey = -h * (.35 + rise * .55);
      ctx.fillStyle = rgba(accent, (.6 - rise * .55) * .8);
      ctx.fillRect(ex, ey, 1.7, 1.7);
    }
  }

  function drawVector(ctx, c, w, h, phase, time, moving, action, actionT) {
    const dark = shade(c.color, -.52);
    const deep = shade(c.color, -.72);
    const light = shade(c.color, .3);
    const accent = c.accent;
    const attacking = action === 'attack' || action === 'cast';
    const thrust = attacking ? Math.min(1, actionT * 7) : 0;
    const sway = Math.sin(time * 1.9) * w * .012;

    // Three chevrons trail behind the shoulders like a wake of directions.
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const ax = -w * (.34 + i * .14);
      const ay = -h * (.64 - i * .13);
      ctx.strokeStyle = rgba(accent, .14 + i * .05);
      ctx.lineWidth = Math.max(1.2, w * .034);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay - h * .055);
      ctx.lineTo(ax - w * .1, ay);
      ctx.lineTo(ax, ay + h * .055);
      ctx.stroke();
    }
    ctx.restore();

    // Legs are two angular prisms; the feet are cut flat so the silhouette
    // still reads as standing on the ground.
    const hipY = -h * .35;
    const swing = moving ? Math.sin(phase) * w * .12 : 0;
    ctx.save();
    ctx.fillStyle = deep;
    ctx.strokeStyle = 'rgba(4,8,14,.62)';
    ctx.lineWidth = 1.1;
    poly(ctx, [[-w * .16, hipY], [-w * .055, hipY], [-w * .02 + swing, 0], [-w * .15 + swing, 0]]);
    ctx.fill(); ctx.stroke();
    poly(ctx, [[w * .055, hipY], [w * .16, hipY], [w * .16 - swing, 0], [w * .03 - swing, 0]]);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = rgba(accent, .48);
    ctx.lineWidth = Math.max(1.2, w * .03);
    ctx.beginPath();
    ctx.moveTo(-w * .09 + swing * .5, hipY * .42);
    ctx.lineTo(-w * .13 + swing, -1);
    ctx.moveTo(w * .1 - swing * .5, hipY * .42);
    ctx.lineTo(w * .15 - swing, -1);
    ctx.stroke();
    ctx.restore();

    // Torso: an elongated inverse hexagon with a second, inset plate.
    const body = ctx.createLinearGradient(-w * .28, -h * .73, w * .3, -h * .3);
    body.addColorStop(0, light);
    body.addColorStop(.46, c.color);
    body.addColorStop(1, dark);
    ctx.save();
    ctx.fillStyle = body;
    ctx.strokeStyle = 'rgba(4,8,14,.64)';
    ctx.lineWidth = 1.3;
    poly(ctx, [[-w * .2, -h * .7], [w * .2, -h * .7], [w * .31, -h * .52], [w * .13, -h * .3], [-w * .13, -h * .3], [-w * .31, -h * .52]]);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = rgba(light, .34);
    poly(ctx, [[-w * .11, -h * .65], [w * .07, -h * .63], [w * .13, -h * .46], [-w * .06, -h * .4], [-w * .16, -h * .52]]);
    ctx.fill();
    ctx.strokeStyle = rgba(accent, .22);
    ctx.lineWidth = 1;
    ctx.stroke();
    // Central vector axis with three diamond nodes. It is the passive's
    // visual identity even before the HUD counter is read.
    ctx.save();
    ctx.strokeStyle = rgba(accent, .88);
    ctx.shadowColor = accent;
    ctx.shadowBlur = 9;
    ctx.lineWidth = Math.max(1.5, w * .036);
    ctx.beginPath();
    ctx.moveTo(0, -h * .66);
    ctx.lineTo(0, -h * .33);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const ny = -h * (.6 - i * .11);
      const ns = Math.max(1.8, w * .04);
      ctx.fillStyle = i === 1 ? '#f2fffb' : rgba(accent, .92);
      poly(ctx, [[0, ny - ns], [ns, ny], [0, ny + ns], [-ns, ny]]);
      ctx.fill();
    }
    ctx.restore();
    ctx.restore();

    // Shoulder chevrons point outwards.
    ctx.save();
    ctx.fillStyle = dark;
    ctx.strokeStyle = rgba(accent, .5);
    ctx.lineWidth = 1;
    poly(ctx, [[-w * .19, -h * .68], [-w * .43, -h * .61], [-w * .2, -h * .53]]);
    ctx.fill(); ctx.stroke();
    poly(ctx, [[w * .19, -h * .68], [w * .43, -h * .61], [w * .2, -h * .53]]);
    ctx.fill(); ctx.stroke();
    ctx.restore();

    // Floating diamond head with a visor slit; a small crown of three
    // chevrons marks the "king" part of the silhouette.
    const headY = -h * .845 + Math.sin(time * 2.2) * .8;
    const headR = w * .2;
    ctx.save();
    ctx.fillStyle = dark;
    ctx.fillRect(-w * .05, -h * .775, w * .1, h * .05);
    const headGrad = ctx.createLinearGradient(0, headY - headR, 0, headY + headR);
    headGrad.addColorStop(0, '#f6f4ff');
    headGrad.addColorStop(.4, shade(c.color, .25));
    headGrad.addColorStop(1, dark);
    ctx.fillStyle = headGrad;
    ctx.strokeStyle = 'rgba(4,8,14,.6)';
    ctx.lineWidth = 1.2;
    poly(ctx, [[0, headY - headR * 1.08], [headR * .86, headY], [0, headY + headR * 1.02], [-headR * .86, headY]]);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = rgba(accent, .28);
    poly(ctx, [[0, headY - headR * .62], [headR * .48, headY], [0, headY + headR * .58], [-headR * .48, headY]]);
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = '#eafffb';
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.lineWidth = Math.max(1.4, w * .032);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-headR * .12, headY + headR * .04);
    ctx.lineTo(headR * .72, headY - headR * .06);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = rgba(accent, .88);
    ctx.lineWidth = Math.max(1.2, w * .028);
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      const cx = i * headR * .62;
      const cy = headY - headR * 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - headR * .17, cy + headR * .14);
      ctx.lineTo(cx, cy - headR * .08);
      ctx.lineTo(cx + headR * .17, cy + headR * .14);
      ctx.stroke();
    }
    ctx.restore();

    // Rear arm hangs back; the front arm is an articulated dart that
    // extends on attack / cast.
    ctx.save();
    ctx.strokeStyle = deep;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(3, w * .095);
    ctx.beginPath();
    ctx.moveTo(-w * .17, -h * .6);
    ctx.lineTo(-w * .37 + sway, -h * .43);
    ctx.lineTo(-w * .3 + sway, -h * .27);
    ctx.stroke();
    ctx.strokeStyle = rgba(accent, .55);
    ctx.lineWidth = Math.max(1.4, w * .034);
    ctx.beginPath();
    ctx.moveTo(-w * .31 + sway, -h * .29);
    ctx.lineTo(-w * .27 + sway, -h * .22);
    ctx.stroke();
    ctx.restore();

    const handX = w * (.37 + thrust * .3);
    const handY = -h * (.55 + thrust * .04);
    ctx.save();
    ctx.strokeStyle = dark;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, w * .105);
    ctx.beginPath();
    ctx.moveTo(w * .17, -h * .62);
    ctx.lineTo(w * .29, -h * .55);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    ctx.strokeStyle = rgba(accent, .66);
    ctx.lineWidth = Math.max(1.3, w * .032);
    ctx.beginPath();
    ctx.moveTo(w * .19, -h * .6);
    ctx.lineTo(w * .3, -h * .53);
    ctx.lineTo(handX - w * .02, handY + h * .01);
    ctx.stroke();
    ctx.restore();

    // The hand holds a floating arrowhead; on attack it is loosed forward.
    ctx.save();
    ctx.translate(handX, handY);
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#f2fffb';
    const hs = Math.max(2.2, w * .05) * (1 + thrust * .35);
    poly(ctx, [[hs * 1.5, 0], [0, -hs], [hs * .3, 0], [0, hs]]);
    ctx.fill();
    ctx.fillStyle = rgba(accent, .85);
    ctx.fillRect(-hs * .45, -hs * .16, hs * .34, hs * .32);
    if (thrust > .08) {
      ctx.globalAlpha = .35 + thrust * .6;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(hs * 1.9, 0);
      ctx.lineTo(hs * (4 + thrust * 4), 0);
      ctx.stroke();
    }
    ctx.restore();

    // Casting draws a dashed diamond around the caster, like a coordinate
    // frame being projected.
    if (action === 'cast') {
      ctx.save();
      ctx.rotate(time * 1.4);
      ctx.strokeStyle = rgba(accent, .38);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 6]);
      poly(ctx, [[0, -h * .84], [w * .68, -h * .52], [0, -h * .12], [-w * .68, -h * .52]], false);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawWisp(ctx, c, w, h, phase, time, moving, action, actionT) {
    const dark = shade(c.color, -.5);
    const accent = c.accent;
    const hover = Math.sin(time * 1.8) * h * .018;
    ctx.save();
    ctx.translate(0, hover);
    // tail
    const tail = ctx.createLinearGradient(0, -h * .35, 0, 0);
    tail.addColorStop(0, rgba(c.color, .85));
    tail.addColorStop(.58, rgba(c.color, .38));
    tail.addColorStop(1, rgba(c.color, 0));
    ctx.fillStyle = tail;
    ctx.beginPath();
    ctx.moveTo(-w * .26, -h * .42);
    ctx.bezierCurveTo(-w * .36, -h * .16, -w * .15, -h * .04, -w * .05 + Math.sin(time * 1.4) * 3, .5);
    ctx.bezierCurveTo(w * .06, -h * .1, w * .2, -h * .08, w * .24, -h * .43);
    ctx.closePath();
    ctx.fill();
    // floating motes around tail
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = rgba(accent, .25);
      ellipse(ctx, -w * .24 + i * w * .18, -h * .22 + Math.sin(time + i) * h * .03, 1.6, 1.6);
      ctx.fill();
    }
    // body shell
    const grad = ctx.createRadialGradient(-w * .1, -h * .66, 1, 0, -h * .55, w * .55);
    grad.addColorStop(0, shade(c.color, .2));
    grad.addColorStop(.6, c.color);
    grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.strokeStyle = 'rgba(4,8,10,.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -h * .79);
    ctx.bezierCurveTo(w * .38, -h * .72, w * .4, -h * .45, w * .2, -h * .3);
    ctx.quadraticCurveTo(0, -h * .21, -w * .2, -h * .3);
    ctx.bezierCurveTo(-w * .4, -h * .45, -w * .38, -h * .72, 0, -h * .79);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // mask
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(-w * .27, -h * .66);
    ctx.quadraticCurveTo(0, -h * .77, w * .27, -h * .66);
    ctx.quadraticCurveTo(w * .16, -h * .55, 0, -h * .53);
    ctx.quadraticCurveTo(-w * .16, -h * .55, -w * .27, -h * .66);
    ctx.fill();
    // eyes
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    const eyeAlpha = action === 'hurt' ? .4 : 1;
    ctx.globalAlpha = eyeAlpha;
    poly(ctx, [[-w * .14, -h * .65], [-w * .02, -h * .62], [-w * .13, -h * .59]]); ctx.fill();
    poly(ctx, [[w * .14, -h * .65], [w * .02, -h * .62], [w * .13, -h * .59]]); ctx.fill();
    ctx.restore();
    // orbiting shards
    for (let i = 0; i < 2; i++) {
      const a = time * .8 + i * Math.PI;
      const ox = Math.cos(a) * w * .43;
      const oy = -h * .58 + Math.sin(a) * h * .09;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(a);
      ctx.fillStyle = rgba(accent, .5);
      poly(ctx, [[0, -3], [2.2, 0], [0, 3], [-2.2, 0]]);
      ctx.fill();
      ctx.restore();
    }
    // attack arm / tendril
    if (action === 'attack' || action === 'cast') {
      const reach = Math.min(1, actionT * 7);
      ctx.strokeStyle = rgba(accent, .6);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w * .25, -h * .58);
      ctx.quadraticCurveTo(w * .5, -h * .54, w * (.5 + reach * .25), -h * (.5 - reach * .04));
      ctx.stroke();
    }
  }

  function drawGolem(ctx, c, w, h, phase, time, moving, action, actionT) {
    const dark = shade(c.color, -.42);
    const deep = shade(c.color, -.62);
    const accent = c.accent;
    // legs
    ctx.save();
    ctx.strokeStyle = dark;
    ctx.lineWidth = w * .22;
    ctx.lineCap = 'round';
    const swing = moving ? Math.sin(phase) * w * .08 : 0;
    ctx.beginPath();
    ctx.moveTo(-w * .22, -h * .28);
    ctx.lineTo(-w * .24 + swing, -h * .04);
    ctx.moveTo(w * .22, -h * .28);
    ctx.lineTo(w * .24 - swing, -h * .04);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = w * .06;
    ctx.beginPath();
    ctx.moveTo(-w * .3 + swing, -h * .03);
    ctx.lineTo(-w * .12 + swing, -h * .03);
    ctx.moveTo(w * .12 - swing, -h * .03);
    ctx.lineTo(w * .31 - swing, -h * .03);
    ctx.stroke();
    ctx.restore();
    // rear arm
    ctx.fillStyle = deep;
    ctx.strokeStyle = 'rgba(3,6,8,.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(-w * .43, -h * .5, w * .17, 0, TAU);
    ctx.fill();
    // torso rock
    const grad = ctx.createLinearGradient(-w * .45, -h * .85, w * .4, -h * .2);
    grad.addColorStop(0, shade(c.color, .12));
    grad.addColorStop(.55, c.color);
    grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-w * .4, -h * .76);
    ctx.quadraticCurveTo(-w * .53, -h * .62, -w * .4, -h * .35);
    ctx.lineTo(-w * .3, -h * .25);
    ctx.lineTo(w * .3, -h * .25);
    ctx.lineTo(w * .44, -h * .4);
    ctx.quadraticCurveTo(w * .5, -h * .64, w * .36, -h * .78);
    ctx.quadraticCurveTo(w * .05, -h * .92, -w * .4, -h * .76);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // rock plates
    ctx.strokeStyle = rgba(deep, .8);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-w * .3, -h * .58); ctx.lineTo(-w * .08, -h * .5); ctx.lineTo(-w * .17, -h * .34);
    ctx.moveTo(w * .3, -h * .62); ctx.lineTo(w * .12, -h * .55); ctx.lineTo(w * .24, -h * .38);
    ctx.stroke();
    // cracks glow
    ctx.strokeStyle = rgba(accent, .65 + Math.sin(time * 2) * .15);
    ctx.shadowColor = accent;
    ctx.shadowBlur = 7;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-w * .16, -h * .7);
    ctx.lineTo(-w * .06, -h * .58);
    ctx.lineTo(-w * .13, -h * .46);
    ctx.lineTo(w * .01, -h * .38);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // head
    const headR = w * .18;
    const headY = -h * .85;
    ctx.fillStyle = shade(c.color, .05);
    ctx.beginPath();
    poly(ctx, [[-headR, headY + headR * .2], [-headR * .8, headY - headR], [headR * .7, headY - headR * .9], [headR, headY + headR * .3], [headR * .4, headY + headR * .7], [-headR * .6, headY + headR * .6]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(3,6,8,.5)'; ctx.stroke();
    // eyes
    ctx.fillStyle = accent;
    ctx.shadowColor = accent; ctx.shadowBlur = 7;
    ctx.fillRect(-headR * .45, headY - 1, headR * .3, 2.5);
    ctx.fillRect(headR * .15, headY - 1, headR * .3, 2.5);
    ctx.shadowBlur = 0;
    // fists
    const punch = action === 'attack' ? Math.min(1, actionT * 6) : 0;
    ctx.fillStyle = shade(c.color, .04);
    ctx.beginPath();
    ctx.arc(w * .4, -h * .48, w * .2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(3,6,8,.45)'; ctx.stroke();
    ctx.fillStyle = shade(c.color, .18);
    ctx.beginPath();
    ctx.arc(w * .43 + punch * w * .25, -h * .5 + punch * h * .08, w * .2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(3,6,8,.45)'; ctx.stroke();
    if (punch > .1) {
      ctx.strokeStyle = rgba(accent, .5 * punch);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w * .43 + punch * w * .25, -h * .5 + punch * h * .08, w * .27, -1.2, 1.1);
      ctx.stroke();
    }
  }

  function drawDrifter(ctx, c, w, h, phase, time, moving, action, actionT) {
    const dark = shade(c.color, -.45);
    const accent = c.accent;
    const grad = ctx.createLinearGradient(0, -h * .8, 0, -h * .15);
    grad.addColorStop(0, shade(c.color, .12));
    grad.addColorStop(1, shade(c.color, -.3));
    // ribbons
    drawRibbon(ctx, -w * .08, -h * .68, w * .6, Math.max(2, w * .055), time * 1.2, accent, .55);
    drawRibbon(ctx, -w * .02, -h * .64, w * .42, Math.max(1.5, w * .03), time * 1.2 + 1, accent, .28);
    // feet hidden by cloak
    ctx.fillStyle = 'rgba(5,9,12,.6)';
    ctx.beginPath();
    ctx.ellipse(0, -h * .02, w * .26, h * .035, 0, 0, TAU);
    ctx.fill();
    // cloak
    ctx.fillStyle = grad;
    ctx.strokeStyle = 'rgba(4,8,10,.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-w * .2, -h * .69);
    ctx.quadraticCurveTo(-w * .34, -h * .4, -w * .37 + Math.sin(time * 1.2) * 3, -h * .06);
    ctx.lineTo(-w * .06, -h * .14);
    ctx.lineTo(w * .05, -h * .02);
    ctx.lineTo(w * .36 + Math.sin(time * 1.1 + 1) * 2, -h * .07);
    ctx.quadraticCurveTo(w * .32, -h * .42, w * .18, -h * .7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // inner robe
    ctx.fillStyle = rgba(dark, .85);
    ctx.beginPath();
    ctx.moveTo(-w * .04, -h * .62);
    ctx.lineTo(-w * .11, -h * .1);
    ctx.lineTo(w * .01, -h * .05);
    ctx.lineTo(w * .1, -h * .1);
    ctx.lineTo(w * .05, -h * .62);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba(accent, .42);
    ctx.lineWidth = 1;
    ctx.stroke();
    // sash
    ctx.fillStyle = rgba(accent, .55);
    ctx.fillRect(-w * .23, -h * .43, w * .47, Math.max(2, h * .022));
    // head & hood
    const headY = -h * .82;
    const headR = w * .2;
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(-headR * 1.1, headY + headR * .8);
    ctx.quadraticCurveTo(-headR * 1.3, headY - headR * 1.25, 0, headY - headR * 1.1);
    ctx.quadraticCurveTo(headR * 1.25, headY - headR * 1.2, headR * 1.05, headY + headR * .5);
    ctx.quadraticCurveTo(headR * .2, headY + headR * .2, -headR * 1.1, headY + headR * .8);
    ctx.fill();
    ctx.fillStyle = shade(c.color, .12);
    ellipse(ctx, 0, headY + headR * .12, headR * .64, headR * .72);
    ctx.fill();
    drawFace(ctx, w, h, headY + headR * .08, headR * .64, dark, accent, action === 'hurt' ? 'hurt' : action);
    // staff
    const cast = action === 'cast' ? Math.min(1, actionT * 5) : 0;
    ctx.save();
    ctx.translate(w * (.34 + cast * .04), -h * .16);
    ctx.rotate(-.09 - cast * .25);
    const staffGrad = ctx.createLinearGradient(0, 0, 0, -h * .65);
    staffGrad.addColorStop(0, dark);
    staffGrad.addColorStop(1, accent);
    ctx.strokeStyle = staffGrad;
    ctx.lineWidth = Math.max(2.4, w * .055);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -h * .62);
    ctx.stroke();
    ctx.fillStyle = rgba(accent, .9);
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10 + cast * 8;
    ctx.beginPath();
    ctx.arc(0, -h * .65, w * .065, 0, TAU);
    ctx.fill();
    ctx.restore();
    // front arm
    ctx.strokeStyle = shade(c.color, -.18);
    ctx.lineWidth = Math.max(3, w * .1);
    ctx.beginPath();
    ctx.moveTo(w * .13, -h * .6);
    ctx.quadraticCurveTo(w * .3, -h * .53, w * .32, -h * .38 + Math.sin(phase) * 2);
    ctx.stroke();
  }

  function drawFilth(ctx, c, w, h, phase, time, moving, action, actionT) {
    const dark = shade(c.color, -.48);
    const deep = shade(c.color, -.66);
    const accent = c.accent;
    const chef = c.id === 'char_dung' && c.awakened;
    const breathe = Math.sin(time * 2.2) * h * .008;

    // Aura of stink. Kept subtle so it reads in combat and in portraits.
    for (let i = 0; i < 4; i++) {
      const drift = Math.sin(time * .9 + i * 1.7) * w * .12;
      ctx.fillStyle = rgba(accent, .045 + i * .012);
      ctx.beginPath();
      ctx.ellipse(-w * .36 + drift + i * w * .24, -h * (.52 + i * .08), w * .2, h * .06, 0, 0, TAU);
      ctx.fill();
    }

    // Stubby legs.
    const swing = moving ? Math.sin(phase) * w * .07 : 0;
    ctx.strokeStyle = deep;
    ctx.lineWidth = Math.max(4, w * .16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * .2, -h * .28 + breathe);
    ctx.lineTo(-w * .22 + swing, -h * .04);
    ctx.moveTo(w * .2, -h * .28 + breathe);
    ctx.lineTo(w * .22 - swing, -h * .04);
    ctx.stroke();
    ctx.strokeStyle = rgba(accent, .6);
    ctx.lineWidth = Math.max(2, w * .055);
    ctx.beginPath();
    ctx.moveTo(-w * .31 + swing, -h * .025); ctx.lineTo(-w * .1 + swing, -h * .025);
    ctx.moveTo(w * .1 - swing, -h * .025); ctx.lineTo(w * .31 - swing, -h * .025);
    ctx.stroke();

    // Wide, stained work coat / sludge body.
    const grad = ctx.createLinearGradient(-w * .4, -h * .82, w * .4, -h * .2);
    grad.addColorStop(0, shade(c.color, .16));
    grad.addColorStop(.5, c.color);
    grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.strokeStyle = 'rgba(3,6,8,.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-w * .18, -h * .76 + breathe);
    ctx.quadraticCurveTo(-w * .5, -h * .68, -w * .46, -h * .32);
    ctx.quadraticCurveTo(-w * .42, -h * .12, -w * .2, -h * .17);
    ctx.lineTo(w * .2, -h * .17);
    ctx.quadraticCurveTo(w * .44, -h * .12, w * .47, -h * .34);
    ctx.quadraticCurveTo(w * .48, -h * .68, w * .18, -h * .76 + breathe);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // A stained tasting apron and a small cook's hat make the silhouette
    // read as a person, not just a pile.
    ctx.fillStyle = chef ? 'rgba(246,238,219,.82)' : 'rgba(232,220,192,.34)';
    ctx.strokeStyle = chef ? 'rgba(255,246,222,.8)' : 'rgba(232,220,192,.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-w * .16, -h * .64 + breathe);
    ctx.lineTo(w * .16, -h * .64 + breathe);
    ctx.lineTo(w * .23, -h * .2);
    ctx.quadraticCurveTo(0, -h * .14, -w * .23, -h * .2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!chef) {
      ctx.fillStyle = rgba(deep, .8);
      for (let i = 0; i < 5; i++) {
        const sx = -w * .3 + (i % 3) * w * .27;
        const sy = -h * (.64 - i * .08);
        ctx.beginPath(); ctx.ellipse(sx, sy, w * .07, h * .025, -.3, 0, TAU); ctx.fill();
      }
      ctx.strokeStyle = rgba(accent, .32);
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) {
        const dx = -w * .24 + i * w * .24;
        const drip = (time * .22 + i * .31) % 1;
        ctx.beginPath();
        ctx.moveTo(dx, -h * .28);
        ctx.quadraticCurveTo(dx + 2, -h * (.2 + drip * .1), dx, -h * (.14 + drip * .12));
        ctx.stroke();
      }
    }

    // Arms, one holding a ladle.
    const cast = action === 'cast' || action === 'attack' ? Math.min(1, actionT * 6) : 0;
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(3, w * .1);
    ctx.beginPath();
    ctx.moveTo(-w * .25, -h * .6 + breathe);
    ctx.quadraticCurveTo(-w * .44, -h * (.48 - cast * .1), -w * .36, -h * .33);
    ctx.stroke();
    ctx.strokeStyle = shade(c.color, -.1);
    ctx.beginPath();
    ctx.moveTo(w * .24, -h * .6 + breathe);
    ctx.quadraticCurveTo(w * .45, -h * (.54 - cast * .13), w * .4, -h * .34);
    ctx.stroke();

    // Head: a smug little man with a dirty hood.
    const headY = -h * .84 + breathe;
    const headR = w * .2;
    ctx.fillStyle = shade(c.color, -.08);
    ctx.beginPath();
    ctx.ellipse(0, headY, headR * 1.06, headR * 1.1, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(3,6,8,.55)'; ctx.lineWidth = 1.2; ctx.stroke();
    // hood rim
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.moveTo(-headR * 1.18, headY + headR * .4);
    ctx.quadraticCurveTo(-headR * 1.05, headY - headR * 1.2, 0, headY - headR * 1.0);
    ctx.quadraticCurveTo(headR * 1.1, headY - headR * 1.1, headR * 1.12, headY + headR * .35);
    ctx.quadraticCurveTo(headR * .45, headY + headR * .15, 0, headY - headR * .2);
    ctx.quadraticCurveTo(-headR * .45, headY + headR * .12, -headR * 1.18, headY + headR * .4);
    ctx.fill();
    // cook's hat
    const hatY = headY - headR * .92;
    ctx.fillStyle = '#e8dfcb';
    ctx.strokeStyle = 'rgba(3,6,8,.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, hatY - headR * .28, headR * .92, headR * .48, 0, 0, TAU);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = chef ? '#ffd36e' : '#d6c9af';
    ctx.fillRect(-headR * .8, hatY - headR * .16, headR * 1.6, Math.max(2, headR * .24));
    // eyes and grin
    ctx.fillStyle = accent;
    ctx.shadowColor = accent; ctx.shadowBlur = 7;
    ctx.fillRect(-headR * .5, headY - 1, headR * .22, 2.4);
    ctx.fillRect(headR * .28, headY - 1, headR * .22, 2.4);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = rgba('#f7e3b0', .8);
    ctx.lineWidth = Math.max(1, w * .025);
    ctx.beginPath();
    ctx.arc(0, headY + headR * .32, headR * .43, .18, Math.PI - .18);
    ctx.stroke();

    // Ladle / throw arm.
    ctx.save();
    ctx.translate(w * .43, -h * .36);
    ctx.rotate(-.2 - cast * .8);
    ctx.strokeStyle = '#c8a66b';
    ctx.lineWidth = Math.max(2, w * .045);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -h * .34); ctx.stroke();
    ctx.fillStyle = '#5b3821';
    ctx.beginPath(); ctx.ellipse(0, -h * .36, w * .09, h * .045, 0, 0, TAU); ctx.fill();
    ctx.restore();

    // Flies (the awakened chef is clean).
    if (!chef) {
      for (let i = 0; i < 3; i++) {
        const fx = Math.sin(time * 2.1 + i * 2.2) * w * .38;
        const fy = -h * .55 + Math.cos(time * 1.7 + i) * h * .16;
        ctx.fillStyle = 'rgba(20,18,12,.8)';
        ctx.fillRect(fx, fy, 1.6, 1.6);
      }
    }
  }

  // v21: 福音 / 无能上帝 battle body. A robed saint with a gold halo, a
  // scripture held at the chest and a pointing hand. The awakened form keeps
  // the same silhouette but turns the robe blood-red, cracks the halo and
  // lets the gold run like a wound.
  function drawSaint(ctx, c, w, h, phase, time, moving, action, actionT) {
    const awakened = !!c.awakened;
    const base = awakened ? '#8d2f32' : c.color;
    const accent = awakened ? '#ffcf6e' : c.accent;
    const dark = shade(base, awakened ? -.62 : -.38);
    const deep = shade(base, awakened ? -.82 : -.62);
    const light = shade(base, awakened ? .12 : .3);
    const attacking = action === 'attack' || action === 'cast';
    const swing = attacking ? Math.min(1, actionT * 5.5) : 0;
    const breathe = Math.sin(time * 1.6) * h * .008;
    const headY = -h * .84 + breathe;
    const headR = w * .255;

    ctx.save();
    // faint ground shadow / blood pool
    ctx.globalAlpha = .55;
    ctx.fillStyle = awakened ? 'rgba(80,8,14,.38)' : 'rgba(10,12,14,.32)';
    ctx.beginPath();
    ctx.ellipse(0, -1, w * .62, h * .045, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // halo behind the head: a bright ring, broken into shards when awakened
    ctx.save();
    ctx.translate(0, headY - headR * 1.08);
    ctx.shadowColor = accent;
    ctx.shadowBlur = awakened ? 18 : 16;
    ctx.strokeStyle = rgba(accent, awakened ? .58 : .82);
    ctx.lineWidth = Math.max(1.5, w * .035);
    if (awakened) {
      for (let i = 0; i < 7; i++) {
        const a0 = i / 7 * TAU + .18;
        ctx.beginPath();
        ctx.arc(0, 0, headR * 1.38, a0, a0 + .46);
        ctx.stroke();
      }
      ctx.globalAlpha = .7;
      ctx.fillStyle = 'rgba(255,90,70,.5)';
      ctx.beginPath();
      ctx.arc(headR * .8, headR * .9, 1.8, 0, TAU);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, headR * 1.38, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = .5;
      ctx.strokeStyle = '#fff7d8';
      ctx.lineWidth = Math.max(.8, w * .014);
      ctx.beginPath();
      ctx.arc(0, 0, headR * 1.62, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();

    // back cloak / long robe fall
    ctx.save();
    const hemSway = Math.sin(time * 1.3) * w * .035;
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.moveTo(-w * .45, -h * .68);
    ctx.quadraticCurveTo(-w * .72, -h * .48, -w * .62 + hemSway, -h * .04);
    ctx.lineTo(-w * .2 + hemSway, -h * .02);
    ctx.lineTo(-w * .12, -h * .46);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(4,6,8,.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // legs / shoes under the robe
    ctx.save();
    ctx.strokeStyle = dark;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(3, w * .11);
    ctx.beginPath();
    ctx.moveTo(-w * .11, -h * .34);
    ctx.lineTo(-w * .12, -h * .14);
    ctx.lineTo(-w * .14, -h * .03);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * .1, -h * .34);
    ctx.lineTo(w * .12, -h * .14);
    ctx.lineTo(w * .14, -h * .03);
    ctx.stroke();
    ctx.fillStyle = awakened ? '#2a0809' : '#2d2820';
    ctx.beginPath();
    ctx.moveTo(-w * .24, 1);
    ctx.lineTo(-w * .03, -h * .015);
    ctx.lineTo(-w * .02, h * .015);
    ctx.lineTo(-w * .25, h * .018);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w * .02, -h * .01);
    ctx.lineTo(w * .24, 1);
    ctx.lineTo(w * .25, h * .018);
    ctx.lineTo(w * .02, h * .015);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // main robe: ivory with a gold stole; awakened: blood-red with gold cracks
    ctx.save();
    const robe = ctx.createLinearGradient(-w * .4, -h * .7, w * .45, -h * .05);
    robe.addColorStop(0, shade(base, .12));
    robe.addColorStop(.55, base);
    robe.addColorStop(1, dark);
    ctx.fillStyle = robe;
    ctx.beginPath();
    ctx.moveTo(-w * .34, -h * .69);
    ctx.quadraticCurveTo(-w * .5, -h * .56, -w * .44, -h * .36);
    ctx.lineTo(-w * .53 + hemSway, -h * .04);
    ctx.quadraticCurveTo(0, -h * .01, w * .53 - hemSway, -h * .04);
    ctx.lineTo(w * .43, -h * .36);
    ctx.quadraticCurveTo(w * .48, -h * .56, w * .33, -h * .69);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,6,4,.32)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    // gold stole
    ctx.fillStyle = rgba(accent, awakened ? .62 : .85);
    ctx.beginPath();
    ctx.moveTo(-w * .07, -h * .7);
    ctx.lineTo(w * .1, -h * .7);
    ctx.lineTo(w * .16, -h * .1);
    ctx.lineTo(w * .04, -h * .06);
    ctx.closePath();
    ctx.fill();
    // red sash (base) / black wound-gold (awakened)
    ctx.fillStyle = awakened ? '#2a0709' : '#8e2f36';
    ctx.beginPath();
    ctx.moveTo(-w * .4, -h * .4);
    ctx.quadraticCurveTo(0, -h * .36, w * .4, -h * .41);
    ctx.lineTo(w * .38, -h * .33);
    ctx.quadraticCurveTo(0, -h * .28, -w * .39, -h * .33);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba(accent, .7);
    ctx.lineWidth = Math.max(1, w * .018);
    ctx.beginPath();
    ctx.moveTo(-w * .33, -h * .36);
    ctx.quadraticCurveTo(0, -h * .32, w * .33, -h * .37);
    ctx.stroke();
    if (awakened) {
      // gold cracks and blood drips
      ctx.strokeStyle = 'rgba(255,207,110,.55)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const x = -w * .25 + i * w * .16;
        ctx.beginPath();
        ctx.moveTo(x, -h * .6);
        ctx.lineTo(x + w * .04, -h * .47);
        ctx.lineTo(x - w * .02, -h * .35);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(130,12,20,.8)';
      for (let i = 0; i < 3; i++) {
        const x = -w * .18 + i * w * .2;
        const len = h * (.08 + i * .03);
        ctx.beginPath();
        ctx.moveTo(x, -h * .3);
        ctx.quadraticCurveTo(x + 1.5, -h * .3 + len * .5, x, -h * .3 + len);
        ctx.quadraticCurveTo(x - 1.5, -h * .3 + len * .5, x, -h * .3);
        ctx.fill();
      }
    }
    ctx.restore();

    // shoulders / collar
    ctx.save();
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.ellipse(0, -h * .68, w * .38, h * .05, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = shade(deep, .2);
    ctx.beginPath();
    ctx.ellipse(0, -h * .7, w * .2, h * .03, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // head / neck
    ctx.save();
    ctx.fillStyle = awakened ? '#b69272' : '#e9c9a4';
    ctx.beginPath();
    ctx.ellipse(0, headY, headR * .92, headR, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,22,14,.38)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // short hair
    ctx.fillStyle = awakened ? '#2a1113' : '#4a3525';
    ctx.beginPath();
    ctx.arc(0, headY - headR * .1, headR * .98, Math.PI * .98, Math.PI * 2.02);
    ctx.fill();
    // calm eyes / awakened blood tears
    ctx.strokeStyle = awakened ? '#3b0a0d' : '#3a2a1d';
    ctx.lineWidth = Math.max(1.2, w * .028);
    ctx.beginPath();
    ctx.moveTo(-headR * .46, headY + headR * .06);
    ctx.lineTo(-headR * .16, headY + headR * .06);
    ctx.moveTo(headR * .16, headY + headR * .06);
    ctx.lineTo(headR * .46, headY + headR * .06);
    ctx.stroke();
    if (awakened) {
      ctx.strokeStyle = 'rgba(150,10,18,.8)';
      ctx.lineWidth = Math.max(1, w * .02);
      for (let s = -1; s <= 1; s += 2) {
        ctx.beginPath();
        ctx.moveTo(s * headR * .3, headY + headR * .2);
        ctx.lineTo(s * headR * .32, headY + headR * (.7 + Math.sin(time * 2 + s) * .05));
        ctx.stroke();
      }
    }
    // small gold circlet
    ctx.strokeStyle = rgba(accent, .9);
    ctx.lineWidth = Math.max(1.2, w * .026);
    ctx.beginPath();
    ctx.arc(0, headY - headR * .18, headR * .9, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.restore();

    // arm holding the scripture at the chest
    ctx.save();
    ctx.translate(-w * .1, -h * .55);
    ctx.rotate(-.24);
    ctx.strokeStyle = shade(base, -.12);
    ctx.lineWidth = Math.max(3, w * .1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-w * .2, h * .05);
    ctx.stroke();
    // book
    ctx.translate(-w * .22, h * .05);
    ctx.rotate(-.08);
    ctx.fillStyle = awakened ? '#4a0c10' : '#6b3f25';
    roundRect(ctx, -w * .16, -h * .09, w * .34, h * .17, 2);
    ctx.fill();
    ctx.strokeStyle = rgba(accent, .8);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#efe5c9';
    ctx.fillRect(-w * .13, -h * .075, w * .13, h * .14);
    ctx.fillRect(w * .01, -h * .075, w * .13, h * .14);
    ctx.strokeStyle = rgba(accent, .9);
    ctx.beginPath();
    ctx.moveTo(0, -h * .075);
    ctx.lineTo(0, h * .065);
    ctx.stroke();
    // tiny cross on the cover
    ctx.fillStyle = awakened ? '#ffcf6e' : '#c99a45';
    ctx.fillRect(w * .045, -h * .04, Math.max(1, w * .025), h * .055);
    ctx.fillRect(w * .028, -h * .022, w * .06, Math.max(1, w * .018));
    ctx.restore();

    // pointing arm: extends forward on attack / cast, rests at the side idle
    ctx.save();
    ctx.translate(w * .2, -h * .58);
    const point = attacking ? .9 : .12;
    ctx.rotate(-.48 + point * .78 + (moving ? Math.sin(phase) * .08 : 0));
    ctx.strokeStyle = light;
    ctx.lineWidth = Math.max(3, w * .095);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * .42, -h * .02);
    ctx.stroke();
    // hand + pointing finger
    ctx.fillStyle = awakened ? '#b69272' : '#e9c9a4';
    ctx.beginPath();
    ctx.arc(w * .44, -h * .02, Math.max(2.4, w * .055), 0, TAU);
    ctx.fill();
    ctx.strokeStyle = awakened ? '#b69272' : '#e9c9a4';
    ctx.lineWidth = Math.max(1.4, w * .03);
    ctx.beginPath();
    ctx.moveTo(w * .47, -h * .02);
    ctx.lineTo(w * .58, -h * .04);
    ctx.stroke();
    // sleeve trim
    ctx.strokeStyle = rgba(accent, .75);
    ctx.lineWidth = Math.max(1, w * .024);
    ctx.beginPath();
    ctx.moveTo(w * .18, -h * .05);
    ctx.lineTo(w * .26, -h * .06);
    ctx.stroke();
    ctx.restore();

    // floating gold motes / ash around the awakened form
    if (awakened) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,207,110,.6)';
      for (let i = 0; i < 5; i++) {
        const a = time * .7 + i * 1.9;
        const x = Math.cos(a) * w * (.5 + i * .06);
        const y = -h * (.48 + (i % 3) * .12) + Math.sin(a * 1.3) * h * .04;
        ctx.globalAlpha = .35 + .25 * Math.sin(time * 2 + i);
        ctx.fillRect(x, y, 1.7, 1.7);
      }
      ctx.restore();
    }
  }


  // v17: in battle / HUD/editor portraits the awakened identity also changes
  // the body palette, not just the overlay. Keeping this as a derived copy
  // means the stored character and its base colours are never touched.
  function awakenedBodyPalette(c) {
    if (!c || !c.awakened) return c;
    if (c.id === 'char_newleaf') return Object.assign({}, c, { color: mix(c.color, '#3b4034', .64), accent: '#d6cf9a' });
    if (c.id === 'char_dung') return Object.assign({}, c, { color: '#6b4328', accent: '#ffd36e' });
    if (c.id === 'char_ronin') return Object.assign({}, c, { color: '#4a5558', accent: '#e8fff2' });
    if (c.id === 'char_vector') return Object.assign({}, c, { color: '#7fd8e8', accent: '#f2ffff' });
    // 镜海: the deep pool turns to pale, polished water.
    if (c.id === 'char_bolan') return Object.assign({}, c, { color: '#6f93a6', accent: '#f0ffff' });
    // 无能上帝: the ivory robe turns blood-red, the gold stays.
    if (c.id === 'char_gospel') return Object.assign({}, c, { color: '#8d2f32', accent: '#ffcf6e' });
    return c;
  }

  function drawBody(ctx, c, w, h, phase, time, moving, action, actionT) {
    const form = c.form || 'ranger';
    if (form === 'wisp') drawWisp(ctx, c, w, h, phase, time, moving, action, actionT);
    else if (form === 'golem') drawGolem(ctx, c, w, h, phase, time, moving, action, actionT);
    else if (form === 'drifter') drawDrifter(ctx, c, w, h, phase, time, moving, action, actionT);
    else if (form === 'filth') drawFilth(ctx, c, w, h, phase, time, moving, action, actionT);
    else if (form === 'ronin') drawRonin(ctx, c, w, h, phase, time, moving, action, actionT);
    else if (form === 'vector') drawVector(ctx, c, w, h, phase, time, moving, action, actionT);
    else if (form === 'boxer') drawBoxer(ctx, c, w, h, phase, time, moving, action, actionT);
    else if (form === 'tide') drawTide(ctx, c, w, h, phase, time, moving, action, actionT);
    else if (form === 'saint') drawSaint(ctx, c, w, h, phase, time, moving, action, actionT);
    else drawRanger(ctx, c, w, h, phase, time, moving, action, actionT);
  }

  function drawFighter(ctx, c, f, time, opts) {
    opts = opts || {};
    if (!c || !f) return;
    const w = f.w || c.size;
    const h = f.h || c.size * 1.35;
    const x = f.x, y = f.y;
    const facing = f.facing == null ? 1 : (f.facing >= 0 ? 1 : -1);
    const grounded = !!f.grounded;
    const action = f.action || 'idle';
    const actionT = f.actionTime || 0;
    const moving = Math.abs(f.vx || 0) > 18 && grounded;
    const phase = time * (moving ? 11 : 3.2) + (f.animSeed || 0);
    const dead = f.dead;
    const alpha = dead ? .28 : (f.alpha == null ? 1 : f.alpha);
    if (alpha <= .02) return;
    const bodyChar = awakenedBodyPalette(c);
    // shadow
    if (!dead) {
      ctx.save();
      const sg = ctx.createRadialGradient(x, y + 1, 1, x, y + 1, w * .55);
      sg.addColorStop(0, 'rgba(0,0,0,.4)');
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ellipse(ctx, x, y + 1, w * .6, Math.max(3, h * .06));
      ctx.fill();
      ctx.restore();
    }

    // afterimages for dash, drawn behind the body
    if (f.afterimages && f.afterimages.length) {
      f.afterimages.forEach((a, i) => {
        ctx.save();
        ctx.globalAlpha = alpha * (.12 + (i / Math.max(1, f.afterimages.length)) * .18);
        ctx.translate(a.x, a.y != null ? a.y : y);
        ctx.scale(facing, 1);
        drawBody(ctx, bodyChar, w, h, phase, time, moving, 'idle', 0);
        ctx.restore();
      });
    }

    // 御剑加速 / 潜能爆发 auras sit behind the body so the silhouette stays
    // clean; the front pass adds leaves, bubbles and flies.
    if (f.newleafBoostUntil > time) drawNewleafAura(ctx, f, time, 'back');
    if (f.charId === 'char_dung' && f.ultUntil > time) drawDungAura(ctx, f, time, 'back');
    if (f.char && f.char.mechanics && f.char.mechanics.boxer) drawBoxerAura(ctx, f, time, 'back');
    if (f.char && f.char.mechanics && f.char.mechanics.vector) drawVectorAura(ctx, f, time, 'back');
    if (f.char && (f.char.mechanics && f.char.mechanics.bolan || f.charId === 'char_bolan')) drawBolanAura(ctx, f, time, 'back');
    if (f.awaken) drawAwakenAura(ctx, f, time, 'back');

    ctx.save();
    ctx.globalAlpha = alpha;
    // body colors follow the awakened identity; the overlay follows bodyChar

    ctx.translate(x, y);
    ctx.scale(facing, 1);
    if (f.dead) {
      ctx.rotate((f.facing || 1) * .75);
      ctx.translate(0, -h * .1);
    }
    if (action === 'hurt') {
      ctx.rotate(-.09);
    }
    if (action === 'dash') {
      ctx.scale(1.06, .97);
    }
    const bob = grounded ? (moving ? Math.abs(Math.sin(phase)) * 1.4 : Math.sin(time * 2 + (f.animSeed || 0)) * .8) : 0;
    ctx.translate(0, bob);
    if (f.hurtFlash > 0) {
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 16;
    }
    if (c.awakened) drawAwakenedBody(ctx, bodyChar, w, h, phase, time, moving, action, actionT, 'back');
    drawBody(ctx, bodyChar, w, h, phase, time, moving, action, actionT);
    if (c.awakened) drawAwakenedBody(ctx, bodyChar, w, h, phase, time, moving, action, actionT, 'front');
    if (f.hurtFlash > 0) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = `rgba(255,255,255,${Math.min(.65, f.hurtFlash * 2.2)})`;
      ctx.fillRect(-w * .7, -h * 1.1, w * 1.4, h * 1.2);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();

    if (f.newleafBoostUntil > time) drawNewleafAura(ctx, f, time, 'front');
    if (f.charId === 'char_dung' && f.ultUntil > time) drawDungAura(ctx, f, time, 'front');
    if (f.char && f.char.mechanics && f.char.mechanics.boxer) drawBoxerAura(ctx, f, time, 'front');
    if (f.char && f.char.mechanics && f.char.mechanics.vector) drawVectorAura(ctx, f, time, 'front');
    if (f.char && (f.char.mechanics && f.char.mechanics.bolan || f.charId === 'char_bolan')) drawBolanAura(ctx, f, time, 'front');
    if (f.awaken) drawAwakenAura(ctx, f, time, 'front');

    // Status visuals share a fresh local transform at the fighter's feet.
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing, 1);
    // shield bubble
    if (f.shield > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(120,230,255,.55)';
      ctx.fillStyle = 'rgba(85,200,240,.055)';
      ctx.lineWidth = 1.5;
      ctx.shadowColor = '#6ed7ff';
      ctx.shadowBlur = 10;
      ellipse(ctx, 0, -h * .5, w * .68, h * .58);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    // invuln / stun / status
    if (f.invulnUntil > time || f.invuln) {
      ctx.save();
      ctx.strokeStyle = `rgba(216,255,95,${.3 + Math.sin(time * 18) * .15})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ellipse(ctx, 0, -h * .52, w * .57, h * .55);
      ctx.stroke();
      ctx.restore();
    }
    if (f.stunUntil > time || f.stun) {
      ctx.save();
      ctx.fillStyle = '#ffe27b';
      for (let i = 0; i < 3; i++) {
        const a = time * 3.2 + i * TAU / 3;
        const sx = Math.cos(a) * w * .45;
        const sy = -h * 1.02 + Math.sin(a) * 4;
        poly(ctx, [[sx, sy - 3], [sx + 2.3, sy], [sx, sy + 3], [sx - 2.3, sy]]);
        ctx.fill();
      }
      ctx.restore();
    }
    if (f.drUntil > time || f.dr > 0 || f.drStatic > 0 || (f.static && f.static.dr > 0)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(208,224,240,.22)';
      ctx.lineWidth = 1.2;
      poly(ctx, [[0, -h * .96], [w * .42, -h * .7], [w * .32, -h * .17], [0, -h * .04], [-w * .32, -h * .17], [-w * .42, -h * .7]]);
      ctx.stroke();
      ctx.restore();
    }
    if (f.dotUntil > time) {
      ctx.save();
      ctx.fillStyle = `rgba(255,112,74,${.18 + Math.sin(time * 9) * .08})`;
      ellipse(ctx, 0, -h * .5, w * .55, h * .55);
      ctx.fill();
      ctx.restore();
    }
    // speed boost / flying sword trail
    if (f.speedUntil > time) {
      ctx.save();
      ctx.strokeStyle = 'rgba(127,230,210,.42)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) {
        const ly = -h * (.08 + i * .22);
        ctx.beginPath();
        ctx.moveTo(-w * .55 - 10 - i * 5, ly);
        ctx.lineTo(-w * .95 - 16 - i * 5, ly + 3);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(216,255,95,.28)';
      ctx.beginPath();
      ctx.ellipse(0, 2, w * .62, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // haste lines
    if (f.hasteUntil > time) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,240,120,.23)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) {
        const ly = -h * (.2 + i * .2);
        ctx.beginPath();
        ctx.moveTo(-w * .5 - 8 - i * 4, ly);
        ctx.lineTo(-w * .84 - 8 - i * 4, ly + 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    // accessory pips
    if (f.relics && f.relics.length && opts.showRelics !== false) {
      ctx.save();
      for (let i = 0; i < f.relics.length; i++) {
        const r = f.relics[i];
        const a = time * 1.2 + i * TAU / Math.max(1, f.relics.length);
        const px = Math.cos(a) * w * .56;
        const py = -h * .5 + Math.sin(a) * h * .18;
        ctx.globalAlpha = .82;
        if (!drawRelicIcon(ctx, r, px, py, 10)) {
          ctx.fillStyle = r.color || '#b9c4cf';
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-1.7, -1.7, 3.4, 3.4);
          ctx.restore();
        }
      }
      ctx.restore();
    }
    ctx.restore();

    // enemy label + hp
    if (opts.showName) {
      const label = c.name + (f.displayName && f.displayName !== c.name ? ' · ' + f.displayName : '');
      const barW = 58;
      const bx = x - barW / 2;
      const by = y - h - 20;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '600 9px "Microsoft YaHei UI", sans-serif';
      ctx.fillStyle = 'rgba(240,238,230,.74)';
      ctx.fillText(label, x, by - 4);
      ctx.fillStyle = 'rgba(3,6,9,.7)';
      roundRect(ctx, bx, by, barW, 4, 2);
      ctx.fill();
      const ratio = U.clamp((f.hp || 0) / (f.maxHp || 1), 0, 1);
      // v19: 大混战 gives every seat its own team tag, so the bar colour keys
      // off the seat instead of the team string.
      const mine = f.isPlayer1 != null ? !!f.isPlayer1 : f.team !== 'enemy';
      ctx.fillStyle = mine ? '#d8ff5f' : '#ff6d5a';
      roundRect(ctx, bx, by, Math.max(0, barW * ratio), 4, 2);
      ctx.fill();
      if (f.shield > 0) {
        ctx.fillStyle = 'rgba(110,215,255,.75)';
        roundRect(ctx, bx, by - 2, barW * Math.min(1, f.shield / f.maxHp), 1.5, 1);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawMinion(ctx, m, time) {
    if (!m || m.dead) return;
    const x = m.x, y = m.y, w = m.w, h = m.h;
    const facing = m.facing || 1;
    const bob = Math.sin(time * 4 + (m.seed || 0)) * 1.5;
    ctx.save();
    // shadow
    const sg = ctx.createRadialGradient(x, y, 1, x, y, w * .7);
    sg.addColorStop(0, 'rgba(0,0,0,.38)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ellipse(ctx, x, y, w * .65, 4);
    ctx.fill();
    ctx.translate(x, y + bob);
    ctx.scale(facing, 1);
    if (m.kind === 'spitter') {
      // tendrils
      ctx.strokeStyle = rgba(shade(m.color, -.3), .7);
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-w * .15 + i * w * .16, -h * .3);
        ctx.quadraticCurveTo(-w * .2 + i * w * .18 + Math.sin(time * 4 + i) * 3, -h * .05, -w * .16 + i * w * .2, 0);
        ctx.stroke();
      }
      const g = ctx.createRadialGradient(-w * .1, -h * .65, 1, 0, -h * .5, w * .5);
      g.addColorStop(0, shade(m.color, .2));
      g.addColorStop(1, shade(m.color, -.3));
      ctx.fillStyle = g;
      ctx.strokeStyle = 'rgba(3,6,9,.5)';
      ellipse(ctx, 0, -h * .52, w * .36, h * .34);
      ctx.fill(); ctx.stroke();
      // spikes
      ctx.fillStyle = shade(m.accent, -.1);
      for (let i = 0; i < 4; i++) {
        const a = -.9 + i * .55;
        const px = Math.cos(a) * w * .32, py = -h * .52 + Math.sin(a) * h * .28;
        poly(ctx, [[px, py - 3], [px + 4, py], [px, py + 3]]);
        ctx.fill();
      }
      ctx.fillStyle = m.accent;
      ctx.shadowColor = m.accent; ctx.shadowBlur = 5;
      ellipse(ctx, w * .12, -h * .56, 2.2, 3.2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      // crawler legs
      ctx.strokeStyle = shade(m.color, -.35);
      ctx.lineWidth = 1.7;
      const step = Math.sin(time * 9 + (m.seed || 0)) * 2;
      ctx.beginPath();
      ctx.moveTo(-w * .25, -h * .15); ctx.lineTo(-w * .35 + step, 0);
      ctx.moveTo(w * .22, -h * .15); ctx.lineTo(w * .33 - step, 0);
      ctx.stroke();
      const g = ctx.createRadialGradient(-w * .1, -h * .7, 1, 0, -h * .4, w * .55);
      g.addColorStop(0, shade(m.color, .24));
      g.addColorStop(1, shade(m.color, -.28));
      ctx.fillStyle = g;
      ctx.strokeStyle = 'rgba(3,6,9,.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-w * .44, -h * .2);
      ctx.quadraticCurveTo(-w * .5, -h * .7, 0, -h * .78);
      ctx.quadraticCurveTo(w * .5, -h * .7, w * .43, -h * .18);
      ctx.quadraticCurveTo(0, -h * .05, -w * .44, -h * .2);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // eyes
      ctx.fillStyle = m.accent;
      ctx.shadowColor = m.accent; ctx.shadowBlur = 5;
      ellipse(ctx, -w * .1, -h * .49, 1.8, 2.8); ctx.fill();
      ellipse(ctx, w * .17, -h * .47, 1.8, 2.8); ctx.fill();
      ctx.shadowBlur = 0;
      // teeth
      ctx.fillStyle = 'rgba(255,248,232,.7)';
      poly(ctx, [[-w * .08, -h * .22], [-w * .02, -h * .28], [w * .03, -h * .22]]);
      ctx.fill();
    }
    ctx.restore();
    // hp bar
    if (m.hp < m.maxHp || m.showHp) {
      const bw = 28;
      ctx.fillStyle = 'rgba(3,6,9,.66)';
      roundRect(ctx, x - bw / 2, y - h - 10, bw, 2.8, 1.5);
      ctx.fill();
      ctx.fillStyle = m.color;
      roundRect(ctx, x - bw / 2, y - h - 10, bw * U.clamp(m.hp / m.maxHp, 0, 1), 2.8, 1.5);
      ctx.fill();
    }
  }

  function drawVectorPulse(ctx, p, time) {
    const dir = p.beamDir || 1;
    const len = Math.max(8, p.front || 0);
    const width = Math.max(12, p.beamWidth || p.size || 54);
    const fade = Math.min(1, Math.max(0, p.life) / .14);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(dir, 1);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 26;
    // Wide outer sleeve, then a white-hot core.
    const sleeve = ctx.createLinearGradient(0, 0, len, 0);
    sleeve.addColorStop(0, rgba(p.color, .04));
    sleeve.addColorStop(.55, rgba(p.color, .2));
    sleeve.addColorStop(.9, rgba(p.color, .4));
    sleeve.addColorStop(1, rgba('#f4fffc', .58));
    ctx.fillStyle = sleeve;
    roundRect(ctx, -width * .12, -width / 2, len + width * .3, width, width / 2);
    ctx.fill();
    const core = ctx.createLinearGradient(0, 0, len, 0);
    core.addColorStop(0, rgba(p.color, .15));
    core.addColorStop(.45, rgba('#d9fff8', .55));
    core.addColorStop(.92, 'rgba(255,255,255,.96)');
    core.addColorStop(1, '#ffffff');
    ctx.fillStyle = core;
    roundRect(ctx, 0, -width * .16, len, width * .32, width * .16);
    ctx.fill();
    // Direction chevrons run along the beam and sell its vector nature.
    const step = Math.max(44, width * 1.15);
    const offset = (time * 760) % step;
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = Math.max(1.2, width * .035);
    ctx.lineCap = 'round';
    for (let x = offset; x < len - 8; x += step) {
      const a = Math.min(1, (len - x) / (step * 1.5));
      if (a <= .05) continue;
      ctx.globalAlpha = fade * a * .8;
      const s = Math.min(width * .26, 13);
      ctx.beginPath();
      ctx.moveTo(x - s, -s);
      ctx.lineTo(x, 0);
      ctx.lineTo(x - s, s);
      ctx.stroke();
    }
    ctx.globalAlpha = fade;
    // Leading arrowhead.
    const tip = len + width * .16;
    const hs = width * .42;
    ctx.fillStyle = 'rgba(246,255,253,.92)';
    poly(ctx, [[tip, 0], [tip - hs, -hs * .82], [tip - hs * .55, 0], [tip - hs, hs * .82]]);
    ctx.fill();
    // Thin edge lines keep the beam readable against bright backgrounds.
    ctx.strokeStyle = rgba(p.color, .8);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -width / 2);
    ctx.lineTo(len, -width / 2);
    ctx.moveTo(0, width / 2);
    ctx.lineTo(len, width / 2);
    ctx.stroke();
    // Emitter ring at the caster.
    ctx.strokeStyle = rgba('#f4fffc', .7);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, width * .34, -1.2, 1.2);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------ 拳影 ------------------------------ */
  // v18: the Boxer's normal attack cycles through four fist shadows, so a
  // six-per-second rush reads as a combination instead of one repeated stamp:
  //   0 直拳    straight cross — broad knuckles, long pointed wake
  //   1 刺拳    jab — long thin taped piston arm, four small knuckles
  //   2 勾拳    hook — bent wrist swung in from below with a wide smear
  //   3 上勾拳  uppercut — fist tilted up, trail climbing out of the ground
  // All four keep the same glove language (dark rim, leather gradient,
  // knuckle bumps, thumb, tape, white highlight) so they still read as the
  // same fighter's fist. The variant only changes the artwork; damage, size,
  // speed and the hitbox are untouched.
  const FIST_VARIANTS = ['直拳', '刺拳', '勾拳', '上勾拳'];

  function fistKnuckle(ctx, x, y, r, color, lift) {
    ctx.fillStyle = shade(color, lift == null ? .08 : lift);
    ctx.strokeStyle = 'rgba(38,19,12,.62)';
    ctx.lineWidth = Math.max(.9, r * .17);
    ctx.beginPath();
    ctx.arc(Math.max(.01, x), Math.max(.01, y), Math.max(.01, r), 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  function drawFistShadow(ctx, p, time, variantIn) {
    const variant = Math.max(0, Math.min(3, Math.round(Number(variantIn) || 0)));
    const W = Math.max(4, (p.size || 10) * (p.visualScale || 1));
    const color = p.color || '#ffd36e';
    if (variant === 1) drawFistJab(ctx, W, color, time);
    else if (variant === 2) drawFistHook(ctx, W, color, time);
    else if (variant === 3) drawFistUppercut(ctx, W, color, time);
    else drawFistStraight(ctx, W, color, time);
  }

  // 0 · 直拳 — the original fist shadow, kept as the reference silhouette.
  function drawFistStraight(ctx, W, color, time) {
    // long speed wake behind the fist
    const wake = ctx.createLinearGradient(-W * 4.6, 0, W * .4, 0);
    wake.addColorStop(0, rgba(color, 0));
    wake.addColorStop(.55, rgba(color, .13));
    wake.addColorStop(1, rgba(color, .4));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = wake;
    poly(ctx, [
      [-W * 4.6, -W * .16], [W * .1, -W * .62], [W * .75, 0],
      [W * .1, W * .62], [-W * 4.6, W * .16]
    ]);
    ctx.fill();
    // a couple of speed streaks in the wake instead of extra solid fists
    ctx.strokeStyle = rgba(color, .3);
    ctx.lineWidth = Math.max(1, W * .06);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(-W * (2.1 + Math.abs(i) * .45), i * W * .35);
      ctx.lineTo(-W * 1.45, i * W * .22);
      ctx.stroke();
    }
    ctx.restore();
    // solid fist
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    // wrist cuff
    ctx.fillStyle = shade(color, -.55);
    ctx.strokeStyle = 'rgba(38,19,12,.65)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, -W * 1.32, -W * .52, W * .82, W * 1.04, W * .22);
    ctx.fill();
    ctx.stroke();
    // glowing fist body: narrow wrist -> broad knuckles, with a thumb bump
    const fistGrad = ctx.createLinearGradient(-W * .9, -W, W * .95, W);
    fistGrad.addColorStop(0, shade(color, .32));
    fistGrad.addColorStop(.52, color);
    fistGrad.addColorStop(1, shade(color, -.38));
    ctx.fillStyle = fistGrad;
    ctx.strokeStyle = 'rgba(38,19,12,.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-W * 1.08, -W * .34);
    ctx.quadraticCurveTo(-W * .9, -W * .8, -W * .28, -W * .9);
    ctx.quadraticCurveTo(W * .18, -W * 1.0, W * .56, -W * .72);
    ctx.quadraticCurveTo(W * .94, -W * .46, W * .94, -W * .04);
    ctx.quadraticCurveTo(W * .92, W * .36, W * .54, W * .56);
    ctx.quadraticCurveTo(W * .12, W * .78, -W * .3, W * .7);
    ctx.quadraticCurveTo(-W * .8, W * .6, -W * 1.04, W * .28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // a crease from the wrist into the knuckles makes the shape read as a
    // clenched fist rather than a rounded block
    ctx.strokeStyle = rgba(shade(color, -.45), .45);
    ctx.lineWidth = Math.max(.8, W * .035);
    ctx.beginPath();
    ctx.moveTo(-W * .62, W * .38);
    ctx.quadraticCurveTo(-W * .1, W * .12, W * .28, -W * .48);
    ctx.stroke();
    // three knuckles at the leading edge
    for (let k = -1; k <= 1; k++) fistKnuckle(ctx, W * .7, k * W * .55, W * .265, color, k === 0 ? .22 : .06);
    // thumb
    ctx.fillStyle = shade(color, -.12);
    ctx.strokeStyle = 'rgba(38,19,12,.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(W * .38, W * .72, W * .38, W * .23, .35, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // tape band + highlight
    ctx.fillStyle = 'rgba(255,247,226,.72)';
    ctx.fillRect(-W * 1.3, -W * .5, W * 1.55, W * .09);
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-W * .32, -W * .72);
    ctx.quadraticCurveTo(W * .1, -W * .92, W * .48, -W * .62);
    ctx.stroke();
    // impact ticks in front
    ctx.strokeStyle = rgba(color, .7);
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const yy = -W * .5 + i * W * .5;
      ctx.beginPath();
      ctx.moveTo(W * 1.08, yy);
      ctx.lineTo(W * 1.45 + i * 2, yy - 2);
      ctx.stroke();
    }
  }

  // 1 · 刺拳 — a straight piston: long thin taped forearm, a narrow tall fist
  // and four small knuckles stacked on the leading edge.
  function drawFistJab(ctx, W, color, time) {
    const wake = ctx.createLinearGradient(-W * 5.6, 0, W * .3, 0);
    wake.addColorStop(0, rgba(color, 0));
    wake.addColorStop(.62, rgba(color, .1));
    wake.addColorStop(1, rgba(color, .34));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = wake;
    poly(ctx, [
      [-W * 5.6, -W * .06], [-W * 1.1, -W * .34], [W * .3, -W * .46],
      [W * .3, W * .46], [-W * 1.1, W * .34], [-W * 5.6, W * .06]
    ]);
    ctx.fill();
    // two long thin speed streaks instead of a broad cone
    ctx.strokeStyle = rgba(color, .34);
    ctx.lineWidth = Math.max(1, W * .045);
    for (let i = -1; i <= 1; i += 2) {
      ctx.beginPath();
      ctx.moveTo(-W * 4.3, i * W * .2);
      ctx.lineTo(-W * 1.55, i * W * .12);
      ctx.stroke();
    }
    ctx.restore();
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    // long tapered forearm
    const armGrad = ctx.createLinearGradient(0, -W * .42, 0, W * .42);
    armGrad.addColorStop(0, shade(color, -.15));
    armGrad.addColorStop(1, shade(color, -.6));
    ctx.fillStyle = armGrad;
    ctx.strokeStyle = 'rgba(38,19,12,.62)';
    ctx.lineWidth = 1.1;
    poly(ctx, [
      [-W * 3.1, -W * .23], [-W * .95, -W * .42], [-W * .95, W * .42], [-W * 3.1, W * .23]
    ]);
    ctx.fill();
    ctx.stroke();
    // three tape rings wrapped around the forearm
    ctx.fillStyle = 'rgba(255,247,226,.55)';
    [-2.55, -2.05, -1.55].forEach((x) => {
      const half = W * (.245 + (x + 3.1) * .06);
      ctx.fillRect(x * W, -half, W * .13, half * 2);
    });
    // narrow fist body
    const fistGrad = ctx.createLinearGradient(-W * .9, -W * .85, W * .9, W * .85);
    fistGrad.addColorStop(0, shade(color, .3));
    fistGrad.addColorStop(.5, color);
    fistGrad.addColorStop(1, shade(color, -.4));
    ctx.fillStyle = fistGrad;
    ctx.strokeStyle = 'rgba(38,19,12,.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-W * 1.04, -W * .44);
    ctx.quadraticCurveTo(-W * .96, -W * .72, -W * .52, -W * .78);
    ctx.quadraticCurveTo(-W * .06, -W * .84, W * .38, -W * .78);
    ctx.quadraticCurveTo(W * .76, -W * .7, W * .8, -W * .32);
    ctx.quadraticCurveTo(W * .84, W * .06, W * .78, W * .38);
    ctx.quadraticCurveTo(W * .7, W * .74, W * .3, W * .78);
    ctx.quadraticCurveTo(-W * .2, W * .84, -W * .6, W * .76);
    ctx.quadraticCurveTo(-W * .98, W * .66, -W * 1.04, W * .4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // four small knuckles, stacked vertically
    [-.58, -.2, .2, .58].forEach((k, i) => fistKnuckle(ctx, W * .66, k * W, W * .19, color, i === 1 || i === 2 ? .2 : .02));
    // thumb pressed across the fingers
    ctx.fillStyle = shade(color, -.1);
    ctx.strokeStyle = 'rgba(38,19,12,.55)';
    ctx.lineWidth = 1.1;
    ellipse(ctx, W * .28, W * .64, W * .44, W * .15, -.2);
    ctx.fill();
    ctx.stroke();
    // crease from wrist to knuckles
    ctx.strokeStyle = rgba(shade(color, -.45), .5);
    ctx.lineWidth = Math.max(.9, W * .04);
    ctx.beginPath();
    ctx.moveTo(-W * .7, W * .28);
    ctx.quadraticCurveTo(-W * .2, W * .04, W * .18, -W * .5);
    ctx.stroke();
    // wrist tape + top highlight
    ctx.fillStyle = 'rgba(255,247,226,.7)';
    ctx.fillRect(-W * 1.02, -W * .44, W * .24, W * .88);
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-W * .3, -W * .64);
    ctx.quadraticCurveTo(W * .1, -W * .78, W * .46, -W * .58);
    ctx.stroke();
    // impact ticks in front
    ctx.strokeStyle = rgba(color, .72);
    ctx.lineWidth = 1.4;
    [-.34, 0, .34].forEach((yy) => {
      ctx.beginPath();
      ctx.moveTo(W * 1.0, yy * W);
      ctx.lineTo(W * 1.4, yy * W + 2);
      ctx.stroke();
    });
  }

  // 2 · 勾拳 — a bent wrist arriving from below, with a wide crescent smear
  // still travelling with it and three oversized knuckles.
  function drawFistHook(ctx, W, color, time) {
    // crescent smear curving up from the lower left
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(color, .22);
    ctx.lineWidth = Math.max(2, W * .34);
    ctx.beginPath();
    ctx.moveTo(-W * 2.35, W * 1.5);
    ctx.quadraticCurveTo(-W * 2.05, W * .06, -W * 1.12, -W * .6);
    ctx.stroke();
    ctx.strokeStyle = rgba(color, .4);
    ctx.lineWidth = Math.max(1, W * .1);
    ctx.beginPath();
    ctx.moveTo(-W * 2.2, W * 1.42);
    ctx.quadraticCurveTo(-W * 1.92, W * .04, -W * 1.04, -W * .64);
    ctx.stroke();
    ctx.restore();
    // hook trail behind the wrist
    ctx.strokeStyle = rgba(color, .18);
    ctx.lineWidth = Math.max(1, W * .07);
    ctx.beginPath();
    ctx.moveTo(-W * 1.9, W * 1.3);
    ctx.quadraticCurveTo(-W * 1.55, W * .5, -W * 1.35, W * .06);
    ctx.stroke();
    // the fist itself, tilted so the bent wrist points down and back
    ctx.save();
    ctx.translate(W * .2, -W * .05);
    ctx.rotate(-.34);
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    // bent wrist cuff, trailing low
    ctx.fillStyle = shade(color, -.58);
    ctx.strokeStyle = 'rgba(38,19,12,.68)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, -W * 1.5, -W * .3, W * .8, W * .74, W * .22);
    ctx.fill();
    ctx.stroke();
    // broad, chunky fist body
    const fistGrad = ctx.createLinearGradient(-W * .9, -W * .8, W * .9, W * .8);
    fistGrad.addColorStop(0, shade(color, .28));
    fistGrad.addColorStop(.5, color);
    fistGrad.addColorStop(1, shade(color, -.42));
    ctx.fillStyle = fistGrad;
    ctx.strokeStyle = 'rgba(38,19,12,.72)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, -W * .92, -W * .72, W * 1.66, W * 1.44, W * .46);
    ctx.fill();
    ctx.stroke();
    // three big knuckles
    [-.44, 0, .44].forEach((k, i) => fistKnuckle(ctx, W * .6, k * W, W * .27, color, i === 1 ? .24 : .06));
    // crease under the knuckles
    ctx.strokeStyle = rgba(shade(color, -.45), .5);
    ctx.lineWidth = Math.max(.9, W * .045);
    ctx.beginPath();
    ctx.moveTo(-W * .55, -W * .58);
    ctx.quadraticCurveTo(-W * .2, 0, -W * .55, W * .58);
    ctx.stroke();
    // thumb riding high on the inside of the hook
    ctx.fillStyle = shade(color, -.08);
    ctx.strokeStyle = 'rgba(38,19,12,.55)';
    ctx.lineWidth = 1.1;
    ellipse(ctx, -W * .12, W * .62, W * .46, W * .2, -.42);
    ctx.fill();
    ctx.stroke();
    // wrist tape + highlight along the top
    ctx.fillStyle = 'rgba(255,247,226,.68)';
    ctx.fillRect(-W * 1.0, -W * .7, W * .22, W * 1.4);
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-W * .5, -W * .62);
    ctx.quadraticCurveTo(-W * .1, -W * .82, W * .3, -W * .6);
    ctx.stroke();
    ctx.restore();
    // curved impact ticks in front of the knuckles
    ctx.strokeStyle = rgba(color, .7);
    ctx.lineWidth = 1.4;
    for (let i = -1; i <= 1; i++) {
      const a = i * .5;
      ctx.beginPath();
      ctx.moveTo(W * (1.0 + Math.cos(a) * .2), Math.sin(a) * W * .95);
      ctx.lineTo(W * (1.28 + Math.cos(a) * .2), Math.sin(a) * W * 1.25);
      ctx.stroke();
    }
  }

  // 3 · 上勾拳 — the fist is tilted up and the trail climbs with it, so the
  // shadow looks like it is rising out of the ground.
  function drawFistUppercut(ctx, W, color, time) {
    // rising wedge of displaced air
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const wake = ctx.createLinearGradient(-W * 1.5, W * 2.4, W * .7, -W * .4);
    wake.addColorStop(0, rgba(color, 0));
    wake.addColorStop(.55, rgba(color, .12));
    wake.addColorStop(1, rgba(color, .36));
    ctx.fillStyle = wake;
    ctx.beginPath();
    ctx.moveTo(-W * 1.85, W * 2.25);
    ctx.quadraticCurveTo(-W * 1.05, W * .55, -W * .1, W * .04);
    ctx.lineTo(W * .55, -W * .2);
    ctx.quadraticCurveTo(W * .24, W * .62, -W * .82, W * 1.36);
    ctx.closePath();
    ctx.fill();
    // three rising streak lines inside the wedge
    ctx.strokeStyle = rgba(color, .32);
    ctx.lineWidth = Math.max(1, W * .05);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-W * (1.5 - i * .3), W * (1.95 - i * .34));
      ctx.quadraticCurveTo(-W * (.95 - i * .16), W * (.85 - i * .16), -W * (.42 - i * .1), W * (.08 - i * .04));
      ctx.stroke();
    }
    ctx.restore();
    // the fist, rotated so the knuckles point up and forward
    ctx.save();
    ctx.translate(W * .05, -W * .1);
    ctx.rotate(-.52);
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    // wrist cuff coming from below
    ctx.fillStyle = shade(color, -.56);
    ctx.strokeStyle = 'rgba(38,19,12,.68)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, -W * 1.52, -W * .34, W * .72, W * .74, W * .2);
    ctx.fill();
    ctx.stroke();
    // wide fist body
    const fistGrad = ctx.createLinearGradient(-W * .95, -W * .7, W * .95, W * .8);
    fistGrad.addColorStop(0, shade(color, .34));
    fistGrad.addColorStop(.5, color);
    fistGrad.addColorStop(1, shade(color, -.4));
    ctx.fillStyle = fistGrad;
    ctx.strokeStyle = 'rgba(38,19,12,.72)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, -W * 1.0, -W * .64, W * 1.8, W * 1.3, W * .44);
    ctx.fill();
    ctx.stroke();
    // knuckles on the leading edge
    [-.4, 0, .4].forEach((k, i) => fistKnuckle(ctx, W * .68, k * W, W * .26, color, i === 2 ? .22 : .05));
    // crease along the fingers
    ctx.strokeStyle = rgba(shade(color, -.45), .5);
    ctx.lineWidth = Math.max(.9, W * .045);
    ctx.beginPath();
    ctx.moveTo(-W * .5, W * .46);
    ctx.quadraticCurveTo(-W * .05, W * .2, W * .34, -W * .4);
    ctx.stroke();
    // thumb tucked over the top edge
    ctx.fillStyle = shade(color, -.06);
    ctx.strokeStyle = 'rgba(38,19,12,.55)';
    ctx.lineWidth = 1.1;
    ellipse(ctx, -W * .16, -W * .6, W * .42, W * .19, -.45);
    ctx.fill();
    ctx.stroke();
    // wrist tape + highlight
    ctx.fillStyle = 'rgba(255,247,226,.7)';
    ctx.fillRect(-W * 1.06, -W * .62, W * .22, W * 1.26);
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-W * .42, -W * .68);
    ctx.quadraticCurveTo(W * .02, -W * .84, W * .42, -W * .62);
    ctx.stroke();
    ctx.restore();
    // upward motion chevrons under the fist
    ctx.strokeStyle = rgba(color, .6);
    ctx.lineWidth = 1.5;
    [[-1.2, 1.35], [-.82, 1.68], [-.46, 1.28]].forEach(([x, y]) => {
      ctx.beginPath();
      ctx.moveTo(x * W, y * W);
      ctx.lineTo((x + .2) * W, (y - .3) * W);
      ctx.stroke();
    });
    // a few sparks rising past the knuckles
    ctx.fillStyle = rgba(shade(color, .4), .85);
    [[-.9, -.95], [-1.28, -.5], [-.6, -1.22]].forEach(([x, y], i) => {
      ctx.beginPath();
      ctx.arc(x * W, y * W, Math.max(1, W * (.075 - i * .012)), 0, TAU);
      ctx.fill();
    });
    // impact star at the leading top corner
    ctx.strokeStyle = rgba(color, .75);
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const a = -.95 + i * .5;
      ctx.beginPath();
      ctx.moveTo(W * (1.0 + Math.cos(a) * .12), W * (-.45 + Math.sin(a) * .12));
      ctx.lineTo(W * (1.0 + Math.cos(a) * .46), W * (-.45 + Math.sin(a) * .46));
      ctx.stroke();
    }
  }

  // A compact version of the same four fists, used by the melee 连打 burst
  // (four overlapping fists per swing). Drawn at the origin facing +x; the
  // caller has already scaled the direction.
  function drawPunchFist(ctx, r, color, variantIn) {
    const variant = Math.max(0, Math.min(3, Math.round(Number(variantIn) || 0)));
    const c = color || '#ffd36e';
    const ink = 'rgba(35,18,12,.78)';
    const line = Math.max(1, r * .14);
    ctx.save();
    if (variant === 1) {
      // 刺拳: narrow piston fist with a taped wrist and four stacked knuckles
      ctx.fillStyle = 'rgba(48,25,18,.7)';
      roundRect(ctx, -r * 1.6, -r * .26, r * .9, r * .52, r * .16);
      ctx.fill();
      ctx.fillStyle = c;
      ctx.strokeStyle = ink;
      ctx.lineWidth = line;
      roundRect(ctx, -r * .64, -r * .8, r * 1.22, r * 1.6, r * .34);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,247,226,.55)';
      ctx.fillRect(-r * .62, -r * .8, r * .16, r * 1.6);
      for (let k = 0; k < 4; k++) fistKnuckle(ctx, r * .5, (-.54 + k * .36) * r, r * .155, c, k === 1 || k === 2 ? .18 : .02);
      ctx.fillStyle = rgba(c, .9);
      ctx.strokeStyle = 'rgba(38,19,12,.6)';
      ctx.lineWidth = Math.max(.8, r * .1);
      ctx.beginPath();
      ctx.ellipse(r * .1, r * .6, r * .32, r * .12, -.18, 0, TAU);
      ctx.fill();
      ctx.stroke();
    } else if (variant === 2) {
      // 勾拳: bent wrist and a curved smear behind the fist
      ctx.strokeStyle = rgba(c, .3);
      ctx.lineWidth = Math.max(1.5, r * .2);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 1.95, r * 1.05);
      ctx.quadraticCurveTo(-r * 1.6, r * .1, -r * 1.1, -r * .35);
      ctx.stroke();
      ctx.save();
      ctx.rotate(-.34);
      ctx.fillStyle = 'rgba(48,25,18,.7)';
      roundRect(ctx, -r * 1.5, -r * .3, r * .7, r * .66, r * .18);
      ctx.fill();
      ctx.fillStyle = c;
      ctx.strokeStyle = ink;
      ctx.lineWidth = line;
      roundRect(ctx, -r * .86, -r * .7, r * 1.5, r * 1.4, r * .42);
      ctx.fill();
      ctx.stroke();
      for (let k = -1; k <= 1; k++) fistKnuckle(ctx, r * .55, k * r * .42, r * .22, c, k === 0 ? .2 : .04);
      ctx.fillStyle = rgba(c, .9);
      ctx.strokeStyle = 'rgba(38,19,12,.6)';
      ctx.lineWidth = Math.max(.8, r * .1);
      ctx.beginPath();
      ctx.ellipse(-r * .14, r * .58, r * .36, r * .16, -.4, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,248,230,.72)';
      ctx.lineWidth = Math.max(1, r * .1);
      ctx.beginPath();
      ctx.moveTo(-r * .5, -r * .58);
      ctx.quadraticCurveTo(-r * .1, -r * .78, r * .3, -r * .56);
      ctx.stroke();
      ctx.restore();
    } else if (variant === 3) {
      // 上勾拳: tilted-up fist with rising marks
      ctx.strokeStyle = rgba(c, .36);
      ctx.lineWidth = Math.max(1, r * .12);
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(-r * (1.1 + i * .35), r * (1.4 + i * .3));
        ctx.lineTo(-r * (.8 + i * .35), r * (.95 + i * .3));
        ctx.stroke();
      }
      ctx.save();
      ctx.rotate(-.48);
      ctx.fillStyle = 'rgba(48,25,18,.7)';
      roundRect(ctx, -r * 1.5, -r * .32, r * .72, r * .64, r * .18);
      ctx.fill();
      ctx.fillStyle = c;
      ctx.strokeStyle = ink;
      ctx.lineWidth = line;
      roundRect(ctx, -r * .88, -r * .66, r * 1.56, r * 1.3, r * .4);
      ctx.fill();
      ctx.stroke();
      for (let k = -1; k <= 1; k++) fistKnuckle(ctx, r * .56, k * r * .38, r * .21, c, k === 1 ? .18 : .04);
      ctx.fillStyle = rgba(c, .9);
      ctx.strokeStyle = 'rgba(38,19,12,.6)';
      ctx.lineWidth = Math.max(.8, r * .1);
      ctx.beginPath();
      ctx.ellipse(-r * .2, -r * .58, r * .34, r * .15, -.42, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,248,230,.72)';
      ctx.lineWidth = Math.max(1, r * .1);
      ctx.beginPath();
      ctx.moveTo(-r * .4, -r * .64);
      ctx.quadraticCurveTo(-r * .02, -r * .8, r * .36, -r * .6);
      ctx.stroke();
      ctx.restore();
    } else {
      // 直拳: the original compact glove
      ctx.fillStyle = 'rgba(48,25,18,.7)';
      roundRect(ctx, -r * 1.3, -r * .5, r * .6, r * 1.0, r * .18);
      ctx.fill();
      ctx.fillStyle = c;
      ctx.strokeStyle = ink;
      ctx.lineWidth = line;
      roundRect(ctx, -r * .72, -r * .62, r * 1.32, r * 1.24, r * .36);
      ctx.fill();
      ctx.stroke();
      for (let k = -1; k <= 1; k++) fistKnuckle(ctx, r * .52, k * r * .36, r * .22, c, k === 0 ? .18 : .04);
      ctx.fillStyle = rgba(c, .9);
      ctx.strokeStyle = 'rgba(38,19,12,.6)';
      ctx.lineWidth = Math.max(.8, r * .1);
      ctx.beginPath();
      ctx.ellipse(-r * .15, r * .62, r * .32, r * .2, .35, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,248,230,.75)';
      ctx.lineWidth = Math.max(1, r * .1);
      ctx.beginPath();
      ctx.moveTo(-r * .3, -r * .48);
      ctx.quadraticCurveTo(r * .15, -r * .72, r * .5, -r * .4);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawProjectile(ctx, p, time) {
    if (!p) return;
    if (p.beam) { drawVectorPulse(ctx, p, time); return; }
    const size = p.size || 10;
    const shape = p.shape || 'orb';
    ctx.save();
    ctx.translate(p.x, p.y);
    const angle = Math.atan2(p.vy || 0, p.vx || 1);
    ctx.rotate(angle);
    // 拳影 is semi-transparent; other projectiles keep their full opacity.
    ctx.globalAlpha = p.visualAlpha == null ? 1 : Math.max(.1, Math.min(1, p.visualAlpha));
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 12;
    // common motion trail
    const trail = ctx.createLinearGradient(-size * (shape === 'knife' || shape === 'arrow' ? 6.2 : 4), 0, 0, 0);
    trail.addColorStop(0, rgba(p.color, 0));
    trail.addColorStop(1, rgba(p.color, .32));
    ctx.fillStyle = trail;
    ellipse(ctx, -size * (shape === 'knife' || shape === 'arrow' ? 3.0 : 1.8), 0, size * 2.7, size * (shape === 'knife' ? .3 : .45));
    ctx.fill();
    if (shape === 'knife') {
      // handle
      ctx.fillStyle = '#2f2730';
      ctx.fillRect(-size * 1.95, -size * .15, size * 1.0, size * .3);
      // glowing blade
      const g = ctx.createLinearGradient(-size * 1.2, 0, size * 2.7, 0);
      g.addColorStop(0, rgba(p.color, .5));
      g.addColorStop(.45, '#f2fff8');
      g.addColorStop(1, '#ffffff');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-size * .82, -size * .3);
      ctx.lineTo(size * 1.6, -size * .46);
      ctx.lineTo(size * 2.85, 0);
      ctx.lineTo(size * 1.6, size * .32);
      ctx.lineTo(-size * .82, size * .26);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = rgba(p.color, .8);
      ctx.fillRect(-size * .98, -size * .38, size * .2, size * .76);
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.moveTo(-size * .35, -size * .18);
      ctx.lineTo(size * 2.15, -size * .06);
      ctx.stroke();
    } else if (shape === 'shuriken') {
      const spin = time * 10 + (p.seed || 0);
      ctx.rotate(spin);
      ctx.fillStyle = '#dbe9e8';
      ctx.strokeStyle = rgba(p.color, .8);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        const rad = i % 2 === 0 ? size * 1.15 : size * .48;
        const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(0, 0, size * .24, 0, Math.PI * 2); ctx.fill();
    } else if (shape === 'arrow') {
      ctx.strokeStyle = '#dff6e7';
      ctx.lineWidth = Math.max(1.4, size * .16);
      ctx.beginPath();
      ctx.moveTo(-size * 2.6, 0); ctx.lineTo(size * 1.2, 0); ctx.stroke();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(size * 1.9, 0); ctx.lineTo(size * 1.0, -size * .48); ctx.lineTo(size * 1.0, size * .48);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.fillRect(-size * 2.3, -size * .45, size * .3, size * .9);
    } else if (shape === 'vector') {
      // 矢量射线: a long, thin vector needle with a white-hot head and three
      // measurement ticks. The trail is deliberately straight, not smoky.
      const len = size * 8.2;
      const g = ctx.createLinearGradient(-len, 0, size * 1.4, 0);
      g.addColorStop(0, rgba(p.color, 0));
      g.addColorStop(.32, rgba(p.color, .18));
      g.addColorStop(.72, rgba(p.color, .55));
      g.addColorStop(.94, 'rgba(240,255,252,.95)');
      g.addColorStop(1, '#ffffff');
      ctx.fillStyle = g;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 18;
      roundRect(ctx, -len, -size * .28, len + size * .5, size * .56, size * .28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = Math.max(1, size * .12);
      ctx.beginPath();
      ctx.moveTo(-len * .82, 0);
      ctx.lineTo(size * .7, 0);
      ctx.stroke();
      // Arrowhead and fins.
      ctx.fillStyle = '#f4fffc';
      ctx.beginPath();
      ctx.moveTo(size * 1.8, 0);
      ctx.lineTo(size * .8, -size * .62);
      ctx.lineTo(size * 1.05, 0);
      ctx.lineTo(size * .8, size * .62);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = rgba(p.color, .8);
      ctx.beginPath();
      ctx.moveTo(-len * .15, -size * .34);
      ctx.lineTo(-len * .35, -size * .8);
      ctx.lineTo(-len * .45, -size * .3);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-len * .15, size * .34);
      ctx.lineTo(-len * .35, size * .8);
      ctx.lineTo(-len * .45, size * .3);
      ctx.closePath();
      ctx.fill();
      // Measurement ticks along the shaft.
      ctx.strokeStyle = rgba(p.color, .7);
      ctx.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        const tx = -len * .22 * i;
        ctx.beginPath();
        ctx.moveTo(tx, -size * .34);
        ctx.lineTo(tx, size * .34);
        ctx.stroke();
      }
      if (p.turned) {
        ctx.strokeStyle = rgba('#f4fffc', .75);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-len * .1, -size * 1.1);
        ctx.lineTo(size * 1.2, 0);
        ctx.lineTo(-len * .1, size * 1.1);
        ctx.stroke();
      }
    } else if (shape === 'star') {
      ctx.rotate(time * 5 + (p.seed || 0));
      ctx.fillStyle = '#fffbea';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        const rad = i % 2 === 0 ? size * 1.15 : size * .25;
        const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba(p.color, .9); ctx.lineWidth = 1; ctx.stroke();
    } else if (shape === 'feces') {
      // Irregular brown lumps with a toxic green rim.
      const wobble = time * 4 + (p.seed || 0);
      const toxic = size >= 20;
      ctx.shadowColor = toxic ? '#b7ff4a' : '#9acd32';
      ctx.shadowBlur = 10;
      ctx.fillStyle = toxic ? '#4f7a22' : '#6b4222';
      ctx.strokeStyle = toxic ? '#243d10' : '#3a2414';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 1.15, size * .86, 0, 0, TAU);
      ctx.fill(); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = i * 1.57 + wobble * .15;
        const bx = Math.cos(a) * size * .58;
        const by = Math.sin(a) * size * .38;
        ctx.fillStyle = toxic ? (i % 2 ? '#6fa832' : '#3f641b') : (i % 2 ? '#80512a' : '#5a351d');
        ctx.beginPath();
        ctx.ellipse(bx, by, size * .44, size * .28, a, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(183,255,74,.75)';
      for (let i = 0; i < 3; i++) {
        const sx = -size * .3 + i * size * .35;
        const sy = -size * .55 - Math.sin(wobble + i) * 4;
        ctx.beginPath(); ctx.arc(sx, sy, Math.max(1.2, size * .1), 0, TAU); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(183,255,74,.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-size * .4, size * .65); ctx.quadraticCurveTo(-size * .55, size * .95, -size * .3, size * 1.1);
      ctx.stroke();
    } else if (shape === 'laser') {
      // A thick, fast beam. The trailing glow sells the speed.
      const len = size * 8.5;
      const beam = ctx.createLinearGradient(-len, 0, size * 1.4, 0);
      beam.addColorStop(0, 'rgba(183,255,74,0)');
      beam.addColorStop(.18, 'rgba(183,255,74,.32)');
      beam.addColorStop(.8, 'rgba(220,255,150,.9)');
      beam.addColorStop(1, '#ffffff');
      ctx.fillStyle = beam;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.roundRect(-len, -size * .52, len + size * .5, size * 1.04, size * .5);
      ctx.fill();
      ctx.shadowBlur = 8;
      ctx.fillStyle = 'rgba(255,255,255,.72)';
      ctx.fillRect(-len * .55, -size * .15, len * .45, size * .3);
      ctx.fillStyle = 'rgba(183,255,74,.55)';
      ctx.beginPath();
      ctx.arc(size * .1, 0, size * .42, 0, TAU);
      ctx.fill();
    } else if (shape === 'wave') {
      // 海啸斩: a wall of dark water with a burning crest. The tall, layered
      // silhouette is what makes it read as a tsunami instead of a big orb.
      const H = size * 2.55;
      const L = size * 1.5;
      const body = ctx.createLinearGradient(-L * .4, -H, L, H);
      body.addColorStop(0, 'rgba(38,24,26,.15)');
      body.addColorStop(.28, 'rgba(92,38,34,.92)');
      body.addColorStop(.62, rgba(p.color, .92));
      body.addColorStop(.86, 'rgba(255,226,196,.95)');
      body.addColorStop(1, '#fff6ea');
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 24;
      ctx.fillStyle = body;
      ctx.strokeStyle = 'rgba(255,224,190,.8)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-L * .55, -H);
      ctx.bezierCurveTo(L * .55, -H * 1.04, L * 1.12, -H * .48, L * .92, -H * .08);
      ctx.bezierCurveTo(L * 1.12, H * .48, L * .55, H * 1.04, -L * .55, H);
      ctx.bezierCurveTo(L * .16, H * .45, L * .16, -H * .45, -L * .55, -H);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // inner crest line
      ctx.shadowBlur = 10;
      ctx.strokeStyle = 'rgba(255,250,235,.9)';
      ctx.lineWidth = Math.max(1.4, size * .075);
      ctx.beginPath();
      ctx.moveTo(-L * .15, -H * .62);
      ctx.bezierCurveTo(L * .6, -H * .62, L * .72, -H * .2, L * .62, 0);
      ctx.bezierCurveTo(L * .72, H * .2, L * .6, H * .62, -L * .15, H * .62);
      ctx.stroke();
      // spray / foam
      ctx.shadowBlur = 6;
      ctx.fillStyle = 'rgba(255,246,230,.85)';
      for (let i = 0; i < 6; i++) {
        const sy = -H * .8 + (i / 5) * H * 1.6;
        const sx = L * (.58 + Math.sin(time * 7 + i * 1.7 + (p.seed || 0)) * .18);
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1, size * (.07 + (i % 3) * .035)), 0, TAU);
        ctx.fill();
      }
      // trailing streaks behind the wall
      ctx.strokeStyle = rgba(p.color, .36);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 4; i++) {
        const sy = -H * .55 + i * H * .38;
        ctx.beginPath();
        ctx.moveTo(-L * (.5 + i * .26), sy);
        ctx.lineTo(-L * (1.5 + i * .5), sy + Math.sin(time * 3 + i) * 4);
        ctx.stroke();
      }
    } else if (shape === 'qi') {
      // v19: 剑气 / 波塞冬之潮. A crescent of compressed water with a
      // white-hot leading edge and a few streaks trailing off the spine. The
      // same drawing serves the small 水花刀 bolts and the giant ultimate —
      // only `size` changes.
      const H = size * 1.18;
      const L = size * .72;
      const body = ctx.createLinearGradient(-L * .9, 0, L * 1.15, 0);
      body.addColorStop(0, rgba(p.color, 0));
      body.addColorStop(.34, rgba(p.color, .45));
      body.addColorStop(.72, rgba(p.color, .92));
      body.addColorStop(.92, 'rgba(240,255,255,.95)');
      body.addColorStop(1, '#ffffff');
      ctx.fillStyle = body;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 14 + size * .22;
      ctx.beginPath();
      ctx.moveTo(-L * .85, -H);
      ctx.bezierCurveTo(L * .35, -H * .94, L * 1.05, -H * .42, L * 1.18, 0);
      ctx.bezierCurveTo(L * 1.05, H * .42, L * .35, H * .94, -L * .85, H);
      ctx.bezierCurveTo(L * .06, H * .44, L * .06, -H * .44, -L * .85, -H);
      ctx.closePath();
      ctx.fill();
      // inner water line
      ctx.shadowBlur = 8;
      ctx.strokeStyle = rgba('#f2ffff', .8);
      ctx.lineWidth = Math.max(1.2, size * .06);
      ctx.beginPath();
      ctx.moveTo(-L * .5, -H * .62);
      ctx.bezierCurveTo(L * .42, -H * .6, L * .72, -H * .22, L * .82, 0);
      ctx.stroke();
      ctx.strokeStyle = rgba(p.color, .55);
      ctx.lineWidth = Math.max(1, size * .045);
      ctx.beginPath();
      ctx.moveTo(-L * .95, -H * .34);
      ctx.bezierCurveTo(L * .1, -H * .3, L * .1, H * .3, -L * .95, H * .34);
      ctx.stroke();
      // spray off the crest
      ctx.shadowBlur = 5;
      ctx.fillStyle = rgba('#f4ffff', .8);
      for (let i = 0; i < 4; i++) {
        const sy = -H * .74 + (i / 3) * H * 1.48;
        const sx = L * (.55 + Math.sin(time * 8 + i * 1.6 + (p.seed || 0)) * .2);
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(.8, size * (.05 + (i % 2) * .04)), 0, TAU);
        ctx.fill();
      }
      // streaks left in the water behind the edge
      ctx.strokeStyle = rgba(p.color, .4);
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        const sy = -H * .5 + i * H * .5;
        ctx.beginPath();
        ctx.moveTo(-L * (.9 + i * .3), sy);
        ctx.lineTo(-L * (2.1 + i * .5), sy + Math.sin(time * 3.2 + i) * 4);
        ctx.stroke();
      }
    } else if (shape === 'meteor') {
      // v21: 福音's meteors. A white-hot core, a gold-orange crown of spikes
      // and a long flame wake; the wake points away from the travel direction.
      const spin = time * 6.5 + (p.seed || 0);
      const glow = ctx.createRadialGradient(-size * .2, 0, 1, 0, 0, size * 2.1);
      glow.addColorStop(0, 'rgba(255,255,240,.98)');
      glow.addColorStop(.3, rgba(p.color, .95));
      glow.addColorStop(1, rgba(p.color, 0));
      ctx.fillStyle = glow;
      ellipse(ctx, 0, 0, size * 2.1, size * 1.15);
      ctx.fill();
      // flame wake
      const wake = ctx.createLinearGradient(-size * 5.4, 0, -size * .4, 0);
      wake.addColorStop(0, rgba(p.color, 0));
      wake.addColorStop(.55, rgba(p.color, .38));
      wake.addColorStop(1, 'rgba(255,246,210,.85)');
      ctx.fillStyle = wake;
      ctx.beginPath();
      ctx.moveTo(-size * .2, -size * .55);
      ctx.quadraticCurveTo(-size * 2.2, -size * .8, -size * 5.2, 0);
      ctx.quadraticCurveTo(-size * 2.2, size * .8, -size * .2, size * .55);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.rotate(spin * .35);
      ctx.fillStyle = 'rgba(255,248,220,.98)';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * TAU;
        const rad = i % 2 === 0 ? size * 1.35 : size * .62;
        const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = rgba(p.color, .9);
      ctx.beginPath(); ctx.arc(0, 0, size * .55, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = rgba('#fff7d8', .9);
      ctx.lineWidth = Math.max(.8, size * .06);
      ctx.beginPath();
      ctx.moveTo(-size * .5, 0); ctx.lineTo(size * .8, 0);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,220,140,.85)';
      for (let i = 0; i < 3; i++) {
        const px = -size * (1.4 + i * .8);
        const py = Math.sin(time * 14 + i * 2 + (p.seed || 0)) * size * .5;
        ctx.fillRect(px, py, 1.2, 1.2);
      }
    } else if (shape === 'knight') {
      // v21: 圣骑士 / 血色军团. A small charging rider: horse body, legs,
      // lance, shield and a banner. The engine only changes colour and count.
      const blood = p.color === '#ff5a56';
      const plate = blood ? '#5a1217' : '#d9d2bb';
      const cloth = blood ? '#b51f2a' : p.color;
      ctx.save();
      // speed wake
      const wake = ctx.createLinearGradient(-size * 3.2, 0, -size * .2, 0);
      wake.addColorStop(0, rgba(cloth, 0));
      wake.addColorStop(1, rgba(cloth, .45));
      ctx.fillStyle = wake;
      ctx.beginPath();
      ctx.moveTo(-size * 3.2, -size * .3);
      ctx.lineTo(-size * .2, -size * .12);
      ctx.lineTo(-size * .2, size * .18);
      ctx.lineTo(-size * 3.2, size * .1);
      ctx.closePath();
      ctx.fill();
      // horse body
      ctx.fillStyle = plate;
      ctx.strokeStyle = 'rgba(20,10,8,.6)';
      ctx.lineWidth = .9;
      ctx.beginPath();
      ctx.ellipse(-size * .08, 0, size * .86, size * .38, -.05, 0, TAU);
      ctx.fill(); ctx.stroke();
      // horse head / neck
      ctx.beginPath();
      ctx.moveTo(size * .5, -size * .18);
      ctx.lineTo(size * 1.02, -size * .48);
      ctx.lineTo(size * 1.2, -size * .36);
      ctx.lineTo(size * .78, size * .02);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // legs
      ctx.strokeStyle = plate;
      ctx.lineWidth = Math.max(1.3, size * .1);
      for (let i = 0; i < 4; i++) {
        const lx = -size * .5 + i * size * .36;
        const lift = Math.sin(time * 12 + i * 1.7) * size * .12;
        ctx.beginPath();
        ctx.moveTo(lx, size * .18);
        ctx.lineTo(lx + size * .12, size * .62 + lift);
        ctx.stroke();
      }
      // rider torso
      ctx.fillStyle = blood ? '#2b080b' : '#4a4034';
      ctx.beginPath();
      ctx.moveTo(-size * .28, -size * .28);
      ctx.lineTo(size * .22, -size * .32);
      ctx.lineTo(size * .3, -size * .02);
      ctx.lineTo(-size * .22, size * .02);
      ctx.closePath(); ctx.fill();
      // rider head / helm
      ctx.fillStyle = plate;
      ctx.beginPath(); ctx.arc(size * .02, -size * .52, size * .2, 0, TAU); ctx.fill();
      ctx.fillStyle = blood ? '#ffcf6e' : '#f4e7b0';
      ctx.fillRect(-size * .04, -size * .55, size * .22, size * .05);
      // banner
      ctx.strokeStyle = '#3c2a1c';
      ctx.lineWidth = Math.max(1, size * .055);
      ctx.beginPath(); ctx.moveTo(-size * .4, -size * .28); ctx.lineTo(-size * .4, -size * .95); ctx.stroke();
      ctx.fillStyle = cloth;
      ctx.beginPath();
      ctx.moveTo(-size * .4, -size * .9);
      ctx.lineTo(-size * .02, -size * .82);
      ctx.lineTo(-size * .4, -size * .58);
      ctx.closePath(); ctx.fill();
      // shield
      ctx.fillStyle = blood ? '#8d2f32' : '#e8dfc8';
      ctx.beginPath();
      ctx.moveTo(size * .38, -size * .12);
      ctx.lineTo(size * .66, -size * .2);
      ctx.lineTo(size * .72, size * .1);
      ctx.lineTo(size * .45, size * .18);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba('#ffcf6e', .75); ctx.lineWidth = .8; ctx.stroke();
      // lance
      ctx.strokeStyle = '#d9c49a';
      ctx.lineWidth = Math.max(1.2, size * .07);
      ctx.beginPath();
      ctx.moveTo(-size * .1, -size * .38);
      ctx.lineTo(size * 1.55, -size * .56);
      ctx.stroke();
      ctx.fillStyle = '#f4e7b0';
      ctx.beginPath();
      ctx.moveTo(size * 1.65, -size * .6);
      ctx.lineTo(size * 1.35, -size * .68);
      ctx.lineTo(size * 1.4, -size * .46);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    } else if (shape === 'fist') {
      // v18: four rotating fist shadows. drawFistShadow picks the
      // silhouette from the variant the engine cycled for this punch; a
      // projectile without one falls back to the 直拳 original.
      drawFistShadow(ctx, p, time, p.fistVariant);
    } else {
      const g = ctx.createRadialGradient(-size * .2, -size * .2, 1, 0, 0, size);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(.25, shade(p.color, .3));
      g.addColorStop(1, rgba(p.color, .08));
      ctx.fillStyle = g;
      ellipse(ctx, 0, 0, size, size * .55);
      ctx.fill();
      ctx.strokeStyle = rgba(p.color, .8);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-size * 2, 0);
      ctx.lineTo(-size * .8, -size * .1);
      ctx.stroke();
      ctx.fillStyle = rgba(shade(p.color, .35), .75);
      for (let i = 0; i < 3; i++) {
        const px = -size * (1.2 + i * .7);
        const py = Math.sin(time * 9 + i) * size * .5;
        ctx.fillRect(px, py, 1.5, 1.5);
      }
    }
    ctx.restore();
  }

  function drawOrbit(ctx, orbit, time) {
    if (!orbit) return;
    const count = Math.max(1, orbit.count || 1);
    const alive = orbit.alive;
    let remaining = 0;
    for (let i = 0; i < count; i++) if (i >= (orbit.launched || 0) && (!alive || alive[i] !== false)) remaining++;
    if (!remaining) return;
    const radius = orbit.radius || 64;
    const color = orbit.color || '#d8ff5f';
    const size = orbit.size || 8;
    ctx.save();
    ctx.translate(orbit.x, orbit.y);
    ctx.strokeStyle = rgba(color, .14);
    ctx.lineWidth = 1;
    ellipse(ctx, 0, 0, radius, radius * .55);
    ctx.stroke();
    // v21: 福音's orbiting meteors. A bright ring and one small flaming
    // meteor per slot; the tangent is the direction they launch in.
    if (orbit.gospel) {
      ctx.strokeStyle = rgba(color, .32);
      ctx.lineWidth = 1.4;
      ellipse(ctx, 0, 0, radius * 1.04, radius * .58);
      ctx.stroke();
      for (let i = 0; i < count; i++) {
        if (orbit.alive && orbit.alive[i] === false) continue;
        const a = (orbit.startAngle || -Math.PI / 2) + (i / count) * Math.PI * 2 + time * 3.4;
        const x = Math.cos(a) * radius;
        const y = Math.sin(a) * radius * .55;
        const tx = -Math.sin(a), ty = Math.cos(a) * .55;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(ty, tx));
        const g = ctx.createRadialGradient(0, 0, 1, 0, 0, size * 2);
        g.addColorStop(0, 'rgba(255,255,240,.98)');
        g.addColorStop(.45, rgba(color, .7));
        g.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = g;
        ellipse(ctx, -size * .4, 0, size * 1.8, size * .9);
        ctx.fill();
        ctx.fillStyle = '#fff8e4';
        ctx.beginPath(); ctx.arc(0, 0, size * .44, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      return;
    }
    for (let i = 0; i < count; i++) {
      if (i < (orbit.launched || 0)) continue;
      if (alive && alive[i] === false) continue;
      const a = (orbit.startAngle || -Math.PI / 2) + (i / count) * Math.PI * 2 + time * 1.6;
      const x = Math.cos(a) * radius;
      const y = Math.sin(a) * radius * .55;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + Math.PI / 2);
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#f2fff8';
      ctx.beginPath();
      ctx.moveTo(-size * .55, -size * .42);
      ctx.lineTo(size * 2.05, -size * .48);
      ctx.lineTo(size * 2.78, 0);
      ctx.lineTo(size * 2.05, size * .46);
      ctx.lineTo(-size * .55, size * .36);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = rgba(color, .9);
      ctx.fillRect(-size * 1.02, -size * .2, size * .48, size * .4);
      ctx.restore();
    }
    ctx.restore();
  }

  // v21: 圣井. A circular well-head with a vertical column of light the width
  // of the well. 无能上帝's beam gets red sparks and a darker core.
  function drawHolyWell(ctx, z, time) {
    const k = U.clamp(z.life / (z.maxLife || 1), 0, 1);
    const pulse = .5 + .5 * Math.sin(time * 3.2 + (z.seed || 0));
    const r = z.visualR || z.r || 46;
    const height = z.height || 640;
    const color = z.color || '#ffd36e';
    const hostile = (Number(z.damage) || 0) > 0;
    ctx.save();
    ctx.translate(z.x, z.y);
    // ground well-head
    const grad = ctx.createRadialGradient(0, 0, r * .1, 0, 0, r * 1.1);
    grad.addColorStop(0, rgba(color, .2 + pulse * .1));
    grad.addColorStop(.7, rgba(color, .08));
    grad.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = grad;
    ellipse(ctx, 0, -2, r * 1.18, r * .38);
    ctx.fill();
    ctx.strokeStyle = rgba(color, .6 + pulse * .25);
    ctx.lineWidth = 1.8;
    ellipse(ctx, 0, -3, r, r * .3);
    ctx.stroke();
    ellipse(ctx, 0, -3, r * .72, r * .2);
    ctx.stroke();
    // vertical column
    const col = ctx.createLinearGradient(0, -height, 0, 0);
    col.addColorStop(0, rgba(color, 0));
    col.addColorStop(.22, rgba(color, .1 + pulse * .05));
    col.addColorStop(.72, rgba(color, .22 + pulse * .1));
    col.addColorStop(.96, rgba('#fff6d8', .28));
    col.addColorStop(1, rgba(color, .05));
    ctx.fillStyle = col;
    ctx.fillRect(-r, -height, r * 2, height);
    // bright core
    const core = ctx.createLinearGradient(0, -height, 0, 0);
    core.addColorStop(0, rgba('#fff8e4', 0));
    core.addColorStop(.5, rgba('#fff8e4', .2 + pulse * .06));
    core.addColorStop(1, rgba('#fff8e4', .38));
    ctx.fillStyle = core;
    ctx.fillRect(-r * .32, -height, r * .64, height);
    // edge rays
    ctx.strokeStyle = rgba('#fff4cf', .3 + pulse * .14);
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const x = -r + (i + .5) * (r * 2 / 3);
      ctx.beginPath();
      ctx.moveTo(x, -height * .98);
      ctx.lineTo(x, -3);
      ctx.stroke();
    }
    // rising motes / hostile red
    for (let i = 0; i < 7; i++) {
      const a = time * .6 + i * 1.7;
      const rise = ((time * (hostile ? 42 : 26) + i * 30) % height);
      ctx.globalAlpha = (1 - rise / height) * .65;
      ctx.fillStyle = hostile ? (i % 2 ? '#ff6d5a' : color) : '#fff6d8';
      const xx = Math.cos(a) * r * .72;
      ctx.fillRect(xx, -rise - 4, 1.6, 3.2);
    }
    // cross sigil floating above the well
    ctx.globalAlpha = .55 + pulse * .2;
    ctx.strokeStyle = rgba(color, .9);
    ctx.lineWidth = Math.max(1.2, r * .055);
    ctx.beginPath();
    ctx.moveTo(0, -height * .28);
    ctx.lineTo(0, -height * .12);
    ctx.moveTo(-r * .55, -height * .22);
    ctx.lineTo(r * .55, -height * .22);
    ctx.stroke();
    ctx.restore();
  }

  function drawZone(ctx, z, time) {
    if (!z) return;
    if (z.kind === 'holyWell') { drawHolyWell(ctx, z, time); return; }
    const k = U.clamp(z.life / (z.maxLife || 1), 0, 1);
    const pulse = .5 + .5 * Math.sin(time * 4 + (z.seed || 0));
    ctx.save();
    ctx.translate(z.x, z.y);
    const r = z.visualR || z.r;
    // ground ellipse
    const grad = ctx.createRadialGradient(0, 0, r * .15, 0, 0, r);
    grad.addColorStop(0, rgba(z.color, .14 + pulse * .06));
    grad.addColorStop(.65, rgba(z.color, .05));
    grad.addColorStop(1, rgba(z.color, 0));
    ctx.fillStyle = grad;
    ellipse(ctx, 0, -2, r, r * .34);
    ctx.fill();
    ctx.strokeStyle = rgba(z.color, .28 + pulse * .2);
    ctx.lineWidth = 1.4;
    ellipse(ctx, 0, -3, r * (.72 + pulse * .04), r * .23);
    ctx.stroke();
    ellipse(ctx, 0, -3, r, r * .34);
    ctx.stroke();
    // runes
    ctx.fillStyle = rgba(z.color, .45);
    for (let i = 0; i < 5; i++) {
      const a = time * .45 + i * TAU / 5;
      const rx = Math.cos(a) * r * .62;
      const ry = -3 + Math.sin(a) * r * .2;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(a);
      ctx.globalAlpha = .25 + k * .3;
      poly(ctx, [[0, -4], [2.5, 0], [0, 4], [-2.5, 0]]);
      ctx.fill();
      ctx.restore();
    }
    // rising wisps
    for (let i = 0; i < 3; i++) {
      const a = time * .8 + i * 2.1 + (z.seed || 0);
      const rise = ((time * 14 + i * 20) % 40);
      ctx.globalAlpha = (1 - rise / 40) * .35 * k;
      ctx.fillStyle = z.color;
      ellipse(ctx, Math.cos(a) * r * .35, -rise - 6, 2, 4);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ------------------------------- portraits ------------------------------- */
  function paintPortrait(canvas, char, opts) {
    if (!canvas || !char) return;
    opts = opts || {};
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const cw = Math.max(24, Math.round(opts.width || rect.width || canvas.clientWidth || 64));
    const ch = Math.max(24, Math.round(opts.height || rect.height || canvas.clientHeight || 64));
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const bg = ctx.createLinearGradient(0, 0, cw, ch);
    bg.addColorStop(0, '#0b1015');
    bg.addColorStop(1, mix('#0b1015', char.color || '#7ee7d3', .13));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);
    // dot texture
    ctx.fillStyle = 'rgba(255,255,255,.075)';
    for (let y = 7; y < ch; y += 11) for (let x = 6; x < cw; x += 12) ctx.fillRect(x, y, 1, 1);
    // halo
    const halo = ctx.createRadialGradient(cw * .5, ch * .33, 2, cw * .5, ch * .38, cw * .55);
    halo.addColorStop(0, rgba(char.accent || char.color, .2));
    halo.addColorStop(1, rgba(char.accent || char.color, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, cw, ch);
    // giant watermark glyph
    ctx.save();
    ctx.globalAlpha = .085;
    ctx.fillStyle = char.color || '#fff';
    ctx.font = `700 ${Math.min(cw, ch) * .9}px "Bahnschrift", "Microsoft YaHei UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((char.name || '?').slice(0, 1), cw * .54, ch * .53);
    ctx.restore();
    // halo rings
    ctx.strokeStyle = rgba(char.accent || '#d8ff5f', .13);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cw * .5, ch * .5, cw * .36, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(cw * .5, ch * .5, cw * .44, 0, TAU); ctx.stroke();
    // floor glow
    const floor = ch * .9;
    const fg = ctx.createLinearGradient(0, floor, 0, ch);
    fg.addColorStop(0, rgba(char.color, .16));
    fg.addColorStop(1, 'rgba(2,5,8,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, floor - 6, cw, ch - floor + 6);
    ctx.strokeStyle = rgba(char.accent, .25);
    ctx.beginPath(); ctx.moveTo(cw * .16, floor); ctx.lineTo(cw * .84, floor); ctx.stroke();
    // body bust: reflect the designer's body size without letting small
    // characters look lost in the card.
    const sizeScale = 1.04 + (Number(char.size) - 28) / 48 * .36;
    const h = ch * (opts.bust === false ? .7 : 1.34) * sizeScale;
    const w = h / 1.35;
    const synthetic = {
      x: cw * .5, y: ch * (opts.bust === false ? .96 : 1.16), w, h,
      facing: 1, grounded: true, vx: 0, action: 'idle', actionTime: 0,
      animSeed: 0, hp: 1, maxHp: 1, shield: 0, dead: false, alpha: 1,
      awaken: !!char.awakened
    };
    drawFighter(ctx, char, synthetic, performance.now() / 1000, { showRelics: !!opts.relics, showName: false });
    if (opts.label !== false) {
      ctx.save();
      ctx.fillStyle = 'rgba(7,11,14,.72)';
      ctx.fillRect(0, ch - Math.max(16, ch * .16), cw, Math.max(16, ch * .16));
      ctx.fillStyle = rgba(char.accent || '#d8ff5f', .9);
      ctx.font = `600 ${Math.max(7, Math.min(10, cw * .105))}px "Cascadia Code", Consolas, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText((char.handle || 'FIGHTER').toUpperCase(), cw * .08, ch - Math.max(8, ch * .08));
      ctx.restore();
    }
  }

  function paintArenaPreview(canvas, project, arena, opts) {
    if (!canvas || !arena) return;
    opts = opts || {};
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const cw = Math.max(40, Math.round(opts.width || rect.width || canvas.clientWidth || 320));
    const ch = Math.max(30, Math.round(opts.height || rect.height || canvas.clientHeight || 160));
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStage(ctx, project, arena, {
      viewW: cw, viewH: ch, time: opts.time == null ? performance.now() / 1000 : opts.time,
      mini: true, pad: 0, showSpawns: false, game: false
    });
  }

  function paintFighterThumb(canvas, project, char, opts) {
    paintPortrait(canvas, char, opts);
  }

  /* ------------------------------ cinematic ------------------------------ */
  // The slow-motion close-up only darkens the battlefield (background and
  // terrain). Fighters and projectiles are drawn after this overlay, so the
  // triggering character and their skill keep their exact colours.
  function drawCinematicDim(ctx, w, h, intensity) {
    const k = Math.max(0, Math.min(1, intensity == null ? 1 : intensity));
    if (k <= .01) return;
    ctx.save();
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgba(2,5,10,${.32 * k})`);
    g.addColorStop(.52, `rgba(3,8,14,${.24 * k})`);
    g.addColorStop(1, `rgba(1,3,7,${.38 * k})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const v = ctx.createRadialGradient(w * .5, h * .5, Math.min(w, h) * .22, w * .5, h * .5, Math.max(w, h) * .72);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(0,0,0,${.22 * k})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function cinematicIntensity(entry) {
    const remaining = Math.max(0, Math.min(1, Number(entry && entry.remaining) || 0));
    const age = 1 - remaining;
    const fadeIn = Math.max(0, Math.min(1, age / .1));
    const fadeOut = Math.max(0, Math.min(1, remaining / .28));
    return fadeIn * fadeOut;
  }

  // Bright aura behind the highlighted fighter. The body itself is untouched.
  function drawCinematicAura(ctx, f, time, entry, layer) {
    if (!f || !entry) return;
    const k = cinematicIntensity(entry);
    if (k <= .01) return;
    const color = entry.color || (f.char && f.char.accent) || '#d8ff5f';
    const cx = f.x;
    const cy = f.y - f.h * .52;
    const acc = (f.char && f.char.accent) || color;
    if (layer === 'back') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = .5 + .5 * Math.sin(time * 5.2);
      // vertical light column
      const beam = ctx.createLinearGradient(cx, f.y + 4, cx, f.y - f.h * 3.4);
      beam.addColorStop(0, rgba(color, 0));
      beam.addColorStop(.32, rgba(color, .16 * k));
      beam.addColorStop(.75, rgba(color, .06 * k));
      beam.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(cx - f.w * .28, f.y + 4);
      ctx.lineTo(cx + f.w * .28, f.y + 4);
      ctx.lineTo(cx + f.w * .95, f.y - f.h * 3.4);
      ctx.lineTo(cx - f.w * .95, f.y - f.h * 3.4);
      ctx.closePath();
      ctx.fill();
      // radial halo
      const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, f.h * 2.1);
      halo.addColorStop(0, rgba(color, .32 * k));
      halo.addColorStop(.36, rgba(color, .16 * k));
      halo.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = halo;
      ellipse(ctx, cx, cy, f.h * 2.1, f.h * 1.8);
      ctx.fill();
      // rotating stage rays
      ctx.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const a = time * .6 + i * TAU / 12;
        const inner = f.h * (.75 + .08 * Math.sin(time * 3 + i));
        const outer = inner + f.h * (.35 + pulse * .22);
        ctx.strokeStyle = rgba(acc, (.13 + .1 * pulse) * k);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
        ctx.stroke();
      }
      // dashed ring on the floor
      ctx.strokeStyle = rgba(color, .55 * k);
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 9]);
      ctx.lineDashOffset = -time * 46;
      ellipse(ctx, cx, f.y + 2, f.w * 1.05, f.h * .15);
      ctx.stroke();
      ctx.setLineDash([]);
      // kind-specific flourishes
      if (entry.kind === 'blink') {
        ctx.lineWidth = 2.2;
        for (let i = 0; i < 5; i++) {
          const yy = cy + (i - 2) * f.h * .18;
          const dir = f.facing || 1;
          ctx.strokeStyle = rgba(color, (.42 - i * .05) * k);
          ctx.beginPath();
          ctx.moveTo(cx - dir * f.w * .55, yy);
          ctx.lineTo(cx - dir * (f.w * .55 + f.w * (2.1 + i * .5)), yy);
          ctx.stroke();
        }
        // a bright leading streak at the body's centre
        ctx.strokeStyle = rgba(color, .65 * k);
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx - (f.facing || 1) * f.w * .6, cy);
        ctx.lineTo(cx - (f.facing || 1) * f.w * 3.4, cy);
        ctx.stroke();
      } else if (entry.kind === 'skill') {
        ctx.strokeStyle = rgba(color, .38 * k);
        ctx.lineWidth = 1.3;
        ctx.setLineDash([3, 6]);
        ctx.lineDashOffset = time * 34;
        ellipse(ctx, cx, f.y + 3, f.w * 1.4, f.h * .21);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let i = 0; i < 6; i++) {
          const a = -time * .9 + i * TAU / 6;
          const sx = cx + Math.cos(a) * f.w * 1.1;
          const sy = f.y + Math.sin(a) * f.h * .16;
          ctx.fillStyle = rgba(acc, .65 * k);
          poly(ctx, [[sx, sy - 4], [sx + 2.6, sy], [sx, sy + 4], [sx - 2.6, sy]]);
          ctx.fill();
        }
      } else if (entry.kind === 'passive') {
        for (let i = 0; i < 7; i++) {
          const a = time * .8 + i * TAU / 7;
          const rr = f.h * (1.2 + .22 * Math.sin(time * 2.4 + i));
          const sx = cx + Math.cos(a) * rr;
          const sy = cy + Math.sin(a) * rr * .8;
          ctx.fillStyle = rgba(acc, (.45 + .25 * Math.sin(time * 4 + i)) * k);
          ctx.beginPath();
          ctx.arc(sx, sy, 1.7 + .7 * Math.sin(time * 3 + i), 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    } else {
      // Rim light over the body: keeps the silhouette readable on the dimmed
      // stage without recolouring any part of the character.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = .5 + .5 * Math.sin(time * 6.4);
      ctx.strokeStyle = rgba(color, (.5 + .18 * pulse) * k);
      ctx.lineWidth = 1.7;
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
      ellipse(ctx, cx, cy, f.w * .63, f.h * .6);
      ctx.stroke();
      ctx.shadowBlur = 0;
      // crown diamond
      const dy = f.y - f.h * 1.2 - 5 - Math.sin(time * 4) * 2;
      ctx.fillStyle = rgba(acc, .9 * k);
      poly(ctx, [[cx, dy - 6], [cx + 4, dy], [cx, dy + 6], [cx - 4, dy]]);
      ctx.fill();
      // small sparks at deterministic bearings
      for (let i = 0; i < 8; i++) {
        const a = time * 1.6 + i * TAU / 8 + hash(i + 3) * .6;
        const rr = f.h * (.55 + .16 * hash(i + 7));
        const sx = cx + Math.cos(a) * f.w * .8;
        const sy = cy + Math.sin(a) * f.h * .62;
        const tw = .35 + .65 * Math.abs(Math.sin(time * 5 + i * 1.7));
        ctx.fillStyle = rgba(acc, tw * k);
        ctx.fillRect(sx - .8, sy - .8, 1.6, 1.6);
      }
      ctx.restore();
    }
  }

  function drawCinematicFrame(ctx, w, h, state) {
    if (!state || !state.active || !state.triggers || !state.triggers.length) return;
    let intensity = 0;
    state.triggers.forEach((t) => {
      intensity = Math.max(intensity, cinematicIntensity(t));
    });
    if (intensity <= .01) return;
    const bar = Math.max(22, Math.min(48, h * .058));
    const k = intensity;
    ctx.save();
    const top = ctx.createLinearGradient(0, 0, 0, bar);
    top.addColorStop(0, `rgba(0,0,0,${.86 * k})`);
    top.addColorStop(1, `rgba(0,0,0,${.1 * k})`);
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, bar);
    const bot = ctx.createLinearGradient(0, h - bar, 0, h);
    bot.addColorStop(0, `rgba(0,0,0,${.1 * k})`);
    bot.addColorStop(1, `rgba(0,0,0,${.9 * k})`);
    ctx.fillStyle = bot;
    ctx.fillRect(0, h - bar, w, bar);
    // edge vignette
    const v = ctx.createRadialGradient(w * .5, h * .5, Math.min(w, h) * .27, w * .5, h * .5, Math.max(w, h) * .7);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(0,0,0,${.42 * k})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
    // corner brackets
    ctx.strokeStyle = `rgba(216,255,95,${.46 * k})`;
    ctx.lineWidth = 1.4;
    const m = Math.max(10, bar * .55);
    const len = Math.max(18, bar * .85);
    [[m, m, 1, 1], [w - m, m, -1, 1], [m, h - m, 1, -1], [w - m, h - m, -1, -1]].forEach(([x, y, dx, dy]) => {
      ctx.beginPath();
      ctx.moveTo(x + dx * len, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + dy * len);
      ctx.stroke();
    });
    // header
    ctx.font = '600 10px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = `rgba(216,255,95,${.9 * k})`;
    ctx.fillText('SLOW-MO · 40%', w - m - 6, bar * .5);
    // labels bottom-left
    const labels = state.triggers.slice(0, 3);
    labels.forEach((t, i) => {
      const y = h - bar * .5 - (labels.length - 1 - i) * 16;
      ctx.textAlign = 'left';
      ctx.fillStyle = rgba(t.color || '#d8ff5f', .95 * k);
      ctx.fillRect(m + 2, y - 5, 2.5, 10);
      ctx.font = '600 10.5px "Microsoft YaHei UI", "Bahnschrift", sans-serif';
      ctx.fillStyle = `rgba(244,239,227,${.92 * k})`;
      const name = t.fighterName ? t.fighterName + ' · ' : '';
      ctx.fillText(name + (t.label || '慢镜头'), m + 10, y);
      // one-second progress line under each label
      const p = Math.max(0, Math.min(1, 1 - (Number(t.remaining) || 0)));
      ctx.fillStyle = rgba(t.color || '#d8ff5f', .35 * k);
      ctx.fillRect(m + 10, y + 7, 62, 1.2);
      ctx.fillStyle = rgba(t.color || '#d8ff5f', .9 * k);
      ctx.fillRect(m + 10, y + 7, 62 * p, 1.2);
    });
    ctx.restore();
  }

  // 御剑加速: green wind streaks and leaves for the whole buff.
  function drawNewleafAura(ctx, f, time, layer) {
    if (!f || !(f.newleafBoostUntil > time)) return;
    const remain = Math.max(0, f.newleafBoostUntil - time);
    const k = Math.min(1, remain / .35);
    const col = (f.char && f.char.color) || '#86c97b';
    const acc = (f.char && f.char.accent) || '#d8ff5f';
    const cx = f.x;
    const cy = f.y - f.h * .5;
    const dir = f.facing || 1;
    if (layer === 'back') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, f.h * 1.8);
      g.addColorStop(0, rgba(acc, .2 * k));
      g.addColorStop(.55, rgba(col, .11 * k));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ellipse(ctx, cx, cy, f.h * 1.8, f.h * 1.6);
      ctx.fill();
      // wind arcs trailing behind the runner
      for (let i = 0; i < 5; i++) {
        const yy = cy + (i - 2) * f.h * .19;
        const off = (time * 130 + i * 24) % 60;
        ctx.strokeStyle = rgba(acc, (.26 - i * .03) * k);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - dir * (f.w * .4 + off), yy);
        ctx.quadraticCurveTo(cx - dir * (f.w * .9 + off), yy - 5, cx - dir * (f.w * 1.5 + off), yy);
        ctx.stroke();
      }
      ctx.strokeStyle = rgba(acc, .42 * k);
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 8]);
      ctx.lineDashOffset = -time * 60;
      ellipse(ctx, cx, f.y + 2, f.w * .95, f.h * .13);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) {
        const a = time * 2.1 + i * 1.7;
        const rr = f.h * (.5 + .28 * hash(i + 2));
        const sx = cx + Math.cos(a) * f.w * .95;
        const sy = cy + Math.sin(a * .85) * f.h * .62;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a * 1.4);
        ctx.fillStyle = rgba(i % 2 ? acc : col, (.4 + .35 * Math.abs(Math.sin(time * 4 + i))) * k);
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.6, 1.8, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------
     v16 觉醒形态: the four open fighters (and any custom fighter that
     awakens) get a second silhouette layer on top of the base body. The
     base kit is still drawn underneath, so the character stays readable;
     the awakened layer adds the signature geometry of that character's
     awakening: blade wings, a toxic crown, a burning halo, or extra
     dimensions. Nothing here is stored — it follows c.awakened.
     ------------------------------------------------------------------ */
  function awakenKindOf(c) {
    if (!c) return 'rune';
    // v17: the open roster's awakened names drive a distinct silhouette.
    if (c.id === 'char_newleaf') return 'shade';
    if (c.id === 'char_dung') return 'chef';
    if (c.id === 'char_ronin') return 'swordsaint';
    if (c.id === 'char_vector') return 'phase';
    if (c.form === 'boxer' || (c.mechanics && c.mechanics.boxer)) return 'champion';
    // v19: 镜海 — still water under the feet and a pale mirrored sheen.
    if (c.form === 'tide' || (c.mechanics && c.mechanics.bolan)) return 'mirror';
    if (c.id === 'char_lan') return 'knives';
    if (c.form === 'filth') return 'rot';
    if (c.form === 'ronin') return 'ember';
    if ((c.mechanics && c.mechanics.vector) || c.form === 'vector') return 'dimension';
    if (c.form === 'golem') return 'stone';
    if (c.form === 'drifter') return 'veil';
    if (c.form === 'wisp') return 'spirit';
    return 'rune';
  }

  function awakenBlade(ctx, x, y, angle, len, wd, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = color;
    poly(ctx, [[0, -wd * .5], [len * .72, -wd * .36], [len, 0], [len * .72, wd * .36], [0, wd * .5], [len * .12, 0]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(3,6,9,.45)';
    ctx.lineWidth = .7;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = .6;
    ctx.beginPath();
    ctx.moveTo(len * .08, 0);
    ctx.lineTo(len * .94, 0);
    ctx.stroke();
    ctx.restore();
  }

  function awakenOrb(ctx, x, y, r, color, core) {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 7;
    ctx.fillStyle = rgba(color, .28);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba(color, .9);
    ctx.lineWidth = .8;
    ctx.stroke();
    if (core !== false) {
      ctx.fillStyle = '#f4ffe0';
      ctx.fillRect(x - .8, y - .8, 1.6, 1.6);
    }
    ctx.restore();
  }

  function drawAwakenedBody(ctx, c, w, h, phase, time, moving, action, actionT, layer) {
    if (!c) return;
    const kind = awakenKindOf(c);
    const acc = c.accent || '#d8ff5f';
    const col = c.color || '#7ee7d3';
    const cx = 0;
    const pulse = .5 + .5 * Math.sin(time * 4.2);
    const headY = -h * .84;
    ctx.save();
    if (layer === 'back') {
      if (kind === 'mirror') {
        // 镜海: the ground turns into still, reflective water. Two flat rings
        // and a vertical sheen behind the body; the pale palette does the rest.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, -h * .5, 2, 0, -h * .5, h * 1.3);
        g.addColorStop(0, rgba(acc, .16));
        g.addColorStop(.5, rgba(col, .1));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ellipse(ctx, 0, -h * .5, h * 1.1, h * 1.15);
        ctx.fill();
        // the mirror pool: two ellipses plus a bright rim
        for (let i = 0; i < 2; i++) {
          const rx = w * (.95 + i * .32 + Math.sin(time * 1.2 + i) * .05);
          ctx.strokeStyle = rgba(acc, (.34 - i * .12) * (1 + .18 * Math.sin(time * 2.4 + i)));
          ctx.lineWidth = i ? .8 : 1.4;
          ellipse(ctx, 0, 0, rx, Math.max(2, h * (.1 - i * .03)));
          ctx.stroke();
        }
        // vertical sheen: a standing reflection of the light
        const sheen = ctx.createLinearGradient(0, -h, 0, 0);
        sheen.addColorStop(0, rgba(acc, 0));
        sheen.addColorStop(.55, rgba(acc, .13));
        sheen.addColorStop(1, rgba(acc, .04));
        ctx.fillStyle = sheen;
        poly(ctx, [[-w * .28, 0], [w * .28, 0], [w * .16, -h * .95], [-w * .16, -h * .95]], false);
        ctx.fill();
        // mirror shards hanging in the air behind the shoulders
        for (let i = 0; i < 5; i++) {
          const a = -2.5 + i * .42;
          const rr = w * (.72 + (i % 2) * .18);
          const sx = Math.cos(a) * rr;
          const sy = -h * .55 + Math.sin(a) * rr * .6;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(a * .6 + Math.sin(time * .7 + i) * .08);
          ctx.fillStyle = rgba(acc, .1 + .06 * Math.sin(time * 3 + i));
          poly(ctx, [[0, -h * .07], [w * .045, 0], [0, h * .07], [-w * .045, 0]], true);
          ctx.fill();
          ctx.strokeStyle = rgba(acc, .5);
          ctx.lineWidth = .6;
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      } else if (kind === 'shade') {
        // 枯影: two offset shadow plates and a drooping fan of dead knives.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, -h * .5, 2, 0, -h * .5, h * 1.25);
        g.addColorStop(0, rgba(acc, .1));
        g.addColorStop(.55, 'rgba(4,8,7,.2)');
        g.addColorStop(1, 'rgba(2,4,3,0)');
        ctx.fillStyle = g;
        ellipse(ctx, 0, -h * .5, h * 1.15, h * 1.1);
        ctx.fill();
        for (let i = 1; i <= 2; i++) {
          ctx.globalAlpha = .18 / i;
          ctx.fillStyle = '#050b08';
          poly(ctx, [
            [-w * .7, -h * .66], [-w * .3, -h * .75], [w * .24, -h * .65],
            [w * .3, -h * .42], [w * .12, -h * .2], [-w * .24, -h * .22], [-w * .46, -h * .42]
          ], false);
          ctx.fill();
          ctx.strokeStyle = rgba(acc, .55);
          ctx.lineWidth = .7;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        // dead blades hanging like broken branches
        for (let i = 0; i < 3; i++) {
          awakenBlade(ctx, -w * .28 - i * w * .12, -h * .58, -2.35 + i * .12, w * (.34 + i * .05), Math.max(1.5, w * .04), rgba('#c9d7b4', .4), .55);
          awakenBlade(ctx, w * .3 + i * w * .11, -h * .6, -0.8 - i * .1, w * (.32 + i * .05), Math.max(1.5, w * .04), rgba('#c9d7b4', .35), .5);
        }
        // withered leaves drifting down
        for (let i = 0; i < 8; i++) {
          const t0 = (time * .18 + i * .13) % 1;
          const lx = -w * .85 + i * w * .24 + Math.sin(time * .8 + i) * w * .08;
          const ly = -h * (1.05 - t0 * .9);
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(t0 * 4 + i);
          ctx.fillStyle = rgba(i % 3 ? '#6f7a56' : acc, .28 + t0 * .35);
          ctx.beginPath();
          ctx.ellipse(0, 0, w * .055, w * .018, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      } else if (kind === 'chef') {
        // 欲望主厨: a warm banquet halo and three desire orbs.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, -h * .52, 2, 0, -h * .52, h * 1.3);
        g.addColorStop(0, 'rgba(255,214,120,.18)');
        g.addColorStop(.55, 'rgba(190,120,45,.08)');
        g.addColorStop(1, 'rgba(80,35,15,0)');
        ctx.fillStyle = g;
        ellipse(ctx, 0, -h * .52, h * 1.2, h * 1.1);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,214,120,.38)';
        ctx.lineWidth = 1.1;
        ctx.setLineDash([5, 7]);
        ctx.lineDashOffset = -time * 18;
        ellipse(ctx, 0, -h * .56, w * .95, h * .42);
        ctx.stroke();
        ctx.setLineDash([]);
        // steam curls behind the shoulders
        for (let i = 0; i < 4; i++) {
          const sx = -w * .9 + i * w * .6;
          ctx.strokeStyle = rgba('#ffe4b0', .12);
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(sx, -h * .3);
          ctx.bezierCurveTo(sx - 12, -h * .55, sx + 10, -h * .75, sx + 2, -h * 1.0);
          ctx.stroke();
        }
        ctx.restore();
        const orbs = [
          { x: -w * .72, y: -h * .5, icon: 'fork', color: '#ffd36e' },
          { x: 0, y: -h * .88, icon: 'heart', color: '#ff9b9b' },
          { x: w * .78, y: -h * .48, icon: 'crown', color: '#ffcf6b' }
        ];
        orbs.forEach((o, i) => {
          const bob = Math.sin(time * 1.6 + i * 2.1) * h * .03;
          awakenOrb(ctx, o.x, o.y + bob, Math.max(3, w * .1), o.color);
          ctx.save();
          ctx.strokeStyle = o.color;
          ctx.fillStyle = o.color;
          ctx.lineWidth = 1;
          ctx.translate(o.x, o.y + bob);
          if (o.icon === 'fork') {
            ctx.beginPath();
            ctx.moveTo(-2, -4); ctx.lineTo(-2, 4);
            ctx.moveTo(0, -4); ctx.lineTo(0, 4);
            ctx.moveTo(2, -4); ctx.lineTo(2, 4);
            ctx.stroke();
          } else if (o.icon === 'heart') {
            ctx.beginPath();
            ctx.moveTo(0, 4);
            ctx.bezierCurveTo(-6, 0, -4, -5, 0, -2);
            ctx.bezierCurveTo(4, -5, 6, 0, 0, 4);
            ctx.fill();
          } else {
            poly(ctx, [[-4, 2], [-4, -3], [-2, 0], [0, -4], [2, 0], [4, -3], [4, 2]]);
            ctx.fill();
          }
          ctx.restore();
        });
      } else if (kind === 'swordsaint') {
        // 最后剑豪: a standing ring of spectral katana, not a bonfire.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 7; i++) {
          const a = -2.55 + i * .36;
          const rr = w * 1.02;
          const bx = Math.cos(a) * rr * .72;
          const by = -h * .55 + Math.sin(a) * rr * .64;
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(a + 1.35);
          const grad = ctx.createLinearGradient(0, 0, w * .62, 0);
          grad.addColorStop(0, rgba('#fff4dc', .06));
          grad.addColorStop(.4, rgba(acc, .45));
          grad.addColorStop(1, 'rgba(255,250,235,.9)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, -1.4);
          ctx.lineTo(w * .62, -0.3);
          ctx.lineTo(w * .62, .3);
          ctx.lineTo(0, 1.4);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = rgba(acc, .65);
          ctx.lineWidth = .5;
          ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = rgba(acc, .42);
        ctx.lineWidth = 1.1;
        ctx.setLineDash([4, 6]);
        ctx.lineDashOffset = -time * 20;
        ellipse(ctx, 0, headY - h * .01, w * .9, h * .19);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else if (kind === 'phase') {
        // 相位神: offset phase copies, scan bands, and the command string.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, -h * .52, 2, 0, -h * .52, h * 1.4);
        g.addColorStop(0, rgba('#f2ffff', .2));
        g.addColorStop(.4, rgba(acc, .12));
        g.addColorStop(1, rgba(acc, 0));
        ctx.fillStyle = g;
        ellipse(ctx, 0, -h * .52, h * 1.3, h * 1.2);
        ctx.fill();
        for (let i = 1; i <= 3; i++) {
          const ox = -w * .2 * i;
          ctx.globalAlpha = .2 / i;
          ctx.strokeStyle = i % 2 ? '#f2ffff' : acc;
          ctx.lineWidth = 1.1;
          poly(ctx, [[ox - w * .24, -h * .72], [ox + w * .22, -h * .74], [ox + w * .34, -h * .55], [ox + w * .12, -h * .38], [ox - w * .24, -h * .4], [ox - w * .36, -h * .56]], false);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        // glitch scan bands
        for (let i = 0; i < 6; i++) {
          const yy = -h * (.2 + i * .14);
          const ww = w * (.7 + hash(i + time) * .5);
          ctx.fillStyle = rgba(i % 2 ? '#f2ffff' : acc, .06 + .05 * Math.sin(time * 7 + i));
          ctx.fillRect(-ww * .5 + Math.sin(time * 3 + i) * 4, yy, ww, 1.4);
        }
        // command string above the head
        ctx.save();
        ctx.font = `700 ${Math.max(6, w * .13)}px "Cascadia Code", Consolas, monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = rgba('#f2ffff', .5 + .2 * Math.sin(time * 2.4));
        ctx.fillText('↑↑↓↓←→←→', 0, -h * 1.02);
        ctx.restore();
        ctx.restore();
      } else if (kind === 'champion') {
        // 极限人: a warm flower sea and a champion's afterglow.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, -h * .52, 2, 0, -h * .52, h * 1.45);
        g.addColorStop(0, 'rgba(255,225,150,.2)');
        g.addColorStop(.45, rgba(acc, .12));
        g.addColorStop(1, rgba(acc, 0));
        ctx.fillStyle = g;
        ellipse(ctx, 0, -h * .52, h * 1.3, h * 1.2);
        ctx.fill();
        // ring of blossoms behind the shoulders
        for (let i = 0; i < 9; i++) {
          const a = time * .25 + i * TAU / 9;
          const rx = w * .95, ry = h * .34;
          const bx = Math.cos(a) * rx;
          const by = -h * .6 + Math.sin(a) * ry;
          ctx.fillStyle = rgba(i % 2 ? '#ffe4a0' : '#ff9fb0', .28 + .12 * Math.sin(time * 2 + i));
          for (let p = 0; p < 5; p++) {
            const pa = p * TAU / 5 + a;
            ctx.beginPath();
            ctx.ellipse(bx + Math.cos(pa) * 2.6, by + Math.sin(pa) * 2.6, 2.4, 1.4, pa, 0, TAU);
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(255,246,210,.55)';
          ctx.beginPath();
          ctx.arc(bx, by, 1.2, 0, TAU);
          ctx.fill();
        }
        // falling petals
        for (let i = 0; i < 10; i++) {
          const t0 = (time * .16 + i * .11) % 1;
          const px = -w * 1.05 + i * w * .23 + Math.sin(time * .7 + i) * w * .1;
          const py = -h * (1.1 - t0 * .95);
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(time * .5 + i);
          ctx.fillStyle = rgba(i % 3 ? '#ff9fb0' : '#ffe4a0', .35 + t0 * .25);
          ctx.beginPath();
          ctx.ellipse(0, 0, w * .045, w * .018, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      } else if (kind === 'knives') {
        // The awakened blade-bearer grows two short wings of knives behind
        // the shoulders. Bases are hidden by the torso, only tips spread out.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const wings = [
          { x0: -w * .10, y0: -h * .59, dx: -w * .085, dy: -h * .045, a0: -2.5, a1: -2.1 },
          { x0: w * .12, y0: -h * .59, dx: w * .085, dy: -h * .045, a0: -1.03, a1: -0.63 }
        ];
        wings.forEach((wg) => {
          for (let i = 0; i < 3; i++) {
            const p = i / 2;
            awakenBlade(ctx, wg.x0 + wg.dx * i, wg.y0 + wg.dy * i, wg.a0 + (wg.a1 - wg.a0) * p,
              w * (.48 + .04 * i), Math.max(2, w * .052), rgba(acc, .72), .78 + .16 * pulse);
          }
        });
        // soft wind halo behind the wings
        const wgGrad = ctx.createRadialGradient(0, -h * .6, 2, 0, -h * .6, w * 1.2);
        wgGrad.addColorStop(0, rgba(acc, .12));
        wgGrad.addColorStop(1, rgba(acc, 0));
        ctx.fillStyle = wgGrad;
        ellipse(ctx, 0, -h * .6, w * 1.2, h * .5);
        ctx.fill();
        ctx.restore();
      } else if (kind === 'rot') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, -h * .52, 2, 0, -h * .52, h * 1.2);
        g.addColorStop(0, rgba(acc, .16));
        g.addColorStop(1, rgba(acc, 0));
        ctx.fillStyle = g;
        ellipse(ctx, 0, -h * .52, h * 1.1, h * 1.05);
        ctx.fill();
        // the puddle under the feet is the awakened floor
        ctx.fillStyle = rgba(acc, .1);
        ellipse(ctx, 0, 1, w * .85, Math.max(3, h * .1));
        ctx.fill();
        ctx.strokeStyle = rgba(acc, .5);
        ctx.lineWidth = 1;
        ellipse(ctx, 0, 1, w * .65, Math.max(2, h * .07));
        ctx.stroke();
        ctx.restore();
      } else if (kind === 'ember') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // burning halo behind the hat
        ctx.strokeStyle = rgba(acc, .55);
        ctx.lineWidth = 1.3;
        ctx.setLineDash([5, 6]);
        ctx.lineDashOffset = -time * 22;
        ellipse(ctx, 0, headY - h * .02, w * .83, h * .19);
        ctx.stroke();
        ctx.setLineDash([]);
        // two ghost slash arcs
        for (let i = 0; i < 2; i++) {
          const rr = w * (.95 + i * .25);
          ctx.strokeStyle = rgba(acc, .2 - i * .06);
          ctx.lineWidth = 2 - i * .5;
          ctx.beginPath();
          ctx.arc(0, -h * .5, rr, -2.4 + i * .3, -.8 + i * .2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (kind === 'dimension') {
        ctx.save();
        // two offset dimension prisms: a shadow of the body one and two
        // steps back along the fighter's own axis
        for (let i = 1; i <= 2; i++) {
          const ox = -w * .22 * i;
          ctx.globalAlpha = .22 / i;
          ctx.strokeStyle = acc;
          ctx.lineWidth = 1.1;
          poly(ctx, [[ox - w * .22, -h * .72], [ox + w * .2, -h * .74], [ox + w * .32, -h * .56], [ox + w * .14, -h * .39], [ox - w * .2, -h * .4], [ox - w * .34, -h * .56]], false);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(ox, -h * .78);
          ctx.lineTo(ox + w * .14, -h * .86);
          ctx.lineTo(ox, -h * .94);
          ctx.lineTo(ox - w * .14, -h * .86);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
      } else if (kind === 'stone') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 4; i++) {
          const a = time * .5 + i * TAU / 4;
          const xx = Math.cos(a) * w * .72;
          const yy = -h * .56 + Math.sin(a) * h * .2;
          ctx.fillStyle = rgba(acc, .35);
          poly(ctx, [[xx, yy - h * .05], [xx + w * .07, yy], [xx, yy + h * .05], [xx - w * .07, yy]]);
          ctx.fill();
        }
        ctx.restore();
      } else if (kind === 'veil') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(acc, .3);
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 3; i++) {
          const yy = -h * (.5 + i * .14);
          ctx.beginPath();
          ctx.moveTo(-w * .3, yy);
          ctx.quadraticCurveTo(-w * .75, yy + 3, -w * (1.05 + i * .15), yy + Math.sin(time * 2 + i) * 3);
          ctx.stroke();
        }
        ctx.restore();
      } else if (kind === 'spirit') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(acc, .4);
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        ctx.lineDashOffset = -time * 14;
        ellipse(ctx, 0, -h * .57, w * .72, h * .38);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else {
        // generic awakening halo: three slow shards
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 3; i++) {
          const a = time * .6 + i * TAU / 3;
          const xx = Math.cos(a) * w * .72;
          const yy = -h * .55 + Math.sin(a) * h * .24;
          ctx.fillStyle = rgba(acc, .45);
          poly(ctx, [[xx, yy - 3], [xx + 2.4, yy], [xx, yy + 3], [xx - 2.4, yy]]);
          ctx.fill();
        }
        ctx.restore();
      }
    } else {
      if (kind === 'mirror') {
        // 镜海: a still-water sheen across the body, a mirrored glint on the
        // blade side, and two thin crest arcs above the shoulders.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // the water line across the chest, with a reflected twin below it
        for (let i = 0; i < 2; i++) {
          const yy = -h * (.56 + i * .03);
          ctx.strokeStyle = rgba(acc, (i ? .22 : .6) * (.75 + .25 * Math.sin(time * 3 + i)));
          ctx.lineWidth = i ? .7 : 1.15;
          ctx.beginPath();
          ctx.moveTo(-w * .52, yy);
          ctx.quadraticCurveTo(0, yy - h * .02, w * .54, yy + h * .008);
          ctx.stroke();
        }
        // a single bright reflection shard at the near hip
        ctx.save();
        ctx.translate(w * .3, -h * .42);
        ctx.rotate(-.3 + Math.sin(time * .9) * .05);
        ctx.fillStyle = rgba(acc, .16);
        poly(ctx, [[0, -h * .1], [w * .06, 0], [0, h * .1], [-w * .06, 0]], true);
        ctx.fill();
        ctx.strokeStyle = rgba('#f4ffff', .55);
        ctx.lineWidth = .7;
        ctx.stroke();
        ctx.restore();
        // crest arcs over the head
        for (let i = -1; i <= 1; i += 2) {
          ctx.strokeStyle = rgba(acc, .34 + .12 * Math.sin(time * 2.2 + i));
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(i * w * .1, headY - h * .14, w * .3, h * .05, 0, Math.PI * 1.05, Math.PI * 1.95);
          ctx.stroke();
        }
        // slow mirror motes rising
        for (let i = 0; i < 5; i++) {
          const ph = (time * .22 + i * .19) % 1;
          const mx = -w * .6 + i * w * .3 + Math.sin(time * .8 + i) * w * .06;
          const my = -ph * h * .9;
          ctx.fillStyle = rgba(i % 2 ? '#f4ffff' : acc, (1 - ph) * .38);
          ctx.beginPath();
          ctx.arc(mx, my, .9 + (i % 3) * .5, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else if (kind === 'shade') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // a crown of withered leaves, dark and drooping
        for (let i = 0; i < 5; i++) {
          const a = -2.55 + i * .48;
          const xx = Math.cos(a) * w * .26;
          const yy = headY - h * .12 + Math.sin(a) * h * .04;
          ctx.save();
          ctx.translate(xx, yy);
          ctx.rotate(a + 1.57);
          ctx.fillStyle = rgba(i % 2 ? '#75805c' : '#3a3f2c', .9);
          ctx.beginPath();
          ctx.ellipse(0, -w * .035, w * .034, w * .09, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        // pale mask slits
        ctx.fillStyle = 'rgba(226,255,214,.95)';
        ctx.fillRect(-w * .1, headY - h * .005, w * .07, 1.4);
        ctx.fillRect(w * .03, headY - h * .01, w * .07, 1.4);
        // a shadow blade at the near hand
        awakenBlade(ctx, w * .42, -h * .47, -.3, w * .8, Math.max(2, w * .05), 'rgba(9,18,12,.92)', .85);
        ctx.strokeStyle = rgba(acc, .6);
        ctx.lineWidth = .8;
        ctx.beginPath();
        ctx.moveTo(w * .42, -h * .47);
        ctx.lineTo(w * 1.14, -h * .57);
        ctx.stroke();
        // loose shadow ribbons
        ctx.strokeStyle = 'rgba(6,12,9,.7)';
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(-w * .2, -h * .7 + i * 3);
          ctx.bezierCurveTo(-w * .7, -h * .72 + i * 5, -w * .95, -h * .5 + i * 4, -w * 1.2, -h * .58 + i * 3);
          ctx.stroke();
        }
        ctx.restore();
      } else if (kind === 'chef') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // a golden cutlery crown over the toque
        const crown = ['fork', 'knife', 'spoon', 'knife', 'fork'];
        for (let i = 0; i < crown.length; i++) {
          const xx = (i - 2) * w * .1;
          const yy = -h * 1.02;
          ctx.strokeStyle = 'rgba(255,220,140,.9)';
          ctx.fillStyle = 'rgba(255,220,140,.9)';
          ctx.lineWidth = .8;
          if (crown[i] === 'knife') {
            ctx.beginPath();
            ctx.moveTo(xx, yy);
            ctx.lineTo(xx + w * .03, yy - h * .09);
            ctx.lineTo(xx + w * .06, yy);
            ctx.closePath();
            ctx.fill();
          } else if (crown[i] === 'spoon') {
            ctx.beginPath();
            ctx.arc(xx, yy - h * .07, w * .028, 0, TAU);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(xx, yy);
            ctx.lineTo(xx, yy - h * .04);
            ctx.stroke();
          } else {
            for (let f = -1; f <= 1; f++) {
              ctx.beginPath();
              ctx.moveTo(xx + f * 1.6, yy);
              ctx.lineTo(xx + f * 1.6, yy - h * .075);
              ctx.stroke();
            }
          }
        }
        // apron sigil in gold
        ctx.strokeStyle = 'rgba(255,220,140,.8)';
        ctx.lineWidth = 1.2;
        poly(ctx, [[0, -h * .5], [w * .09, -h * .44], [0, -h * .38], [-w * .09, -h * .44]]);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -h * .44, w * .035, 0, TAU);
        ctx.stroke();
        // three small plates orbiting the waist
        for (let i = 0; i < 3; i++) {
          const a = time * .9 + i * TAU / 3;
          const px = Math.cos(a) * w * .8;
          const py = -h * .46 + Math.sin(a) * h * .12;
          ctx.fillStyle = 'rgba(255,240,210,.18)';
          ellipse(ctx, px, py, w * .09, w * .025);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,240,210,.65)';
          ctx.lineWidth = .6;
          ctx.stroke();
        }
        ctx.restore();
      } else if (kind === 'swordsaint') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // a cold, composed blade glint instead of a burning coat
        ctx.strokeStyle = 'rgba(255,248,230,.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-w * .55, -h * .62);
        ctx.lineTo(w * .72, -h * .48);
        ctx.stroke();
        ctx.strokeStyle = rgba(acc, .55);
        ctx.lineWidth = .8;
        ctx.beginPath();
        ctx.moveTo(-w * .5, -h * .63);
        ctx.lineTo(w * .66, -h * .5);
        ctx.stroke();
        // a few sparks still refuse to go out
        for (let i = 0; i < 5; i++) {
          const rise = (time * .22 + i * .19) % 1;
          ctx.fillStyle = rgba(acc, .55 - rise * .45);
          ctx.fillRect(-w * .32 + i * w * .17, -h * (.2 + rise * .55), 1.2, 1.2);
        }
        ctx.restore();
      } else if (kind === 'phase') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // five-point command crown, white-hot core
        for (let i = -2; i <= 2; i++) {
          const xx = i * w * .15;
          const yy = headY - h * .2 - (i === 0 ? h * .04 : Math.abs(i) * h * .012);
          ctx.strokeStyle = i === 0 ? '#f2ffff' : rgba(acc, .9);
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(xx - w * .06, yy + h * .03);
          ctx.lineTo(xx, yy);
          ctx.lineTo(xx + w * .06, yy + h * .03);
          ctx.stroke();
        }
        // chest phase core
        ctx.fillStyle = 'rgba(245,255,255,.9)';
        poly(ctx, [[0, -h * .62], [w * .04, -h * .55], [0, -h * .48], [-w * .04, -h * .55]]);
        ctx.fill();
        // orbit markers
        for (let i = 0; i < 5; i++) {
          const a = time * .7 + i * TAU / 5;
          const xx = Math.cos(a) * w * .85;
          const yy = -h * .55 + Math.sin(a) * h * .3;
          ctx.strokeStyle = rgba(i % 2 ? '#f2ffff' : acc, .75);
          ctx.lineWidth = .8;
          ctx.strokeRect(xx - 2, yy - 2, 4, 4);
        }
        ctx.restore();
      } else if (kind === 'champion') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // flower crown
        for (let i = 0; i < 7; i++) {
          const a = -2.8 + i * .5;
          const xx = Math.cos(a) * w * .28;
          const yy = headY - h * .13 + Math.sin(a) * h * .05;
          ctx.fillStyle = i % 2 ? 'rgba(255,225,150,.9)' : 'rgba(255,159,176,.9)';
          for (let p = 0; p < 5; p++) {
            const pa = p * TAU / 5 + a;
            ctx.beginPath();
            ctx.ellipse(xx + Math.cos(pa) * 1.9, yy + Math.sin(pa) * 1.9, 1.8, 1, pa, 0, TAU);
            ctx.fill();
          }
        }
        // champion belt
        ctx.fillStyle = 'rgba(255,225,150,.2)';
        ctx.strokeStyle = 'rgba(255,225,150,.85)';
        ctx.lineWidth = 1.1;
        ctx.fillRect(-w * .3, -h * .49, w * .6, h * .055);
        ctx.strokeRect(-w * .3, -h * .49, w * .6, h * .055);
        ctx.fillStyle = 'rgba(255,225,150,.9)';
        ctx.beginPath();
        ctx.arc(0, -h * .462, w * .06, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(90,55,20,.85)';
        ctx.beginPath();
        ctx.arc(0, -h * .462, w * .032, 0, TAU);
        ctx.fill();
        // golden glove outlines
        ctx.strokeStyle = 'rgba(255,225,150,.65)';
        ctx.lineWidth = 1;
        ellipse(ctx, w * .38, -h * .68, w * .16, h * .06);
        ctx.stroke();
        ellipse(ctx, -w * .3, -h * .8, w * .13, h * .05);
        ctx.stroke();
        ctx.restore();
      } else if (kind === 'knives') {
        // shoulder mantle + two short daggers held at the sides
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = rgba(acc, .18);
        poly(ctx, [[-w * .27, -h * .71], [w * .02, -h * .76], [w * .29, -h * .66], [w * .08, -h * .61], [-w * .22, -h * .63]]);
        ctx.fill();
        ctx.strokeStyle = rgba(acc, .8);
        ctx.lineWidth = 1.1;
        ctx.stroke();
        // collar spikes
        ctx.fillStyle = rgba(acc, .5);
        poly(ctx, [[-w * .06, -h * .76], [w * .02, -h * .84], [w * .10, -h * .75]]);
        ctx.fill();
        awakenBlade(ctx, w * .55, -h * .5, .32, w * .5, Math.max(1.8, w * .045), rgba(acc, .8), .82);
        awakenBlade(ctx, -w * .57, -h * .5, 2.9, w * .42, Math.max(1.6, w * .04), rgba(acc, .65), .65);
        // glowing mask eyes
        ctx.fillStyle = '#f4ffe0';
        ctx.fillRect(-w * .1, -h * .86, w * .07, 1.4);
        ctx.fillRect(w * .04, -h * .86, w * .07, 1.4);
        ctx.restore();
      } else if (kind === 'rot') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // three toxic spikes as a crown
        for (let i = 0; i < 3; i++) {
          const xx = (i - 1) * w * .16;
          const hh = h * (.06 + (i === 1 ? .035 : 0)) * (0.85 + pulse * .3);
          ctx.fillStyle = rgba(acc, .55);
          poly(ctx, [[xx - w * .05, -h * .98], [xx + w * .05, -h * .98], [xx, -h * 1.02 - hh]]);
          ctx.fill();
        }
        // apron sigil
        ctx.strokeStyle = rgba(acc, .7);
        ctx.lineWidth = 1;
        poly(ctx, [[0, -h * .5], [w * .1, -h * .44], [0, -h * .38], [-w * .1, -h * .44]]);
        ctx.stroke();
        // orbiting rot
        for (let i = 0; i < 3; i++) {
          const a = time * 1.1 + i * TAU / 3;
          awakenOrb(ctx, Math.cos(a) * w * .72, -h * .55 + Math.sin(a) * h * .16, Math.max(2, w * .07), acc);
        }
        ctx.restore();
      } else if (kind === 'ember') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // the hat brim catches fire
        ctx.strokeStyle = rgba(acc, .8);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, headY, w * .5, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
        // floating second katana
        ctx.save();
        ctx.translate(w * .62, -h * .48);
        ctx.rotate(-.65 + Math.sin(time * 1.3) * .05);
        ctx.strokeStyle = rgba('#eafff2', .9);
        ctx.lineWidth = 1.6;
        ctx.shadowColor = acc;
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-w * .5, -h * .06);
        ctx.stroke();
        ctx.strokeStyle = rgba(acc, .85);
        ctx.lineWidth = .8;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-w * .5, -h * .055);
        ctx.stroke();
        ctx.restore();
        // embers off the coat
        for (let i = 0; i < 4; i++) {
          const rise = (time * .5 + i * .27) % 1;
          ctx.fillStyle = rgba(acc, .55 - rise * .45);
          ctx.fillRect(-w * .35 + i * w * .2, -h * (.18 + rise * .5), 1.4, 1.4);
        }
        ctx.restore();
      } else if (kind === 'dimension') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // five-point crown above the diamond head
        for (let i = -2; i <= 2; i++) {
          const xx = i * w * .15;
          const yy = headY - h * .21 - (i === 0 ? h * .04 : Math.abs(i) * h * .012);
          ctx.strokeStyle = rgba(acc, .9);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(xx - w * .06, yy + h * .03);
          ctx.lineTo(xx, yy);
          ctx.lineTo(xx + w * .06, yy + h * .03);
          ctx.stroke();
        }
        // chest axis pulse
        ctx.strokeStyle = rgba(acc, .8);
        ctx.lineWidth = 1.3;
        ctx.shadowColor = acc;
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.moveTo(0, -h * .67);
        ctx.lineTo(0, -h * .35);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const yy = -h * (.6 - i * .11);
          ctx.fillStyle = i === 1 ? '#f4fffb' : rgba(acc, .95);
          poly(ctx, [[0, yy - 2], [2, yy], [0, yy + 2], [-2, yy]]);
          ctx.fill();
        }
        // orbiting dimension shards
        for (let i = 0; i < 4; i++) {
          const a = time * .9 + i * TAU / 4;
          const xx = Math.cos(a) * w * .85;
          const yy = -h * .55 + Math.sin(a) * h * .28;
          ctx.fillStyle = rgba(acc, .7);
          poly(ctx, [[xx, yy - 2.4], [xx + 2, yy], [xx, yy + 2.4], [xx - 2, yy]]);
          ctx.fill();
        }
        ctx.restore();
      } else if (kind === 'stone') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(acc, .8);
        ctx.lineWidth = 1.2;
        ctx.shadowColor = acc;
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.moveTo(-w * .2, -h * .66);
        ctx.lineTo(-w * .05, -h * .55);
        ctx.lineTo(-w * .14, -h * .44);
        ctx.lineTo(w * .04, -h * .36);
        ctx.stroke();
        // shoulder shard
        ctx.fillStyle = rgba(acc, .3);
        poly(ctx, [[w * .22, -h * .76], [w * .32, -h * .92], [w * .44, -h * .72]]);
        ctx.fill();
        ctx.restore();
      } else if (kind === 'veil') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(acc, .55);
        ctx.lineWidth = 1.1;
        ctx.setLineDash([4, 5]);
        ctx.lineDashOffset = -time * 16;
        ellipse(ctx, 0, -h * .55, w * .78, h * .4);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = rgba(acc, .8);
        poly(ctx, [[w * .78, -h * .66], [w * .86, -h * .72], [w * .74, -h * .76], [w * .66, -h * .72]]);
        ctx.fill();
        ctx.restore();
      } else if (kind === 'spirit') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(acc, .7);
        ctx.lineWidth = 1.1;
        ellipse(ctx, 0, -h * .64, w * .3, h * .12);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const xx = (i - 1) * w * .18;
          ctx.fillStyle = rgba(acc, .8);
          poly(ctx, [[xx, -h * .77], [xx + w * .04, -h * .74], [xx, -h * .71]]);
          ctx.fill();
        }
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const dy = -h - 8 - Math.sin(time * 2.2) * 1.5;
        ctx.fillStyle = rgba(acc, .85);
        poly(ctx, [[0, dy - 5], [5, dy], [0, dy + 5], [-5, dy]]);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // 觉醒: a rotating rune ring at the feet and a slowly turning diamond
  // above the head. The colour follows the fighter's accent so an awakened
  // enemy is readable at a glance without burying the silhouette.
  function drawAwakenAura(ctx, f, time, layer) {
    if (!f || !f.awaken) return;
    const col = (f.char && f.char.color) || '#c58bff';
    const acc = (f.char && f.char.accent) || '#e2a8ff';
    const cx = f.x;
    const cy = f.y - f.h * .5;
    if (layer === 'back') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, f.h * 1.5);
      g.addColorStop(0, rgba(acc, .13));
      g.addColorStop(.6, rgba(col, .07));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ellipse(ctx, cx, cy, f.h * 1.5, f.h * 1.45);
      ctx.fill();
      // rune ring under the feet
      ctx.translate(cx, f.y + 3);
      ctx.rotate(Math.sin(time * .8) * .12);
      ctx.strokeStyle = rgba(acc, .38 + .12 * Math.sin(time * 2.6));
      ctx.lineWidth = 1.3;
      ellipse(ctx, 0, 0, f.w * .82, Math.max(3, f.h * .13));
      ctx.stroke();
      ctx.setLineDash([4, 6]);
      ctx.lineDashOffset = -time * 26;
      ctx.strokeStyle = rgba(col, .5);
      ellipse(ctx, 0, 0, f.w * 1.04, Math.max(4, f.h * .17));
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 6; i++) {
        const a = time * .55 + i * TAU / 6;
        const px = Math.cos(a) * f.w * .95;
        const py = Math.sin(a) * Math.max(4, f.h * .16);
        ctx.fillStyle = rgba(acc, .4 + .3 * Math.abs(Math.sin(time * 3 + i)));
        ctx.fillRect(px - 1.1, py - 1.1, 2.2, 2.2);
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const dy = f.y - f.h - 13 + Math.sin(time * 2.2) * 2.5;
      ctx.translate(f.x, dy);
      ctx.rotate(time * .9);
      ctx.strokeStyle = rgba(acc, .8);
      ctx.lineWidth = 1.3;
      poly(ctx, [[0, -5], [5, 0], [0, 5], [-5, 0]]);
      ctx.stroke();
      ctx.fillStyle = rgba(acc, .18);
      ctx.fill();
      ctx.restore();
    }
  }

  // v19: 波澜's 能量值 reads on the body, not only in the HUD. A calm water
  // ring sits under her feet and one droplet per few points of energy orbits
  // her; at a full pool the droplets ring the shoulders and the ring goes
  // bright. With no energy and no armed 剑气 the aura disappears entirely.
  function drawBolanAura(ctx, f, time, layer) {
    if (!f) return;
    const energy = Math.max(0, Number(f.bolanEnergy) || 0);
    const armed = !!(f.bolanQi && (f.bolanQi.count || f.bolanQi) > 0);
    if (!energy && !armed) return;
    const max = Math.max(1, Number(f.bolanMax) || (f.char && Number(f.char.energyMax)) || (D.BOLAN && D.BOLAN.energyMax) || 50);
    const k = U.clamp(energy / max, 0, 1);
    const col = (f.char && f.char.color) || '#3f7f9e';
    const acc = (f.char && f.char.accent) || '#bff0ff';
    const cx = f.x;
    const cy = f.y - f.h * .55;
    const count = Math.min(8, Math.max(1, Math.ceil(energy / 2.5)));
    const full = k >= .999;
    if (layer === 'back') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // the pool ring under her feet
      const rr = f.w * (.44 + k * .2);
      const g = ctx.createRadialGradient(cx, f.y + 2, 1, cx, f.y + 2, rr * 1.5);
      g.addColorStop(0, rgba(acc, .16 + k * .14));
      g.addColorStop(.7, rgba(col, .08 + k * .08));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ellipse(ctx, cx, f.y + 2, rr * 1.5, Math.max(3, f.h * .11));
      ctx.fill();
      ctx.strokeStyle = rgba(acc, .3 + k * .34);
      ctx.lineWidth = 1.2;
      ellipse(ctx, cx, f.y + 2, rr, Math.max(2.4, f.h * .075));
      ctx.stroke();
      if (armed) {
        // 水花刀 armed: a slow second ring, so the enchant is visible from
        // the other side of the stage.
        ctx.setLineDash([3, 5]);
        ctx.lineDashOffset = -time * 22;
        ctx.strokeStyle = rgba(acc, .5);
        ctx.lineWidth = 1;
        ellipse(ctx, cx, f.y + 2, rr * 1.28, Math.max(3, f.h * .095));
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // orbiting droplets
    for (let i = 0; i < count; i++) {
      const a = time * (.9 + k * .5) + i * TAU / count;
      const rx = f.w * (.62 + k * .16);
      const px = cx + Math.cos(a) * rx;
      const py = cy + Math.sin(a * 1.15) * f.h * .5 - f.h * .08;
      const r = 1.5 + (full ? 1.4 : .8) * (0.6 + .4 * Math.sin(time * 4 + i));
      const g = ctx.createRadialGradient(px, py, 0, px, py, Math.max(2, r * 3));
      g.addColorStop(0, rgba('#f4ffff', .85));
      g.addColorStop(.45, rgba(acc, .5));
      g.addColorStop(1, rgba(acc, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2, r * 3), 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgba('#f2ffff', .7);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(.8, r * .6), 0, TAU);
      ctx.fill();
    }
    if (full) {
      // a full pool: thin crest lines above the head
      ctx.strokeStyle = rgba(acc, .45 + .2 * Math.sin(time * 3));
      ctx.lineWidth = 1.2;
      for (let i = -1; i <= 1; i++) {
        const bx = cx + i * f.w * .3;
        const by = f.y - f.h * 1.12 + Math.sin(time * 2.4 + i) * 2;
        ctx.beginPath();
        ctx.moveTo(bx - 4, by + 3);
        ctx.quadraticCurveTo(bx, by - 3, bx + 4, by + 3);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 品粪师's 潜能爆发: a thick toxic aura that stays up for the full 10 s.
  function drawDungAura(ctx, f, time, layer) {
    if (!f || !(f.ultUntil > time)) return;
    const remain = Math.max(0, f.ultUntil - time);
    const k = Math.min(1, remain / .6);
    const col = '#6d8f2b';
    const acc = '#b7ff4a';
    const cx = f.x;
    const cy = f.y - f.h * .5;
    const pulse = .5 + .5 * Math.sin(time * 3.4);
    if (layer === 'back') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, f.h * 2.4);
      g.addColorStop(0, rgba(acc, (.18 + .06 * pulse) * k));
      g.addColorStop(.4, rgba(col, .18 * k));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ellipse(ctx, cx, cy, f.h * 2.4, f.h * 2.0);
      ctx.fill();
      // ground puddle
      const p = ctx.createRadialGradient(cx, f.y + 1, 2, cx, f.y + 1, f.w * 1.4);
      p.addColorStop(0, rgba(acc, .3 * k));
      p.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = p;
      ellipse(ctx, cx, f.y + 2, f.w * 1.45, f.h * .12);
      ctx.fill();
      // rising gas rings
      for (let i = 0; i < 4; i++) {
        const ph = (time * .55 + i * .27) % 1;
        const rr = f.w * (.4 + ph * .9);
        const yy = f.y - ph * f.h * 1.5;
        ctx.strokeStyle = rgba(acc, (1 - ph) * .22 * k);
        ctx.lineWidth = 1.3;
        ellipse(ctx, cx, yy, rr, rr * .3);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // bubbles rising out of him
      for (let i = 0; i < 9; i++) {
        const ph = (time * .9 + i * .37) % 1;
        const sx = cx + Math.sin(i * 2.3 + time * 1.1) * f.w * .7;
        const sy = f.y - ph * f.h * 1.7;
        const rr = 1.6 + (i % 3) * 1.5 + ph * 2.2;
        ctx.fillStyle = rgba(acc, (1 - ph) * .5 * k);
        ctx.beginPath();
        ctx.arc(sx, sy, rr, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = rgba('#d8ff9a', (1 - ph) * .3 * k);
        ctx.lineWidth = .8;
        ctx.stroke();
      }
      // orbiting flies
      for (let i = 0; i < 3; i++) {
        const a = time * (1.5 + i * .23) + i * 2.1;
        const sx = cx + Math.cos(a) * f.w * (.95 + i * .16);
        const sy = cy + Math.sin(a * 1.3) * f.h * .55;
        ctx.fillStyle = rgba('#2a3312', .85 * k);
        ctx.beginPath();
        ctx.arc(sx, sy, 1.5, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = rgba(acc, .65 * k);
        ctx.lineWidth = .8;
        ctx.beginPath();
        ctx.moveTo(sx - 3, sy - 2); ctx.lineTo(sx, sy);
        ctx.moveTo(sx + 3, sy - 2); ctx.lineTo(sx, sy);
        ctx.stroke();
      }
      // sickly crown ring
      ctx.strokeStyle = rgba(acc, (.3 + .2 * pulse) * k);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 7]);
      ctx.lineDashOffset = time * 26;
      ellipse(ctx, cx, f.y - f.h * 1.02, f.w * .7, f.h * .12);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // 拳击手: 潜能爆发 / 无终连打. The burst is a hot gold shell; the ultimate
  // adds a wider flower-lit arena and drifting petals (极限人).
  function drawBoxerAura(ctx, f, time, layer) {
    if (!f || f.dead || !f.char) return;
    const ult = f.boxerUltUntil > time;
    const burst = f.boxerBurstUntil > time;
    if (!ult && !burst) return;
    const acc = f.char.accent || '#ffd36e';
    const col = f.char.color || '#c76a5f';
    const cx = f.x, cy = f.y - f.h * .5;
    const pulse = .5 + .5 * Math.sin(time * 5.2);
    const k = ult ? 1 : .7;
    if (layer === 'back') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, f.h * (ult ? 2.2 : 1.7));
      g.addColorStop(0, rgba(acc, (.14 + .05 * pulse) * k));
      g.addColorStop(.45, rgba(col, .1 * k));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ellipse(ctx, cx, cy, f.h * (ult ? 2.2 : 1.7), f.h * 1.6);
      ctx.fill();
      // speed ring under the feet
      ctx.strokeStyle = rgba(acc, (.3 + .15 * pulse) * k);
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 7]);
      ctx.lineDashOffset = -time * 48;
      ellipse(ctx, cx, f.y + 2, f.w * .9, Math.max(3, f.h * .12));
      ctx.stroke();
      ctx.setLineDash([]);
      // impact streaks behind the shoulders
      for (let i = 0; i < 5; i++) {
        const yy = cy + (i - 2) * f.h * .16;
        const off = (time * 150 + i * 23) % 54;
        ctx.strokeStyle = rgba(acc, .16 * k);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - (f.facing || 1) * (f.w * .5 + off), yy);
        ctx.lineTo(cx - (f.facing || 1) * (f.w * 1.3 + off), yy - 3);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // gold sparks / petals
      for (let i = 0; i < (ult ? 9 : 5); i++) {
        const a = time * 1.3 + i * 2.1;
        const rr = f.w * (.7 + .3 * hash(i + 2));
        const px = cx + Math.cos(a) * rr;
        const py = cy + Math.sin(a * .8) * f.h * .55;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(a);
        ctx.fillStyle = rgba(i % 2 ? acc : '#ff9fb0', .35 + .3 * Math.abs(Math.sin(time * 3 + i)));
        ctx.beginPath();
        ctx.ellipse(0, 0, ult ? 3.4 : 2.4, 1.3, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // 矢量之王: an orbit of direction chevrons whose count is the passive
  // dimension, plus a coordinate-frame overlay while 矢量升维 is active.
  function drawVectorAura(ctx, f, time, layer) {
    if (!f || f.dead || !f.char) return;
    const dim = Math.max(1, Math.min(12, Number(f.vectorDim) || 1));
    const ult = f.vectorUltUntil > time;
    const surge = f.vectorSurgeUntil > time;
    const col = f.char.accent || '#5ff0d6';
    const cx = f.x;
    const cy = f.y - f.h * .55;
    const spin = time * (ult ? 1.9 : .9);
    const k = ult ? 1 : .62;
    if (layer === 'back') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (ult) {
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, f.h * 2.1);
        g.addColorStop(0, rgba(col, .1));
        g.addColorStop(.55, rgba(col, .045));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ellipse(ctx, cx, cy, f.h * 2.1, f.h * 1.6);
        ctx.fill();
      }
      // One chevron per dimension, on a flattened orbit.
      for (let i = 0; i < dim; i++) {
        const a = spin + i * TAU / dim;
        const rr = f.w * (ult ? 1.02 : .86);
        const sx = cx + Math.cos(a) * rr;
        const sy = cy + Math.sin(a) * rr * .48;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a);
        ctx.strokeStyle = rgba(col, (.3 + .1 * Math.sin(time * 5 + i)) * k);
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-4.5, -4);
        ctx.lineTo(4.5, 0);
        ctx.lineTo(-4.5, 4);
        ctx.stroke();
        ctx.restore();
      }
      if (ult) {
        // Two counter-rotating coordinate diamonds.
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(spin * .7);
        ctx.strokeStyle = rgba(col, .2);
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 9]);
        poly(ctx, [[0, -f.h * .78], [f.w * .86, 0], [0, f.h * .78], [-f.w * .86, 0]], false);
        ctx.stroke();
        ctx.rotate(-spin * 1.25);
        ctx.strokeStyle = rgba('#f2fffb', .15);
        poly(ctx, [[0, -f.h * .58], [f.w * .62, 0], [0, f.h * .58], [-f.w * .62, 0]], false);
        ctx.stroke();
        ctx.restore();
        // A thin ground axis makes the ultimate read on flat stages.
        ctx.strokeStyle = rgba(col, .22);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - f.w * 1.25, f.y + 2);
        ctx.lineTo(cx + f.w * 1.25, f.y + 2);
        ctx.stroke();
      }
      if (surge) {
        const dir = f.facing >= 0 ? -1 : 1;
        ctx.strokeStyle = rgba(col, .4);
        ctx.lineWidth = 1.3;
        for (let i = 0; i < 4; i++) {
          const ly = f.y - f.h * (.18 + i * .2);
          const len = f.w * (.55 + i * .12);
          ctx.beginPath();
          ctx.moveTo(cx + dir * f.w * .55, ly);
          ctx.lineTo(cx + dir * (f.w * .55 + len), ly);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (ult) {
        // Small vector ticks rising around the body.
        for (let i = 0; i < 7; i++) {
          const ph = (time * .7 + i * .19) % 1;
          const sx = cx + Math.sin(i * 2.1 + time * .8) * f.w * .72;
          const sy = f.y - ph * f.h * 1.45;
          const size = 2.4 + (i % 3) * 1.2;
          ctx.strokeStyle = rgba(col, (1 - ph) * .45);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(sx - size, sy + size * .5);
          ctx.lineTo(sx, sy - size * .5);
          ctx.lineTo(sx + size, sy + size * .5);
          ctx.stroke();
        }
        // Crown of chevrons above the head.
        for (let i = -1; i <= 1; i++) {
          const a = spin * .6 + i * .5;
          const sx = cx + Math.sin(a) * f.w * .35;
          const sy = f.y - f.h * 1.12 + Math.cos(a) * 3;
          ctx.strokeStyle = rgba(col, .55);
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(sx - 4, sy + 3);
          ctx.lineTo(sx, sy - 3);
          ctx.lineTo(sx + 4, sy + 3);
          ctx.stroke();
        }
      }
      if (surge) {
        ctx.strokeStyle = rgba('#f2fffb', .35);
        ctx.lineWidth = 1.1;
        for (let i = 0; i < 3; i++) {
          const a = time * 3 + i * 2.1;
          const sx = cx + Math.cos(a) * f.w * .66;
          const sy = cy + Math.sin(a) * f.h * .55;
          ctx.beginPath();
          ctx.moveTo(sx - 3, sy);
          ctx.lineTo(sx + 3, sy);
          ctx.moveTo(sx, sy - 3);
          ctx.lineTo(sx, sy + 3);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  /* Arena helper used by game: auto position ground */
  function findGroundY(arena, tileX) {
    for (let y = 0; y < arena.height; y++) {
      const id = arena.tiles[y][tileX];
      if (id) return y * TILE;
    }
    return arena.height * TILE;
  }

  SF.Render = {
    rgba, mix, shade, hash, roundRect, ellipse, poly,
    drawStage, computeView, drawBackground, drawTiles,
    drawFighter, drawMinion, drawProjectile, drawOrbit, drawZone, paintPortrait, paintArenaPreview,
    // v18: the four 拳影 silhouettes are shared by the projectile renderer,
    // the melee 连打 burst and the art preview / tests.
    drawFistShadow, drawPunchFist, FIST_VARIANTS,
    drawCinematicDim, drawCinematicAura, drawCinematicFrame, drawNewleafAura, drawDungAura, drawVectorAura, drawBolanAura, cinematicIntensity,
    relicIconSVG, drawRelicIcon, relicIconPaths, drawAwakenAura,
    rgbaValue: rgba, findGroundY, matOf
  };
})(window.SF);
