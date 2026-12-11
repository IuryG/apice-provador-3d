/* Catálogo da Ápice — marca fictícia. Preços, notas e avaliações são
   inventados para a demonstração. */

export const CORES = {
  preto: { nome: 'Preto Volt', base: '#141517', friso: '#c8f03c', amostra: '#1c1d20' },
  oliva: { nome: 'Oliva', base: '#4b5925', friso: '#d7f75c', amostra: '#5d6c2b' },
  grafite: { nome: 'Grafite', base: '#595d64', friso: '#c8f03c', amostra: '#6c7078' },
  orquidea: { nome: 'Orquídea', base: '#a85ab6', friso: '#f3ecff', amostra: '#c77dd0' },
  areia: { nome: 'Areia', base: '#bdb29c', friso: '#1b1c1e', amostra: '#cfc4ad' }
};

export const CATEGORIAS = [
  { id: 'conjuntos', nome: 'Conjuntos', icone: 'conjunto' },
  { id: 'tops', nome: 'Tops', icone: 'regata' },
  { id: 'shorts', nome: 'Shorts', icone: 'shorts' },
  { id: 'tenis', nome: 'Tênis', icone: 'tenis' },
  { id: 'acessorios', nome: 'Acessórios', icone: 'bolsa' }
];

const ROUPA = ['PP', 'P', 'M', 'G', 'GG'];

export const PRODUTOS = [
  {
    id: 'conjunto-pulse',
    categoria: 'conjuntos',
    nome: 'Conjunto Pulse',
    titulo: ['Eleve', 'seu treino'],
    descricao: 'Top nadador e legging de cintura alta, feitos para força, conforto e estilo.',
    preco: 389.9,
    nota: 4.8,
    avaliacoes: 124,
    pecas: ['top', 'legging'],
    cores: ['preto', 'oliva', 'grafite', 'orquidea'],
    tamanhos: ROUPA,
    esgotados: ['GG'],
    medida: { PP: '34–36', P: '36–38', M: '38–40', G: '42–44', GG: '46–48' },
    detalhe: 'Friso neon em espiral e painéis de tela nas pernas.'
  },
  {
    id: 'regata-racer',
    categoria: 'tops',
    nome: 'Regata Racer',
    titulo: ['Leve', 'como o ar'],
    descricao: 'Regata cropped de costas nadador, com painéis laterais de tela para ventilar.',
    preco: 179.9,
    nota: 4.7,
    avaliacoes: 88,
    pecas: ['regata'],
    cores: ['grafite', 'preto', 'oliva', 'orquidea'],
    tamanhos: ROUPA,
    esgotados: [],
    medida: { PP: '34–36', P: '36–38', M: '38–40', G: '42–44', GG: '46–48' },
    detalhe: 'Tela respirável nas laterais, do busto à barra.'
  },
  {
    id: 'shorts-sprint',
    categoria: 'shorts',
    nome: 'Bermuda Sprint',
    titulo: ['Corra', 'sem limites'],
    descricao: 'Bermuda de compressão no meio da coxa, com filetes laterais refletivos.',
    preco: 199.9,
    nota: 4.9,
    avaliacoes: 203,
    pecas: ['bermuda'],
    cores: ['preto', 'grafite', 'oliva', 'orquidea'],
    tamanhos: ROUPA,
    esgotados: ['PP'],
    medida: { PP: '34–36', P: '36–38', M: '38–40', G: '42–44', GG: '46–48' },
    detalhe: 'Não sobe na passada: barra com silicone por dentro.'
  },
  {
    id: 'tenis-volt',
    categoria: 'tenis',
    nome: 'Tênis Volt Run',
    titulo: ['Cada passo', 'conta'],
    descricao: 'Cabedal em malha, entressola macia de alto retorno e solado de borracha.',
    preco: 649.9,
    nota: 4.6,
    avaliacoes: 57,
    pecas: ['tenis'],
    cores: ['preto', 'grafite', 'areia', 'orquidea'],
    tamanhos: ['34', '35', '36', '37', '38', '39'],
    esgotados: ['39'],
    medida: { 34: '22,5 cm', 35: '23 cm', 36: '23,5 cm', 37: '24,5 cm', 38: '25 cm', 39: '25,5 cm' },
    detalhe: 'Drop de 8 mm, peso de 228 g no 36.'
  },
  {
    id: 'garrafa-apice',
    categoria: 'acessorios',
    nome: 'Garrafa Térmica 750 ml',
    titulo: ['Hidrate', 'o ritmo'],
    descricao: 'Aço inox de parede dupla: 12 horas gelada, 6 horas quente, zero gosto de metal.',
    preco: 139.9,
    nota: 4.9,
    avaliacoes: 311,
    pecas: ['garrafa'],
    cores: ['preto', 'oliva', 'areia', 'orquidea'],
    tamanhos: ['Único'],
    esgotados: [],
    medida: { 'Único': '750 ml · 26 cm' },
    detalhe: 'Tampa com alça e vedação de silicone.'
  }
];

export const produtoPorId = id => PRODUTOS.find(p => p.id === id);
export const produtoDaCategoria = cat => PRODUTOS.find(p => p.categoria === cat);

export const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
