import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function mountOrbitScene(container, panel) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);
  camera.position.set(0, 1.05, 7.3);
  camera.lookAt(0, -0.18, 0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();

  const resources = [];
  function keep(resource) {
    resources.push(resource);
    return resource;
  }

  scene.add(new THREE.AmbientLight(0x98bce4, 0.6));
  function light(color, intensity, x, y, z) {
    const source = new THREE.PointLight(color, intensity, 20);
    source.position.set(x, y, z);
    scene.add(source);
  }
  light(0x52ff42, 18, -2.5, -2.4, 1.5);
  light(0x45aaff, 24, 2.6, 2.2, 3);
  light(0xff334c, 16, -3, 1, -1);

  // Fine latitude and longitude lines make the sphere's own rotation visible.
  const globe = new THREE.Group();
  globe.position.y = 0.12;
  const sphere = new THREE.Mesh(
    keep(new THREE.SphereGeometry(0.83, 64, 40)),
    keep(new THREE.MeshPhysicalMaterial({
      color: 0x102237, metalness: 0.82, roughness: 0.19,
      clearcoat: 1, clearcoatRoughness: 0.12,
    })),
  );
  globe.add(sphere);
  const gridMaterial = keep(new THREE.LineBasicMaterial({
    color: 0x5e91ad, transparent: true, opacity: 0.25,
  }));
  const grid = new THREE.LineSegments(
    keep(new THREE.WireframeGeometry(keep(new THREE.SphereGeometry(0.832, 24, 12)))),
    gridMaterial,
  );
  globe.add(grid);
  scene.add(globe);

  function makeRing(radius, tube, color, emissive, scaleX, scaleY) {
    const group = new THREE.Group();
    const geometry = keep(new THREE.TorusGeometry(radius, tube, 20, 160));
    geometry.scale(scaleX, scaleY, 0.8);
    const material = keep(new THREE.MeshPhysicalMaterial({
      color, metalness: 0.83, roughness: 0.2, clearcoat: 1,
      clearcoatRoughness: 0.13, emissive, emissiveIntensity: 0.2,
    }));
    group.add(new THREE.Mesh(geometry, material));
    scene.add(group);
    return group;
  }
  const red = makeRing(1.43, 0.115, 0xf01836, 0x650414, 1.18, 0.82);
  const blue = makeRing(1.46, 0.105, 0x087de9, 0x002c79, 1.18, 0.82);
  const green = makeRing(1.77, 0.014, 0x75ff32, 0x4bff17, 1.13, 0.75);

  // The floor glow is a fixed procedural shader, independent of pointer input.
  const glowMaterial = keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {},
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        float d = length((vUv - 0.5) * 2.0);
        float a = pow(max(0.0, 1.0 - d), 2.5) * 0.58;
        gl_FragColor = vec4(0.16, 1.0, 0.12, a);
      }`,
  }));
  const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.4, 3.4)), glowMaterial);
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -1.72;
  scene.add(glow);
  const floorMaterial = keep(new THREE.MeshBasicMaterial({
    color: 0x5cff34, transparent: true, opacity: 0.3,
  }));
  for (const radius of [0.68, 1.05, 1.42]) {
    const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(radius, 0.008, 8, 100)), floorMaterial);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -1.7;
    scene.add(ring);
  }

  // Deterministic, sparse particles, rendered in a single draw call.
  const positions = new Float32Array(24 * 3);
  let seed = 37;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  }
  for (let i = 0; i < 24; i++) {
    positions[i * 3] = (random() - 0.5) * 6;
    positions[i * 3 + 1] = (random() - 0.5) * 5;
    positions[i * 3 + 2] = -1 - random() * 2;
  }
  const particleGeometry = keep(new THREE.BufferGeometry());
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particles = new THREE.Points(particleGeometry, keep(new THREE.PointsMaterial({
    color: 0x80f65a, size: 0.025, transparent: true, opacity: 0.7, depthWrite: false,
  })));
  scene.add(particles);

  container.appendChild(renderer.domElement);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let targetX = 0, targetY = 0, x = 0, y = 0;
  let frame = 0, elapsed = 0, previous = 0, visible = true, disposed = false;
  function resize() {
    const width = container.clientWidth, height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Preserve room for the object on narrow cards.
    camera.position.z = Math.max(7.3, 5.1 / camera.aspect);
    camera.updateProjectionMatrix();
    if (reduced.matches) render(0);
  }
  function render(dt) {
    elapsed += dt;
    const ease = reduced.matches ? 1 : 1 - Math.exp(-dt * 7);
    x += (targetX - x) * ease;
    y += (targetY - y) * ease;
    const t = reduced.matches ? 0 : elapsed;

    // Each mesh has its own rotation rates and axes.
    globe.rotation.set(0.12 + y * 0.25, t * 0.19 + x * 0.3, 0.04);
    red.rotation.set(0.75 + t * 0.11 + y * 0.18, 0.35 + x * 0.23, 0.65 + t * 0.07);
    blue.rotation.set(-0.68 + y * 0.16, -0.4 + t * 0.14 + x * 0.2, -0.7 - t * 0.09);
    green.rotation.set(1.12, 0.2 + t * 0.06, 0.25 + t * 0.035);
    particles.position.y = Math.sin(t * 0.4) * 0.08;
    renderer.render(scene, camera);
  }
  function tick(now) {
    frame = 0;
    if (disposed || !visible || document.hidden) return;
    const dt = previous ? Math.min((now - previous) / 1000, 0.05) : 1 / 60;
    previous = now;
    render(dt);
    if (!reduced.matches) frame = requestAnimationFrame(tick);
  }
  function resume() {
    cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    if (!disposed && visible && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function move(event) {
    if (reduced.matches) return;
    const bounds = panel.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    targetX = THREE.MathUtils.clamp((event.clientX - bounds.left) / bounds.width * 2 - 1, -1, 1);
    targetY = THREE.MathUtils.clamp((event.clientY - bounds.top) / bounds.height * 2 - 1, -1, 1);
  }
  function reset() { targetX = 0; targetY = 0; }
  function motionChange() {
    reset();
    x = 0;
    y = 0;
    resume();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    resume();
  });
  intersection.observe(container);
  panel.addEventListener('pointermove', move);
  panel.addEventListener('pointerdown', move);
  panel.addEventListener('pointerleave', reset);
  panel.addEventListener('pointerup', reset);
  panel.addEventListener('pointercancel', reset);
  reduced.addEventListener('change', motionChange);
  document.addEventListener('visibilitychange', resume);
  resize();
  resume();

  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    intersection.disconnect();
    panel.removeEventListener('pointermove', move);
    panel.removeEventListener('pointerdown', move);
    panel.removeEventListener('pointerleave', reset);
    panel.removeEventListener('pointerup', reset);
    panel.removeEventListener('pointercancel', reset);
    reduced.removeEventListener('change', motionChange);
    document.removeEventListener('visibilitychange', resume);
    for (const resource of resources) resource.dispose();
    environment.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
