/* Gera as malhas fora da thread principal: a página continua respondendo
   (e o carregador animando) enquanto o corpo é calculado. */
import { gerarTudo } from './malhas.js';

self.onmessage = () => {
  const m = gerarTudo();
  const buffers = [];
  for (const k of ['inferior', 'tronco', 'tenis'])
    buffers.push(m[k].posicoes.buffer, m[k].normais.buffer, m[k].indices.buffer);
  self.postMessage(m, buffers);
};
