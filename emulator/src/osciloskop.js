// Екран аналогног осцилоскопа: фосфор који светли тамо где млаз удара и полако се гаси (WebGL2),
// мрежа подеока преко њега, и једноставнији цртеж за прегледаче без WebGL2.
import { napraviZrak, BROJEVA_PO_DUZI } from './zrak.js';

/** Фосфори: боја бљеска и боја накнадног сјаја (линеарно R, G, B), и колико накнадни сјај траје, у ms. */
export const FOSFORI = {
  p31: { ime: 'P31 зелени', opis: 'најчешћи на осцилоскопима', brzi: [0.13, 1, 0.38], spori: [0.07, 0.8, 0.26], udeo: 0.35, traje: 38 },
  p1: { ime: 'P1 жутозелени', opis: 'старији уређаји', brzi: [0.32, 1, 0.12], spori: [0.24, 0.9, 0.08], udeo: 0.5, traje: 60 },
  p7: { ime: 'P7 плави, жути траг', opis: 'радар: дуг накнадни сјај', brzi: [0.36, 0.56, 1], spori: [0.72, 0.9, 0.16], udeo: 0.5, traje: 700 },
  p11: { ime: 'P11 плави', opis: 'за снимање на филм', brzi: [0.14, 0.4, 1], spori: [0.1, 0.3, 0.9], udeo: 0.3, traje: 30 },
  p4: { ime: 'P4 бели', opis: 'као црно-бели телевизор', brzi: [0.8, 0.92, 1], spori: [0.95, 0.9, 0.62], udeo: 0.45, traje: 45 },
  p3: { ime: 'P3 ћилибарни', opis: 'топао и миран', brzi: [1, 0.5, 0.06], spori: [1, 0.36, 0.03], udeo: 0.5, traje: 70 },
};
/** Подешавања изгледа. Величине од 0 до 1 тамо где дугме нема јединицу. */
export const SLIKA = {
  fosfor: 'p31', jacina: 0.5, fokus: 0.72, sjaj: 0.4, postojanost: 1, nagib: 0,
  oblik: '10x8', mreza: 'puna', osvetljenje: 0.35, staklo: 0.5,
};
export const OBLICI = { '10x8': [10, 8], '10x10': [10, 10], '8x8': [8, 8], '12x8': [12, 8] };
export const RUB = 0.4; // колико се екран види изван мреже, у подеоцима

const V_PUN = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const V_DUZ = `#version 300 es
layout(location=0) in vec4 duz; layout(location=1) in float energija;
uniform vec2 pola; uniform float sigma; uniform vec2 okret;
out vec2 mesto; flat out float L; flat out float E;
void main(){
  vec2 a = duz.xy, b = duz.zw; a = vec2(a.x*okret.x - a.y*okret.y, a.x*okret.y + a.y*okret.x); b = vec2(b.x*okret.x - b.y*okret.y, b.x*okret.y + b.y*okret.x);
  vec2 d = b - a; L = length(d); vec2 u = L > 1e-5 ? d / L : vec2(1., 0.), w = vec2(-u.y, u.x);
  float r = sigma * 3.2; vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  mesto = vec2(mix(-r, L + r, k.x), mix(-r, r, k.y)); E = energija;
  gl_Position = vec4((a + u * mesto.x + w * mesto.y) / pola, 0., 1.);
}`;
const F_DUZ = `#version 300 es
precision highp float; in vec2 mesto; flat in float L; flat in float E; uniform float sigma; uniform vec2 tezina; out vec4 boja;
float erf1(float x){ float s = sign(x), a = abs(x); float t = 1. + (.278393 + (.230389 + (.000972 + .078108*a)*a)*a)*a; t *= t; return s - s / (t * t); }
void main(){
  float q = 1. / (1.41421356 * sigma), y = mesto.y / sigma;
  float g = exp(-.5 * y * y) / (2.5066283 * sigma);
  float f = L > sigma * .05 ? (erf1(mesto.x * q) - erf1((mesto.x - L) * q)) / (2. * L) : exp(-.5 * pow(mesto.x / sigma, 2.)) / (2.5066283 * sigma);
  boja = vec4(E * g * f * tezina, 0., 0.);
}`;
const F_NISTA = `#version 300 es
precision highp float; out vec4 boja; void main(){ boja = vec4(0.); }`;
const F_MAGLA = `#version 300 es
precision highp float; uniform sampler2D slika; uniform vec2 korak; uniform float granica; out vec4 boja;
void main(){
  vec2 p = gl_FragCoord.xy / vec2(textureSize(slika, 0)) * float(granica > 0. ? 4 : 1); vec4 z = vec4(0.); float s = 0.;
  if (granica > 0.) { vec2 k = 1. / vec2(textureSize(slika, 0)); for (int i = 0; i < 4; i++) z += min(texture(slika, p + k * (vec2(i & 1, i >> 1) * 2. - 1.)), vec4(granica)); boja = z * .25; return; }
  for (int i = -6; i <= 6; i++) { float w = exp(-float(i * i) / 14.); z += texture(slika, p + korak * float(i)) * w; s += w; }
  boja = z / s;
}`;
const F_SLIKA = `#version 300 es
precision highp float; uniform sampler2D fosfor, blizu, daleko; uniform vec3 brzi, spori; uniform float pojacanje, sjaj, staklo; uniform vec2 velicina; out vec4 boja;
vec3 uSvetlo(vec2 e){ return brzi * e.x + spori * e.y; }
void main(){
  vec2 p = gl_FragCoord.xy / velicina;
  vec2 e = texture(fosfor, p).rg, m = texture(blizu, p).rg * .5 + texture(daleko, p).rg * .5;
  vec3 c = uSvetlo(e) * pojacanje + uSvetlo(m) * pojacanje * sjaj;
  c = 1. - exp(-c - .35 * dot(c, vec3(.3, .5, .2)) * smoothstep(.8, 5., dot(c, vec3(.33))));
  vec2 q = p * 2. - 1.;
  vec3 lice = mix(vec3(.0035), vec3(.012, .015, .0145) * (1.15 - .35 * dot(q, q)), staklo);
  float odsjaj = smoothstep(.55, 0., abs(q.x * .55 + q.y - .95)) * smoothstep(-1., 1., q.y) * .012 * staklo;
  c = c * (1. - lice) + lice + odsjaj;
  boja = vec4(mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c)), 1.);
}`;

