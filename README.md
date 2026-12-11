# Ápice — provador 3D de roupa esportiva

Página de produto de uma marca fictícia de roupa esportiva, com um provador 3D: a pessoa gira a peça em 360°, troca a cor e o tamanho e vê o resultado na hora.

**No ar:** https://apice-beta.vercel.app

![Ápice — conjunto](docs/captura-2.jpg)
![Ápice — tênis em outra cor](docs/captura.jpg)

## Como funciona

**Não há nenhum arquivo de modelo 3D.** O corpo do manequim e o tênis são descritos em código como **campos de distância** (elipsoides, cones e cápsulas unidos com mínimo suave), e a malha é gerada por **surface nets** num Web Worker, em cerca de 0,6 s.

A roupa é a própria superfície do corpo. O que vira top, regata, legging ou bermuda é decidido num **shader de tecido** que descarta tudo fora da peça: gola e cavas por uma curva em volta do tronco, alças como faixas projetadas na pele, cintura e barra por altura. O mesmo shader desenha o friso neon da legging, a tela perfurada, as costuras e a logo.

Por isso **a troca de cor é real**, no material, e não uma troca de imagem: uma linha de escaneamento desce pela peça e, acima dela, a cor já é a nova. A troca de peça usa o mesmo recurso: a peça some de baixo para cima e a nova se monta de cima para baixo.

As miniaturas, os cards da coleção e as fotos da sacola são renderizados pelo próprio provador, num canto do canvas, e copiados para canvases 2D no mesmo quadro: mesma luz e mesma cor, sem um segundo contexto WebGL.

## Outros detalhes

- Sacola, favoritos, busca e guia de medidas funcionam (sacola e favoritos ficam no `localStorage`).
- A URL guarda a peça e a cor (`?peca=tenis-volt&cor=orquidea`), então o link copiado abre igual.
- Cliques rápidos não enfileiram animação: quatro cores seguidas fazem uma varredura só, até a última.
- Sem WebGL, o palco mostra um aviso e o resto da loja continua funcionando. "Reduzir movimento" desliga as animações ociosas.

## Stack

HTML, CSS e JavaScript (módulos ES), sem build. Three.js r186, Web Worker, GLSL.

## Rodar

```bash
python -m http.server 4451 --directory site
```

| Parâmetro | O que faz |
|---|---|
| `?peca=` | `conjunto-pulse`, `regata-racer`, `shorts-sprint`, `tenis-volt`, `garrafa-apice` |
| `?cor=` | `preto`, `oliva`, `grafite`, `orquidea`, `areia` |
| `?nogl=1` | simula navegador sem WebGL |
| `?lite=1` | modo leve (o mesmo das telas de toque) |

## Estrutura

```
site/
├── index.html
├── css/apice.css
└── js/
    ├── app.js            interface: catálogo, cor, tamanho, sacola, busca
    ├── catalogo.js       produtos, cores e preços (fictícios)
    ├── provador.js       cena 3D, giro, transições, miniaturas
    ├── ambiente.js       pedestal, fumaça, poeira, luz de estúdio
    ├── malhas.js         corpo e tênis como campos de distância + surface nets
    ├── malhas-worker.js  gera as malhas fora da thread principal
    ├── tecido.js         shader do tecido e da troca de cor
    └── garrafa.js        garrafa torneada
```

> Projeto de portfólio: Ápice é uma marca fictícia; produtos e preços são de demonstração.
