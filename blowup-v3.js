/* ============================================================
   Billy Newton · Portfolio 2027 · v3 idea · the name blows up
   After 10s without input on the cover, the eleven letters of
   "Billy Newton" inflate into foil balloons ONE LETTER AT A TIME, in a
   random order that changes every time: the next letter only starts once
   the one before has finished swelling, and they pile up until they fill
   the screen (Figma 674:16664: the refs).
   The footer (Figma 636:5548) does it too, 5s after its pills settle (the
   stage stays black): the pills fall away, then every word on screen inflates
   ONE SENTENCE AT A TIME: "Call me maybe?", then the email, then the phone
   number, then the backwards name (mirrored balloons). All black, one or
   two white. They sit in three sheets in depth and only collide within their
   own sheet, so they layer without passing through each other; once they are
   all up they keep getting bigger until the box is squeezed full, then stop.
   It repeats after 15s without input.
   - Each balloon is a real mesh built in the browser from the Inter glyph:
     raster -> signed distance field -> fattened outline -> Poisson
     "inflate" height -> two-sided mesh. At rest it is the flat white glyph,
     pixel-for-pixel over the HTML letter, so the hand-off is invisible.
   - Matter.js (already on the page) packs them inside the box.
     The cursor shoves them; they can be grabbed and thrown.
   - When the visitor moves on (a scroll, a key, a touch-move, a click off
     the balloons) they are let go and float up and away; the letters they
     came from return (scrambled in on the cover, risen on the footer).
   - Every repeat takes the next of the site's colours. The cover opens on
     pink: #FF1AD1 -> #181818 -> #F55213 -> pink ...;
     the footer is always black balloons with one or two in white.
   Review helpers:  B = blow up / let go now,  C = next colour,
                    ?idle=3 (cover, s)  ?foot=5 (footer, s)  ?grow=900 (cover, ms per letter)  ?fgrow=600 (footer, ms per sentence)  ?pause=700 (footer, ms between sentences)  ?swell=.05 (footer, growth per second)
                    ?step= (ms between letters, default = one at a time)  ?skin=blue|mix|chrome|pink (pins a look)
   ============================================================ */
