/* Garrafa térmica: corpo torneado (LatheGeometry), anel de inox, tampa com
   alça e a logo impressa. Tudo em metros, base em y = 0. */
import * as THREE from 'three';
import { criarRevelavel } from './tecido.js';

const V = (r, y) => new THREE.Vector2(r, y);

function torno(pts, seg = 96) {
  const g = new THREE.LatheGeometry(pts, seg);
  g.computeVertexNormals();
  return g;
}

/* A marca impressa: palavra na vertical e o símbolo, em branco sobre
   transparente — a cor vem do material. */
function texturaLogo() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // símbolo: Λ com acento
  g.lineWidth = 16;
  g.beginPath();
  g.moveTo(88, 250); g.lineTo(128, 150); g.lineTo(168, 250);
  g.moveTo(150, 128); g.lineTo(176, 96);
  g.stroke();
  // palavra, de baixo para cima
  g.save();
  g.translate(150, 900);
  g.rotate(-Math.PI / 2);
  g.font = '600 92px Geist, system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.fillText('ÁPICE', 0, 0);
  g.restore();
  // filete
  g.fillRect(120, 300, 16, 170);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function criarGarrafa() {
  const grupo = new THREE.Group();
  const corpo = criarRevelavel({ roughness: 0.46, metalness: 0.15, clearcoat: 0.6, clearcoatRoughness: 0.32 });
  const destaque = criarRevelavel({ roughness: 0.4, metalness: 0.05, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const inox = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, metalness: 1, roughness: 0.28 });
  const tinta = criarRevelavel({ roughness: 0.55, transparent: true, alphaTest: 0.3, map: texturaLogo(), depthWrite: false });

  const mCorpo = new THREE.Mesh(torno([
    V(0, 0), V(0.029, 0), V(0.034, 0.002), V(0.0368, 0.008), V(0.037, 0.016),
    V(0.037, 0.198), V(0.0362, 0.212), V(0.0325, 0.226), V(0.027, 0.236), V(0.0245, 0.242), V(0.0245, 0.249)
  ]), corpo);
  const mAnel = new THREE.Mesh(torno([V(0.0246, 0.248), V(0.0258, 0.2485), V(0.0262, 0.251), V(0.0262, 0.255), V(0.025, 0.256)]), inox);
  const mTampa = new THREE.Mesh(torno([
    V(0.025, 0.255), V(0.0272, 0.2565), V(0.0276, 0.26), V(0.0276, 0.284), V(0.0268, 0.2885), V(0.024, 0.2905), V(0, 0.291)
  ]), destaque);
  const mAlca = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0042, 16, 48, Math.PI), destaque);
  mAlca.position.y = 0.2895;
  const mFaixa = new THREE.Mesh(new THREE.TorusGeometry(0.0371, 0.0011, 8, 128), destaque);
  mFaixa.rotation.x = Math.PI / 2;
  mFaixa.position.y = 0.03;
  const mLogo = new THREE.Mesh(new THREE.CylinderGeometry(0.03715, 0.03715, 0.16, 48, 1, true, -0.62, 1.24), tinta);
  mLogo.position.y = 0.105;
  mLogo.renderOrder = 2;
  grupo.add(mCorpo, mAnel, mTampa, mAlca, mFaixa, mLogo);
  return {
    grupo,
    /* corpo na cor base; tampa, alça, faixa e logo na cor de destaque */
    materiais: [
      { mat: corpo, papel: 'base' },
      { mat: destaque, papel: 'friso' },
      { mat: tinta, papel: 'friso' }
    ]
  };
}
