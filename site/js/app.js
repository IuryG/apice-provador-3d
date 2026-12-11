/* A interface do provador: catálogo, cor, tamanho, sacola, favoritos,
   busca, guias e as animações da página. A cena 3D vem de provador.js,
   carregada à parte — se ela falhar, a loja continua funcionando. */
import { CORES, CATEGORIAS, PRODUTOS, produtoPorId, produtoDaCategoria, brl } from './catalogo.js';

const root = document.documentElement;
root.classList.add('js');
const REDUZIR = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const svg = (id, cls = '') => `<svg${cls ? ` class="${cls}"` : ''}><use href="#i-${id}"/></svg>`;

/* ---------- estado (a sacola e os favoritos ficam no navegador) ---------- */
const ler = (k, d) => { try { const v = localStorage.getItem('apice:' + k); return v ? JSON.parse(v) : d; } catch { return d; } };
const gravar = (k, v) => { try { localStorage.setItem('apice:' + k, JSON.stringify(v)); } catch { /* modo privado */ } };

const params = new URLSearchParams(location.search);
const inicial = produtoPorId(params.get('peca')) || PRODUTOS[0];
const estado = {
  produto: inicial.id,
  cor: inicial.cores.includes(params.get('cor')) ? params.get('cor') : inicial.cores[0],
  tamanho: null,
  historico: [],
  favoritos: new Set(ler('favoritos', [])),
  sacola: ler('sacola', []).filter(i => produtoPorId(i.id) && CORES[i.cor])
};
const ESCALA_TAM = { PP: 0.965, P: 0.982, M: 1, G: 1.018, GG: 1.036 };
const VISTAS = {
  padrao: [[0, 'Frente'], [90, 'Lado'], [180, 'Costas']],
  'tenis-volt': [[0, 'Lateral'], [90, 'Bico'], [270, 'Calcanhar']]
};
const tamanhoPadrao = p => {
  const livres = p.tamanhos.filter(t => !p.esgotados.includes(t));
  return livres.includes('M') ? 'M' : livres.includes('37') ? '37' : livres[0];
};
estado.tamanho = tamanhoPadrao(inicial);

let prov = null;   // o provador 3D, quando pronto

/* ---------- toast ---------- */
const toastEl = $('#toast');
let toastT = 0;
function toast(msg, icone = 'check') {
  toastEl.innerHTML = `${svg(icone)}<span>${msg}</span>`;
  toastEl.classList.add('mostrar');
  clearTimeout(toastT);
  toastT = setTimeout(() => toastEl.classList.remove('mostrar'), 2800);
}

/* ---------- categorias ---------- */
function montarCategorias() {
  $('#lista-categorias').innerHTML = CATEGORIAS.map(c => `
    <li><button class="cat" type="button" data-cat="${c.id}" aria-current="false">
      <span class="ico-circ">${svg(c.icone)}</span><span>${c.nome}</span>
    </button></li>`).join('');
  $('#rodape-categorias').innerHTML = CATEGORIAS.map(c => `<li><button type="button" data-cat="${c.id}">${c.nome}</button></li>`).join('');
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    mudarProduto(produtoDaCategoria(b.dataset.cat).id);
    if (!b.classList.contains('cat')) irParaProvador();
  });
}

/* ---------- informação do produto ---------- */
function palavras(texto, desde) {
  return texto.split(' ').map((w, i) => `<span class="palavra"><span style="--i:${desde + i}">${w}</span></span>`).join(' ');
}
function estrelas(nota) {
  const cinco = svg('estrela').repeat(5);
  return `<span class="vazias">${cinco}</span><span class="cheias" style="--nota:${(nota / 5) * 100}%">${cinco}</span>`;
}

