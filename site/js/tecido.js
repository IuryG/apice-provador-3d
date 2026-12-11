/* O tecido: um MeshPhysicalMaterial (com sheen, o brilho aveludado de malha)
   que recebe um trecho de shader para virar peça de roupa.

   A malha é o corpo inteiro; o shader decide o que é roupa. Cada fragmento
   sabe onde está no corpo (posição no espaço do objeto) e, a partir disso:
   - descarta o que fica fora da peça (gola, cavas, cintura, barra);
   - pinta frisos nas bordas, o friso em espiral da legging, a tela
     perfurada, a logo e as costuras;
   - troca de cor atrás de uma linha de escaneamento (uTroca);
   - some e aparece entre dois limites de altura (uLim), para a troca de peça.

   Os uniforms de tempo, troca e limites são compartilhados por todas as peças,
   para a varredura atravessar o conjunto inteiro de uma vez. */
import * as THREE from 'three';
import { POSE } from './malhas.js';

export const MODO = { top: 1, regata: 2, legging: 3, bermuda: 4, tenis: 5 };

/* Gola: altura da borda de cima em 9 ângulos, de 0 (frente) a π (costas). */
export const GOLAS = {
  top: [1.262, 1.274, 1.3, 1.268, 1.205, 1.196, 1.196, 1.2, 1.206],
  regata: [1.318, 1.33, 1.352, 1.3, 1.212, 1.218, 1.24, 1.262, 1.272]
};

/* uniforms compartilhados */
export const U = {
  uTempo: { value: 0 },
  uTroca: { value: -1 },            // y da linha de troca de cor (acima = cor nova)
  uTrocaBrilho: { value: 0 },       // brilho da linha de troca
  uLim: { value: new THREE.Vector2(-1, 3) }, // só existe o que está entre x e y
  uLimBrilho: { value: 0 },
  uPerna: { value: POSE.pernas.flatMap(p => [p.W, p.H, p.K, p.T]).map(a => new THREE.Vector3(...a)) },
  uAlca: { value: Array.from({ length: 7 }, () => new THREE.Vector3()) }
};

const GLSL_COMUM = /* glsl */`
  uniform int uModo;
  uniform vec3 uCorA, uCorB, uFrisoA, uFrisoB;
  uniform float uTroca, uTrocaBrilho, uLimBrilho, uTempo;
  uniform vec2 uLim;
  uniform vec3 uPerna[8];
  uniform vec3 uAlca[7];
  uniform float uGola[9];
  uniform float uBarra, uLarguraAlca, uCorteCoxa, uCinto;
  varying vec3 vObj;
  varying vec3 vObjN;

  // saídas da máscara, usadas mais adiante no shader
  vec3 tCor; float tFriso; float tEmis; float tAltura; float tRug; float tSheen;

  float smaxT(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
  float seg(vec3 p, vec3 a, vec3 b, out float t) {
    vec3 pa = p - a, ba = b - a;
    t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * t);
  }
  float seg2(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * t);
  }
  float catmull(float p0, float p1, float p2, float p3, float t) {
    return 0.5 * (2.0 * p1 + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t * t + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t * t * t);
  }
  float gola(float th) {
    float f = clamp(th, 0.0, 3.14159) / 3.14159 * 8.0;
    int i = min(int(floor(f)), 7);
    float t = f - float(i);
    return catmull(uGola[max(i - 1, 0)], uGola[i], uGola[i + 1], uGola[min(i + 2, 8)], t);
  }
  // 1 dentro da linha de largura w centrada em d, com antisserrilhado
  // o antisserrilhado é limitado: onde o ângulo dá a volta (±π) o fwidth
  // explode e desenharia uma linha pontilhada fantasma
  float linha(float d, float w) { float a = min(fwidth(d) * 0.75, 0.002) + 1e-5; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
  float faixa(float d, float w) { float a = min(fwidth(d) * 0.75, 0.002) + 1e-5; return 1.0 - smoothstep(w - a, w + a, d); }
  // logo: um Λ com um acento agudo — o Á de Ápice. p em unidades da altura da logo.
  float logo(vec2 p) {
    float d = min(seg2(p, vec2(-0.4, -0.5), vec2(0.0, 0.46)), seg2(p, vec2(0.0, 0.46), vec2(0.4, -0.5)));
    d = min(d, seg2(p, vec2(0.26, 0.6), vec2(0.5, 0.9)));
    return d - 0.085;
  }
  float onda(float x) { return 0.5 + 0.5 * sin(x); }
`;

