/* Malhas do provador, geradas em código.

   Nenhuma peça vem de arquivo de modelo. O corpo invisível do manequim é
   descrito como um campo de distância (SDF): cada ponto do espaço sabe a que
   distância está da pele. A malha sai desse campo por "surface nets" — uma
   grade de cubos em que cada cubo cortado pela superfície ganha um vértice.

   A roupa é a própria superfície do corpo; o que vira top, regata, legging
   ou bermuda é decidido no shader do tecido (tecido.js), que descarta o que
   fica fora da peça. Por isso um corpo serve para várias peças, e a cor muda
   sem trocar geometria.

   Unidades em metros, y para cima, frente da modelo em +z. Este arquivo não
   depende do three.js: roda no worker (malhas-worker.js). */

/* ---------- pose ---------- */

/* Eixos das pernas: cintura (W) → quadril (H) → joelho (K) → tornozelo (T).
   A perna do lado +x fica relaxada, com o joelho à frente — tira a rigidez
   de manequim. O shader do tecido recebe estes mesmos pontos para desenhar
   o friso e cortar a barra. */
export const POSE = {
  pernas: [
    { lado: -1, W: [-0.066, 1.09, -0.004], H: [-0.09, 0.842, 0.0], K: [-0.078, 0.476, 0.012], T: [-0.071, 0.088, -0.014] },
    { lado: 1, W: [0.066, 1.09, -0.004], H: [0.09, 0.842, 0.0], K: [0.106, 0.488, 0.05], T: [0.098, 0.112, -0.022] }
  ],
  /* eixo vertical do tronco (o ângulo θ das máscaras é medido em volta dele) */
  troncoZ: -0.012
};

/* ---------- primitivas ---------- */

const sq = x => x * x;

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/* elipsoide alinhado aos eixos (aproximação de Inigo Quilez) */
function elip(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const x = px - cx, y = py - cy, z = pz - cz;
  const k0 = Math.sqrt(sq(x / rx) + sq(y / ry) + sq(z / rz));
  const k1 = Math.sqrt(sq(x / (rx * rx)) + sq(y / (ry * ry)) + sq(z / (rz * rz)));
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
}

/* cone arredondado entre a (raio r1) e b (raio r2) — exato */
function coneR(px, py, pz, a, b, r1, r2) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const qx = pax * l2 - bax * y, qy = pay * l2 - bay * y, qz = paz * l2 - baz * y;
  const x2 = qx * qx + qy * qy + qz * qz;
  const y2 = y * y * l2;
  const z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

function capsula(px, py, pz, ax, ay, az, bx, by, bz, r) {
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  let h = (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz);
  h = h < 0 ? 0 : h > 1 ? 1 : h;
  return Math.sqrt(sq(pax - bax * h) + sq(pay - bay * h) + sq(paz - baz * h)) - r;
}

/* Elipsoide orientado ao longo de um osso: `e` guarda centro, base
   ortonormal (lateral, eixo do osso, frente) e raios. */
