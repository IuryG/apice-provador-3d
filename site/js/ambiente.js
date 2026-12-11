/* O cenário em volta da peça: luz de estúdio, pedestal com aro neon, rochas,
   fumaça rente ao chão, poeira no ar e o anel de escaneamento.

   Nada aqui gira com a peça: o giro é só da roupa, como num provador. */
import * as THREE from 'three';

const LIMA = new THREE.Color(0xc8f03c);

/* ---------- utilidades ---------- */

function aleatorio(semente) {
  let a = semente | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function textura(w, h, pintar) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  pintar(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const radial = (paradas) => textura(256, 256, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  paradas.forEach(([o, c]) => gr.addColorStop(o, c));
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
});

/* ruído de valor 3D, para as rochas */
function ruido3(seed) {
  const r = aleatorio(seed);
  const P = new Uint8Array(512);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
  const V = Float32Array.from({ length: 256 }, () => r() * 2 - 1);
  const f = t => t * t * (3 - 2 * t);
  const h = (x, y, z) => V[P[P[P[x & 255] + (y & 255)] + (z & 255)]];
  return (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = f(x - xi), v = f(y - yi), w = f(z - zi);
    const l = (a, b, t) => a + (b - a) * t;
    return l(
      l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
      l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v),
      w
    );
  };
}

/* ---------- estúdio para os reflexos ---------- */

/* Uma sala escura com três softboxes: uma branca grande à esquerda, uma
   tira lima à direita, atrás, e um teto fraco. Vira mapa de ambiente. */
function estudio() {
  const s = new THREE.Scene();
  const sala = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 10), new THREE.MeshBasicMaterial({ color: 0x050506, side: THREE.BackSide }));
  sala.position.y = 2;
  s.add(sala);
  const painel = (w, h, cor, forca, pos, alvo) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(cor).multiplyScalar(forca), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...alvo);
    s.add(m);
  };
  painel(2.2, 2.6, 0xfff3e6, 6, [-3.2, 2.4, 3], [0, 0.8, 0]);
  painel(0.5, 3.4, 0xc8f03c, 5, [3.6, 1.6, -2.4], [0, 0.8, 0]);
  painel(0.4, 3, 0xc8f03c, 2.5, [-3.8, 1.4, -2.6], [0, 0.8, 0]);
  painel(4, 4, 0xdfe6ff, 1.2, [0, 4.8, 0], [0, 0, 0]);
  return s;
}

/* ---------- rochas ---------- */

function pedra(semente, esc) {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const n = ruido3(semente);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = n(v.x * 1.6 + 7, v.y * 1.6, v.z * 1.6) * 0.34 + n(v.x * 4, v.y * 4 + 3, v.z * 4) * 0.12;
    v.multiplyScalar(1 + d);
    // facetas: arredonda a posição num passo irregular, como pedra lascada
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.25;
    p.setXYZ(i, v.x * esc[0], v.y * esc[1], v.z * esc[2]);
  }
  g.computeVertexNormals();
  return g;
}

/* ---------- fumaça ---------- */

function texturaFumaca() {
  return textura(256, 256, (g, w, h) => {
    const r = aleatorio(11);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const a = r() * Math.PI * 2, d = r() * 70;
      const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d * 0.7;
      const rad = 30 + r() * 60;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(255,255,255,${0.05 + r() * 0.07})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }
  });
}

/* ---------- partículas ---------- */