/* A máscara: roda no começo do fragment shader, antes de qualquer luz. */
const GLSL_MASCARA = /* glsl */`
  vec3 p = vObj;
  tFriso = 0.0; tEmis = 0.0; tAltura = 0.0; tRug = 0.0; tSheen = 1.0;
  float emFriso = 0.0;      // quanto deste ponto é friso (cor de destaque)
  float tom = 1.0;          // multiplicador da cor base (faixas, costuras)
  float tela = 0.0;         // tela perfurada
  vec2 tUV = vec2(0.0);     // coordenadas de superfície (metros) para a tela
  float solaMix = 0.0;      // tênis: quanto deste ponto é sola
  vec3 solaCor = vec3(0.0);

  if (uModo <= 2) {
    // ---------- top e regata ----------
    vec2 q = vec2(p.x, p.z - (${POSE.troncoZ.toFixed(4)}));
    float r = max(length(q), 0.05);
    float th = abs(atan(q.x, q.y));
    float g = gola(th);
    float dg = (gola(min(th + 0.01, 3.14159)) - gola(max(th - 0.01, 0.0))) / 0.02 / r;
    float sN = (g - p.y) / sqrt(1.0 + dg * dg);
    vec3 pm = vec3(abs(p.x), p.y, p.z);
    float dA = 1e3, ao = 0.0;
    for (int i = 0; i < 6; i++) {
      float t; float d = seg(pm, uAlca[i], uAlca[i + 1], t);
      if (d < dA) { dA = d; ao = (float(i) + t) / 6.0; }
    }
    float sA = uLarguraAlca * mix(1.0, 0.82, ao) - dA;
    tUV = vec2(atan(q.x, q.y) * r, p.y);
    float borda = smaxT(sN, sA, 0.014);
    float barra = p.y - uBarra;
    if (min(borda, barra) < 0.0) discard;
    // friso nas bordas de gola, cava e alça
    emFriso = faixa(borda, 0.0048);
    // barra: faixa elástica embaixo, com nervuras e um filete claro
    float fx = uModo == 1 ? 0.046 : 0.03;
    if (barra < fx) {
      tom = 0.82;
      tAltura += 0.00012 * onda(p.y * 2400.0) * (1.0 - smoothstep(0.3, 0.6, fwidth(p.y * 380.0)));
      tFriso = max(tFriso, linha(barra - fx, 0.0011) * 0.55);
    }
    // costura sob o busto e nas laterais
    tom *= 1.0 - 0.35 * max(linha(barra - fx, 0.0014), linha((th - 1.62) * r, 0.0014));
    // regata: painéis laterais de tela
    if (uModo == 2) {
      float lat = abs(th - 1.62);
      tela = faixa(lat - 0.28, 0.0) * step(0.0, barra - fx) * smoothstep(1.2, 1.17, p.y);
    }
    // logo no centro do peito (top) ou do lado esquerdo (regata)
    vec2 lp = uModo == 1 ? vec2(p.x, p.y - 1.226) / 0.016 : vec2(p.x - 0.055, p.y - 1.262) / 0.018;
    if (p.z > 0.0) emFriso = max(emFriso, faixa(logo(lp), 0.0));
  } else if (uModo == 5) {
    // ---------- tênis ----------
    vec3 n = normalize(vObjN);
    float yb = 0.009 * pow(max(0.0, (p.z - 0.075) / 0.07), 2.0) + 0.006 * pow(max(0.0, (-0.105 - p.z) / 0.035), 2.0);
    float yt = 0.042 - 0.014 * clamp((p.z + 0.09) / 0.17, 0.0, 1.0) + 0.013 * pow(max(0.0, (p.z - 0.075) / 0.07), 2.0);
    // abertura: tudo acima da borda do colarinho, atrás da lingueta. A borda
    // é alta no tendão, desce nas laterais (tornozelo) e sobe até a lingueta.
    float bordaCol = p.z < -0.065
      ? mix(0.09, 0.106, smoothstep(-0.065, -0.14, p.z))
      : mix(0.09, 0.15, smoothstep(-0.065, 0.0, p.z));
    float acima = p.y - bordaCol;
    if (acima > 0.0) discard;
    float ab = 1.0 + max(acima, -0.04) / 0.03;
    tUV = vec2(p.z, p.y) * 2.4;
    if (p.y < yt + 0.0015) {
      // entressola clara com filete; solado de borracha com cravos
      solaMix = 1.0;
      solaCor = vec3(0.8, 0.81, 0.78);
      float meio = (p.y - yb) / max(yt - yb, 0.004);
      tFriso = linha(meio - 0.42, 0.07) * step(abs(n.y), 0.7);
      tAltura -= 0.00025 * linha(meio - 0.25, 0.05) * step(abs(n.y), 0.7);
      if (n.y < -0.35 && p.y < yb + 0.012) {
        solaCor = vec3(0.028);
        float cravo = step(0.5, fract(p.z / 0.009 + 0.5 * step(0.5, fract(p.x / 0.018))));
        tAltura -= 0.0004 * cravo * step(n.y, -0.4);
        solaCor *= mix(1.0, 0.6, cravo * step(n.y, -0.4));
        tRug = 0.1;
      }
    } else {
      // cabedal em malha: trama diagonal fina
      float fade = 1.0 - smoothstep(0.3, 0.6, fwidth((p.z + p.y) * 360.0));
      tAltura += 0.00012 * onda((p.z * 0.8 + p.y) * 2300.0) * fade;
      // tela ventilada na biqueira
      tela = smoothstep(0.05, 0.065, p.z) * smoothstep(0.3, 0.5, n.y);
      // cadarço sobre o peito do pé
      float zona = step(0.5, n.y) * step(abs(p.x), 0.024) * step(-0.045, p.z) * step(p.z, 0.058);
      if (zona > 0.0) {
        float f = fract((p.z + 0.045) / 0.0155);
        float cad = linha(f - 0.5, 0.17);
        tom = mix(0.55, 1.0, cad);
        tFriso = max(tFriso, cad * 0.9);
        tAltura += 0.0005 * cad;
      }
      // ilhoses nas bordas do cadarço
      float il = length(vec2(abs(p.x) - 0.027, (fract((p.z + 0.045) / 0.0155) - 0.5) * 0.0155));
      tom *= 1.0 - 0.6 * (1.0 - smoothstep(0.0022, 0.0032, il)) * step(0.35, n.y) * step(-0.045, p.z) * step(p.z, 0.058);
      // colarinho acolchoado em volta da abertura
      float col = smoothstep(0.55, 0.85, ab) * step(p.z, -0.035);
      tom *= mix(1.0, 0.62, col);
      tFriso = max(tFriso, faixa(-acima, 0.0026));
      // marca: um Λ grande nas laterais
      if (abs(n.x) > 0.35) {
        vec2 lq = vec2(p.z + 0.004, p.y - yt - 0.006);
        float d = min(seg2(lq, vec2(-0.068, 0.0), vec2(-0.004, 0.052)), seg2(lq, vec2(-0.004, 0.052), vec2(0.058, 0.0)));
        d = min(d, seg2(lq, vec2(0.022, 0.061), vec2(0.044, 0.08)));
        tFriso = max(tFriso, faixa(d - 0.0042, 0.0));
        tAltura += 0.0003 * faixa(d - 0.0042, 0.0);
      }
      // puxador do calcanhar
      tFriso = max(tFriso, step(p.z, -0.12) * step(0.08, p.y) * step(abs(p.x), 0.0075));
    }
  } else {
    // ---------- legging e bermuda ----------
    int b = p.x >= 0.0 ? 4 : 0;
    float lado = p.x >= 0.0 ? 1.0 : -1.0;
    vec3 W = uPerna[b], H = uPerna[b + 1], K = uPerna[b + 2], T = uPerna[b + 3];
    float t1, t2, t3;
    float d1 = seg(p, W, H, t1), d2 = seg(p, H, K, t2), d3 = seg(p, K, T, t3);
    float L1 = length(H - W), L2 = length(K - H), L3 = length(T - K);
    float Lt = L1 + L2 + L3;
    float s; vec3 c; vec3 dir;
    if (d1 <= d2 && d1 <= d3) { s = t1 * L1; c = mix(W, H, t1); dir = normalize(H - W); }
    else if (d2 <= d3) { s = L1 + t2 * L2; c = mix(H, K, t2); dir = normalize(K - H); }
    else { s = L1 + L2 + t3 * L3; c = mix(K, T, t3); dir = normalize(T - K); }
    vec3 fw = normalize(vec3(0.0, 0.0, 1.0) - dir * dir.z);
    vec3 fo = normalize(cross(fw, dir)) * lado;
    vec3 qv = p - c;
    float raio = max(length(qv), 0.02);
    float phi = atan(dot(qv, fo), dot(qv, fw));   // 0 frente, +π/2 fora, ±π trás
    float u = s / Lt;
    tUV = vec2(phi * raio, s);

    // cintura (um pouco mais alta atrás) e barra
    float thT = abs(atan(p.x, p.z));
    float cinto = uCinto + 0.012 * (1.0 - cos(thT)) * 0.5;
    float sCima = cinto - p.y;
    float corte = uModo == 3 ? Lt - 0.026 : uCorteCoxa;
    float sBaixo = corte - s;
    if (sCima < 0.0 || sBaixo < 0.0) discard;

    // cós: faixa larga com filete de destaque em cima
    float cos_ = 0.058;
    if (sCima < cos_) {
      tom = 0.86;
      tAltura += 0.0002 * smoothstep(0.0, 0.004, sCima) * smoothstep(cos_, cos_ - 0.004, sCima);
    }
    emFriso = max(emFriso, faixa(sCima, 0.0032));
    tAltura -= 0.0004 * linha(sCima - cos_, 0.0012);
    // barra com friso
    emFriso = max(emFriso, faixa(sBaixo, uModo == 3 ? 0.0022 : 0.0036));
    tAltura += 0.00025 * faixa(sBaixo, 0.012);

    // costura interna da perna e costura central
    float cost = linha((phi + 1.5708) * raio, 0.0014) * smoothstep(L1 * 0.8, L1, s);
    cost = max(cost, linha(p.x, 0.0014) * smoothstep(0.78, 0.82, p.y));

    if (uModo == 3) {
      // friso em espiral: sai do quadril por fora, cruza a coxa, passa pelo
      // joelho por dentro e desce pela panturrilha até o calcanhar
      float fu = clamp(u, 0.0, 1.0) * 5.0;
      int k = min(int(floor(fu)), 4);
      float tk = fu - float(k);
      float P[6] = float[6](1.95, 1.5, 0.6, -0.75, -1.85, -2.55);
      float phic = catmull(P[max(k - 1, 0)], P[k], P[k + 1], P[min(k + 2, 5)], tk);
      float dphi = mod(phi - phic + 3.14159, 6.28318) - 3.14159;
      float dist = dphi * raio;
      float noCos = step(cos_, sCima);
      float linhaF = linha(dist, 0.0026) * noCos;
      emFriso = max(emFriso, linhaF);
      tEmis += 0.22 * exp(-abs(dist) / 0.005) * noCos;
      tAltura += 0.0003 * linhaF;
      // painel de tela do lado de fora do friso, no meio da perna
      float largura = 0.85 * smoothstep(0.2, 0.36, u) * (1.0 - smoothstep(0.74, 0.9, u));
      float dentroP = step(0.0, dphi) * step(dphi, largura);
      tela = dentroP * noCos;
      cost = max(cost, linha((dphi - largura) * raio, 0.0014) * step(0.01, largura) * noCos);
    } else {
      // bermuda: dois filetes retos na lateral
      float dl = (phi - 1.5708) * raio;
      float filetes = max(linha(dl - 0.007, 0.0016), linha(dl + 0.007, 0.0016)) * step(0.058, sCima);
      emFriso = max(emFriso, filetes);
      tEmis += 0.12 * exp(-abs(dl) / 0.01) * step(0.058, sCima);
      tela = step(abs(dl), 0.0045) * step(0.058, sCima) * step(0.03, sBaixo);
    }
    // logo no quadril esquerdo da modelo
    if (lado > 0.0) {
      vec2 lp = vec2((phi - 0.62) * raio, -(s - 0.09)) / 0.02;
      emFriso = max(emFriso, faixa(logo(lp), 0.0));
    }
    tom *= 1.0 - 0.35 * cost;
    // leve compressão no alto da coxa: o tecido estica e fica mais claro
    tom *= mix(1.0, 1.08, smoothstep(0.02, 0.0, abs(u - 0.4)));
  }

  // tela perfurada: furos em grade, em coordenadas de superfície aproximadas
  if (tela > 0.0) {
    vec2 tq = tUV / 0.0075;
    vec2 fq = fract(tq + vec2(0.5 * step(1.0, mod(floor(tq.y), 2.0)), 0.0)) - 0.5;
    float furo = 1.0 - smoothstep(0.26, 0.26 + fwidth(tq.x) * 1.2, length(fq));
    furo *= 1.0 - smoothstep(0.18, 0.4, max(fwidth(tq.x), fwidth(tq.y)));   // longe demais: vira média
    tom = mix(tom, 1.25, tela * 0.35);
    tFriso = max(tFriso, tela * (uModo == 5 ? 0.04 : 0.18));
    tAltura -= tela * furo * 0.00025;
    tom *= 1.0 - tela * furo * 0.55;
    tRug = tela * 0.1;
  }

  // troca de cor: acima da linha já é a cor nova
  float novo = step(uTroca, p.y);
  vec3 base = mix(mix(uCorA, uCorB, novo), solaCor, solaMix) * tom;
  vec3 friso = mix(uFrisoA, uFrisoB, novo);
  tFriso = max(tFriso, emFriso);
  tCor = mix(base, friso, tFriso);
  tEmis += emFriso * 0.32;
  tAltura += emFriso * 0.0002;
  tSheen = 1.0 - emFriso;

  // linha de varredura da troca de cor e dos limites de aparição
  float lt = exp(-abs(p.y - uTroca) / 0.006) * uTrocaBrilho;
  if (p.y < uLim.x || p.y > uLim.y) discard;
  float ll = (exp(-(p.y - uLim.x) / 0.01) + exp(-(uLim.y - p.y) / 0.01)) * uLimBrilho;
  tEmis += (lt + ll) * 2.5;
  tCor = mix(tCor, friso, clamp(lt + ll, 0.0, 1.0));

  // lado de dentro da peça: forro mais escuro
  if (!gl_FrontFacing) { tCor *= 0.32; tEmis *= 0.5; tAltura = 0.0; }
`;