function mostrarInfo(animar = true) {
  const p = produtoPorId(estado.produto);
  const t = $('#titulo');
  t.classList.remove('mostrar');
  const n1 = p.titulo[0].split(' ').length;
  t.innerHTML = `<span class="l1">${palavras(p.titulo[0], 0)}</span> <span class="l2">${palavras(p.titulo[1], n1)}</span>`;
  t.setAttribute('aria-label', p.titulo.join(' '));
  $('#produto-nome').textContent = p.nome;
  $('#descricao').textContent = p.descricao;
  $('#preco').textContent = brl(p.preco);
  const n = p.preco >= 300 ? 6 : p.preco >= 150 ? 3 : 2;
  $('#parcelas').textContent = `ou ${n}x de ${brl(p.preco / n)} sem juros`;
  $('#nota').innerHTML = `<span class="estrelas" aria-hidden="true">${estrelas(p.nota)}</span>
    <span class="nota-num">${p.nota.toLocaleString('pt-BR')}</span> <span class="nota-qtd">(${p.avaliacoes})</span>
    <span class="sr">Nota ${p.nota.toLocaleString('pt-BR')} de 5, ${p.avaliacoes} avaliações</span>`;

  $('#amostras').innerHTML = p.cores.map(id => `
    <label class="amostra" title="${CORES[id].nome}">
      <input type="radio" name="cor" value="${id}" ${id === estado.cor ? 'checked' : ''} aria-label="${CORES[id].nome}">
      <span class="bolinha" style="--c:${CORES[id].amostra}"></span>
    </label>`).join('');
  $('#tamanhos').innerHTML = p.tamanhos.map(t => {
    const esg = p.esgotados.includes(t);
    return `<label class="tam" title="${esg ? 'Esgotado' : 'Tamanho ' + t}">
      <input type="radio" name="tamanho" value="${t}" ${t === estado.tamanho ? 'checked' : ''} ${esg ? 'disabled' : ''} aria-label="${t}${esg ? ' — esgotado' : ''}">
      <span>${t}</span></label>`;
  }).join('');
  atualizarNomes();
  atualizarFavorito();

  // vistas
  const vistas = VISTAS[p.id] || VISTAS.padrao;
  $$('.vista[data-graus]').forEach((b, i) => {
    b.dataset.graus = vistas[i][0];
    b.setAttribute('aria-label', 'Vista: ' + vistas[i][1].toLowerCase());
    b.querySelector('.vista-rotulo').textContent = vistas[i][1];
    b.classList.toggle('ativa', i === 0);
  });
  prov?.definirVistas(canvasVistas());

  // categoria atual
  $$('.cat').forEach(b => b.setAttribute('aria-current', String(b.dataset.cat === p.categoria)));
  $('#trilha-categoria').textContent = CATEGORIAS.find(c => c.id === p.categoria).nome;
  $('#voltar').disabled = !estado.historico.length;

  requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('mostrar')));
  if (animar && !REDUZIR) {
    $$('.info > *:not(.titulo):not(.sobretitulo)').forEach((el, i) => el.animate(
      [{ opacity: 0, transform: 'translateY(0.6rem)' }, { opacity: 1, transform: 'none' }],
      { duration: 650, delay: 90 + i * 45, easing: 'cubic-bezier(.22,.8,.24,1)', fill: 'backwards' }
    ));
  }
}

function atualizarNomes() {
  const p = produtoPorId(estado.produto);
  $('#cor-nome').textContent = CORES[estado.cor].nome;
  const m = p.medida[estado.tamanho];
  $('#tamanho-medida').textContent = !m ? '' : p.categoria === 'tenis' ? `pé de ${m}` : p.categoria === 'acessorios' ? m : `veste ${m}`;
}

function atualizarFavorito() {
  const f = estado.favoritos.has(estado.produto);
  const b = $('#favoritar');
  b.setAttribute('aria-pressed', String(f));
  b.setAttribute('aria-label', f ? 'Remover dos favoritos' : 'Favoritar');
}

function escalaTamanho() {
  const p = produtoPorId(estado.produto);
  if (p.categoria === 'tenis') return 1 + (p.tamanhos.indexOf(estado.tamanho) - 2.5) * 0.008;
  return ESCALA_TAM[estado.tamanho] || 1;
}