function poeira(qtd) {
  const r = aleatorio(5);
  const pos = new Float32Array(qtd * 3), vel = new Float32Array(qtd), fase = new Float32Array(qtd), tam = new Float32Array(qtd), cor = new Float32Array(qtd);
  for (let i = 0; i < qtd; i++) {
    const a = r() * Math.PI * 2, d = 0.25 + Math.sqrt(r()) * 1.25;
    pos[i * 3] = Math.cos(a) * d;
    pos[i * 3 + 1] = r() * 2.0;
    pos[i * 3 + 2] = Math.sin(a) * d * 0.8 - 0.1;
    vel[i] = 0.025 + r() * 0.06;
    fase[i] = r() * 100;
    tam[i] = 0.005 + r() * 0.014;   // metros
    cor[i] = r() < 0.55 ? 1 : 0;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aVel', new THREE.BufferAttribute(vel, 1));
  g.setAttribute('aFase', new THREE.BufferAttribute(fase, 1));
  g.setAttribute('aTam', new THREE.BufferAttribute(tam, 1));
  g.setAttribute('aCor', new THREE.BufferAttribute(cor, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uPx: { value: 1 }, uForca: { value: 1 }, uLima: { value: LIMA.clone() } },
    vertexShader: /* glsl */`
      uniform float uT, uPx;
      attribute float aVel, aFase, aTam, aCor;
      varying float vA, vCor;
      void main() {
        vec3 p = position;
        p.y = mod(p.y + uT * aVel, 2.0) - 0.15;
        p.x += sin(uT * 0.31 + aFase) * 0.05;
        p.z += cos(uT * 0.27 + aFase * 1.3) * 0.05;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aTam * uPx / -mv.z;
        vA = smoothstep(-0.15, 0.25, p.y) * (1.0 - smoothstep(1.3, 1.8, p.y)) * (0.35 + 0.65 * (0.5 + 0.5 * sin(uT * 1.7 + aFase * 5.0)));
        vCor = aCor;
      }`,
    fragmentShader: /* glsl */`
      uniform float uForca;
      uniform vec3 uLima;
      varying float vA, vCor;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        a *= a;
        vec3 c = mix(vec3(0.85, 0.88, 0.9), uLima, vCor);
        gl_FragColor = vec4(c * a * vA * uForca, a * vA * uForca * 0.6);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  return pts;
}

/* ---------- montagem ---------- */

export function criarAmbiente(renderer, scene, { leve = false, reduzir = false } = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(estudio(), 0.03).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  /* luzes (também na camada 1, a das miniaturas) */
  const luzes = [];
  const luz = (l, pos) => { l.position.set(...pos); l.layers.enable(1); scene.add(l); luzes.push(l); return l; };
  luz(new THREE.HemisphereLight(0xc9d2e6, 0x0d0d0d, 0.75), [0, 1, 0]);
  const chave = luz(new THREE.DirectionalLight(0xfff4e8, 2.5), [-2.2, 3, 3.2]);
  luz(new THREE.DirectionalLight(0xbcd0ff, 0.55), [2.5, 1, 2.5]);
  const recorte = luz(new THREE.DirectionalLight(0xc8f03c, 3.6), [3, 1.6, -2.4]);
  const recorte2 = luz(new THREE.DirectionalLight(0xc8f03c, 1.4), [-3, 1.2, -2]);

  const grupo = new THREE.Group();
  scene.add(grupo);

  /* pedestal: disco de topo espelhado, aro neon e base mais larga */
  const matTopo = new THREE.MeshPhysicalMaterial({ color: 0x0a0a0b, roughness: 0.3, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.18 });
  const matBase = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.55, metalness: 0.3 });
  const topo = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.575, 0.075, 128), matTopo);
  topo.position.y = -0.0375;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.665, 0.07, 128), matBase);
  base.position.y = -0.11;
  const matAro = new THREE.MeshBasicMaterial({ color: LIMA.clone().multiplyScalar(1.4), toneMapped: false });
  const aro = new THREE.Mesh(new THREE.TorusGeometry(0.5615, 0.0042, 12, 200), matAro);
  aro.rotation.x = Math.PI / 2;
  aro.position.y = -0.001;
  const matAro2 = new THREE.MeshBasicMaterial({ color: LIMA.clone().multiplyScalar(0.45), toneMapped: false });
  const aro2 = new THREE.Mesh(new THREE.TorusGeometry(0.642, 0.0025, 8, 200), matAro2);
  aro2.rotation.x = Math.PI / 2;
  aro2.position.y = -0.076;
  grupo.add(topo, base, aro, aro2);

  /* halo do aro e poça de luz no chão */
  const matHalo = new THREE.MeshBasicMaterial({
    map: textura(512, 512, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, w * 0.36, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(200,240,60,0)');
      gr.addColorStop(0.28, 'rgba(200,240,60,0.55)');
      gr.addColorStop(0.36, 'rgba(200,240,60,0.14)');
      gr.addColorStop(1, 'rgba(200,240,60,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 1.62), matHalo);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.002;
  const matPoca = new THREE.MeshBasicMaterial({
    map: radial([[0, 'rgba(200,240,60,0.22)'], [0.35, 'rgba(200,240,60,0.07)'], [1, 'rgba(200,240,60,0)']]),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  });
  const poca = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), matPoca);
  poca.rotation.x = -Math.PI / 2;
  poca.position.y = -0.146;
  /* sombra de contato da peça */
  const matSombra = new THREE.MeshBasicMaterial({
    map: radial([[0, 'rgba(0,0,0,0.75)'], [0.5, 'rgba(0,0,0,0.3)'], [1, 'rgba(0,0,0,0)']]),
    transparent: true, depthWrite: false
  });
  const sombra = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), matSombra);
  sombra.rotation.x = -Math.PI / 2;
  sombra.position.y = 0.003;
  grupo.add(halo, poca, sombra);

  /* onda que corre pelo tampo quando a cor muda */
  const matOnda = new THREE.MeshBasicMaterial({ color: LIMA, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const onda = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 128), matOnda);
  onda.rotation.x = -Math.PI / 2;
  onda.position.y = 0.004;
  grupo.add(onda);
  let ondaT = 1;

  /* rochas dos dois lados */
  const matPedra = new THREE.MeshStandardMaterial({ color: 0x19191b, roughness: 0.9, metalness: 0.08, flatShading: true });
  const PEDRAS = [
    [3, [0.8, -0.06, -0.14], [0.27, 0.24, 0.22], 0.4],
    [8, [0.63, -0.12, 0.2], [0.15, 0.11, 0.13], 1.2],
    [13, [1.02, -0.1, 0.1], [0.12, 0.1, 0.1], 2.1],
    [21, [-0.82, -0.05, -0.08], [0.3, 0.27, 0.24], 0.9],
    [34, [-0.64, -0.12, 0.24], [0.14, 0.1, 0.12], 2.6],
    [55, [-1.06, -0.1, -0.3], [0.18, 0.15, 0.16], 1.7],
    [89, [0.38, -0.1, -0.62], [0.16, 0.12, 0.13], 0.2]
  ];
  for (const [s, pos, esc, rot] of (leve ? PEDRAS.slice(0, 5) : PEDRAS)) {
    const m = new THREE.Mesh(pedra(s, esc), matPedra);
    m.position.set(...pos);
    m.rotation.set(0.1, rot, 0.05);
    grupo.add(m);
  }

  /* fumaça rente ao pedestal */
  const texF = texturaFumaca();
  const fumacas = [];
  const rf = aleatorio(77);
  for (let i = 0; i < (leve ? 8 : 14); i++) {
    const mat = new THREE.SpriteMaterial({ map: texF, color: 0xb5bcc4, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    const f = {
      sp, a: rf() * Math.PI * 2, raio: 0.55 + rf() * 0.55, y: -0.1 + rf() * 0.24,
      esc: 0.7 + rf() * 0.8, vel: (rf() < 0.5 ? -1 : 1) * (0.03 + rf() * 0.05),
      giro: (rf() - 0.5) * 0.25, alfa: 0.1 + rf() * 0.14, fase: rf() * 10
    };
    sp.scale.setScalar(f.esc);
    mat.rotation = rf() * Math.PI * 2;
    fumacas.push(f);
    grupo.add(sp);
  }

  /* poeira luminosa */
  const po = poeira(leve ? 140 : 260);
  grupo.add(po);

  /* anel de escaneamento: vai dentro do grupo da peça (espaço do objeto) */
  const scan = new THREE.Group();
  const matScan = new THREE.MeshBasicMaterial({ color: LIMA.clone().multiplyScalar(1.6), transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  const anel = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 8, 160), matScan);
  anel.rotation.x = Math.PI / 2;
  const matLamina = new THREE.MeshBasicMaterial({
    map: textura(256, 256, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(200,240,60,0)');
      gr.addColorStop(0.72, 'rgba(200,240,60,0.1)');
      gr.addColorStop(0.97, 'rgba(200,240,60,0.55)');
      gr.addColorStop(1, 'rgba(200,240,60,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }),
    transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false
  });
  const lamina = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), matLamina);
  lamina.rotation.x = -Math.PI / 2;
  scan.add(anel, lamina);
  scan.visible = false;

  let pulsoAro = 0;

  return {
    grupo, luzes, scan, sombra,
    /** atualiza tudo a cada quadro */
    atualizar(dt, t, px) {
      const mov = reduzir ? 0 : 1;
      po.material.uniforms.uT.value = t * mov;
      po.material.uniforms.uPx.value = px;
      for (const f of fumacas) {
        f.a += f.vel * dt * mov;
        f.sp.position.set(Math.cos(f.a) * f.raio, f.y + Math.sin(t * 0.4 + f.fase) * 0.02 * mov, Math.sin(f.a) * f.raio * 0.75);
        f.sp.material.rotation += f.giro * dt * mov;
        f.sp.material.opacity = f.alfa * (0.7 + 0.3 * Math.sin(t * 0.5 + f.fase));
      }
      // o aro respira devagar e acende no pulso
      pulsoAro = Math.max(0, pulsoAro - dt * 1.4);
      const resp = 1.25 + 0.2 * Math.sin(t * 1.3) * mov + pulsoAro * 1.6;
      matAro.color.copy(LIMA).multiplyScalar(resp);
      matHalo.opacity = 0.75 + 0.15 * Math.sin(t * 1.3) * mov + pulsoAro * 0.5;
      recorte.intensity = 3.6 + pulsoAro * 3;
      // onda no tampo
      if (ondaT < 1) {
        ondaT = Math.min(1, ondaT + dt / 1.1);
        const e = 1 - Math.pow(1 - ondaT, 3);
        onda.scale.setScalar(0.08 + e * 0.5);
        matOnda.opacity = (1 - ondaT) * 0.85;
      } else matOnda.opacity = 0;
    },
    /** acende o aro e solta uma onda pelo tampo */
    pulso() { pulsoAro = 1; ondaT = 0; },
    /** posiciona o anel de escaneamento (em espaço do objeto da peça) */
    mostrarScan(y, raio, forca) {
      scan.visible = forca > 0.01;
      scan.position.y = y;
      anel.scale.set(raio, raio, 1);
      lamina.scale.set(raio, raio, 1);
      matScan.opacity = forca;
      matLamina.opacity = forca * 0.8;
    },
    chave
  };
}