export function criarTecido(modo, opcoes = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0,
    sheen: 1,
    sheenRoughness: 0.42,
    sheenColor: new THREE.Color(0.55, 0.57, 0.6),
    side: THREE.DoubleSide
  });
  const u = {
    uModo: { value: MODO[modo] },
    uCorA: { value: new THREE.Color(0x151618) },
    uCorB: { value: new THREE.Color(0x151618) },
    uFrisoA: { value: new THREE.Color(0xc8f03c) },
    uFrisoB: { value: new THREE.Color(0xc8f03c) },
    uGola: { value: (GOLAS[modo] || GOLAS.top).slice() },
    uBarra: { value: modo === 'regata' ? 1.005 : 1.1 },
    uLarguraAlca: { value: modo === 'regata' ? 0.03 : 0.02 },
    uCorteCoxa: { value: 0.36 },
    uCinto: { value: 1.074 }
  };
  Object.assign(u, opcoes.uniforms || {});
  mat.userData.u = u;

  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, U, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;\nvarying vec3 vObjN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;\nvObjN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_COMUM + `
        vec3 tecidoNormal(vec3 pos, vec3 n, float h, float face) {
          vec3 sx = dFdx(pos), sy = dFdy(pos);
          vec3 r1 = cross(sy, n), r2 = cross(n, sx);
          float det = dot(sx, r1) * face;
          vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          return normalize(abs(det) * n - grad);
        }`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + GLSL_MASCARA)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = tCor;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + tRug - tFriso * 0.3, 0.2, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = tecidoNormal(-vViewPosition, normal, tAltura, faceDirection);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tCor * tEmis;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor = (tCor * 0.9 + vec3(0.16)) * tSheen;');
  };
  mat.customProgramCacheKey = () => 'tecido-apice';
  return mat;
}

