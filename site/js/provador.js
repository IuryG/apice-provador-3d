/* O provador 3D: a peça no pedestal, girada pela pessoa.

   A câmera não se move. O que gira é a peça — por arrasto (com inércia),
   pelas setas do teclado, pelas miniaturas de vista ou pelo botão 360°.
   A troca de peça passa por uma varredura (some de baixo para cima e
   se monta de cima para baixo); a troca de cor, por uma linha de
   escaneamento que desce pintando a cor nova. */
import * as THREE from 'three';
import { criarTecido, U } from './tecido.js';
import { criarAmbiente } from './ambiente.js';
import { criarGarrafa } from './garrafa.js';
import { CORES } from './catalogo.js';

const REDUZIR = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TOQUE = matchMedia('(pointer: coarse)').matches;
const Q = new URLSearchParams(location.search);

const TAU = Math.PI * 2;
const damp = (a, b, taxa, dt) => a + (b - a) * (1 - Math.exp(-taxa * dt));
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);

/* Enquadramento de cada peça: faixa de altura no espaço do objeto (para as
   varreduras), escala, altura no palco, giro inicial e raio do anel. */
const QUADRO = {
  'conjunto-pulse': { y0: 0.075, y1: 1.43, escala: 1, y: -0.058, giro: 0, raio: 0.3, flutua: 0 },
  'regata-racer': { y0: 1.0, y1: 1.43, escala: 1.55, y: -1.02, giro: 0, raio: 0.24, flutua: 1 },
  'shorts-sprint': { y0: 0.6, y1: 1.1, escala: 1.45, y: -0.72, giro: 0, raio: 0.27, flutua: 1 },
  'tenis-volt': { y0: -0.005, y1: 0.145, escala: 3.5, y: 0.34, giro: -Math.PI / 2 + 0.5, raio: 0.19, flutua: 1, inclina: 0.1 },
  'garrafa-apice': { y0: 0, y1: 0.305, escala: 3.1, y: 0.06, giro: 0.35, raio: 0.06, flutua: 1 }
};

function geometria(d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.posicoes, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.normais, 3));
  g.setIndex(new THREE.BufferAttribute(d.indices, 1));
  g.computeBoundingSphere();
  return g;
}

/* As malhas saem de um worker; sem worker de módulo, calcula aqui mesmo. */
function gerarMalhas() {
  return new Promise((ok, erro) => {
    let w;
    try { w = new Worker(new URL('./malhas-worker.js', import.meta.url), { type: 'module' }); }
    catch { w = null; }
    const local = () => import('./malhas.js').then(m => ok(m.gerarTudo())).catch(erro);
    if (!w) return local();
    const t = setTimeout(() => { w.terminate(); local(); }, 15000);
    w.onmessage = e => { clearTimeout(t); w.terminate(); ok(e.data); };
    w.onerror = () => { clearTimeout(t); w.terminate(); local(); };
    w.postMessage(0);
  });
}

