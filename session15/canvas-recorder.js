/* A tiny SVG path parser, enough for the relic icons (M/L/H/V/C/S/Q/T/A/Z,
   absolute and relative). Path2D is not available outside the browser, so the
   recorder supplies this instead. */
function parsePathData(d) {
  const out = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/gi;
  let cmd = null;
  let nums = [];
  const flush = () => {
    if (!cmd) return;
    const need = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[cmd.toUpperCase()];
    if (need === 0) { out.push([cmd]); nums = []; return; }
    while (nums.length >= need) {
      out.push([cmd].concat(nums.slice(0, need)));
      nums = nums.slice(need);
      // repeated coordinates continue the same command (M becomes L)
      if (cmd === 'M') cmd = 'L';
      else if (cmd === 'm') cmd = 'l';
    }
  };
  let m;
  while ((m = re.exec(d))) {
    if (m[1]) {
      flush();
      cmd = m[1];
      nums = [];
    } else if (cmd) {
      nums.push(parseFloat(m[2]));
    }
  }
  flush();
  return out;
}

class Path2DShim {
  constructor(d) { this.cmds = typeof d === 'string' ? parsePathData(d) : []; }
}

/* Session15: an offline Canvas2D recorder.
   No browser is available in this environment (Chromium's IPC is blocked), so
   the art is drawn through this shim: every path is flattened into absolute
   coordinates (the full transform stack is applied), and fills / strokes are
   emitted as primitives for rasterize.py (Pillow).

   Supported: save/restore, translate/rotate/scale/setTransform, beginPath,
   moveTo/lineTo/quadraticCurveTo/bezierCurveTo/arc/ellipse/rect,
   fill/stroke/closePath, fillRect/strokeRect/clearRect, linear & radial
   gradients (sampled to one colour), globalAlpha, lineWidth, fillStyle /
   strokeStyle with '#rgb' / '#rrggbb' / rgb() / rgba().
   Ignored on purpose: shadows, dashes, composite modes, text. */
'use strict';

function mul(m, n) {
  // m * n, both [a,b,c,d,e,f]
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5]
  ];
}
function apply(m, x, y) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}
function det(m) { return Math.abs(m[0] * m[3] - m[1] * m[2]) || 1; }

function parseColor(v) {
  if (!v) return [255, 255, 255, 1];
  if (typeof v === 'object' && v.__grad) return v.sample();
  const s = String(v).trim();
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16);
    if (!Number.isFinite(n)) return [255, 255, 255, 1];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  const m = s.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const p = m[1].split(',').map((x) => parseFloat(x));
    return [p[0] | 0, p[1] | 0, p[2] | 0, p.length > 3 ? p[3] : 1];
  }
  if (s === 'transparent') return [0, 0, 0, 0];
  return [255, 255, 255, 1];
}

function makeGradient(kind, args) {
  const stops = [];
  return {
    __grad: true,
    kind, args, stops,
    addColorStop(p, c) { stops.push([Math.max(0, Math.min(1, p)), parseColor(c)]); },
    sample() {
      if (!stops.length) return [255, 255, 255, 1];
      const sorted = stops.slice().sort((a, b) => a[0] - b[0]);
      const t = .5;
      let lo = sorted[0], hi = sorted[sorted.length - 1];
      for (let i = 0; i < sorted.length - 1; i++) {
        if (t >= sorted[i][0] && t <= sorted[i + 1][0]) { lo = sorted[i]; hi = sorted[i + 1]; break; }
      }
      const span = Math.max(1e-6, hi[0] - lo[0]);
      const k = Math.max(0, Math.min(1, (t - lo[0]) / span));
      return [
        Math.round(lo[1][0] + (hi[1][0] - lo[1][0]) * k),
        Math.round(lo[1][1] + (hi[1][1] - lo[1][1]) * k),
        Math.round(lo[1][2] + (hi[1][2] - lo[1][2]) * k),
        lo[1][3] + (hi[1][3] - lo[1][3]) * k
      ];
    }
  };
}