(() => {
  const Cover = window.Cover, M = window.Matter;
  if (!Cover || !M || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const q = new URLSearchParams(location.search);
  const IDLE_MS = (parseFloat(q.get('idle')) || 10) * 1000;   // cover: this long without input
  const FOOT_MS = (parseFloat(q.get('foot')) || 15) * 1000;   // footer: the first blow-up comes as the stage turns blue; after that it repeats when this long passes without input
  const NAME_LINE = 0;

  /* ---- look */
  const SKINS = {
    blue:   { cols: ['#1450ff'], metal: 0 },
    mix:    { cols: ['#186AFF', '#FF1AD1', '#B3FF1A', '#AA00FF', '#FF591A', '#186AFF', '#f4f4f4', '#FF591A', '#AA00FF', '#B3FF1A', '#FF1AD1'], metal: 0 },
    chrome: { cols: ['#eef1f5'], metal: 1 },
    pink:   { cols: ['#ff5fae'], metal: 0 },
  };
  const CYCLE = ['#FF1AD1', '#181818', '#F55213'];              // the cover's colours, pink first: each repeat takes the next one (no blue or green)
  const FOOT_BLACK = '#141414', FOOT_WHITE = '#f4f4f4';         // the footer: every letter black, one or two white
  const FOOT_BIG = 0, BIG_MIN = 1.7, BIG_MAX = 2.4;             // how many balloons blow up bigger than the rest, and by how much (0: Billy wants them all one size)
  let pinned = SKINS[q.get('skin')] ? q.get('skin') : null;     // ?skin= pins one of the looks above instead

  /* ---- balloon geometry (all in em) */
  const R = 256;          // raster px per em
  const CELL = 2;         // mesh cell, raster px
  const PAD = .17;        // raster margin, em (must clear FAT)
  const FAT = .043;       // how far the outline swells when inflated, em
  const SEAM = .030;      // softens the wall at the seam (0 = round tube, bigger = pinched foil)
  const PUFF = 1.12;      // thickness
  /* ---- choreography */
  const GROW_MS = parseFloat(q.get('grow')) || 900;        // how long one letter takes to swell to full size
  const STEP = parseFloat(q.get('step')) || 0;             // ms between letters; 0 = one at a time, the next starts once the one before has finished
  const FOOT_GROW = parseFloat(q.get('fgrow')) || 600;     // footer: how long one balloon takes to swell (a whole sentence goes together)
  const RIPPLE = 25;                                       // footer: within a sentence the letters start this many ms apart, left to right
  const FOOT_PAUSE = q.has('pause') ? parseFloat(q.get('pause')) || 0 : 700;   // footer: a beat between one sentence finishing and the next starting, so each can be taken in
  /* footer: real physics in depth. The balloons sit in LAYERS sheets, one behind another; a balloon only collides with those in its own sheet (and the walls),
     so sheets overlap as layers and nothing passes through anything else. Once every sentence is up they all keep getting bigger (SWELL per second), pushing
     each other, until the composition is squeezed into the box: then the swell stops. */
  const LAYERS = 3, LAYER_GAP = .62, FOOT_TILT = .7;      // sheets; how far apart they sit (em of balloon size, more than a tilted balloon is deep); how much less they tilt than the cover's
  const PACK0 = .42;                                       // how full each sheet is when the last sentence has inflated (share of the box its balloons' boxes cover)
  const SWELL = q.has('swell') ? parseFloat(q.get('swell')) || 0 : .05;
  /* measured: the pressing stays flat (about .002) until a sheet is roughly .72 full, then climbs steeply (.005 at .72, .012 at .79, .03 at .88): that knee is "squeezed" */
  const PACK_MAX = parseFloat(q.get('pack')) || .76, SQUEEZE = parseFloat(q.get('squeeze')) || .006;   // the swell stops when a sheet is this full, or sooner if the balloons are pressing into each other this hard (mean overlap, em)
  const TAGS_OUT = 750;                                    // footer: the pills fall away first; the first sentence waits this long for them
  const FILL = .68, FLOAT = .0013;                          // how full the screen gets; how hard the balloons rise when let go (px / ms^2)
  const FOV = 30 * Math.PI / 180, LANE = .34, TILT = .42, PULL = 7e-7;

  const card = Cover.card, block = Cover.block;
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ============================================================ 1. glyph -> balloon mesh */
  function edt(feat, W, H){                    // Felzenszwalb: distance (px) to the nearest feature pixel
    const INF = 1e20, n = Math.max(W, H);
    const f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(W * H);
    for (let i = 0; i < W * H; i++) g[i] = feat[i] ? 0 : INF;
    const pass = (off, stride, len) => {
      for (let i = 0; i < len; i++) f[i] = g[off + i * stride];
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let i = 1; i < len; i++){
        let s = ((f[i] + i * i) - (f[v[k]] + v[k] * v[k])) / (2 * i - 2 * v[k]);
        while (s <= z[k]){ k--; s = ((f[i] + i * i) - (f[v[k]] + v[k] * v[k])) / (2 * i - 2 * v[k]); }
        k++; v[k] = i; z[k] = s; z[k + 1] = INF;
      }
      k = 0;
      for (let i = 0; i < len; i++){ while (z[k + 1] < i) k++; const p = v[k]; g[off + i * stride] = (i - p) * (i - p) + f[p]; }
    };
    for (let x = 0; x < W; x++) pass(x, W, H);
    for (let y = 0; y < H; y++) pass(y * W, 1, W);
    const out = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) out[i] = Math.sqrt(g[i]);
    return out;
  }
  function blur3(a, W, H){
    const b = new Float32Array(a.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
      const i = y * W + x, l = x ? i - 1 : i, r = x < W - 1 ? i + 1 : i; b[i] = (a[l] + a[i] + a[r]) / 3; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
      const i = y * W + x, u = y ? i - W : i, d = y < H - 1 ? i + W : i; a[i] = (b[u] + b[i] + b[d]) / 3; }
    return a;
  }
  const scratch = document.createElement('canvas');
  function buildGlyph(ch, family){
    const ctx = scratch.getContext('2d', { willReadFrequently: true });
    const font = `500 ${R}px ${family}`;
    ctx.font = font; const m = ctx.measureText(ch);
    const pad = Math.ceil(PAD * R);
    const ox = pad + Math.ceil(m.actualBoundingBoxLeft) + 1, oy = pad + Math.ceil(m.actualBoundingBoxAscent) + 1;
    let W = ox + Math.ceil(m.actualBoundingBoxRight) + pad + 2, H = oy + Math.ceil(m.actualBoundingBoxDescent) + pad + 2;
    W += (CELL - (W - 1) % CELL) % CELL; H += (CELL - (H - 1) % CELL) % CELL;
    scratch.width = W; scratch.height = H;
    ctx.font = font; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff'; ctx.fillText(ch, ox, oy);
    const px = ctx.getImageData(0, 0, W, H).data, N = W * H;
    const ins = new Uint8Array(N), outs = new Uint8Array(N);
    for (let i = 0; i < N; i++){ ins[i] = px[i * 4 + 3] >= 128 ? 1 : 0; outs[i] = 1 - ins[i]; }
    const dIn = edt(ins, W, H), dOut = edt(outs, W, H);
    const sd = new Float32Array(N);                          // signed distance to the glyph outline, px (+ outside)
    for (let i = 0; i < N; i++) sd[i] = ins[i] ? -(dOut[i] - .5) : dIn[i] - .5;
    blur3(blur3(sd, W, H), W, H);
    const samp = (a, x, y) => {
      x = x < 0 ? 0 : x > W - 1.001 ? W - 1.001 : x; y = y < 0 ? 0 : y > H - 1.001 ? H - 1.001 : y;
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * W + x0;
      return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + W] * (1 - fx) + a[i + W + 1] * fx) * fy;
    };
    const grad = (x, y) => { let gx = samp(sd, x + 1, y) - samp(sd, x - 1, y), gy = samp(sd, x, y + 1) - samp(sd, x, y - 1); const l = Math.hypot(gx, gy) || 1; return [gx / l, gy / l]; };

    /* inflate: solve  laplacian(u) = -1  inside the fattened outline, u = 0 on it.
       sqrt(2u) is then a round tube across every stroke; SEAM pinches the wall where the two sheets meet. */
    const k = FAT * R, u = new Float32Array(N), idx = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++){ const i = y * W + x; if (sd[i] < k) idx.push(i); }
    const om = 1.88, n = idx.length;
    for (let it = 0; it < 130; it++){
      if (it & 1) for (let j = n - 1; j >= 0; j--){ const i = idx[j]; u[i] += om * (.25 * (u[i - 1] + u[i + 1] + u[i - W] + u[i + W] + 1) - u[i]); }
      else for (let j = 0; j < n; j++){ const i = idx[j]; u[i] += om * (.25 * (u[i - 1] + u[i + 1] + u[i - W] + u[i + W] + 1) - u[i]); }
    }
    const e = SEAM * R, hgt = new Float32Array(N);
    for (let j = 0; j < n; j++){ const i = idx[j]; hgt[i] = PUFF * (Math.sqrt(2 * Math.max(0, u[i]) + e * e) - e); }

    /* mesh: every grid cell that touches the fat shape; outside corners are pulled onto its outline */
    const GW = ((W - 1) / CELL | 0) + 1, GH = ((H - 1) / CELL | 0) + 1;
    const inF = new Uint8Array(GW * GH), vid = new Int32Array(GW * GH).fill(-1);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) inF[j * GW + i] = sd[(j * CELL) * W + i * CELL] < k ? 1 : 0;
    const verts = [], tris = [];
    const vert = (i, j) => {
      const g = j * GW + i; if (vid[g] >= 0) return vid[g];
      let x = i * CELL, y = j * CELL, h = 0;
      if (inF[g]) h = hgt[y * W + x];
      else for (let s = 0; s < 3; s++){ const [gx, gy] = grad(x, y), d = samp(sd, x, y) - k; x -= gx * d; y -= gy * d; }
      let x0 = x, y0 = y;                                    // where this vertex sits on the flat glyph
      for (let s = 0; s < 4; s++){ const d = samp(sd, x0, y0); if (d <= 0) break; const [gx, gy] = grad(x0, y0); x0 -= gx * d; y0 -= gy * d; }
      const [gx, gy] = grad(x, y);
      const id = verts.length / 12;
      verts.push((x - ox) / R, (oy - y) / R, (x0 - ox) / R, (oy - y0) / R, h / R, 0, 0, 0, Math.max(0, k - samp(sd, x, y)) / R, gx, -gy, samp(sd, x, y) > 0 ? 1 : 0);
      return vid[g] = id;
    };
    for (let j = 0; j < GH - 1; j++) for (let i = 0; i < GW - 1; i++){
      const g = j * GW + i; if (!(inF[g] | inF[g + 1] | inF[g + GW] | inF[g + GW + 1])) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i + 1, j + 1), d = vert(i, j + 1);
      tris.push(a, d, c, a, c, b);
    }
    const V = new Float32Array(verts), nv = V.length / 12;
    for (let t = 0; t < tris.length; t += 3){               // area-weighted vertex normals
      const a = tris[t] * 12, b = tris[t + 1] * 12, c = tris[t + 2] * 12;
      const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 4] - V[a + 4], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 4] - V[a + 4];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const o of [a, b, c]){ V[o + 5] += nx; V[o + 6] += ny; V[o + 7] += nz; }
    }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < nv; i++){ const o = i * 12, l = Math.hypot(V[o + 5], V[o + 6], V[o + 7]);
      if (l > 1e-12){ V[o + 5] /= l; V[o + 6] /= l; V[o + 7] /= l; } else { V[o + 5] = 0; V[o + 6] = 0; V[o + 7] = 1; }
      if (V[o] < x0) x0 = V[o]; if (V[o] > x1) x1 = V[o]; if (V[o + 1] < y0) y0 = V[o + 1]; if (V[o + 1] > y1) y1 = V[o + 1]; }
    return { V, I: nv > 65535 ? new Uint32Array(tris) : new Uint16Array(tris), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  }

  /* ============================================================ 2. WebGL */
  const cv = document.createElement('canvas'); cv.className = 'blowup'; cv.setAttribute('aria-hidden', 'true');
  const css = document.createElement('style');
  css.textContent = `.blowup{position:absolute; inset:0; width:100%; height:100%; pointer-events:none; display:none; z-index:4}
.blown > .blowup{display:block}
.blown.hot{cursor:grab} .blown.held{cursor:grabbing}`;
  document.head.appendChild(css); card.appendChild(cv);
  const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, depth: true });
  if (!gl) return;
  const uint32 = gl.getExtension('OES_element_index_uint');

  const VS = `
attribute vec2 aP1, aP0, aG; attribute float aH, aE, aF; attribute vec3 aN;
uniform mat4 uVP, uModel; uniform float uT, uSide;
varying vec3 vN, vW, vTg; varying float vE, vF; varying vec2 vP, vTl;
void main(){
  vec2 p = mix(aP0, aP1, clamp(uT, 0., 1.));
  vec4 w = uModel * vec4(p, aH * uT * uSide, 1.);
  vec3 n = normalize(vec3(aN.xy * uT, aN.z)); n.z *= uSide;
  vN = mat3(uModel) * n; vTg = mat3(uModel) * vec3(-aG.y, aG.x, 0.);
  vW = w.xyz; vE = aE; vP = aP1; vTl = vec2(-aG.y, aG.x); vF = aF;
  gl_Position = uVP * w;
}`;
  const FS = `
precision highp float;
uniform vec3 uCol, uCam; uniform float uT, uMetal, uShade, uSeed, uWrinkle;
varying vec3 vN, vW, vTg; varying float vE, vF; varying vec2 vP, vTl;
float hash(float n){ return fract(sin(n) * 43758.5453); }
float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(hash(i), hash(i + 1.), f); }
float rect(vec2 p, vec2 c, vec2 h, float s){ vec2 q = abs(p - c) - h; return (1. - smoothstep(-s, s, q.x)) * (1. - smoothstep(-s, s, q.y)); }
/* a small photo studio: a big overhead softbox, a tall strip left, a thin rim right, a dim floor */
float env(vec3 d, float soft){
  float e = .06 + .30 * smoothstep(-.3, 1., d.y);
  if (d.y > .02){ vec2 p = d.xz / d.y; e += 2.3 * rect(p, vec2(-.15, .55), vec2(1.25, .5), soft); }
  if (d.x < -.02){ vec2 p = d.yz / -d.x; e += 1.25 * rect(p, vec2(.25, .5), vec2(.42, 1.1), soft); }
  if (d.x > .02){ vec2 p = d.yz / d.x; e += .8 * rect(p, vec2(-.1, .3), vec2(.16, .9), soft * .8); }
  if (d.z > .02){ vec2 p = d.xy / d.z; e += .35 * rect(p, vec2(.5, -.9), vec2(1.2, .25), soft); }
  return e;
}
void main(){
  if (vF > .999 && uT < .03) discard;                      // flat: the swollen rim is folded away on the outline, drop its slivers
  vec3 n = normalize(vN), v = normalize(uCam - vW);
  /* foil creases: short ridges running in from the seam */
  vec3 tg = normalize(vTg + vec3(1e-5, 0., 0.));
  float s = dot(vP, normalize(vTl + vec2(1e-5, 0.))) * 40. + uSeed * 17.;
  float cr = (n1(s) - n1(s + .5)) + .6 * (n1(s * 2.7 + 9.) - n1(s * 2.7 + 9.5));
  float edge = (1. - smoothstep(.004, .062, vE)) * smoothstep(.0, .006, vE);
  n = normalize(n + tg * cr * edge * uWrinkle * smoothstep(.3, 1., uT));
  float ndv = max(dot(n, v), 0.);
  vec3 r = reflect(-v, n);
  float fres = pow(1. - ndv, 5.);
  vec3 col;
  if (uMetal > .5){
    float sky = smoothstep(-.12, .85, r.y), ground = .5 * smoothstep(-.12, -.9, r.y), band = 1. - smoothstep(.0, .2, abs(r.y + .06));
    float e = .17 + .74 * sky + ground - .2 * band + .5 * env(r, .10);     // bright room, lit floor, a dark horizon line
    col = uCol * pow(max(e, 0.), 1.3) + .2 * fres;
  } else {
    vec3 L = normalize(vec3(-.32, .72, .62));
    float ndl = dot(n, L);
    vec3 deep = uCol * uCol * .36 + uCol * .05;
    col = mix(deep, uCol, smoothstep(-.45, .85, ndl));
    col += uCol * pow(1. - ndv, 2.6) * .22;                 // light coming through the skin at the edges
    col += env(r, .26) * (.19 + .81 * fres);                // the glossy coat
    col += vec3(.07) * pow(1. - ndv, 3.);                   // a thin rim so the near-black one still reads on black
  }
  col *= mix(.70, 1., smoothstep(0., .035, vE));            // the seam sits in a little shadow
  col *= uShade;
  col = mix(vec3(1.), col, smoothstep(.02, .42, uT));       // flat = the white letter it came from
  gl_FragColor = vec4(min(col, 1.), 1.);
}`;
  function shader(type, src){ const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  let prog, loc = {};
  try {
    prog = gl.createProgram(); gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (err){ console.warn('[blowup]', err); return; }
  for (const a of ['aP1', 'aP0', 'aH', 'aN', 'aE', 'aG', 'aF']) loc[a] = gl.getAttribLocation(prog, a);
  for (const u of ['uVP', 'uModel', 'uT', 'uSide', 'uCol', 'uCam', 'uMetal', 'uShade', 'uSeed', 'uWrinkle']) loc[u] = gl.getUniformLocation(prog, u);

  const glyphs = {};
  function upload(ch, g){
    if (g.I instanceof Uint32Array && !uint32) return;
    g.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo); gl.bufferData(gl.ARRAY_BUFFER, g.V, gl.STATIC_DRAW);
    g.ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.I, gl.STATIC_DRAW);
    g.n = g.I.length; g.type = g.I instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; g.V = g.I = null;
    glyphs[ch] = g;
  }
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

  /* ============================================================ 3. build the letters once the font is in (one glyph per idle slice, well before the 10s) */
  let ready = false;
  const nameChars = () => Cover.chars.filter(c => c.li === NAME_LINE && !c.isSpace);
  /* the footer's words, one inline span per character so each can leave on its own (inline, so the kerning and the layout stay as they were) */
  const splitWord = el => { if (!el) return []; const txt = el.textContent, words = [[]]; el.textContent = '';
    for (const ch of txt){ if (ch === ' '){ el.appendChild(document.createTextNode(' ')); words.push([]); continue; }
      const sp = document.createElement('span'); sp.textContent = ch; el.appendChild(sp); words[words.length - 1].push(sp); }
    return words.filter(w => w.length); };
  const FT = window.Footer, ftc = FT && FT.contact;
  /* the footer inflates one sentence at a time, in this order: "Call me maybe?", then the email, then the phone number, then the name */
  const footWords = ftc ? [splitWord(ftc.querySelector('.l')).flat(), splitWord(ftc.querySelector('a[href^="mailto:"]')).flat(), splitWord(ftc.querySelector('a[href^="tel:"]')).flat()] : [];
  async function build(chars, family){
    for (const ch of chars){ if (glyphs[ch]) continue;
      await new Promise(r => (window.requestIdleCallback || setTimeout)(r, { timeout: 300 }));
      try { upload(ch, buildGlyph(ch, family)); } catch (err){ console.warn('[blowup]', ch, err); return false; } }
    return chars.every(ch => glyphs[ch]);
  }
  async function prepare(){
    const family = getComputedStyle(block).fontFamily;
    try { await document.fonts.load(`500 64px ${family.split(',')[0]}`); await document.fonts.ready; } catch {}
    ready = await build([...new Set(nameChars().map(c => c.orig))], family);                     // the cover's letters first
    if (ready) await build([...new Set(footWords.flat().map(el => el.textContent))], family);   // then the rest of the footer's
  }
  setTimeout(prepare, window.BLOW_EARLY ? 250 : 1400);   // a page that blows the name up straight after the intro (index-about.html) builds the letters during it

  /* ============================================================ 4. where it happens: the cover, and the footer after its pills */
  const { Engine, Bodies, Body, Composite, Constraint, Vector } = M;
  const body = document.body, F = window.Footer;
  const seen = el => { const r = el.getBoundingClientRect(); return r.height > 0 && r.top < innerHeight * .5 && r.bottom > innerHeight * .5; };
  const pick = (n, k) => { const out = new Set(); while (out.size < Math.min(k, n)) out.add(Math.random() * n | 0); return out; };   // k different indices out of n
  const fadeIn = el => { el.style.transition = 'opacity .5s cubic-bezier(.65,0,.35,1)'; el.style.opacity = ''; };
  const scenes = [
    { name: 'cover', box: card, idle: IDLE_MS, grow: GROW_MS, lead: 0, cols: CYCLE, round: 0, big: 0,
      dress(its, ci){ its.forEach(it => { it.rgb = hex(this.cols[ci]); }); },                 /* one colour for the whole name, the next one each repeat */
      ok: () => body.classList.contains('on-cover') && seen(card), due: now => now - lastInput > IDLE_MS,
      letters: () => nameChars().map(c => ({ el: c.el, ch: c.orig, ref: c, group: 0, k: 1, mirror: false })),
      begin: its => Cover.hold(its.map(it => it.ref), true),
      /* the balloons are leaving: the type comes back with a burst of the cover's own scramble */
      back: its => { Cover.hold(its.map(it => it.ref), false); its.forEach(it => { it.el.style.opacity = ''; if (it.live) it.ref.prox = 1; }); },
      restore: its => { Cover.hold(its.map(it => it.ref), false); its.forEach(it => { it.el.style.opacity = ''; }); } },
  ];
  if (F) scenes.push(
    { name: 'footer', box: F.stage, idle: FOOT_MS, grow: FOOT_GROW, lead: TAGS_OUT, cols: [FOOT_BLACK], round: 0, big: FOOT_BIG, byWord: true, played: 0, swell: SWELL, layers: LAYERS, lane: LAYER_GAP, tilt: FOOT_TILT,
      dress(its){ const white = pick(its.length, 1 + (Math.random() * 2 | 0)); its.forEach((it, i) => { it.rgb = hex(white.has(i) ? FOOT_WHITE : FOOT_BLACK); }); },   /* black, with one or two in white (different ones each time) */
      ok: () => body.classList.contains('on-end') && F.settledAt > 0 && seen(F.stage),                            /* only once the pills have landed */
      /* the first time: the footer's cue, 5s after the pills settle (where it used to turn blue). After that: whenever FOOT_MS passes without input */
      due(now){ return F.blueAt > 0 && (this.played !== F.blueAt || now - lastInput > FOOT_MS); },
      /* every word on screen, grouped into the sentences that inflate together; the name is mirrored there, so its balloons are too */
      letters: () => { const k = F.stage.clientWidth / 1920, out = [];
        footWords.forEach((w, gi) => w.forEach(el => out.push({ el, ch: el.textContent, ref: null, group: gi, k: 1, mirror: false })));
        F.letters.filter(c => !c.sp).forEach(c => out.push({ el: c.el, ch: c.el.textContent, ref: c, group: footWords.length, k, mirror: true }));
        return out; },
      begin(){ this.played = F.blueAt; F.dropTags(); },        /* the pills fall away first */
      /* the balloons are leaving: the name's letters rise back in as they did on arrival, the contact lines fade back */
      back: its => { const live = its.filter(it => it.live), name = live.filter(it => it.ref);
        live.forEach(it => { if (it.ref) it.el.style.opacity = ''; else fadeIn(it.el); }); if (name.length) F.rise(name.map(it => it.ref)); },
      restore: its => its.forEach(it => { it.el.style.transition = ''; it.el.style.opacity = ''; }) });

  /* ============================================================ 5. the session: inflate one by one, pack, play, float away */
  let st = null, raf = 0;

  function blow(sc){
    sc = sc || scenes.find(s => s.ok());
    if (st || !ready || !sc) return;
    const box = sc.box, cr = box.getBoundingClientRect(); if (cr.width < 40 || cr.height < 40) return;
    const src = sc.letters(); if (!src.length || !src.every(l => glyphs[l.ch])) return;
    const W = cr.width, H = cr.height, dpr = Math.min(devicePixelRatio || 1, 2);
    if (cv.parentNode !== box) box.appendChild(cv);          // one canvas, moved to wherever the balloons are
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);

    const engine = Engine.create({ gravity: { x: 0, y: 0 }, positionIterations: 10, velocityIterations: 8 });
    const T = 600, wall = (x, y, w, h) => Bodies.rectangle(x, y, w, h, { isStatic: true, restitution: .4 });
    const walls = [wall(W / 2, -T / 2, W + T * 2, T), wall(W / 2, H + T / 2, W + T * 2, T), wall(-T / 2, H / 2, T, H + T * 2), wall(W + T / 2, H / 2, T, H + T * 2)];
    Composite.add(engine.world, walls);

    const n = src.length, L = sc.layers || 0;
    /* depth: the cover spreads its letters over a continuous range; the footer deals them into L sheets (a letter's sheet is chance) */
    const sheet = new Array(n).fill(0); if (L) src.map((_, i) => i).sort(() => Math.random() - .5).forEach((idx, k) => { sheet[idx] = k % L; });
    const lanes = L ? sheet.map(k => (L > 1 ? k / (L - 1) * 2 - 1 : 0) + (Math.random() - .5) * .06) : src.map((_, i) => n > 1 ? i / (n - 1) * 2 - 1 : 0).sort(() => Math.random() - .5);
    const areaL = new Array(Math.max(1, L)).fill(0);
    /* whose turn it is: word by word in the scene's order, and within a word a fresh shuffle every time, so it never blows up the same way twice */
    const turn = new Array(n), seq = src.map((l, i) => ({ i, k: l.group + Math.random() * .999 })).sort((a, b) => a.k - b.k); seq.forEach((o, pos) => { turn[o.i] = pos; });
    const step = STEP || sc.grow, bigs = pick(n, sc.big);    // a few balloons blow up bigger than the rest
    const probe = document.createElement('span'); probe.style.cssText = 'display:inline-block; width:0; height:0; vertical-align:baseline';
    let area = 0;
    const items = src.map((l, i) => {
      /* measured on screen, so it holds for the footer's scaled, mirrored name as well as the cover's lockup */
      const g = glyphs[l.ch], r = l.el.getBoundingClientRect(), fs = parseFloat(getComputedStyle(l.el).fontSize) * l.k;
      l.el.appendChild(probe); const baseY = probe.getBoundingClientRect().bottom - cr.top; probe.remove();
      const dir = l.mirror ? -1 : 1, hx = (l.mirror ? r.right : r.left) - cr.left + dir * g.cx * fs, hy = baseY - g.cy * fs;   // home: the glyph's centre, box px, y down
      const inset = L ? 0 : .05 * fs, bw = Math.max(g.w * fs * .5, g.w * fs - inset * 2), bh = Math.max(g.h * fs * .5, g.h * fs - inset * 2);
      const m = bigs.has(i) ? BIG_MIN + Math.random() * (BIG_MAX - BIG_MIN) : 1;
      area += bw * bh / (fs * fs) * m * m;                    // in em, so letters set at different sizes can share one balloon size
      areaL[sheet[i]] += bw * bh / (fs * fs) * m * m;
      const b = Bodies.rectangle(hx, hy, bw, bh, { chamfer: { radius: Math.min(bw, bh) * .3 }, restitution: .45, friction: .02, frictionAir: .04, density: .001, slop: .5,
        ...(L ? { collisionFilter: { category: 2 << sheet[i], mask: 1 | (2 << sheet[i]) } } : {}) });   // a sheet's balloons meet each other, the walls and the pointer, never another sheet's
      return { el: l.el, ref: l.ref, g, b, fs, dir, m, hx, hy, x: hx, y: hy, a: 0, rx: 0, ry: 0, z: 0, gr: 1, bs: 1, t: 0, tv: 0, k3: 0, lane: lanes[i], sheet: sheet[i], live: false,
        group: l.group, delay: sc.lead + turn[i] * step, lift: FLOAT * (.75 + Math.random() * .7), seed: Math.random() * 10, f1: .7 + Math.random() * .6, f2: .7 + Math.random() * .6, p1: Math.random() * 6.28, p2: Math.random() * 6.28 };
    });
    /* one balloon size for every letter (the footer's contact lines are set far smaller than its name), sized so the lot fills the box */
    if (sc.byWord){ /* one sentence at a time: its letters go together (a quick ripple left to right), and the next sentence starts a beat after this one has finished */
      const words = []; items.forEach(it => (words[it.group] ||= []).push(it));
      let t = sc.lead; words.filter(Boolean).forEach(w => { w.sort((a, b) => a.hx - b.hx).forEach((it, j) => { it.delay = t + j * RIPPLE; }); t += sc.grow + (w.length - 1) * RIPPLE + FOOT_PAUSE; }); }
    const areaMax = Math.max(...areaL), E = L ? Math.sqrt(PACK0 * W * H / areaMax) : Math.sqrt(FILL * W * H / area); items.forEach(it => { it.G = E * it.m / it.fs; });
    /* every letter is drawn towards its own patch of the box (rows of 4 / 3 / 4 on a wide screen), so the pack fills it evenly; each sheet of the footer has its own set of patches */
    const patches = cnt0 => { const rows = Math.max(1, Math.min(cnt0, Math.round(Math.sqrt(cnt0 * H / W) + .15))), slots = [];
      for (let r = 0, left = cnt0; r < rows; r++){ const cnt = r % 2 ? Math.floor(left / (rows - r)) : Math.ceil(left / (rows - r)); left -= cnt;
        for (let j = 0; j < cnt; j++) slots.push({ x: (j + .5) / cnt * W, y: (r + .5) / rows * H }); }
      /* left-to-right order is loosely kept (so nobody has to cross the whole pack); which row each letter gets is chance */
      slots.forEach(sl => { sl.k = sl.x + (Math.random() - .5) * W / 4; }); return slots.sort((a, b) => a.k - b.k); };
    for (let k = 0; k < Math.max(1, L); k++){ const mine = items.filter(it => it.sheet === k).sort((a, b) => a.hx - b.hx), slots = patches(mine.length); mine.forEach((it, i) => { it.sx = slots[i].x; it.sy = slots[i].y; }); }

    /* the pointer is a heavy invisible disc steered by velocity, as the site's idle tags */
    const hand = Bodies.circle(-999, -999, Math.max(26, 46 * Math.min(W / 1800, H / 1000)), { density: .05, frictionAir: 0, restitution: .2, inertia: Infinity, collisionFilter: { mask: 0 } });
    Composite.add(engine.world, hand);

    items.forEach((it, i) => { it.idx = i; });
    st = { sc, phase: 'up', t0: performance.now(), last: performance.now(), W, H, cr, E, areaMax, sw: 1, pr: 0, pack: 0, full: false, fullAt: Math.max(...items.map(it => it.delay)) + sc.grow,
      order: items.slice().sort((a, b) => b.lane - a.lane),    // drawn front to back, so what is hidden behind a nearer balloon is skipped
      engine, walls, items, hand, ptr: { x: 0, y: 0, live: false }, grab: null,
      ci: sc.round++ % sc.cols.length };                     // the next of the site's colours, every time it repeats
    sc.dress(items, st.ci);
    sc.begin(items);
    box.classList.add('blown');
    cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
  }

  /* the visitor has moved on: the walls go, the balloons float up and away, and the letters they came from return */
  function away(){
    if (!st || st.phase !== 'up') return;
    release();
    st.phase = 'away'; st.t0 = performance.now();
    Composite.remove(st.engine.world, st.walls); st.hand.collisionFilter.mask = 0;
    st.items.forEach(it => { if (!it.live) return;
      it.b.frictionAir = .012;
      Body.setAngularVelocity(it.b, it.b.angularVelocity + (Math.random() - .5) * .025);
      Body.setVelocity(it.b, { x: it.b.velocity.x + (Math.random() - .5) * 3, y: it.b.velocity.y - Math.random() * 1.5 }); });
    st.sc.back(st.items);
    st.sc.box.classList.remove('hot', 'held');
  }

  function finish(){
    if (!st) return;
    cancelAnimationFrame(raf); raf = 0;
    st.sc.restore(st.items);
    Composite.clear(st.engine.world, false); Engine.clear(st.engine);
    st.sc.box.classList.remove('blown', 'hot', 'held');
    st = null; lastInput = performance.now();
  }

  /* ---- pointer: shove, grab, throw */
  const local = e => ({ x: e.clientX - st.cr.left, y: e.clientY - st.cr.top });
  function hit(p){                                          // the front-most balloon under the point (its fat bounding box)
    let best = null;
    for (const it of st.items){ if (!it.live) continue;
      const s = it.fs * it.gr * st.sw, d = Vector.rotate({ x: p.x - it.x, y: p.y - it.y }, -it.a);
      if (Math.abs(d.x) <= it.g.w * s / 2 && Math.abs(d.y) <= it.g.h * s / 2 && (!best || it.lane > best.lane)) best = it; }
    return best;
  }
  function release(){ if (!st || !st.grab) return; Composite.remove(st.engine.world, st.grab.c); st.grab = null; st.sc.box.classList.remove('held'); }
  let grabbedAt = 0;
  addEventListener('pointermove', e => {
    if (!st || st.phase !== 'up') return;
    st.cr = st.sc.box.getBoundingClientRect();
    const p = local(e), inside = p.x >= 0 && p.y >= 0 && p.x <= st.W && p.y <= st.H;
    if (!st.ptr.live && inside){ Body.setPosition(st.hand, p); Body.setVelocity(st.hand, { x: 0, y: 0 }); }
    st.ptr.live = inside; st.ptr.x = p.x; st.ptr.y = p.y;
    if (st.grab) st.grab.c.pointA = p;
    st.hand.collisionFilter.mask = inside && !st.grab ? 0xFFFFFFFF : 0;
    st.sc.box.classList.toggle('hot', inside && !!hit(p));
  }, { passive: true });
  addEventListener('pointerdown', e => {
    if (!st || st.phase !== 'up') return;
    st.cr = st.sc.box.getBoundingClientRect();
    const p = local(e), it = st.sc.box.contains(e.target) ? hit(p) : null;
    if (!it) return away();
    const off = Vector.sub(p, it.b.position);
    st.grab = { it, c: Constraint.create({ pointA: p, bodyB: it.b, pointB: off, stiffness: .12, damping: .12, length: 0 }) };
    Composite.add(st.engine.world, st.grab.c);
    st.hand.collisionFilter.mask = 0; st.sc.box.classList.add('held'); grabbedAt = performance.now();
  }, { passive: true });
  addEventListener('pointerup', release); addEventListener('pointercancel', release);
  /* grabbing a balloon must not also press the footer link that happens to sit behind it */
  addEventListener('click', e => { if (st && performance.now() - grabbedAt < 1500 && st.sc.box.contains(e.target)){ e.preventDefault(); e.stopPropagation(); } }, true);
  document.documentElement.addEventListener('pointerleave', () => { if (st){ st.ptr.live = false; st.hand.collisionFilter.mask = 0; } });

  /* ---- the idle clock */
  let lastInput = performance.now();
  const poke = () => { lastInput = performance.now(); };
  ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(t => addEventListener(t, poke, { passive: true }));
  /* on a footer that offers carryOn (index-about.html), scrolling on at the very end belongs to the footer; scrolling back up still lets the balloons go */
  const footHolds = () => !!(st && st.sc.name === 'footer' && F.carryOn && F.carryOn());
  ['wheel', 'touchmove', 'scroll'].forEach(t => addEventListener(t, e => { if (footHolds() && !(e.deltaY < 0)) return; away(); }, { passive: true }));
  addEventListener('keydown', e => {
    /* B works even when a link or button still has focus from a click; only typing in a field is left alone */
    const typing = document.activeElement && document.activeElement.matches('input, textarea, select, [contenteditable]');
    if (e.key.toLowerCase() === 'b' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !typing){ if (st) away(); else if (!blocked()) blow(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || document.activeElement !== document.body) return away();
    if (e.key === 'ArrowRight' && st && st.sc.name === 'footer') return;   // the footer decides what the right arrow does (index.html, onRight)
    if (['ArrowDown', 'PageDown', 'End', ' '].includes(e.key) && footHolds()) return;
    const k = e.key.toLowerCase();
    if (k === 'b'){ if (st) away(); else if (!blocked()) blow(); return; }
    if (k === 'c' && st){ st.ci = (st.ci + 1) % st.sc.cols.length; st.sc.round = st.ci + 1; st.sc.dress(st.items, st.ci); return; }
    away();
  });
  addEventListener('resize', finish);
  const blocked = () => !ready || document.hidden || body.dataset.solo || document.querySelector('dialog[open]');
  setInterval(() => {
    if (st){ const r = st.sc.box.getBoundingClientRect(); if (r.bottom <= 0 || r.top >= innerHeight || body.dataset.solo) finish(); return; }
    if (blocked()) return;
    const sc = scenes.find(s => s.ok());
    if (sc && sc.due(performance.now())) blow(sc);
  }, 200);

  /* the footer tells us the moment its stage starts turning blue: that is when the pills fall and the words start to go */
  if (F) F.onBlue = () => { const sc = scenes.find(x => x.name === 'footer'); if (!st && !blocked() && sc.ok()) blow(sc); };

  /* ============================================================ 6. frame */
  const easeOut = x => 1 - Math.pow(1 - x, 3), easeIO = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  function frame(now){
    if (!st) return;
    const dt = Math.min(now - st.last, 34), ds = dt / 1000; st.last = now;
    const el = now - st.t0, tt = now * .001, { items, engine, hand, ptr } = st, up = st.phase === 'up';
    if (up){
      if (ptr.live){ const cap = 45; let vx = (ptr.x - hand.position.x) * .6, vy = (ptr.y - hand.position.y) * .6; const m = Math.hypot(vx, vy), k = m > cap ? cap / m : 1; Body.setVelocity(hand, { x: vx * k, y: vy * k }); }
      else Body.setPosition(hand, { x: -999, y: -999 });
    }
    for (const it of items){
      if (!it.live){
        if (!up || el < it.delay) continue;
        it.live = true; it.t0 = now; it.el.style.transition = 'none'; it.el.style.opacity = '0';
        Composite.add(engine.world, it.b);
        const ang = Math.random() * 6.28, sp = 1.5 + Math.random() * 2.5;
        Body.setVelocity(it.b, { x: Math.cos(ang) * sp, y: Math.sin(ang) * sp + (it.lane > 0 ? 1.2 : -.4) });
        Body.setAngularVelocity(it.b, (Math.random() - .5) * .05);
      }
      const x = clamp01((now - it.t0) / st.sc.grow), m = it.b.mass;
      it.tv += (150 * (1 - it.t) - 11 * it.tv) * ds; it.t += it.tv * ds;         // the air going in: a springy pop
      it.gr = 1 + (it.G - 1) * (.45 * easeOut(x) + .55 * easeIO(x)); it.k3 = easeIO(clamp01(x * 1.6));
      const want = it.gr * st.sw, ratio = want / it.bs; if (Math.abs(ratio - 1) > 1e-4){ Body.scale(it.b, ratio, ratio); it.bs = want; }   // the body grows with the balloon, swell included
      if (up){                                                                   // a slow drift so the pack never quite sits still, and a pull towards its own patch
        const pull = st.grab && st.grab.it === it ? 0 : PULL * it.k3;
        Body.applyForce(it.b, it.b.position, { x: m * (5e-5 * Math.sin(tt * .37 * it.f1 + it.p1) + pull * (it.sx - it.b.position.x)), y: m * (5e-5 * Math.cos(tt * .31 * it.f2 + it.p2) + pull * (it.sy - it.b.position.y)) });
        it.b.torque += it.b.inertia * 2.2e-7 * Math.sin(tt * .23 * it.f2 + it.p1);
      } else {                                                                   // let go: each one rises at its own rate, swaying a little
        const ramp = clamp01(el / 500);
        Body.applyForce(it.b, it.b.position, { x: m * 1.2e-4 * Math.sin(tt * 1.3 * it.f1 + it.p1), y: -m * it.lift * (.25 + .75 * ramp) });
      }
    }
    Engine.update(engine, dt);
    /* the footer's balloons keep getting bigger once they are all up, bodies and all, so they push each other and the walls.
       It stops when the composition is squeezed: a sheet is as full as it can sensibly get, or the balloons are pressing into one another */
    if (up && st.sc.swell && !st.full && el > st.fullAt + 500){
      st.sw *= Math.exp(st.sc.swell * ds);
      let dep = 0; for (const pr of engine.pairs.list){ if (pr.isActive && pr.bodyA !== hand && pr.bodyB !== hand) dep += pr.collision.depth; }
      const em = st.E * st.sw; st.pr += (dep / (em * items.length) - st.pr) * Math.min(1, ds * 4);
      st.pack = st.areaMax * em * em / (st.W * st.H);
      if (st.pack >= PACK_MAX || st.pr > SQUEEZE) st.full = true;
    }
    let gone = true;
    for (const it of items){ if (!it.live) continue;
      it.x = it.b.position.x; it.y = it.b.position.y; it.a = it.b.angle;
      const vx = it.b.velocity.x, vy = it.b.velocity.y;
      const tl = (st.sc.tilt || 1) * it.k3;
      const trx = (TILT * Math.sin(tt * .43 * it.f1 + it.p2) + Math.max(-.5, Math.min(.5, vy * .03))) * tl;
      const tr = (TILT * 1.15 * Math.sin(tt * .37 * it.f2 + it.p1) + Math.max(-.5, Math.min(.5, vx * .03))) * tl;
      it.rx += (trx - it.rx) * Math.min(1, ds * 5); it.ry += (tr - it.ry) * Math.min(1, ds * 5);
      it.z = it.lane * (st.sc.lane || LANE) * it.fs * it.gr * st.sw * it.k3;
      const reach = Math.max(it.g.w, it.g.h) * it.fs * it.gr * st.sw * .9;
      if (it.y > -reach && it.x > -reach * 2 && it.x < st.W + reach * 2) gone = false;
    }
    if (!up && (gone || el > 6000)) return finish();
    draw();
    raf = requestAnimationFrame(frame);
  }

  const mdl = new Float32Array(16), vp = new Float32Array(16);
  function draw(){
    const { W, H } = st, sk = pinned ? SKINS[pinned] : null;
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.useProgram(prog);
    /* a camera that maps the z = 0 plane 1:1 onto the box, so the flat letters land exactly on the type */
    const D = H / 2 / Math.tan(FOV / 2), near = Math.max(20, D - 2400), far = D + 2400, f = 1 / Math.tan(FOV / 2), asp = W / H;
    /* projection * translate(0, 0, -D), folded by hand: clip.z = A * (z - D) + B, clip.w = D - z */
    const A = (far + near) / (near - far), B = 2 * far * near / (near - far);
    vp.fill(0); vp[0] = f / asp; vp[5] = f; vp[10] = A; vp[11] = -1; vp[14] = B - A * D; vp[15] = D;
    gl.uniformMatrix4fv(loc.uVP, false, vp); gl.uniform3f(loc.uCam, 0, 0, D);
    const metal = sk ? sk.metal : 0; gl.uniform1f(loc.uMetal, metal); gl.uniform1f(loc.uWrinkle, metal ? .22 : .5);
    st.order.forEach(it => {
      if (!it.live) return;
      const g = it.g, i = it.idx, s = it.fs * it.gr * st.sw, cz = Math.cos(-it.a), sz = Math.sin(-it.a), cy = Math.cos(it.ry), sy = Math.sin(it.ry), cx = Math.cos(it.rx), sx = Math.sin(it.rx);
      /* R = Rz * Ry * Rx; a mirrored letter (the footer's) has its own x axis flipped */
      const r00 = cz * cy, r01 = cz * sy * sx - sz * cx, r02 = cz * sy * cx + sz * sx, r10 = sz * cy, r11 = sz * sy * sx + cz * cx, r12 = sz * sy * cx - cz * sx, r20 = -sy, r21 = cy * sx, r22 = cy * cx, sxm = s * it.dir;
      mdl[0] = r00 * sxm; mdl[1] = r10 * sxm; mdl[2] = r20 * sxm; mdl[3] = 0; mdl[4] = r01 * s; mdl[5] = r11 * s; mdl[6] = r21 * s; mdl[7] = 0; mdl[8] = r02 * s; mdl[9] = r12 * s; mdl[10] = r22 * s; mdl[11] = 0;
      const wx = it.x - W / 2, wy = H / 2 - it.y;
      mdl[12] = wx - (mdl[0] * g.cx + mdl[4] * g.cy); mdl[13] = wy - (mdl[1] * g.cx + mdl[5] * g.cy); mdl[14] = it.z - (mdl[2] * g.cx + mdl[6] * g.cy); mdl[15] = 1;
      gl.uniformMatrix4fv(loc.uModel, false, mdl);
      const c = sk ? hex(sk.cols[i % sk.cols.length]) : it.rgb; gl.uniform3f(loc.uCol, c[0], c[1], c[2]);
      gl.uniform1f(loc.uT, it.t); gl.uniform1f(loc.uSeed, it.seed); gl.uniform1f(loc.uShade, lerp(1, .74 + .26 * (it.lane + 1) / 2, it.k3));
      gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ibo);
      const at = (l, n, o) => { if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 48, o); };
      at(loc.aP1, 2, 0); at(loc.aP0, 2, 8); at(loc.aH, 1, 16); at(loc.aN, 3, 20); at(loc.aE, 1, 32); at(loc.aG, 2, 36); at(loc.aF, 1, 44);
      gl.uniform1f(loc.uSide, 1); gl.drawElements(gl.TRIANGLES, g.n, g.type, 0);
      gl.uniform1f(loc.uSide, -1); gl.drawElements(gl.TRIANGLES, g.n, g.type, 0);
    });
  }

  window.Blowup = { blow: () => blow(), away, finish, skin(name){ pinned = SKINS[name] ? name : null; }, get state(){ return st ? st.phase : ready ? 'rest' : 'loading'; }, get session(){ return st; } };
})();