function sincronizarUrl() {
  const u = new URL(location.href);
  u.searchParams.set('peca', estado.produto);
  u.searchParams.set('cor', estado.cor);
  history.replaceState(null, '', u);
}

function mudarProduto(id, { voltar = false } = {}) {
  if (id === estado.produto) return;
  if (!voltar) estado.historico.push(estado.produto);
  const p = produtoPorId(id);
  estado.produto = id;
  estado.cor = p.cores.includes(estado.cor) ? estado.cor : p.cores[0];
  estado.tamanho = p.tamanhos.includes(estado.tamanho) && !p.esgotados.includes(estado.tamanho) ? estado.tamanho : tamanhoPadrao(p);
  mostrarInfo();
  $('#giro360').setAttribute('aria-pressed', 'false');
  prov?.autoGiro(false);
  prov?.mostrar(id, estado.cor);
  prov?.tamanho(escalaTamanho());
  pulsar();
  sincronizarUrl();
}

function pulsar() {
  const palco = $('#palco');
  palco.classList.remove('pulso');
  void palco.offsetWidth;
  palco.classList.add('pulso');
  setTimeout(() => palco.classList.remove('pulso'), 1100);
}

/* ---------- eventos do painel ---------- */
function ligarPainel() {
  $('#amostras').addEventListener('change', e => {
    if (e.target.name !== 'cor') return;
    estado.cor = e.target.value;
    atualizarNomes();
    prov?.trocarCor(estado.cor);
    pulsar();
    sincronizarUrl();
  });
  $('#tamanhos').addEventListener('change', e => {
    if (e.target.name !== 'tamanho') return;
    estado.tamanho = e.target.value;
    atualizarNomes();
    prov?.tamanho(escalaTamanho());
  });
  $('#voltar').addEventListener('click', () => {
    const id = estado.historico.pop();
    if (id) mudarProduto(id, { voltar: true });
  });
  $('#favoritar').addEventListener('click', () => {
    const p = produtoPorId(estado.produto);
    if (estado.favoritos.has(p.id)) { estado.favoritos.delete(p.id); toast(`${p.nome} saiu dos favoritos`, 'coracao'); }
    else { estado.favoritos.add(p.id); toast(`${p.nome} está nos seus favoritos`, 'coracao'); }
    gravar('favoritos', [...estado.favoritos]);
    atualizarFavorito();
  });
  $('#adicionar').addEventListener('click', adicionar);

  $$('.vista[data-graus]').forEach(b => b.addEventListener('click', () => {
    $('#giro360').setAttribute('aria-pressed', 'false');
    prov?.autoGiro(false);
    prov?.girarPara(+b.dataset.graus);
  }));
  $('#giro360').addEventListener('click', e => {
    const b = e.currentTarget;
    const liga = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(liga));
    prov?.autoGiro(liga);
  });

  // luz que segue o mouse pelo painel
  const moldura = $('.moldura');
  moldura.addEventListener('pointermove', e => {
    const r = moldura.getBoundingClientRect();
    moldura.style.setProperty('--mx', ((e.clientX - r.left) / r.width) * 100 + '%');
    moldura.style.setProperty('--my', ((e.clientY - r.top) / r.height) * 100 + '%');
  });
}

function aoAngulo(graus) {
  $('#graus').textContent = (Math.round(graus) % 360) + '°';
  let melhor = null, dist = 26;
  $$('.vista[data-graus]').forEach(b => {
    const d = Math.abs((((graus - +b.dataset.graus) % 360) + 540) % 360 - 180);
    if (d < dist) { dist = d; melhor = b; }
  });
  $$('.vista[data-graus]').forEach(b => b.classList.toggle('ativa', b === melhor));
}

function canvasVistas() {
  return $$('.vista[data-graus]').map(b => ({ canvas: b.querySelector('canvas'), graus: +b.dataset.graus }));
}
function dimensionarVistas() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  $$('.vista canvas, .card-img canvas').forEach(c => {
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (w && h && (c.width !== w || c.height !== h)) { c.width = w; c.height = h; }
  });
}

