import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { WebGLPathTracer } from 'three-gpu-pathtracer';

const renderer = new T.WebGLRenderer({ alpha: true, preserveDrawingBuffer: true, antialias: false });
renderer.setSize(800, 667);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.appendChild(renderer.domElement);
const scene = new T.Scene();
scene.background = new T.Color(0x0b1d34);
const camera = new T.PerspectiveCamera(29, 1.2, 0.1, 100);
camera.position.set(1.95, 1.25, 7.2);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

// A photographic studio environment with large, soft rectangular light sources.
const ew = 1024, eh = 512, pixels = new Float32Array(ew * eh * 4);
for (let y = 0; y < eh; y++) for (let x = 0; x < ew; x++) {
  const u = x / ew, v = y / eh;
  const soft = (cx, cy, sx, sy) => Math.exp(-Math.pow((u-cx)/sx, 8) - Math.pow((v-cy)/sy, 8));
  const a = soft(.23,.32,.12,.055)*5 + soft(.68,.38,.06,.19)*3 + soft(.48,.16,.23,.025)*4;
  const g = soft(.85,.53,.1,.035)*1.8;
  const i = (y*ew+x)*4;
  pixels[i] = .055 + a*.77 + g*.03;
  pixels[i+1] = .085 + a*.91 + g*.8;
  pixels[i+2] = .12 + a + g*.22;
  pixels[i+3] = 1;
}
const env = new T.DataTexture(pixels, ew, eh, T.RGBAFormat, T.FloatType);
env.mapping = T.EquirectangularReflectionMapping;
env.needsUpdate = true;
scene.environment = env;
scene.environmentIntensity = 1.3;
const silver = new T.MeshPhysicalMaterial({ color: 0x9cb3be, metalness: .92, roughness: .22, clearcoat: .3 });
const dark = new T.MeshStandardMaterial({ color: 0x304b56, metalness: .84, roughness: .28 });
const glass = new T.MeshPhysicalMaterial({
  color: 0xb6e2e4, metalness: 0, roughness: .045, transmission: .98,
  thickness: .025, ior: 1.46, attenuationColor: new T.Color(0x55acaf),
  attenuationDistance: 1.8, clearcoat: 1, clearcoatRoughness: .08,
});
const green = new T.MeshStandardMaterial({ color: 0x38ff78, emissive: 0x21ff53, emissiveIntensity: 4 });
const group = new T.Group();
scene.add(group);
const up = new T.Vector3(0,1,0);
function beam(a,b,w=.055,mat=silver) {
  const p = new T.Vector3(...a), q = new T.Vector3(...b), d = q.clone().sub(p);
  const mesh = new T.Mesh(new RoundedBoxGeometry(w,d.length(),w,2,Math.min(w*.16,.012)),mat);
  mesh.position.copy(p).addScaledVector(d,.5);
  mesh.quaternion.setFromUnitVectors(up,d.normalize());
  group.add(mesh);
}
function pane(a,b,d) {
  const p = new T.Vector3(...a), q = new T.Vector3(...b), s = new T.Vector3(...d);
  const u = q.clone().sub(p), v = s.clone().sub(p);
  const n = u.clone().cross(v).normalize();
  const mesh = new T.Mesh(new T.BoxGeometry(u.length(),v.length(),.018),glass);
  mesh.position.copy(p).addScaledVector(u,.5).addScaledVector(v,.5);
  mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(u.normalize(),v.normalize(),n));
  group.add(mesh);
}
function triangle(a,b,c,z) {
  const shape = new T.Shape();
  shape.moveTo(a[0],a[1]); shape.lineTo(b[0],b[1]); shape.lineTo(c[0],c[1]); shape.closePath();
  const mesh = new T.Mesh(new T.ExtrudeGeometry(shape,{depth:.018,bevelEnabled:false}),glass);
  mesh.position.z=z; group.add(mesh);
}
const l=-1.5, r=1.5, f=1.2, b=-1.2, y=-1.05, e=.38, h=1.22;
const corners=[[l,y,f],[r,y,f],[r,y,b],[l,y,b]];
for(let i=0;i<4;i++){
  beam(corners[i],corners[(i+1)%4],.12,dark);
  beam(corners[i],[corners[i][0],e,corners[i][2]],.078);
}
for(const x of [l,r]){
  beam([x,e,f],[x,e,b],.075);
  for(let i=0;i<3;i++){
    const z=f+(b-f)*i/3, next=f+(b-f)*(i+1)/3;
    if(i) beam([x,y,z],[x,e,z],.045);
    pane([x,y,z],[x,y,next],[x,e,z]);
  }
}
beam([0,h,f],[0,h,b],.075);
for(let i=0;i<=3;i++){
  const z=f+(b-f)*i/3;
  beam([l,e,z],[0,h,z],i===0||i===3?.075:.04);
  beam([0,h,z],[r,e,z],i===0||i===3?.075:.04);
  if(i<3){
    const next=f+(b-f)*(i+1)/3;
    for(const x of [l,r]) pane([x,e,z],[x,e,next],[0,h,z]);
  }
}
for(const z of [f,b]){
  beam([l,e,z],[r,e,z],.075);
  beam([0,e,z],[0,h,z],.04);
  triangle([l,e],[0,h],[r,e],z);
  if(z===b) pane([l,y,z],[r,y,z],[l,e,z]);
  else {
    const door=.43;
    for(const x of [-door,door]) beam([x,y,z],[x,e,z],.06);
    beam([-door,.22,z],[door,.22,z],.045);
    for(const [a,c] of [[l,-door],[-door,door],[door,r]]) pane([a,y,z],[c,y,z],[a,e,z]);
    beam([door-.12,-.49,z+.05],[door-.12,-.27,z+.05],.025);
  }
}
for(const x of [l+.08,r-.08]) beam([x,.16,f-.1],[x,.16,b+.1],.016,green);
beam([l+.08,.16,b+.08],[r-.08,.16,b+.08],.016,green);
const key = new T.RectAreaLight(0xb3e9ff, 5, 4, 2);
key.position.set(-2,4,3); key.lookAt(0,0,0); scene.add(key);
const fill = new T.RectAreaLight(0x50ff8b, 3, 2, 1);
fill.position.set(-2,1,-2); fill.lookAt(0,0,0); scene.add(fill);
const floor = new T.Mesh(new T.PlaneGeometry(100, 100), new T.MeshStandardMaterial({
  color: 0x102c3d, metalness: .6, roughness: .27,
}));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -1.13;
scene.add(floor);

const tracer = new WebGLPathTracer(renderer);
tracer.bounces = 8;
tracer.tiles.set(1,1);
tracer.renderDelay = 0;
tracer.fadeDuration = 0;
tracer.minSamples = 1;
tracer.setScene(scene,camera);
window.tracer = tracer;
function render(){
  tracer.renderSample();
  if(tracer.samples < 32) requestAnimationFrame(render);
  else {
    window.result = renderer.domElement.toDataURL('image/png');
    window.contextLost = renderer.getContext().isContextLost();
    window.finished = true;
  }
}
requestAnimationFrame(render);