/** Define as cores (base e friso) de uma vez, sem varredura. */
export function corImediata(mat, base, friso) {
  const u = mat.userData.u;
  u.uCorA.value.set(base); u.uCorB.value.set(base);
  u.uFrisoA.value.set(friso); u.uFrisoB.value.set(friso);
}

/* Material comum (garrafa, pedestal de peça) que também aparece por
   varredura e troca de cor pela mesma linha das roupas. */
export function criarRevelavel(params = {}, corInicial = 0xffffff) {
  const mat = new THREE.MeshPhysicalMaterial(Object.assign({ color: 0xffffff }, params));
  const u = {
    uCorA: { value: new THREE.Color(corInicial) },
    uCorB: { value: new THREE.Color(corInicial) },
    uFrisoA: { value: new THREE.Color(0xc8f03c) },
    uFrisoB: { value: new THREE.Color(0xc8f03c) }
  };
  mat.userData.u = u;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, U, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uCorA, uCorB, uFrisoA, uFrisoB;
        uniform float uTroca, uTrocaBrilho, uLimBrilho;
        uniform vec2 uLim;
        varying vec3 vObj;
        float rEmis;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vObj.y < uLim.x || vObj.y > uLim.y) discard;
        float rNovo = step(uTroca, vObj.y);
        float rL = exp(-abs(vObj.y - uTroca) / 0.004) * uTrocaBrilho
                 + (exp(-(vObj.y - uLim.x) / 0.006) + exp(-(uLim.y - vObj.y) / 0.006)) * uLimBrilho;
        rEmis = rL * 2.5;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(uCorA, uCorB, rNovo);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(uFrisoA, uFrisoB, rNovo), clamp(rL, 0.0, 1.0));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * rEmis;');
  };
  mat.customProgramCacheKey = () => 'revelavel-apice';
  return mat;
}
