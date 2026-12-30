import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function mountLearnHero(host) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(29, 1, 0.1, 50);
  const resources = [];
  const keep = (resource) => { resources.push(resource); return resource; };
  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  const environment = pmrem.fromScene(studio, 0.035);
  scene.environment = environment.texture;
  studio.dispose();
  pmrem.dispose();
  scene.add(new THREE.AmbientLight(0xc4e6ef, 0.65));
  function light(color, intensity, x, y, z) {
    const lamp = new THREE.PointLight(color, intensity, 30);
    lamp.position.set(x, y, z);
    scene.add(lamp);
  }
  light(0xc5edff, 22, -2, 4, 4);
  light(0x55c7ff, 18, 3, 2, -2);
  light(0x48ff86, 12, -2, 0, 1);

  const structure = new THREE.Group();
  scene.add(structure);
  const silver = keep(new THREE.MeshStandardMaterial({
    color: 0x7899a9, metalness: 0.9, roughness: 0.23,
  }));
  const baseMetal = keep(new THREE.MeshStandardMaterial({
    color: 0x426773, metalness: 0.8, roughness: 0.25,
  }));
  // View-dependent glazing adds soft studio reflections and brighter grazing edges.
  const glass = keep(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {},
    vertexShader: `
      varying vec3 worldPosition;
      varying vec3 worldNormal;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.0);
        worldPosition = p.xyz;
        worldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 worldPosition;
      varying vec3 worldNormal;
      void main() {
        vec3 n = normalize(worldNormal);
        vec3 v = normalize(cameraPosition - worldPosition);
        float facing = abs(dot(n, v));
        float fresnel = pow(1.0 - facing, 3.0);
        vec3 r = reflect(-v, n);
        float softbox = pow(max(dot(r, normalize(vec3(-0.45, 0.8, 1.0))), 0.0), 14.0);
        float strip = pow(max(dot(r, normalize(vec3(0.8, 0.6, 0.3))), 0.0), 45.0);
        float heightTint = smoothstep(-1.1, 1.2, worldPosition.y);
        float sweep = worldPosition.x * 0.72 + worldPosition.y * 0.9 + worldPosition.z * 0.18;
        float broadDistance = (sweep - 0.28) * 2.5;
        float glintDistance = (sweep - 0.39) * 22.0;
        float broad = exp(-broadDistance * broadDistance);
        float glint = exp(-glintDistance * glintDistance);
        float ledReflection = exp(-abs(worldPosition.y - 0.16) * 8.0);
        vec3 tint = mix(vec3(0.008, 0.075, 0.095), vec3(0.075, 0.27, 0.35), heightTint);
        tint += vec3(0.36, 0.68, 0.78) * (softbox + 0.23 * broad + 0.28 * glint);
        tint += vec3(0.04, 0.65, 0.16) * ledReflection + vec3(0.3, 0.7, 0.8) * strip;
        float alpha = 0.34 + 0.22 * fresnel + 0.16 * softbox + 0.08 * broad + 0.07 * glint;
        gl_FragColor = vec4(tint, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const boxes = new Map();
  const up = new THREE.Vector3(0, 1, 0);
  function beam(a, b, width = 0.055, material = silver) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start);
    const length = direction.length();
    const key = width + ':' + length.toFixed(3);
    if (!boxes.has(key)) {
      boxes.set(key, keep(new RoundedBoxGeometry(width, length, width, 2, Math.min(width * 0.17, 0.015))));
    }
    const mesh = new THREE.Mesh(boxes.get(key), material);
    mesh.position.copy(start).addScaledVector(direction, 0.5);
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
  const left = -1.5, right = 1.5, front = 1.2, back = -1.2;
  const floor = -1.05, eave = 0.38, ridge = 1.22;
  const corners = [[left, floor, front], [right, floor, front], [right, floor, back], [left, floor, back]];
  for (let i = 0; i < 4; i++) {
    beam(corners[i], corners[(i + 1) % 4], 0.115, baseMetal);
    const [x, , z] = corners[i];
    beam(corners[i], [x, eave, z], 0.085);
  }
  for (const x of [left, right]) {
    beam([x, eave, front], [x, eave, back], 0.08);
    for (let i = 0; i < 3; i++) {
      const z1 = front + (back - front) * i / 3;
      const z2 = front + (back - front) * (i + 1) / 3;
      if (i) beam([x, floor, z1], [x, eave, z1], 0.045);
      panel([[x, floor, z1], [x, floor, z2], [x, eave, z2], [x, eave, z1]]);
    }
  }
  beam([0, ridge, front], [0, ridge, back], 0.085);
  for (let i = 0; i <= 3; i++) {
    const z = front + (back - front) * i / 3;
    const width = i === 0 || i === 3 ? 0.085 : 0.04;
    beam([left, eave, z], [0, ridge, z], width);
    beam([0, ridge, z], [right, eave, z], width);
    if (i < 3) {
      const next = front + (back - front) * (i + 1) / 3;
      for (const x of [left, right]) {
        panel([[x, eave, z], [x, eave, next], [0, ridge, next], [0, ridge, z]]);
      }
    }
  }
  for (const z of [front, back]) {
    beam([left, eave, z], [right, eave, z], 0.08);
    beam([0, eave, z], [0, ridge, z], 0.045);
    panel([[left, eave, z], [0, ridge, z], [right, eave, z]]);
    if (z === back) {
      panel([[left, floor, z], [right, floor, z], [right, eave, z], [left, eave, z]]);
    } else {
      const door = 0.43, doorTop = 0.23;
      for (const x of [-door, door]) beam([x, floor, z], [x, eave, z], 0.065);
      beam([-door, doorTop, z], [door, doorTop, z], 0.05);
      for (const [a, b] of [[left, -door], [-door, door], [door, right]]) {
        panel([[a, floor, z], [b, floor, z], [b, eave, z], [a, eave, z]]);
      }
      beam([door - 0.12, -0.48, z + 0.05], [door - 0.12, -0.27, z + 0.05], 0.025);
    }
  }
  const led = keep(new THREE.MeshBasicMaterial({ color: 0x59ff83, toneMapped: false }));
  const ledGlow = keep(new THREE.MeshBasicMaterial({
    color: 0x3dff76, transparent: true, opacity: 0.2, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  for (const x of [left + 0.08, right - 0.08]) {
    beam([x, 0.16, front - 0.1], [x, 0.16, back + 0.1], 0.014, led);
    beam([x, 0.16, front - 0.1], [x, 0.16, back + 0.1], 0.055, ledGlow);
  }
  beam([left + 0.08, 0.16, back + 0.08], [right - 0.08, 0.16, back + 0.08], 0.014, led);
  beam([left + 0.08, 0.16, back + 0.08], [right - 0.08, 0.16, back + 0.08], 0.055, ledGlow);
  const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(5.5, 4.5)), keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'varying vec2 vUv; void main(){float a=pow(max(0.0,1.0-length((vUv-.5)*2.0)),2.0);gl_FragColor=vec4(.03,.65,.35,a*.16);}',
  })));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = floor - 0.075;
  scene.add(glow);
  host.appendChild(renderer.domElement);
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.set(1.95, 1.25, 7.2);
    if (camera.aspect < 1.15) camera.position.multiplyScalar(1.15 / camera.aspect);
    camera.lookAt(0, 0, 0);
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
