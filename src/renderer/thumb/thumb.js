// Ventana oculta que dibuja miniaturas: recibe posiciones de triángulos y devuelve un PNG.
import * as THREE from '../../../node_modules/three/build/three.module.js';

const SIZE = 256;
const canvas = document.getElementById('c');
// Sin WebGL (sin GPU, Escritorio remoto, drivers bloqueados) no se puede dibujar: se avisa y listo.
let renderer = null;
let webglError = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x000000, 0);
} catch (err) {
  webglError = String(err?.message ?? err);
}

const scene = new THREE.Scene();
scene.add(new THREE.AmbientLight(0xffffff, 0.9));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
scene.add(key);
const fill = new THREE.DirectionalLight(0xffffff, 0.6);
scene.add(fill);
const material = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.65, metalness: 0.05, flatShading: true });

function render(positions) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const { center, radius } = geometry.boundingSphere;
  if (!Number.isFinite(radius) || radius <= 0) throw new Error('malla vacía');

  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);

  // Vista isométrica con Z hacia arriba (convención de impresión 3D).
  const r = radius * 1.05;
  const camera = new THREE.OrthographicCamera(-r, r, r, -r, 0.01, radius * 10);
  camera.up.set(0, 0, 1);
  const dir = new THREE.Vector3(1, -1, 0.8).normalize();
  camera.position.copy(center).addScaledVector(dir, radius * 4);
  camera.lookAt(center);
  key.position.copy(center).add(new THREE.Vector3(1, -2, 3));
  fill.position.copy(center).add(new THREE.Vector3(-2, 1, -1));

  renderer.render(scene, camera);
  const url = canvas.toDataURL('image/png');
  scene.remove(mesh);
  geometry.dispose();
  return url;
}

if (renderer) {
  window.thumbApi.onRender(({ id, positions }) => {
    try {
      window.thumbApi.done(id, { dataUrl: render(positions) });
    } catch (err) {
      window.thumbApi.done(id, { error: String(err?.message ?? err) });
    }
  });
  window.thumbApi.ready();
} else {
  window.thumbApi.ready(webglError);
}