/** @param platno <canvas> за млаз  @param mrezaPlatno <canvas> за мрежу, тачно преко њега */
export function napraviOsciloskop(platno, mrezaPlatno, { bezGl = false } = {}) {
  const zrak = napraviZrak();
  let W = 0, H = 0, dpr = 1, slika = { ...SLIKA }, signal = null, prljavaMreza = true;
  const crtac = (!bezGl && prekoGl(platno)) || prekoPlatna(platno);

  function mere() { const [nx, ny] = OBLICI[slika.oblik]; return { nx, ny, pola: [nx / 2 + RUB, ny / 2 + RUB] }; }
  function velicina(sirina, visina) {
    dpr = Math.min(devicePixelRatio || 1, 2, 1800 / Math.max(sirina, visina, 1));
    const w = Math.max(2, Math.round(sirina * dpr)), h = Math.max(2, Math.round(visina * dpr));
    if (w === W && h === H) return;
    W = w; H = h;
    for (const c of [platno, mrezaPlatno]) { c.width = W; c.height = H; }
    crtac.velicina(W, H); prljavaMreza = true;
  }

  function nacrtajMrezu() {
    prljavaMreza = false;
    const c = mrezaPlatno.getContext('2d'), { nx, ny, pola } = mere(), k = W / (2 * pola[0]);
    c.clearRect(0, 0, W, H);
    if (slika.mreza === 'nema') return;
    const x = (d) => W / 2 + d * k, y = (d) => H / 2 - d * k, s = slika.osvetljenje, debljina = Math.max(1, dpr * 0.9);
    const crta = (lista) => {
      c.beginPath();
      for (const [a, b, d, e] of lista) { c.moveTo(Math.round(x(a)) + 0.5, Math.round(y(b)) + 0.5); c.lineTo(Math.round(x(d)) + 0.5, Math.round(y(e)) + 0.5); }
      c.stroke();
    };
    const obe = (lista, alfa) => { // урезана црта, па њено осветљење
      c.lineWidth = debljina * 1.8; c.strokeStyle = `rgba(0,0,0,${alfa * 0.55})`; crta(lista);
      c.lineWidth = debljina; c.strokeStyle = `rgba(214,226,218,${alfa * (0.1 + 0.62 * s)})`; crta(lista);
    };
    const hx = nx / 2, hy = ny / 2, glavne = [], sitne = [];
    if (slika.mreza !== 'krst') {
      for (let i = -hx; i <= hx; i++) if (i) glavne.push([i, -hy, i, hy]);
      for (let i = -hy; i <= hy; i++) if (i) glavne.push([-hx, i, hx, i]);
    }
    for (let i = -hx * 5; i <= hx * 5; i++) if (i % 5 || slika.mreza === 'krst') { const r = i % 5 ? 0.07 : 0.14; sitne.push([i / 5, -r, i / 5, r]); }
    for (let i = -hy * 5; i <= hy * 5; i++) if (i % 5 || slika.mreza === 'krst') { const r = i % 5 ? 0.07 : 0.14; sitne.push([-r, i / 5, r, i / 5]); }
    obe(glavne, 0.6); obe([[0, -hy, 0, hy], [-hx, 0, hx, 0]], 1); obe(sitne, 0.9);
    if (slika.mreza === 'puna') { // испрекидане црте за мерење времена успона
      c.setLineDash([debljina, k / 5 - debljina]);
      for (const f of [-2.5, 2.5]) if (Math.abs(f) < hy) obe([[-hx, f, hx, f]], 0.7);
      c.setLineDash([]);
    }
  }

  return {
    zrak, vrsta: crtac.vrsta, mere, velicina,
    podesi(novaSlika, noviSignal) {
      slika = { ...slika, ...novaSlika }; prljavaMreza = true;
      signal = { ...noviSignal, podeokaX: OBLICI[slika.oblik][0], podeokaY: OBLICI[slika.oblik][1] };
    },
    signal: () => signal,
    /** @param dt колико је прошло од прошле слике, у ms  @param brzina време плоче према стварном */
    nacrtaj(dt, brzina = 1) {
      if (!W) return;
      if (prljavaMreza) nacrtajMrezu();
      crtac.nacrtaj(zrak.uzmi(), dt, brzina, slika, mere().pola, W);
    },
  };
}