export async function criarProvador({ canvas, palco, aoAngulo = () => {}, aoMudarVista = () => {} }) {
  let renderer;
  try {
    if (Q.has('nogl')) throw new Error('WebGL desligado por parâmetro');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) {
    console.warn('[provador] sem WebGL:', e.message);
    return null;
  }
  const leve = TOQUE || Q.has('lite');
  const DPR_MAX = leve ? 1.5 : 2;
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  const camMini = new THREE.PerspectiveCamera(24, 1, 0.1, 40);
  camMini.layers.set(1);
  const amb = criarAmbiente(renderer, scene, { leve, reduzir: REDUZIR });

  /* ---------- peças ---------- */
  const [m] = await Promise.all([gerarMalhas(), document.fonts?.load?.('600 92px Geist').catch(() => {})]);
  U.uAlca.value.forEach((v, i) => v.set(...m.alca[i]));
  const geo = { tronco: geometria(m.tronco), inferior: geometria(m.inferior), tenis: geometria(m.tenis) };

  const raiz = new THREE.Group();          // gira com a pessoa
  scene.add(raiz);
  const produtos = {};

  function montar(id, partes) {
    const q = QUADRO[id];
    const grupo = new THREE.Group();       // escala e posição da peça
    const giro = new THREE.Group();        // giro inicial da peça
    grupo.add(giro);
    const materiais = [];
    for (const [g, modo] of partes) {
      const mat = criarTecido(modo);
      const mesh = new THREE.Mesh(g, mat);
      mesh.layers.enable(1);
      giro.add(mesh);
      materiais.push({ mat, papel: 'base' });
    }
    grupo.scale.setScalar(q.escala);
    grupo.position.y = q.y;
    giro.rotation.y = q.giro;
    if (q.inclina) giro.rotation.z = q.inclina;
    grupo.visible = false;
    raiz.add(grupo);
    produtos[id] = { id, q, grupo, giro, materiais, cor: null };
  }
  montar('conjunto-pulse', [[geo.tronco, 'top'], [geo.inferior, 'legging']]);
  montar('regata-racer', [[geo.tronco, 'regata']]);
  montar('shorts-sprint', [[geo.inferior, 'bermuda']]);
  montar('tenis-volt', [[geo.tenis, 'tenis']]);
  {
    const q = QUADRO['garrafa-apice'];
    const gar = criarGarrafa();
    const grupo = new THREE.Group();
    const giro = new THREE.Group();
    giro.add(gar.grupo);
    gar.grupo.traverse(o => o.layers.enable(1));
    grupo.add(giro);
    grupo.scale.setScalar(q.escala);
    grupo.position.y = q.y;
    giro.rotation.y = q.giro;
    grupo.visible = false;
    raiz.add(grupo);
    produtos['garrafa-apice'] = { id: 'garrafa-apice', q, grupo, giro, materiais: gar.materiais, cor: null };
  }

  function aplicarCor(p, corId, imediato = true) {
    const c = CORES[corId];
    for (const { mat, papel } of p.materiais) {
      const u = mat.userData.u;
      const alvo = papel === 'base' ? c.base : c.friso;
      const alvoF = papel === 'base' ? c.friso : c.base;
      if (imediato) { u.uCorA.value.set(alvo); u.uFrisoA.value.set(alvoF); }
      u.uCorB.value.set(alvo);
      u.uFrisoB.value.set(alvoF);
    }
    p.cor = corId;
  }
  /* depois da varredura, a cor nova vira a cor atual */
  function consolidarCor(p) {
    for (const { mat } of p.materiais) {
      const u = mat.userData.u;
      u.uCorA.value.copy(u.uCorB.value);
      u.uFrisoA.value.copy(u.uFrisoB.value);
    }
  }

  /* ---------- tamanho do palco e câmera ---------- */
  let largura = 1, altura = 1;
  let emTransicao = false;          // varredura em curso: nada de miniaturas
  let precisaMiniaturas = true;
  function redimensionar() {
    const r = palco.getBoundingClientRect();
    largura = Math.max(1, Math.round(r.width));
    altura = Math.max(1, Math.round(r.height));
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, DPR_MAX));
    renderer.setSize(largura, altura, false);
    const asp = largura / altura;
    camera.aspect = asp;
    /* enquadra a caixa do cenário: do pé do pedestal ao topo da peça, com
       largura mínima para a peça e parte das rochas */
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dAlt = 1.72 / (2 * t);
    const dLar = 1.2 / (2 * t * asp);
    const d = Math.max(dAlt, dLar);
    const cy = 0.7;
    camera.position.set(0, cy + d * 0.06, d);
    camera.lookAt(0, cy - 0.02, 0);
    camera.updateProjectionMatrix();
    precisaMiniaturas = true;
  }
  new ResizeObserver(redimensionar).observe(palco);
  redimensionar();

  /* ---------- giro ---------- */
  let ang = 0, vel = 0, alvo = null, arrastando = false, auto = false, ocioso = !REDUZIR;
  let ultimoX = 0, ultimoT = 0, angMostrado = 0;
  const px2rad = () => (TOQUE ? 0.012 : 0.009);

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    arrastando = true; ocioso = false; alvo = null; vel = 0;
    ultimoX = e.clientX; ultimoT = performance.now();
    canvas.setPointerCapture(e.pointerId);
    palco.classList.add('arrastando', 'interagiu');
  });
  canvas.addEventListener('pointermove', e => {
    if (!arrastando) return;
    const agora = performance.now();
    const dx = e.clientX - ultimoX;
    const dt = Math.max(1, agora - ultimoT) / 1000;
    ang += dx * px2rad();
    vel = damp(vel, (dx * px2rad()) / dt, 20, dt);
    ultimoX = e.clientX; ultimoT = agora;
  });
  const soltar = e => {
    if (!arrastando) return;
    arrastando = false;
    if (performance.now() - ultimoT > 90) vel = 0;   // parou antes de soltar
    vel = THREE.MathUtils.clamp(vel, -9, 9);
    palco.classList.remove('arrastando');
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* já solto */ }
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
  canvas.addEventListener('keydown', e => {
    const passo = THREE.MathUtils.degToRad(e.shiftKey ? 45 : 15);
    if (e.key === 'ArrowLeft') girarPara((alvo ?? ang) - passo);
    else if (e.key === 'ArrowRight') girarPara((alvo ?? ang) + passo);
    else if (e.key === 'Home') girarPara(0);
    else return;
    e.preventDefault();
    palco.classList.add('interagiu');
  });

  function girarPara(a, maisPerto = false) {
    ocioso = false; vel = 0;
    if (maisPerto) {
      // o caminho mais curto até o ângulo pedido
      const d = ((a - ang) % TAU + TAU * 1.5) % TAU - TAU / 2;
      a = ang + d;
    }
    alvo = a;
    if (REDUZIR) { ang = a; alvo = null; }
  }

  /* ---------- transições ---------- */
  let atual = null;
  let tamEscala = 1, tamAlvo = 1;
  const anims = [];
  function animar(dur, fn) {
    return new Promise(ok => {
      if (REDUZIR || dur <= 0) { fn(1); ok(); return; }
      anims.push({ t: 0, dur, fn, ok });
    });
  }
  let fila = Promise.resolve();
  const enfileirar = tarefa => (fila = fila.then(tarefa, tarefa));

  const scanRaio = () => (atual ? atual.q.raio : 0.3);

  /* Pedidos rápidos em sequência não formam fila de animações: cada tarefa
     lê o pedido mais recente na hora de rodar, e as que sobram não fazem nada. */
  let pedido = null;
  function mostrar(id, corId, { instantaneo = false } = {}) {
    pedido = { id, corId };
    return enfileirar(async () => {
      ({ id, corId } = pedido);
      const novo = produtos[id];
      if (!novo) return;
      if (atual === novo) { if (novo.cor !== corId) await trocarCorAgora(corId); return; }
      emTransicao = true;
      if (atual && !instantaneo) {
        const q = atual.q;
        U.uLimBrilho.value = 1;
        await animar(0.5, t => {
          const e = easeInOut(t);
          U.uLim.value.x = q.y0 - 0.02 + (q.y1 - q.y0 + 0.04) * e;
          amb.mostrarScan(U.uLim.value.x, q.raio, Math.sin(Math.PI * Math.min(1, t * 1.2)) * 0.9 + 0.1);
        });
      }
      if (atual) atual.grupo.visible = false;
      /* a varredura vive no espaço do objeto da peça nova */
      novo.giro.add(amb.scan);
      aplicarCor(novo, corId, true);
      novo.grupo.visible = true;
      atual = novo;
      ang = 0; vel = 0; alvo = null; ocioso = !REDUZIR;
      aoMudarVista();
      const q = novo.q;
      U.uLimBrilho.value = instantaneo ? 0 : 1;
      U.uLim.value.x = instantaneo ? -1 : q.y1 + 0.02;
      amb.pulso();
      await animar(instantaneo ? 0 : 0.95, t => {
        const e = easeInOut(t);
        U.uLim.value.x = q.y1 + 0.02 - (q.y1 - q.y0 + 0.04) * e;
        amb.mostrarScan(U.uLim.value.x, q.raio, Math.sin(Math.PI * t) * 0.9);
      });
      U.uLim.value.x = -10;
      U.uLimBrilho.value = 0;
      amb.mostrarScan(0, 1, 0);
      emTransicao = false;
      precisaMiniaturas = true;
    });
  }

  async function trocarCorAgora(corId) {
    const p = atual;
    if (!p || p.cor === corId) return;
    emTransicao = true;
    aplicarCor(p, corId, false);
    const q = p.q;
    U.uTroca.value = q.y1 + 0.02;
    U.uTrocaBrilho.value = 1;
    amb.pulso();
    await animar(1.05, t => {
      const e = easeInOut(t);
      U.uTroca.value = q.y1 + 0.02 - (q.y1 - q.y0 + 0.04) * e;
      U.uTrocaBrilho.value = t < 0.85 ? 1 : (1 - t) / 0.15;
      amb.mostrarScan(U.uTroca.value, q.raio, Math.sin(Math.PI * t) * 0.85);
    });
    consolidarCor(p);
    U.uTroca.value = -10;
    U.uTrocaBrilho.value = 0;
    amb.mostrarScan(0, 1, 0);
    emTransicao = false;
    precisaMiniaturas = true;
  }
  const trocarCor = corId => {
    if (pedido) pedido.corId = corId;
    return enfileirar(() => trocarCorAgora(pedido ? pedido.corId : corId));
  };

  /* ---------- miniaturas (renderizadas no próprio canvas) ---------- */
  let vistas = [];              // [{ canvas, angulo }]

  /* Desenha a peça num canto do canvas principal e copia para o canvas 2D
     da miniatura, no mesmo quadro. Assim a miniatura usa a mesma luz, o
     mesmo tom de cinema e a cor atual, sem um segundo contexto WebGL. */
  function retratar(p, angulo, destino, corId) {
    const W = destino.width, H = destino.height;
    const dpr = renderer.getPixelRatio();
    const bw = canvas.width, bh = canvas.height;
    const w = Math.min(W, bw), h = Math.min(H, bh);
    if (w < 8 || h < 8) return;
    const antes = { vis: {}, ang: raiz.rotation.y, lim: U.uLim.value.clone(), troca: U.uTroca.value, tb: U.uTrocaBrilho.value, lb: U.uLimBrilho.value };
    for (const k in produtos) { antes.vis[k] = produtos[k].grupo.visible; produtos[k].grupo.visible = produtos[k] === p; }
    const corAntes = p.cor;
    const guardado = corId && corId !== p.cor ? p.materiais.map(({ mat }) => {
      const u = mat.userData.u;
      return [u.uCorA.value.clone(), u.uCorB.value.clone(), u.uFrisoA.value.clone(), u.uFrisoB.value.clone()];
    }) : null;
    if (guardado) aplicarCor(p, corId, true);
    U.uLim.value.set(-10, 10); U.uTroca.value = -10; U.uTrocaBrilho.value = 0; U.uLimBrilho.value = 0;
    raiz.rotation.y = angulo;
    const escAntes = p.grupo.scale.x, yAntes = p.grupo.position.y;
    p.grupo.scale.setScalar(p.q.escala); p.grupo.position.y = p.q.y;
    amb.scan.visible = false;

    // câmera da miniatura: enquadra a caixa da peça
    const q = p.q;
    const cy = q.y + ((q.y0 + q.y1) / 2) * q.escala;
    const alt = (q.y1 - q.y0) * q.escala;
    const larg = id => (id === 'tenis-volt' ? 0.34 : id === 'garrafa-apice' ? 0.08 : 0.5) * q.escala;
    camMini.aspect = w / h;
    const t = Math.tan(THREE.MathUtils.degToRad(camMini.fov / 2));
    const d = Math.max((alt * 1.12) / (2 * t), (larg(p.id) * 1.15) / (2 * t * camMini.aspect));
    camMini.position.set(0, cy + d * 0.05, d);
    camMini.lookAt(0, cy, 0);
    camMini.updateProjectionMatrix();

    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, w / dpr, h / dpr);
    renderer.setScissor(0, 0, w / dpr, h / dpr);
    renderer.clear();
    renderer.render(scene, camMini);
    const g = destino.getContext('2d');
    g.clearRect(0, 0, W, H);
    g.drawImage(canvas, 0, bh - h, w, h, (W - w) / 2, (H - h) / 2, w, h);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, largura, altura);

    for (const k in produtos) produtos[k].grupo.visible = antes.vis[k];
    raiz.rotation.y = antes.ang;
    p.grupo.scale.setScalar(escAntes); p.grupo.position.y = yAntes;
    U.uLim.value.copy(antes.lim); U.uTroca.value = antes.troca; U.uTrocaBrilho.value = antes.tb; U.uLimBrilho.value = antes.lb;
    if (guardado) {
      p.materiais.forEach(({ mat }, i) => {
        const u = mat.userData.u, s = guardado[i];
        u.uCorA.value.copy(s[0]); u.uCorB.value.copy(s[1]); u.uFrisoA.value.copy(s[2]); u.uFrisoB.value.copy(s[3]);
      });
      p.cor = corAntes;
    }
  }

  const retratosPendentes = [];

  /* ---------- laço ---------- */
  let visivel = true, tAnt = 0, relogio = 0;
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; }, { rootMargin: '120px' }).observe(palco);
  document.addEventListener('visibilitychange', () => { tAnt = 0; });

  function quadro(agora) {
    requestAnimationFrame(quadro);
    const bruto = tAnt ? (agora - tAnt) / 1000 : 0;
    const dt = Math.min(bruto, 0.05);        // física (inércia, amortecimento)
    const dtAnim = Math.min(bruto, 0.25);    // transições: tempo real, não arrastam em aparelho lento
    tAnt = agora;
    if (!visivel && !retratosPendentes.length) return;
    relogio += dt;

    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i];
      a.t = Math.min(1, a.t + dtAnim / a.dur);
      a.fn(a.t);
      if (a.t >= 1) { anims.splice(i, 1); a.ok(); }
    }

    if (!arrastando) {
      if (alvo !== null) {
        ang = damp(ang, alvo, 7, dt);
        if (Math.abs(alvo - ang) < 0.0015) { ang = alvo; alvo = null; }
      } else if (auto) ang += 0.6 * dt;
      else if (Math.abs(vel) > 0.0005) { ang += vel * dt; vel *= Math.exp(-2.6 * dt); }
    }
    const balanco = ocioso ? Math.sin(relogio * 0.55) * 0.22 : 0;
    raiz.rotation.y = ang + balanco;

    // tamanho e flutuação
    tamEscala = damp(tamEscala, tamAlvo, 6, dt);
    if (atual) {
      const q = atual.q;
      const f = REDUZIR ? 0 : q.flutua;
      atual.grupo.scale.setScalar(q.escala * tamEscala);
      atual.grupo.position.y = q.y + f * (0.025 * Math.sin(relogio * 1.1) + 0.02);
      amb.sombra.scale.setScalar(q.flutua ? 0.55 + 0.05 * Math.sin(relogio * 1.1) : 1);
      amb.sombra.material.opacity = q.flutua ? 0.55 : 1;
    }
    amb.atualizar(dt, relogio, (renderer.getPixelRatio() * altura) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
    U.uTempo.value = relogio;

    // avisa a interface quando o ângulo mostrado muda
    const graus = ((THREE.MathUtils.radToDeg(ang) % 360) + 360) % 360;
    if (Math.abs(graus - angMostrado) > 0.4) { angMostrado = graus; aoAngulo(graus); }

    // miniaturas e retratos só com a peça parada entre transições
    if (!emTransicao && atual && precisaMiniaturas && vistas.length) {
      precisaMiniaturas = false;
      for (const v of vistas) retratar(atual, v.angulo, v.canvas);
    }
    while (!emTransicao && retratosPendentes.length) {
      const r = retratosPendentes.shift();
      retratar(produtos[r.id], r.angulo ?? 0.35, r.canvas, r.cor);
      r.ok();
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(quadro);

  return {
    mostrar,
    trocarCor,
    /** escala do tamanho escolhido (PP → GG) */
    tamanho(escala) { tamAlvo = escala; },
    girarPara(graus) { girarPara(THREE.MathUtils.degToRad(graus), true); palco.classList.add('interagiu'); },
    autoGiro(ligado) { auto = ligado; ocioso = false; alvo = null; vel = 0; if (ligado) palco.classList.add('interagiu'); },
    get auto() { return auto; },
    /** canvases 2D das miniaturas de vista, com o ângulo de cada uma (graus) */
    definirVistas(lista) { vistas = lista.map(v => ({ canvas: v.canvas, angulo: THREE.MathUtils.degToRad(v.graus) })); precisaMiniaturas = true; },
    atualizarVistas() { precisaMiniaturas = true; },
    /** retrato estático de um produto num canvas 2D (cards do catálogo) */
    retrato(id, canvasDestino, cor) {
      return new Promise(ok => retratosPendentes.push({ id, canvas: canvasDestino, cor, angulo: id === 'tenis-volt' ? 0.1 : 0.4, ok }));
    }
  };
}