function elipO(px, py, pz, e) {
  const x = px - e.c[0], y = py - e.c[1], z = pz - e.c[2];
  const u = x * e.u[0] + y * e.u[1] + z * e.u[2];
  const v = x * e.v[0] + y * e.v[1] + z * e.v[2];
  const w = x * e.w[0] + y * e.w[1] + z * e.w[2];
  return elip(u, v, w, 0, 0, 0, e.r[0], e.r[1], e.r[2]);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* Base de um osso de A a B: v ao longo do osso, w para a frente (+z
   projetado), u para fora do corpo (lado × lateral). */
function baseOsso(A, B, lado) {
  const v = norm(sub(B, A));
  const f = [0, 0, 1];
  const w = norm(sub(f, v.map(c => c * dot(f, v))));
  const u = cross(w, v).map(c => c * -lado);
  return { v, w, u: norm(u) };
}

/* Músculo: elipsoide num ponto t do osso, deslocado (fora, frente) em metros. */
function musculo(A, B, lado, t, fora, frente, r) {
  const { u, v, w } = baseOsso(A, B, lado);
  const c = [0, 1, 2].map(i => A[i] + (B[i] - A[i]) * t + u[i] * fora + w[i] * frente);
  return { c, u, v, w, r };
}

/* ---------- corpo inferior (legging e bermuda) ---------- */

function montarPerna(P) {
  const { lado, H, K, T } = P;
  return {
    H, K, T,
    patela: musculo(H, K, lado, 0.97, 0.0, 0.016, [0.036, 0.04, 0.03]),
    musculos: [
      musculo(H, K, lado, 0.42, 0.004, 0.02, [0.06, 0.15, 0.056]),   // quadríceps
      musculo(H, K, lado, 0.34, 0.024, 0.0, [0.052, 0.15, 0.056]),   // vasto lateral
      musculo(H, K, lado, 0.2, -0.014, 0.004, [0.054, 0.11, 0.058]),  // adutores
      musculo(H, K, lado, 0.4, 0.0, -0.02, [0.058, 0.15, 0.05]),     // posterior
      musculo(K, T, lado, 0.27, 0.004, -0.024, [0.046, 0.105, 0.044]), // panturrilha
      musculo(K, T, lado, 0.24, -0.014, -0.016, [0.036, 0.085, 0.036]) // panturrilha interna
    ]
  };
}
const PERNAS = POSE.pernas.map(montarPerna);

function perna(x, y, z, L) {
  let d = coneR(x, y, z, L.H, L.K, 0.078, 0.047);
  d = smin(d, coneR(x, y, z, L.K, L.T, 0.045, 0.03), 0.05);
  d = smin(d, elipO(x, y, z, L.patela), 0.03);
  for (let i = 0; i < L.musculos.length; i++) d = smin(d, elipO(x, y, z, L.musculos[i]), 0.04);
  return d;
}

export function sdfInferior(x, y, z) {
  let d = elip(x, y, z, 0, 1.05, -0.006, 0.116, 0.135, 0.08);            // cintura
  d = smin(d, elip(x, y, z, 0, 0.888, -0.014, 0.168, 0.118, 0.1), 0.08);  // quadril
  d = smin(d, elip(x, y, z, 0, 0.94, 0.026, 0.12, 0.085, 0.066), 0.05);   // ventre
  d = smin(d, elip(x, y, z, 0.07, 0.862, -0.05, 0.086, 0.098, 0.074), 0.04);  // glúteos
  d = smin(d, elip(x, y, z, -0.07, 0.862, -0.05, 0.086, 0.098, 0.074), 0.04);
  const pe = smin(perna(x, y, z, PERNAS[0]), perna(x, y, z, PERNAS[1]), 0.018);
  return smin(d, pe, 0.05);
}

/* ---------- tronco (top e regata) ---------- */

export function sdfTronco(x, y, z) {
  let d = elip(x, y, z, 0, 1.19, -0.014, 0.126, 0.165, 0.086);            // caixa torácica
  d = smin(d, elip(x, y, z, 0, 1.03, -0.006, 0.114, 0.13, 0.078), 0.07);  // cintura
  d = smin(d, elip(x, y, z, 0, 1.338, -0.024, 0.172, 0.058, 0.068), 0.07); // cintura escapular
  d = smin(d, capsula(x, y, z, 0, 1.33, -0.022, 0, 1.5, -0.02, 0.05), 0.045); // pescoço
  d = smin(d, elip(x, y, z, 0.056, 1.214, 0.05, 0.068, 0.062, 0.058), 0.04); // busto
  d = smin(d, elip(x, y, z, -0.056, 1.214, 0.05, 0.068, 0.062, 0.058), 0.04);
  d = smin(d, elip(x, y, z, 0.07, 1.27, -0.058, 0.062, 0.075, 0.04), 0.045); // escápulas
  d = smin(d, elip(x, y, z, -0.07, 1.27, -0.058, 0.062, 0.075, 0.04), 0.045);
  return d;
}

/* ---------- tênis (pé direito; bico em +z, lado de fora em +x) ---------- */

/* Alturas da entressola: a sola desce do calcanhar para a frente (drop) e
   o bico sobe (toe spring). O shader usa as mesmas contas para pintar. */
export const TENIS = {
  base: z => 0.009 * sq(Math.max(0, (z - 0.075) / 0.07)) + 0.006 * sq(Math.max(0, (-0.105 - z) / 0.035)),
  topo: z => 0.042 - 0.014 * Math.min(1, Math.max(0, (z + 0.09) / 0.17)) + 0.013 * sq(Math.max(0, (z - 0.075) / 0.07))
};

const CONTORNO = [
  [[0, 0, -0.1], 0.039], [[0.002, 0, -0.005], 0.035], [[0.006, 0, 0.066], 0.047], [[0.002, 0, 0.1], 0.043]
];
function contorno(x, z) {
  let d = 1e3;
  for (let i = 0; i < CONTORNO.length - 1; i++)
    d = Math.min(d, coneR(x, 0, z, CONTORNO[i][0], CONTORNO[i + 1][0], CONTORNO[i][1], CONTORNO[i + 1][1]));
  return d;
}

export function sdfTenis(x, y, z) {
  const yb = TENIS.base(z), yt = TENIS.topo(z);
  const r = 0.006;
  const d2 = contorno(x, z) + r;
  const dy = Math.max(yb - y, y - yt) + r;
  const sola = Math.hypot(Math.max(d2, 0), Math.max(dy, 0)) + Math.min(Math.max(d2, dy), 0) - r;
  // o calcanhar é uma cúpula: a abertura corta o alto dela e a borda sai
  // inclinada para dentro, com cara de colarinho acolchoado
  let c = elip(x, y, z, 0, 0.058, -0.086, 0.038, 0.07, 0.056);           // contraforte do calcanhar
  c = smin(c, elip(x, y, z, 0.001, 0.062, -0.012, 0.041, 0.052, 0.08), 0.03); // peito do pé
  c = smin(c, elip(x, y, z, 0.004, 0.047, 0.064, 0.044, 0.032, 0.068), 0.03);  // antepé
  c = smin(c, elip(x, y, z, 0.002, 0.043, 0.102, 0.039, 0.021, 0.036), 0.025); // biqueira
  c = smin(c, elip(x, y, z, 0, 0.1, -0.022, 0.026, 0.03, 0.045), 0.02);      // lingueta
  c = Math.max(c, yt - 0.004 - y);
  return smin(sola, c, 0.007);
}

/* ---------- surface nets ---------- */

const CANTOS = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const ARESTAS = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

function gradiente(sdf, x, y, z, e) {
  const gx = sdf(x + e, y, z) - sdf(x - e, y, z);
  const gy = sdf(x, y + e, z) - sdf(x, y - e, z);
  const gz = sdf(x, y, z + e) - sdf(x, y, z - e);
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}

/** Extrai a superfície sdf = 0 dentro da caixa [min, max] com células de lado h.
 *  Devolve posições, normais (do gradiente do campo) e índices. */
export function surfaceNets(sdf, min, max, h) {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1;
  const ny = Math.ceil((max[1] - min[1]) / h) + 1;
  const nz = Math.ceil((max[2] - min[2]) / h) + 1;
  /* Faixa estreita: uma grade grossa (4h) diz onde a superfície pode estar.
     Longe dela só o sinal importa, e o valor grosso basta — corta ~70% das
     avaliações do campo. */
  const G = 4;
  const gx = Math.ceil((nx - 1) / G) + 1, gy = Math.ceil((ny - 1) / G) + 1, gz = Math.ceil((nz - 1) / G) + 1;
  const Fg = new Float32Array(gx * gy * gz);
  for (let k = 0, m = 0; k < gz; k++) for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++)
    Fg[m++] = sdf(min[0] + i * G * h, min[1] + j * G * h, min[2] + k * G * h);
  const longe = G * h * 1.6;
  const F = new Float32Array(nx * ny * nz);
  let n = 0;
  for (let k = 0; k < nz; k++) {
    const z = min[2] + k * h, kg = Math.round(k / G) * gx * gy;
    for (let j = 0; j < ny; j++) {
      const y = min[1] + j * h, jg = Math.round(j / G) * gx;
      for (let i = 0; i < nx; i++) {
        const g = Fg[Math.round(i / G) + jg + kg];
        F[n++] = Math.abs(g) > longe ? g : sdf(min[0] + i * h, y, z);
      }
    }
  }
  const sy = nx, sz = nx * ny;
  const off = CANTOS.map(([a, b, c]) => a + b * sy + c * sz);
  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const celula = new Int32Array(cx * cy * cz).fill(-1);
  const pos = [];
  const v = new Float32Array(8);

  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    const b = i + j * sy + k * sz;
    let mask = 0;
    for (let c = 0; c < 8; c++) { v[c] = F[b + off[c]]; if (v[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let ax = 0, ay = 0, az = 0, s = 0;
    for (let e = 0; e < 12; e++) {
      const [p, q] = ARESTAS[e];
      const vp = v[p], vq = v[q];
      if ((vp < 0) === (vq < 0)) continue;
      const t = vp / (vp - vq);
      const A = CANTOS[p], B = CANTOS[q];
      ax += A[0] + t * (B[0] - A[0]);
      ay += A[1] + t * (B[1] - A[1]);
      az += A[2] + t * (B[2] - A[2]);
      s++;
    }
    celula[i + j * cx + k * cx * cy] = pos.length / 3;
    pos.push(min[0] + (i + ax / s) * h, min[1] + (j + ay / s) * h, min[2] + (k + az / s) * h);
  }

  /* projeta cada vértice na superfície e tira a normal do gradiente */
  const nv = pos.length / 3;
  const P = new Float32Array(pos.length);
  const N = new Float32Array(pos.length);
  const e = h * 0.5;
  for (let i = 0; i < nv; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    for (let it = 0; it < 1; it++) {
      const g = gradiente(sdf, x, y, z, e);
      const d = sdf(x, y, z);
      x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
    }
    const g = gradiente(sdf, x, y, z, e);
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    N[i * 3] = g[0]; N[i * 3 + 1] = g[1]; N[i * 3 + 2] = g[2];
  }

  const idx = [];
  const C = (i, j, k) => celula[i + j * cx + k * cx * cy];
  function quad(a, b, c, d) {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    tri(a, b, c); tri(a, c, d);
  }
  /* vira o triângulo se ele aponta contra a normal do campo */
  function tri(a, b, c) {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const mx = N[a * 3] + N[b * 3] + N[c * 3], my = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], mz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    if (fx * mx + fy * my + fz * mz < 0) idx.push(a, c, b); else idx.push(a, b, c);
  }
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const b = i + j * sy + k * sz;
    const neg = F[b] < 0;
    if (i < cx && j > 0 && k > 0 && j < cy && k < cz && neg !== (F[b + 1] < 0))
      quad(C(i, j - 1, k - 1), C(i, j, k - 1), C(i, j, k), C(i, j - 1, k));
    if (j < cy && i > 0 && k > 0 && i < cx && k < cz && neg !== (F[b + sy] < 0))
      quad(C(i - 1, j, k - 1), C(i, j, k - 1), C(i, j, k), C(i - 1, j, k));
    if (k < cz && i > 0 && j > 0 && i < cx && j < cy && neg !== (F[b + sz] < 0))
      quad(C(i - 1, j - 1, k), C(i, j - 1, k), C(i, j, k), C(i - 1, j, k));
  }
  return { posicoes: P, normais: N, indices: new Uint32Array(idx) };
}