function prekoGl(platno) {
  const gl = platno.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl?.getExtension('EXT_color_buffer_float')) return null;
  gl.getExtension('OES_texture_float_linear');
  let P, M, S, N, F, tamo, vao, W = 0, H = 0, izgubljen = false;
  const program = (v, f) => {
    const p = gl.createProgram();
    for (const [vrsta, t] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(vrsta); gl.shaderSource(s, t); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const mesta = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); mesta[name] = gl.getUniformLocation(p, name); }
    return { p, m: mesta };
  };
  const povrsina = (w, h) => {
    const t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h };
  };
  const obrisi = (x) => { if (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); } };
  function pripremi() {
    P = { duz: program(V_DUZ, F_DUZ), nista: program(V_PUN, F_NISTA), magla: program(V_PUN, F_MAGLA), slika: program(V_PUN, F_SLIKA) };
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    tamo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tamo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16); gl.vertexAttribDivisor(1, 1);
    F = N = S = M = null;
  }
  pripremi();
  platno.addEventListener('webglcontextlost', (e) => { e.preventDefault(); izgubljen = true; });
  platno.addEventListener('webglcontextrestored', () => { izgubljen = false; gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear'); pripremi(); const [w, h] = [W, H]; W = 0; velicina(w, h); });

  function velicina(w, h) {
    if (izgubljen || (w === W && h === H)) { W = w; H = h; return; }
    W = w; H = h;
    [F, N, S, M].forEach(obrisi);
    const w4 = Math.max(1, W >> 2), h4 = Math.max(1, H >> 2);
    F = povrsina(W, H); N = povrsina(w4, h4); S = povrsina(w4, h4); M = povrsina(w4, h4);
  }
  const uzmi = (jedinica, x) => { gl.activeTexture(gl.TEXTURE0 + jedinica); gl.bindTexture(gl.TEXTURE_2D, x.t); };
  const na = (x) => { gl.bindFramebuffer(gl.FRAMEBUFFER, x?.f ?? null); gl.viewport(0, 0, x?.w ?? W, x?.h ?? H); };
  const magla = (iz, u, kx, ky, granica = 0) => {
    na(u); gl.useProgram(P.magla.p); uzmi(0, iz); gl.uniform1i(P.magla.m.slika, 0); gl.uniform2f(P.magla.m.korak, kx / u.w, ky / u.h); gl.uniform1f(P.magla.m.granica, granica);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  return {
    vrsta: 'webgl', velicina,
    nacrtaj(duzi, dt, brzina, s, pola, sirina) {
      if (izgubljen || !F) return;
      const f = FOSFORI[s.fosfor], tb = 9, ts = f.traje * s.postojanost;
      const kb = Math.exp(-dt / tb), ks = Math.exp(-dt / ts);
      gl.bindVertexArray(vao);
      na(F); gl.enable(gl.BLEND);
      gl.useProgram(P.nista.p); gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR); gl.blendColor(kb, ks, 1, 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (duzi.length) {
        const mera = sirina / (2 * pola[0]); // тачака по подеоку
        const sigma = Math.max(0.0105 + 0.05 * (1 - s.fokus) ** 1.6, 0.62 / mera);
        gl.bindBuffer(gl.ARRAY_BUFFER, tamo); gl.bufferData(gl.ARRAY_BUFFER, duzi, gl.STREAM_DRAW);
        gl.useProgram(P.duz.p); gl.blendFunc(gl.ONE, gl.ONE);
        gl.uniform2f(P.duz.m.pola, ...pola); gl.uniform1f(P.duz.m.sigma, sigma);
        gl.uniform2f(P.duz.m.okret, Math.cos(s.nagib * Math.PI / 180), Math.sin(s.nagib * Math.PI / 180));
        const u = 1 / (Math.max(dt, 4) * 1000 * brzina); // удео времена од једне слике
        gl.uniform2f(P.duz.m.tezina, u * (1 - f.udeo) * (1 - kb), u * f.udeo * (1 - ks));
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, duzi.length / BROJEVA_PO_DUZI);
      }
      gl.disable(gl.BLEND);
      const pojacanje = 0.12 * 400 ** s.jacina * 0.32;
      magla(F, N, 0, 0, 14 / pojacanje);
      magla(N, M, 1, 0); magla(M, S, 0, 1);          // ближи одсјај
      magla(S, M, 3.2, 0); magla(M, N, 0, 3.2);      // даљи
      na(null); gl.useProgram(P.slika.p);
      uzmi(0, F); uzmi(1, S); uzmi(2, N);
      const m = P.slika.m;
      gl.uniform1i(m.fosfor, 0); gl.uniform1i(m.blizu, 1); gl.uniform1i(m.daleko, 2);
      gl.uniform3f(m.brzi, ...f.brzi); gl.uniform3f(m.spori, ...f.spori);
      gl.uniform1f(m.pojacanje, pojacanje); gl.uniform1f(m.sjaj, s.sjaj * 0.55); gl.uniform1f(m.staklo, s.staklo); gl.uniform2f(m.velicina, W, H);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

/** Без WebGL2: исте дужи као обичне црте, у неколико степена јачине. */
function prekoPlatna(platno) {
  const c = platno.getContext('2d', { alpha: false }), STEPENA = 7;
  let W = 0, H = 0;
  return {
    vrsta: 'platno',
    velicina(w, h) { W = w; H = h; c.fillStyle = '#0a0d0c'; c.fillRect(0, 0, W, H); },
    nacrtaj(duzi, dt, brzina, s, pola, sirina) {
      const f = FOSFORI[s.fosfor], k = sirina / (2 * pola[0]), a = s.nagib * Math.PI / 180, ca = Math.cos(a) * k, sa = Math.sin(a) * k;
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = `rgba(10,13,12,${1 - Math.exp(-dt / Math.max(20, f.traje * s.postojanost))})`; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      const putevi = Array.from({ length: STEPENA }, () => new Path2D()), jacina = 0.12 * 400 ** s.jacina;
      for (let i = 0; i < duzi.length; i += BROJEVA_PO_DUZI) {
        const [x0, y0, x1, y1, t] = duzi.subarray(i, i + 5), L = Math.hypot(x1 - x0, y1 - y0) + 0.05;
        const e = 1 - Math.exp(-t / (dt * 1000 * brzina) / L * 6 * jacina), st = Math.min(STEPENA - 1, Math.floor(e * STEPENA));
        const X = (x, y) => W / 2 + x * ca - y * sa, Y = (x, y) => H / 2 - x * sa - y * ca;
        putevi[st].moveTo(X(x0, y0), Y(x0, y0)); putevi[st].lineTo(X(x1, y1) + 0.01, Y(x1, y1));
      }
      const boja = f.brzi.map((x) => Math.round(255 * x ** 0.45)).join();
      putevi.forEach((p, i) => { const al = (i + 0.5) / STEPENA; if (s.sjaj > 0.05) { c.lineWidth = k * 0.16; c.strokeStyle = `rgba(${boja},${al * s.sjaj * 0.12})`; c.stroke(p); } c.lineWidth = Math.max(1, k * (0.03 + 0.1 * (1 - s.fokus))); c.strokeStyle = `rgba(${boja},${al * 0.8})`; c.stroke(p); });
    },
  };
}
