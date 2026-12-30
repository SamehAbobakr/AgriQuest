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
  // A raised central ridge catches light across the two metal facets.
  const facetMaterial = keep(new THREE.MeshStandardMaterial({
    color: 0x84bac9, metalness: 0.8, roughness: 0.24, side: THREE.DoubleSide,
  }));
  for (const side of [-1, 1]) {
    const facet = keep(new THREE.BufferGeometry());
    const vertices = new Float32Array([
      0, 0.53, 0.16, side * 0.34, 0.35, 0.15, side * 0.32, 0.01, 0.15,
      0, 0.53, 0.16, side * 0.32, 0.01, 0.15, 0, -0.02, 0.24,
      side * 0.32, 0.01, 0.15, 0, -0.51, 0.15, 0, -0.02, 0.24,
    ]);
    facet.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    facet.computeVertexNormals();
    shield.add(new THREE.Mesh(facet, facetMaterial));
  }
  const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(5.5, 3.8)), keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `varying vec2 vUv; void main(){float a=pow(max(0.0,1.0-length((vUv-.5)*2.0)),2.0);gl_FragColor=vec4(.04,.65,.46,a*.25);}`,
  })));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -1.02;
  scene.add(glow);
  host.appendChild(renderer.domElement);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0, last = 0, elapsed = 0, visible = true;
  let x = 0, y = 0, targetX = 0, targetY = 0;
  function draw(dt) {
    elapsed += dt;
    const ease = reduced.matches ? 1 : 1 - Math.exp(-dt * 5);
    x += (targetX - x) * ease;
    y += (targetY - y) * ease;
    laptop.rotation.set(reduced.matches ? 0 : y * 0.09 + Math.sin(elapsed * 0.7) * 0.018,
      -0.13 + (reduced.matches ? 0 : x * 0.14), 0);
    shield.rotation.y = reduced.matches ? 0 : x * 0.12;
    renderer.render(scene, camera);
  }
  function tick(now) {
    frame = 0;
    if (!visible || document.hidden) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    draw(dt);
    if (!reduced.matches) frame = requestAnimationFrame(tick);
  }
  function resume() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (visible && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.set(3.3, 2.2, 6.9);
    if (camera.aspect < 1.15) camera.position.multiplyScalar(1.15 / camera.aspect);
    camera.updateProjectionMatrix();
    resume();
  }
  function move(event) {
    if (reduced.matches || event.pointerType === 'touch') return;
    const rect = host.getBoundingClientRect();
    targetX = (event.clientX - rect.left) / rect.width * 2 - 1;
    targetY = (event.clientY - rect.top) / rect.height * 2 - 1;
  }
  function reset() { targetX = 0; targetY = 0; }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume(); });
  intersection.observe(host);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerleave', reset);
  reduced.addEventListener('change', resume);
  document.addEventListener('visibilitychange', resume);
  resize();
  return () => {
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    intersection.disconnect();
    host.removeEventListener('pointermove', move);
    host.removeEventListener('pointerleave', reset);
    reduced.removeEventListener('change', resume);
    document.removeEventListener('visibilitychange', resume);
    resources.forEach((resource) => resource.dispose());
    environment.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
