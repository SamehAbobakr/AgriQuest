import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function mountLearnHero(host) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(2.8, 1.8, 7.1);
  camera.lookAt(0, 0, 0);
  const resources = [];
  const keep = (resource) => { resources.push(resource); return resource; };
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.AmbientLight(0xb9d9ec, 0.65));
  function light(color, intensity, x, y, z) {
    const lamp = new THREE.PointLight(color, intensity, 30);
    lamp.position.set(x, y, z);
    scene.add(lamp);
  }
  light(0x96e7ff, 34, 2, 4, 3);
  light(0x39ff83, 15, -3, 0.3, 1);
  light(0x328eff, 23, 1, 2, -3);

  const structure = new THREE.Group();
  scene.add(structure);
  const frame = keep(new THREE.MeshStandardMaterial({
    color: 0x76949e, metalness: 0.85, roughness: 0.23,
  }));
  const base = keep(new THREE.MeshStandardMaterial({
    color: 0x304f5c, metalness: 0.78, roughness: 0.28,
  }));
  const glass = keep(new THREE.MeshPhysicalMaterial({
    color: 0x55aebc, metalness: 0.25, roughness: 0.13,
    transparent: true, opacity: 0.23, depthWrite: false,
    side: THREE.DoubleSide, clearcoat: 1, clearcoatRoughness: 0.08,
  }));
  const unitBox = keep(new THREE.BoxGeometry(1, 1, 1));
  const up = new THREE.Vector3(0, 1, 0);
  function beam(a, b, width = 0.045, material = frame) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start);
    const mesh = new THREE.Mesh(unitBox, material);
    mesh.position.copy(start).addScaledVector(direction, 0.5);
    mesh.scale.set(width, direction.length(), width);
    mesh.quaternion.setFromUnitVectors(up, direction.normalize());
    structure.add(mesh);
  }
  function panel(points) {
    const geometry = keep(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
    geometry.setIndex(points.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    structure.add(new THREE.Mesh(geometry, glass));
  }
  const left = -1.35, right = 1.35, front = 1.45, back = -1.45;
  const floor = -1.05, eave = 0.45, ridge = 1.27;
  const corners = [[left, floor, front], [right, floor, front], [right, floor, back], [left, floor, back]];
  for (let i = 0; i < 4; i++) {
    beam(corners[i], corners[(i + 1) % 4], 0.12, base);
    const [x, , z] = corners[i];
    beam(corners[i], [x, eave, z], 0.075);
  }
  for (const x of [left, right]) {
    beam([x, eave, front], [x, eave, back], 0.075);
    for (let i = 0; i < 4; i++) {
      const z1 = front + (back - front) * i / 4;
      const z2 = front + (back - front) * (i + 1) / 4;
      if (i) beam([x, floor, z1], [x, eave, z1]);
      panel([[x, floor, z1], [x, floor, z2], [x, eave, z2], [x, eave, z1]]);
    }
  }
  beam([0, ridge, front], [0, ridge, back], 0.075);
  for (let i = 0; i <= 4; i++) {
    const z = front + (back - front) * i / 4;
    beam([left, eave, z], [0, ridge, z], i === 0 || i === 4 ? 0.075 : 0.04);
    beam([0, ridge, z], [right, eave, z], i === 0 || i === 4 ? 0.075 : 0.04);
    if (i < 4) {
      const next = front + (back - front) * (i + 1) / 4;
      for (const x of [left, right]) {
        panel([[x, eave, z], [x, eave, next], [0, ridge, next], [0, ridge, z]]);
      }
    }
  }
  for (const z of [front, back]) {
    beam([left, eave, z], [right, eave, z], 0.075);
    beam([0, eave, z], [0, ridge, z], 0.04);
    panel([[left, eave, z], [0, ridge, z], [right, eave, z]]);
    if (z === back) {
      beam([0, floor, z], [0, eave, z]);
      panel([[left, floor, z], [right, floor, z], [right, eave, z], [left, eave, z]]);
    } else {
      const door = 0.42, doorTop = 0.27;
      for (const x of [-door, door]) beam([x, floor, z], [x, eave, z], 0.055);
      beam([-door, doorTop, z], [door, doorTop, z], 0.05);
      for (const [a, b] of [[left, -door], [-door, door], [door, right]]) {
        panel([[a, floor, z], [b, floor, z], [b, eave, z], [a, eave, z]]);
      }
      beam([door - 0.12, -0.48, z + 0.04], [door - 0.12, -0.27, z + 0.04], 0.025);
    }
  }
  const neon = keep(new THREE.MeshStandardMaterial({
    color: 0x71ff94, emissive: 0x27e95d, emissiveIntensity: 2,
  }));
  for (const x of [left + 0.08, right - 0.08]) {
    beam([x, 0.28, front - 0.12], [x, 0.28, back + 0.12], 0.018, neon);
  }
  const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(6, 6)), keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'varying vec2 vUv; void main(){float a=pow(max(0.0,1.0-length((vUv-.5)*2.0)),2.0);gl_FragColor=vec4(.04,.7,.38,a*.24);}',
  })));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = floor - 0.08;
  scene.add(glow);

  host.appendChild(renderer.domElement);
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.set(2.8, 1.8, 7.1);
    if (camera.aspect < 1.15) camera.position.multiplyScalar(1.15 / camera.aspect);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  return () => {
    observer.disconnect();
    resources.forEach((resource) => resource.dispose());
    environment.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