/* ---------- alças ---------- */

/* Projeta um ponto aproximado sobre a superfície do campo. */
export function projetar(sdf, p) {
  let [x, y, z] = p;
  for (let it = 0; it < 6; it++) {
    const g = gradiente(sdf, x, y, z, 0.002);
    const d = sdf(x, y, z);
    x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
  }
  return [x, y, z];
}

/* Traçado das alças nadador, do bojo, por cima do ombro, até o centro das
   costas (lado +x; o shader espelha). Os pontos são projetados na pele. */
export const ALCA = [
  [0.072, 1.285, 0.09],
  [0.08, 1.35, 0.05],
  [0.087, 1.4, 0.0],
  [0.08, 1.39, -0.05],
  [0.056, 1.34, -0.085],
  [0.026, 1.28, -0.098],
  [0.0, 1.225, -0.1]
];

/** Gera todas as malhas do provador. */
export function gerarTudo(h = 0.0055) {
  const t0 = performance.now();
  const inferior = surfaceNets(sdfInferior, [-0.24, 0.03, -0.2], [0.24, 1.2, 0.2], h);
  const tronco = surfaceNets(sdfTronco, [-0.22, 0.92, -0.14], [0.22, 1.56, 0.16], h * 0.85);
  const alca = ALCA.map(p => projetar(sdfTronco, p));
  const tenis = surfaceNets(sdfTenis, [-0.07, -0.01, -0.16], [0.07, 0.15, 0.17], h * 0.45);
  return { inferior, tronco, tenis, alca, ms: Math.round(performance.now() - t0) };
}