/* ---------- sacola ---------- */
function adicionar() {
  const p = produtoPorId(estado.produto);
  const b = $('#adicionar');
  const item = estado.sacola.find(i => i.id === p.id && i.cor === estado.cor && i.tam === estado.tamanho);
  if (item) item.qtd = Math.min(9, item.qtd + 1);
  else estado.sacola.push({ id: p.id, cor: estado.cor, tam: estado.tamanho, qtd: 1 });
  gravar('sacola', estado.sacola);
  atualizarSacola(true);
  voarParaSacola(b);
  b.classList.add('ok');
  $('.cta-texto', b).textContent = 'Adicionado';
  b.querySelector('.cta-ico').innerHTML = svg('check');
  clearTimeout(b._t);
  b._t = setTimeout(() => {
    b.classList.remove('ok');
    $('.cta-texto', b).textContent = 'Adicionar à sacola';
    b.querySelector('.cta-ico').innerHTML = svg('seta');
  }, 1700);
  toast(`${p.nome} · ${CORES[estado.cor].nome} · ${estado.tamanho} — na sacola`);
}

/* um ponto de luz sai do botão e cai na sacola */
function voarParaSacola(de) {
  if (REDUZIR) return;
  const a = de.getBoundingClientRect(), b = $('#botao-sacola').getBoundingClientRect();
  const p = document.createElement('span');
  Object.assign(p.style, {
    position: 'fixed', left: a.left + a.width / 2 - 7 + 'px', top: a.top + a.height / 2 - 7 + 'px',
    width: '14px', height: '14px', borderRadius: '50%', background: '#c8f03c', zIndex: 60,
    boxShadow: '0 0 16px 4px rgba(200,240,60,.7)', pointerEvents: 'none'
  });
  document.body.appendChild(p);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  p.animate([
    { transform: 'translate(0,0) scale(1)' },
    { transform: `translate(${dx * 0.45}px, ${dy - 120}px) scale(1.2)`, offset: 0.45 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.4)`, opacity: 0.6 }
  ], { duration: 800, easing: 'cubic-bezier(.5,0,.3,1)' }).onfinish = () => p.remove();
}

const FRETE = 299;
const retratos = new Map();
function retrato(id, cor) {
  if (!prov) return Promise.resolve(null);
  const k = id + ':' + cor;
  if (!retratos.has(k)) {
    const c = document.createElement('canvas');
    c.width = 192; c.height = 240;
    retratos.set(k, prov.retrato(id, c, cor).then(() => c));
  }
  return retratos.get(k);
}

function atualizarSacola(pular = false) {
  const qtd = estado.sacola.reduce((s, i) => s + i.qtd, 0);
  const total = estado.sacola.reduce((s, i) => s + i.qtd * produtoPorId(i.id).preco, 0);
  const selo = $('#selo-sacola');
  selo.hidden = !qtd;
  selo.textContent = qtd;
  $('#botao-sacola').setAttribute('aria-label', `Sacola, ${qtd} ${qtd === 1 ? 'item' : 'itens'}`);
  if (pular && !REDUZIR) { selo.classList.remove('pula'); void selo.offsetWidth; selo.classList.add('pula'); }

  const gaveta = $('#sacola');
  gaveta.classList.toggle('sem-itens', !qtd);
  $('#subtotal').textContent = brl(total);
  const falta = FRETE - total;
  $('#frete-texto').textContent = falta > 0 ? `Faltam ${brl(falta)} para o frete grátis` : 'Frete grátis liberado';
  $('#frete-progresso').style.width = Math.min(100, (total / FRETE) * 100) + '%';

  $('#itens').innerHTML = estado.sacola.map((i, n) => {
    const p = produtoPorId(i.id);
    return `<li class="item" data-n="${n}">
      <div class="item-img"><canvas width="192" height="240" aria-hidden="true"></canvas></div>
      <div>
        <h3>${p.nome}</h3>
        <p class="item-detalhe">${CORES[i.cor].nome} · ${i.tam}</p>
        <p class="item-preco">${brl(p.preco * i.qtd)}</p>
      </div>
      <div class="item-lateral">
        <div class="qtd" role="group" aria-label="Quantidade de ${p.nome}">
          <button type="button" data-acao="menos" aria-label="Diminuir">${svg('menos')}</button>
          <output aria-live="polite">${i.qtd}</output>
          <button type="button" data-acao="mais" aria-label="Aumentar">${svg('mais')}</button>
        </div>
        <button class="remover" type="button" data-acao="remover">${svg('lixo')}Remover</button>
      </div>
    </li>`;
  }).join('');
  $$('#itens .item').forEach(li => {
    const i = estado.sacola[+li.dataset.n];
    retrato(i.id, i.cor).then(c => {
      const alvo = li.querySelector('canvas');
      if (c && alvo) alvo.getContext('2d').drawImage(c, 0, 0);
    });
  });
}

function ligarSacola() {
  $('#itens').addEventListener('click', e => {
    const b = e.target.closest('[data-acao]');
    if (!b) return;
    const n = +b.closest('.item').dataset.n;
    const i = estado.sacola[n];
    if (b.dataset.acao === 'mais') i.qtd = Math.min(9, i.qtd + 1);
    else if (b.dataset.acao === 'menos') { i.qtd -= 1; if (!i.qtd) estado.sacola.splice(n, 1); }
    else estado.sacola.splice(n, 1);
    gravar('sacola', estado.sacola);
    atualizarSacola();
  });
  $('#finalizar').addEventListener('click', () => toast('Demonstração: nenhuma compra é feita nesta página', 'sacola'));
  $('#whatsapp').addEventListener('click', () => toast('Demonstração: na loja real, abriria a conversa no WhatsApp', 'conversa'));
}

/* ---------- diálogos ---------- */
function ligarDialogos() {
  document.addEventListener('click', e => {
    const abrir = e.target.closest('[data-abrir]');
    if (abrir) {
      const d = document.getElementById(abrir.dataset.abrir);
      const aberto = abrir.closest('dialog');
      if (aberto && aberto !== d) aberto.close();
      if (d.id === 'guia') montarGuia();
      if (d.id === 'busca') { $('#busca-entrada').value = ''; buscar(''); }
      if (!d.open) d.showModal();
      return;
    }
    const fechar = e.target.closest('[data-fechar]');
    if (fechar) fechar.closest('dialog')?.close();
  });
  // clique fora da caixa fecha
  $$('dialog').forEach(d => d.addEventListener('click', e => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  }));
}

function montarGuia() {
  const p = produtoPorId(estado.produto);
  const caixa = $('#guia .tabela-rolagem');
  if (p.categoria === 'tenis') {
    caixa.innerHTML = `<table><caption class="sr">Numeração do tênis</caption>
      <thead><tr><th scope="col">Número</th><th scope="col">Comprimento do pé</th></tr></thead>
      <tbody>${p.tamanhos.map(t => `<tr${t === estado.tamanho ? ' class="marcado"' : ''}><th scope="row">${t}</th><td>${p.medida[t]}</td></tr>`).join('')}</tbody></table>`;
    $('.guia-intro').textContent = 'Meça o pé do calcanhar à ponta do dedo maior, em pé, no fim do dia. Entre dois números, fique com o maior.';
  } else if (p.categoria === 'acessorios') {
    caixa.innerHTML = `<table><caption class="sr">Medidas da garrafa</caption><tbody>
      <tr><th scope="row">Capacidade</th><td>750 ml</td></tr><tr><th scope="row">Altura</th><td>29 cm com a tampa</td></tr>
      <tr><th scope="row">Diâmetro</th><td>7,4 cm</td></tr><tr><th scope="row">Peso</th><td>380 g</td></tr></tbody></table>`;
    $('.guia-intro').textContent = 'Tamanho único. Cabe no porta-copos do carro e na lateral da mochila.';
  } else {
    const linhas = [['PP', '78–82', '60–64', '86–90'], ['P', '82–86', '64–68', '90–94'], ['M', '86–92', '68–74', '94–100'], ['G', '92–98', '74–80', '100–106'], ['GG', '98–104', '80–86', '106–112']];
    caixa.innerHTML = `<table><caption class="sr">Medidas das roupas em centímetros</caption>
      <thead><tr><th scope="col">Tamanho</th><th scope="col">Busto</th><th scope="col">Cintura</th><th scope="col">Quadril</th><th scope="col">Veste</th></tr></thead>
      <tbody>${linhas.map(l => `<tr${l[0] === estado.tamanho ? ' class="marcado"' : ''}><th scope="row">${l[0]}</th><td>${l[1]}</td><td>${l[2]}</td><td>${l[3]}</td><td>${p.medida[l[0]]}</td></tr>`).join('')}</tbody></table>`;
    $('.guia-intro').textContent = 'Medidas do corpo, em centímetros. Meça sem apertar a fita. Entre dois tamanhos: o maior dá mais conforto, o menor, mais compressão.';
  }
}

/* ---------- busca ---------- */
const semAcento = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const PALAVRAS = {
  'conjunto-pulse': 'top legging conjunto sutia academia treino',
  'regata-racer': 'regata top blusa cropped camiseta',
  'shorts-sprint': 'bermuda shorts short ciclista corrida',
  'tenis-volt': 'tenis sapato corrida calcado',
  'garrafa-apice': 'garrafa termica squeeze agua acessorio'
};
let resultados = [], selecionado = -1;
function buscar(q) {
  const t = semAcento(q.trim());
  resultados = PRODUTOS.filter(p => !t || semAcento([p.nome, p.descricao, CATEGORIAS.find(c => c.id === p.categoria).nome, PALAVRAS[p.id]].join(' ')).includes(t));
  selecionado = resultados.length ? 0 : -1;
  $('#busca-dica').textContent = t ? (resultados.length ? `${resultados.length} resultado${resultados.length > 1 ? 's' : ''}` : 'Nada encontrado') : 'Sugestões';
  const marcar = nome => {
    if (!t) return nome;
    const i = semAcento(nome).indexOf(t);
    return i < 0 ? nome : nome.slice(0, i) + '<mark>' + nome.slice(i, i + t.length) + '</mark>' + nome.slice(i + t.length);
  };
  $('#busca-resultados').innerHTML = resultados.length ? resultados.map((p, i) => {
    const cat = CATEGORIAS.find(c => c.id === p.categoria);
    return `<li><button type="button" role="option" aria-selected="${i === selecionado}" data-id="${p.id}">
      <span class="r-ico">${svg(cat.icone)}</span>
      <span><strong>${marcar(p.nome)}</strong><span class="r-sub">${cat.nome} · ${brl(p.preco)}</span></span></button></li>`;
  }).join('') : `<li class="busca-vazio">Tente "legging", "tênis" ou "garrafa".</li>`;
}
function ligarBusca() {
  const entrada = $('#busca-entrada');
  entrada.addEventListener('input', () => buscar(entrada.value));
  entrada.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!resultados.length) return;
      selecionado = (selecionado + (e.key === 'ArrowDown' ? 1 : -1) + resultados.length) % resultados.length;
      $$('#busca-resultados [role=option]').forEach((b, i) => b.setAttribute('aria-selected', String(i === selecionado)));
    } else if (e.key === 'Enter' && selecionado >= 0) {
      e.preventDefault();
      escolher(resultados[selecionado].id);
    }
  });
  $('#busca-resultados').addEventListener('click', e => {
    const b = e.target.closest('[data-id]');
    if (b) escolher(b.dataset.id);
  });
  function escolher(id) {
    $('#busca').close();
    mudarProduto(id);
    irParaProvador();
  }
  // atalho: "/" abre a busca
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !e.target.closest('input, textarea') && !$('dialog[open]')) { e.preventDefault(); $('[data-abrir="busca"]').click(); }
  });
}

function irParaProvador() {
  $('#provador').scrollIntoView({ behavior: REDUZIR ? 'auto' : 'smooth', block: 'start' });
}

/* ---------- coleção ---------- */
function montarCards() {
  $('#cards').innerHTML = PRODUTOS.map((p, i) => {
    const cat = CATEGORIAS.find(c => c.id === p.categoria);
    return `<li class="card revela" style="--atraso:${i * 85}ms">
      <div class="card-img"><canvas aria-hidden="true" data-card="${p.id}"></canvas></div>
      <div class="card-corpo">
        <span class="card-cat">${cat.nome}</span>
        <h3>${p.nome}</h3>
        <span class="card-preco">${brl(p.preco)}</span>
        <span class="card-cores" aria-label="${p.cores.length} cores">${p.cores.map(c => `<i style="--c:${CORES[c].amostra}" title="${CORES[c].nome}"></i>`).join('')}</span>
        <button class="botao-contorno" type="button" data-provar="${p.id}">Provar no 3D ${svg('seta')}</button>
      </div>
    </li>`;
  }).join('');
  $('#cards').addEventListener('click', e => {
    const b = e.target.closest('[data-provar]');
    if (!b) return;
    mudarProduto(b.dataset.provar);
    irParaProvador();
  });
}
function retratarCards() {
  if (!prov) return;
  dimensionarVistas();
  $$('[data-card]').forEach(c => {
    const p = produtoPorId(c.dataset.card);
    prov.retrato(p.id, c, p.cores[0]);
  });
}

/* ---------- rolagem: revelação e contadores ---------- */
function ligarRolagem() {
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('visivel');
    io.unobserve(e.target);
  }), { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
  $$('.revela').forEach((el, i, todos) => {
    // itens vizinhos entram em cascata
    if (!el.style.getPropertyValue('--atraso')) {
      const irmaos = [...el.parentElement.children].filter(x => x.classList.contains('revela'));
      el.style.setProperty('--atraso', irmaos.indexOf(el) * 85 + 'ms');
    }
    io.observe(el);
  });
  const contar = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    contar.unobserve(e.target);
    const fim = +e.target.dataset.contar;
    if (REDUZIR) { e.target.textContent = fim; return; }
    const t0 = performance.now(), dur = 1600;
    const passo = agora => {
      const t = Math.min(1, (agora - t0) / dur);
      e.target.textContent = Math.round(fim * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }), { threshold: 0.6 });
  $$('[data-contar]').forEach(el => contar.observe(el));
}

/* ---------- 3D ---------- */
async function iniciar3d() {
  const palco = $('#palco');
  try {
    const { criarProvador } = await import('./provador.js');
    dimensionarVistas();
    prov = await criarProvador({ canvas: $('#cena'), palco, aoAngulo });
  } catch (e) {
    console.error('[provador]', e);
    prov = null;
  }
  if (!prov) {
    palco.classList.add('pronto', 'sem-webgl');
    $('#carregando').hidden = true;
    $('#sem-3d').hidden = false;
    $$('.vista[data-graus] canvas').forEach(c => c.replaceWith(Object.assign(document.createElement('span'), { className: 'sr' })));
    return;
  }
  prov.definirVistas(canvasVistas());
  prov.tamanho(escalaTamanho());
  palco.classList.add('pronto');
  await prov.mostrar(estado.produto, estado.cor);
  retratarCards();
  atualizarSacola();
  let pend = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(pend);
    pend = requestAnimationFrame(() => { dimensionarVistas(); prov.atualizarVistas(); });
  }).observe($('.vistas'));
}

/* ---------- partida ---------- */
montarCategorias();
montarCards();
mostrarInfo(false);
ligarPainel();
ligarSacola();
ligarDialogos();
ligarBusca();
ligarRolagem();
atualizarSacola();
$$('.info > *').forEach((el, i) => el.style.setProperty('--i', i));
requestAnimationFrame(() => requestAnimationFrame(() => $('.moldura').classList.add('entrou')));
iniciar3d();
