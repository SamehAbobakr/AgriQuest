import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function mountLearnHero(host) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(3.3, 2.2, 6.9);
  camera.lookAt(0, -0.05, 0);
  const resources = [];
  const keep = (resource) => { resources.push(resource); return resource; };
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.AmbientLight(0xc6dfff, 0.7));
  function light(color, intensity, x, y, z) {
    const lamp = new THREE.PointLight(color, intensity, 25);
    lamp.position.set(x, y, z);
    scene.add(lamp);
  }
  light(0x8feaff, 34, 2, 3, 4);
  light(0x28ff79, 13, -3, 0.3, 1);
  light(0x287dff, 25, 1, 1, -3);
  const laptop = new THREE.Group();
  scene.add(laptop);
  const metal = keep(new THREE.MeshStandardMaterial({ color: 0x71869a, metalness: 0.85, roughness: 0.26 }));
  const dark = keep(new THREE.MeshStandardMaterial({ color: 0x102132, metalness: 0.55, roughness: 0.35 }));
  function box(parent, dimensions, position, material, radius) {
    const mesh = new THREE.Mesh(keep(new RoundedBoxGeometry(...dimensions, 3, radius)), material);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  }
  box(laptop, [2.95, 0.13, 1.9], [0, -0.92, 0.13], metal, 0.06);
  box(laptop, [2.7, 0.025, 1.12], [0, -0.842, -0.04], dark, 0.025);
  box(laptop, [0.85, 0.015, 0.43], [0, -0.843, 0.77], metal, 0.025);
  const keyGeometry = keep(new RoundedBoxGeometry(0.145, 0.025, 0.13, 2, 0.018));
  const keyMaterial = keep(new THREE.MeshStandardMaterial({ color: 0x304459, metalness: 0.45, roughness: 0.4 }));
  const keys = new THREE.InstancedMesh(keyGeometry, keyMaterial, 70);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 70; i++) {
    matrix.makeTranslation((i % 14 - 6.5) * 0.185, -0.818, -0.49 + Math.floor(i / 14) * 0.205);
    keys.setMatrixAt(i, matrix);
  }
  laptop.add(keys);
  const lid = new THREE.Group();
  lid.position.set(0, -0.85, -0.73);
  lid.rotation.x = -0.13;
  laptop.add(lid);
  box(lid, [2.95, 1.94, 0.11], [0, 0.97, 0], metal, 0.065);
  box(lid, [2.78, 1.76, 0.025], [0, 0.97, 0.062], dark, 0.035);
  const screen = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(2.65, 1.62)),
    keep(new THREE.MeshStandardMaterial({ color: 0x092738, emissive: 0x073344, emissiveIntensity: 0.45, metalness: 0.35, roughness: 0.3 })),
  );
  screen.position.set(0, 0.97, 0.079);
  lid.add(screen);
  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(0, 0.72);
  shieldShape.quadraticCurveTo(0.24, 0.55, 0.53, 0.48);
  shieldShape.lineTo(0.51, 0.04);
  shieldShape.quadraticCurveTo(0.47, -0.43, 0, -0.69);
  shieldShape.quadraticCurveTo(-0.47, -0.43, -0.51, 0.04);
  shieldShape.lineTo(-0.53, 0.48);
  shieldShape.quadraticCurveTo(-0.24, 0.55, 0, 0.72);
  const shieldGeometry = keep(new THREE.ExtrudeGeometry(shieldShape, {
    depth: 0.075, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 4, curveSegments: 24,
  }));
  const shield = new THREE.Group();
  shield.position.set(0, 0.99, 0.13);
  lid.add(shield);
  const rim = new THREE.Mesh(shieldGeometry, metal);
  shield.add(rim);
  const face = new THREE.Mesh(shieldGeometry, keep(new THREE.MeshPhysicalMaterial({
    color: 0x218b93, metalness: 0.8, roughness: 0.22, clearcoat: 1, emissive: 0x053e4c, emissiveIntensity: 0.3,
  })));
  face.scale.set(0.78, 0.78, 0.55);
  face.position.z = 0.075;
  shield.add(face);
  // A gently curved metal surface catches the studio lights across the shield.
  const facetMaterial = keep(new THREE.MeshStandardMaterial({
    color: 0x76a9b9, metalness: 0.86, roughness: 0.28, side: THREE.DoubleSide,
  }));
  const surface = keep(new THREE.BufferGeometry());
  const vertices = [], indices = [];
  const rows = 28, columns = 24;
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const halfWidth = Math.max(0.001, 0.34 * (1 - Math.pow(t, 2.4)));
    for (let col = 0; col <= columns; col++) {
      const u = col / columns * 2 - 1;
      vertices.push(
        u * halfWidth,
        0.35 * (1 - t) - 0.51 * t + 0.18 * Math.pow(1 - t, 4) * (1 - Math.abs(u)),
        0.15 + 0.065 * (1 - u * u) * Math.sin(Math.PI * (0.15 + 0.7 * t)),
      );
      if (row < rows && col < columns) {
        const a = row * (columns + 1) + col, b = a + columns + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  surface.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  surface.setIndex(indices);
  surface.computeVertexNormals();
  shield.add(new THREE.Mesh(surface, facetMaterial));
  const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(5.5, 3.8)), keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `varying vec2 vUv; void main(){float a=pow(max(0.0,1.0-length((vUv-.5)*2.0)),2.0);gl_FragColor=vec4(.04,.65,.46,a*.25);}`,
  })));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -1.02;
  scene.add(glow);
  host.appendChild(renderer.domElement);
  laptop.rotation.y = -0.13;
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.set(3.3, 2.2, 6.9);
    if (camera.aspect < 1.15) camera.position.multiplyScalar(1.15 / camera.aspect);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  resize();
  return () => {
    resizeObserver.disconnect();
    resources.forEach((resource) => resource.dispose());
    environment.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
