const $ = id => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({canvas: $('scene'), antialias: true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x141b34);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 8;
controls.maxDistance = 500;

// Convert lon/lat to local units (1 unit = 10 m)
const lon0 = TRACK.reduce((s, p) => s + p[0], 0) / TRACK.length;
const lat0 = TRACK.reduce((s, p) => s + p[1], 0) / TRACK.length;
const pts = TRACK.map(([lon, lat]) => new THREE.Vector3(
  (lon - lon0) * 11132 * Math.cos(lat0 * Math.PI / 180), 0, -(lat - lat0) * 11132));
const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
const N = 1200;
const sample = i => {
  const u = ((i % N) + N) % N / N;
  const p = curve.getPointAt(u), t = curve.getTangentAt(u);
  return {p, t, side: new THREE.Vector3(-t.z, 0, t.x).normalize()};
};

// A flat strip following the lap between two sideways offsets
function ribbon(from, to, y, colorAt) {
  const pos = [], col = [];
  for (let i = 0; i < N; i++) {
    const color = colorAt(i);
    if (!color) continue;
    const a = sample(i), b = sample(i + 1);
    const v = (s, o) => s.p.clone().addScaledVector(s.side, o).setY(y);
    for (const q of [v(a, from), v(a, to), v(b, from), v(b, from), v(a, to), v(b, to)]) {
      pos.push(q.x, q.y, q.z);
      col.push(color.r, color.g, color.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide})));
}

const C = hex => new THREE.Color(hex);
const asphalt = C(0x2b2e36), white = C(0xffffff), red = C(0xce1126);
const bends = i => sample(i - 4).t.angleTo(sample(i + 4).t) > 0.12;
const W = 1.1; // half width, slightly exaggerated for visibility
ribbon(-W, W, 0.05, () => asphalt);
for (const s of [-1, 1]) {
  ribbon(s * W, s * (W + 0.15), 0.07, () => white);
  ribbon(s * (W + 0.15), s * (W + 0.6), 0.06, i => bends(i) ? (i % 6 < 3 ? red : white) : null);
}
ribbon(-W, W, 0.09, i => i < 3 ? white : null); // start line

const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400),
  new THREE.MeshBasicMaterial({color: 0xff1801}));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.2;
scene.add(ground);

// Floodlight masts around the lap
const mast = new THREE.CylinderGeometry(0.12, 0.2, 4, 6);
const lamp = new THREE.BoxGeometry(1, 0.35, 0.35);
for (let i = 20; i < N; i += 40) {
  const {p, side} = sample(i);
  const at = p.clone().addScaledVector(side, 4);
  if (pts.some((_, k) => sample(k * N / pts.length | 0).p.distanceTo(at) < 2.5)) continue;
  const pole = new THREE.Mesh(mast, new THREE.MeshBasicMaterial({color: 0x555b70}));
  pole.position.set(at.x, 2, at.z);
  const light = new THREE.Mesh(lamp, new THREE.MeshBasicMaterial({color: 0xfff3c4}));
  light.position.set(at.x, 4, at.z);
  scene.add(pole, light);
}

const car = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 1.4),
  new THREE.MeshBasicMaterial({color: 0xffd400}));
scene.add(car);

let driving = false, u = 0, last = performance.now();
function setDriving(on) {
  driving = on;
  controls.enabled = !on;
  $('drive').setAttribute('aria-pressed', on);
  $('drive').textContent = on ? 'Stop driving' : 'Drive a lap';
}
function view(x, y, z) {
  setDriving(false);
  const fit = Math.max(1, 1.1 / camera.aspect);
  camera.position.set(x * fit, y * fit, z * fit);
  controls.target.set(0, 0, 0);
  controls.update();
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
$('orbit').onclick = () => view(70, 85, 100);
$('top').onclick = () => view(0, 150, 0.1);
$('drive').onclick = () => driving ? view(70, 85, 100) : (u = 0, setDriving(true));
view(70, 85, 100);

renderer.setAnimationLoop(now => {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (driving) u = (u + dt * $('speed').value / 95) % 1;
  const p = curve.getPointAt(u), t = curve.getTangentAt(u);
  car.position.copy(p).setY(0.3);
  car.lookAt(p.clone().add(t).setY(0.3));
  if (driving) {
    camera.position.copy(p).addScaledVector(t, -7).setY(3.2);
    camera.lookAt(p.clone().addScaledVector(t, 5));
  } else controls.update();
  $('dist').textContent = (u * 5.412).toFixed(2) + ' km';
  renderer.render(scene, camera);
});

$('spin').onclick = () => {
  if (driving) view(70, 85, 100);
  controls.autoRotate = !controls.autoRotate;
  $('spin').setAttribute('aria-pressed', controls.autoRotate);
};