class Recorder {
  constructor(w, h) {
    this.width = w;
    this.height = h;
    this.ops = [];
    this.m = [1, 0, 0, 1, 0, 0];
    this.stack = [];
    this.alpha = 1;
    this.fillStyle = '#ffffff';
    this.strokeStyle = '#ffffff';
    this.lineWidth = 1;
    this.lineCap = 'butt';
    this.lineJoin = 'miter';
    this.globalCompositeOperation = 'source-over';
    this.shadowColor = 'rgba(0,0,0,0)';
    this.shadowBlur = 0;
    this.path = [];
    this.cur = null;
    this.font = '10px sans-serif';
    this.textAlign = 'left';
    this.textBaseline = 'alphabetic';
    this.lineDashOffset = 0;
  }
  /* --- state --- */
  save() {
    this.stack.push({
      m: this.m.slice(), alpha: this.alpha, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle,
      lineWidth: this.lineWidth, lineCap: this.lineCap, lineJoin: this.lineJoin,
      globalCompositeOperation: this.globalCompositeOperation
    });
  }
  restore() {
    const s = this.stack.pop();
    if (!s) return;
    this.m = s.m; this.alpha = s.alpha; this.fillStyle = s.fillStyle; this.strokeStyle = s.strokeStyle;
    this.lineWidth = s.lineWidth; this.lineCap = s.lineCap; this.lineJoin = s.lineJoin;
    this.globalCompositeOperation = s.globalCompositeOperation;
  }
  /* --- transforms --- */
  setTransform(a, b, c, d, e, f) { this.m = [a, b, c, d, e, f]; }
  resetTransform() { this.m = [1, 0, 0, 1, 0, 0]; }
  transform(a, b, c, d, e, f) { this.m = mul(this.m, [a, b, c, d, e, f]); }
  translate(x, y) { this.transform(1, 0, 0, 1, x, y); }
  scale(x, y) { this.transform(x, 0, 0, y, 0, 0); }
  rotate(a) { this.transform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0); }
  /* --- path --- */
  beginPath() { this.path = []; this.cur = null; }
  closePath() { if (this.cur) { this.cur.closed = true; this.cur = null; } }
  moveTo(x, y) { this.cur = { pts: [apply(this.m, x, y)], closed: false }; this.path.push(this.cur); }
  lineTo(x, y) {
    if (!this.cur) this.moveTo(x, y);
    else this.cur.pts.push(apply(this.m, x, y));
  }
  _last() {
    const p = this.cur && this.cur.pts.length ? this.cur.pts[this.cur.pts.length - 1] : [0, 0];
    return p;
  }
  quadraticCurveTo(cx, cy, x, y) {
    if (!this.cur) this.moveTo(cx, cy);
    const p0 = this._last();
    const p1 = apply(this.m, cx, cy);
    const p2 = apply(this.m, x, y);
    for (let i = 1; i <= 10; i++) {
      const t = i / 10, u = 1 - t;
      this.cur.pts.push([
        u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
        u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]
      ]);
    }
  }
  bezierCurveTo(c1x, c1y, c2x, c2y, x, y) {
    if (!this.cur) this.moveTo(c1x, c1y);
    const p0 = this._last();
    const p1 = apply(this.m, c1x, c1y);
    const p2 = apply(this.m, c2x, c2y);
    const p3 = apply(this.m, x, y);
    for (let i = 1; i <= 14; i++) {
      const t = i / 14, u = 1 - t;
      this.cur.pts.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
      ]);
    }
  }
  arc(cx, cy, r, s, e, anti) { this.ellipse(cx, cy, r, r, 0, s, e, anti); }
  ellipse(cx, cy, rx, ry, rot, s, e, anti) {
    const steps = 40;
    const start = s;
    let end = e;
    let span = end - start;
    if (Math.abs(span) < 1e-6) span = Math.PI * 2;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const a = start + span * (i / steps);
      const lx = Math.cos(a) * rx;
      const ly = Math.sin(a) * ry;
      pts.push(apply(this.m, cx + lx * Math.cos(rot) - ly * Math.sin(rot), cy + lx * Math.sin(rot) + ly * Math.cos(rot)));
    }
    if (!this.cur) { this.cur = { pts, closed: false }; this.path.push(this.cur); }
    else this.cur.pts.push(...pts);
  }
  rect(x, y, w, h) {
    this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h);
  }
  arcTo() { /* unused */ }
  /* --- paint --- */
  _push(prim) {
    if (!prim.pts || prim.pts.length < 2) return;
    this.ops.push(prim);
  }
  // Replays a Path2DShim through the current transform as subpaths.
  _replay(path) {
    if (!path || !Array.isArray(path.cmds)) return;
    this.beginPath();
    let cx = 0, cy = 0, sx = 0, sy = 0;
    path.cmds.forEach((c) => {
      const k = c[0];
      const rel = k === k.toLowerCase();
      const ox = rel ? cx : 0;
      const oy = rel ? cy : 0;
      const n = c.slice(1);
      switch (k.toUpperCase()) {
        case 'M': cx = ox + n[0]; cy = oy + n[1]; sx = cx; sy = cy; this.moveTo(cx, cy); break;
        case 'L': cx = ox + n[0]; cy = oy + n[1]; this.lineTo(cx, cy); break;
        case 'H': cx = ox + n[0]; this.lineTo(cx, cy); break;
        case 'V': cy = oy + n[0]; this.lineTo(cx, cy); break;
        case 'C':
          this.bezierCurveTo(ox + n[0], oy + n[1], ox + n[2], oy + n[3], ox + n[4], oy + n[5]);
          cx = ox + n[4]; cy = oy + n[5];
          break;
        case 'S': {
          const lx = cx, ly = cy;
          this.bezierCurveTo(2 * lx - lx, 2 * ly - ly, ox + n[0], oy + n[1], ox + n[2], oy + n[3]);
          cx = ox + n[2]; cy = oy + n[3];
          break;
        }
        case 'Q': this.quadraticCurveTo(ox + n[0], oy + n[1], ox + n[2], oy + n[3]); cx = ox + n[2]; cy = oy + n[3]; break;
        case 'T': this.quadraticCurveTo(cx, cy, ox + n[0], oy + n[1]); cx = ox + n[0]; cy = oy + n[1]; break;
        case 'A': cx = ox + n[5]; cy = oy + n[6]; this.lineTo(cx, cy); break;
        case 'Z': cx = sx; cy = sy; this.closePath(); break;
        default: break;
      }
    });
  }
  _color(v) {
    const c = parseColor(v);
    return [c[0], c[1], c[2], Math.max(0, Math.min(1, c[3] * this.alpha))];
  }
  fill(path) {
    if (path) this._replay(path);
    this.path.forEach((sub) => {
      if (!sub.pts.length) return;
      this._push({ t: 'fill', pts: sub.pts, closed: sub.closed, c: this._color(this.fillStyle) });
    });
  }
  stroke(path) {
    if (path) this._replay(path);
    const scale = Math.sqrt(det(this.m));
    const w = Math.max(.4, this.lineWidth * scale);
    this.path.forEach((sub) => {
      if (!sub.pts.length) return;
      if (sub.pts.length === 1) return;
      this._push({ t: 'stroke', pts: sub.pts, closed: sub.closed, c: this._color(this.strokeStyle), w, cap: this.lineCap });
    });
  }
  fillRect(x, y, w, h) {
    const pts = [apply(this.m, x, y), apply(this.m, x + w, y), apply(this.m, x + w, y + h), apply(this.m, x, y + h)];
    this._push({ t: 'fill', pts, closed: true, c: this._color(this.fillStyle) });
  }
  strokeRect(x, y, w, h) {
    const pts = [apply(this.m, x, y), apply(this.m, x + w, y), apply(this.m, x + w, y + h), apply(this.m, x, y + h)];
    this._push({ t: 'stroke', pts, closed: true, c: this._color(this.strokeStyle), w: Math.max(.4, this.lineWidth * Math.sqrt(det(this.m))), cap: this.lineCap });
  }
  clearRect() { /* the raster starts opaque */ }
  clip() { /* ignore */ }
  setLineDash() { /* ignore dash pattern */ }
  /* --- gradients / text --- */
  createLinearGradient(x0, y0, x1, y1) { return makeGradient('linear', [x0, y0, x1, y1]); }
  createRadialGradient(x0, y0, r0, x1, y1, r1) { return makeGradient('radial', [x0, y0, r0, x1, y1, r1]); }
  createPattern() { return '#888888'; }
  fillText() { /* text is not part of the body art */ }
  strokeText() {}
  measureText(t) { return { width: String(t || '').length * 6 }; }
  /* drawImage: the entry art renders into an offscreen cache canvas and then
     blits it. A stub canvas carries its recorder on `__recorder`, so the blit
     replays those ops through the current transform instead of a bitmap. */
  drawImage(src, dx, dy, dw, dh) {
    const rec = src && src.__recorder;
    if (!rec) return;
    const sw = Math.max(1, rec.width || 1);
    const sh = Math.max(1, rec.height || 1);
    const w = dw == null ? sw : dw;
    const h = dh == null ? sh : dh;
    const x = dx || 0, y = dy || 0;
    const scale = Math.sqrt(det(this.m));
    rec.ops.forEach((op) => {
      const pts = op.pts.map((p) => apply(this.m, x + (p[0] / sw) * w, y + (p[1] / sh) * h));
      this.ops.push(Object.assign({}, op, {
        pts,
        c: [op.c[0], op.c[1], op.c[2], op.c[3] * this.alpha],
        w: (op.w || 1) * scale
      }));
    });
  }
  toJSON() { return { width: this.width, height: this.height, ops: this.ops }; }
}

module.exports = { Recorder, Path2DShim, parsePathData };
