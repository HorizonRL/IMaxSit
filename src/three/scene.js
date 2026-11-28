import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { renderScreenContent } from './content.js';
import { scoreRGB } from '../ui/palette.js';

const PLUSH = new THREE.Color('#5b1d27');
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function seatGeometry() {
  const parts = [];
  const add = (g, x, y, z, rx = 0) => {
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    parts.push(g);
  };
  add(new THREE.BoxGeometry(0.5, 0.13, 0.52), 0, 0.44, -0.02); // cushion
  add(new THREE.BoxGeometry(0.5, 0.72, 0.1), 0, 0.84, 0.27, -0.16); // back
  add(new THREE.BoxGeometry(0.07, 0.07, 0.5), -0.285, 0.64, 0.02); // arms
  add(new THREE.BoxGeometry(0.07, 0.07, 0.5), 0.285, 0.64, 0.02);
  add(new THREE.BoxGeometry(0.07, 0.62, 0.12), -0.285, 0.31, 0.1);
  add(new THREE.BoxGeometry(0.07, 0.62, 0.12), 0.285, 0.31, 0.1);
  return mergeGeometries(parts);
}

function personGeometry() {
  const head = new THREE.SphereGeometry(0.105, 16, 12);
  head.scale(1, 1.15, 1.05);
  head.translate(0, 1.2, 0.06);
  const torso = new THREE.CapsuleGeometry(0.17, 0.3, 6, 12);
  torso.scale(1.25, 1, 0.7);
  torso.translate(0, 0.82, 0.12);
  const neck = new THREE.CylinderGeometry(0.05, 0.055, 0.12, 10);
  neck.translate(0, 1.07, 0.08);
  return mergeGeometries([head.toNonIndexed(), torso.toNonIndexed(), neck.toNonIndexed()]);
}

function ribTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 16;
  const ctx = c.getContext('2d');
  for (let x = 0; x < 256; x++) {
    const v = 20 + 10 * Math.sin((x / 256) * Math.PI * 2 * 8) ** 8 + Math.random() * 3;
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 6})`;
    ctx.fillRect(x, 0, 1, 16);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function quad(a, b, c, d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...c, ...b, ...a, ...d, ...c], 3));
  g.computeVertexNormals();
  return g;
}

export class TheaterView {
  constructor(container, { onSeatPick } = {}) {
    this.container = container;
    this.onSeatPick = onSeatPick;
    RectAreaLightUniformsLib.init();

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#020204');
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 600);
    this.camera.rotation.order = 'YXZ';
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.42, 0.7, 0.86);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enabled = false;
    this.controls.maxPolarAngle = Math.PI * 0.49;

    this.mode = 'pov';
    this.hFov = 100;
    this.look = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
    this.drag = null;
    this.tween = null;
    this.heatPOV = false;
    this.audienceOn = true;
    this.content = { mode: 'feature', frame: 'native' };
    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();

    this._bindInput();
    this._resize();
    new ResizeObserver(() => this._resize()).observe(container);
    renderer.setAnimationLoop(() => this._frame());
  }

  /* ------------------------------------------------------------ build */

  load(theater, scores) {
    this._dispose();
    this.theater = theater;
    this.scores = scores;
    this.selected = null;
    const t = theater;
    const g = this.root;

    const carpet = new THREE.MeshStandardMaterial({ color: '#17161c', roughness: 1 });
    const riserMat = new THREE.MeshStandardMaterial({ color: '#111116', roughness: 0.95 });
    const ribs = ribTexture();
    const wallMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: ribs, roughness: 0.92 });
    const black = new THREE.MeshStandardMaterial({ color: '#050506', roughness: 1 });

    const backZ = t.hall.backZ;
    const frontZ = t.hall.frontZ;

    // Floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), carpet);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.001;
    g.add(floor);

    // Stadium platforms (annular sectors following each curved row)
    for (let i = 1; i < t.rows.length; i++) {
      const row = t.rows[i];
      const rIn = row.radius - t.rowDepth / 2;
      const rOut = i === t.rows.length - 1 ? backZ + 0.5 - t.arcCenterZ : row.radius + t.rowDepth / 2;
      const hw = Math.max(row.halfW, t.hall.halfW(row.z)) + 1.5;
      const a = Math.asin(Math.min(0.99, hw / rIn));
      const shape = new THREE.Shape();
      const N = 48;
      for (let k = 0; k <= N; k++) {
        const th = -a + (2 * a * k) / N;
        const px = rOut * Math.sin(th);
        const pz = t.arcCenterZ + rOut * Math.cos(th);
        k === 0 ? shape.moveTo(px, -pz) : shape.lineTo(px, -pz);
      }
      for (let k = N; k >= 0; k--) {
        const th = -a + (2 * a * k) / N;
        shape.lineTo(rIn * Math.sin(th), -(t.arcCenterZ + rIn * Math.cos(th)));
      }
      const geo = new THREE.ExtrudeGeometry(shape, { depth: row.floorY, bevelEnabled: false, curveSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, [carpet, riserMat]);
      g.add(m);
    }

    // Step lights at aisle ends of each row
    const stepGeo = new THREE.BoxGeometry(0.28, 0.025, 0.03);
    const stepMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb46e').multiplyScalar(2.2) });
    const steps = new THREE.InstancedMesh(stepGeo, stepMat, t.rows.length * 4);
    const mtx = new THREE.Matrix4();
    let si = 0;
    for (const row of t.rows) {
      for (const sx of [-1, 1]) {
        for (const ax of [t.aisleX, row.halfW - 0.6]) {
          const x = sx * ax;
          const r = row.radius - t.rowDepth / 2 + 0.02;
          const th = Math.asin(Math.max(-0.99, Math.min(0.99, x / r)));
          mtx.makeRotationY(th);
          mtx.setPosition(r * Math.sin(th), row.floorY + 0.03, t.arcCenterZ + r * Math.cos(th));
          steps.setMatrixAt(si++, mtx);
        }
      }
    }
    steps.count = si;
    g.add(steps);

    if (t.kind === 'flat') this._buildFlatHall(t, wallMat, black);
    else this._buildDomeHall(t, black);

    // Seats
    const seatGeo = seatGeometry();
    const seatMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62, metalness: 0.05 });
    this.seatStd = seatMat;
    this.seatBasic = new THREE.MeshBasicMaterial({ color: "#ffffff" });
    this.seatMesh = new THREE.InstancedMesh(seatGeo, seatMat, t.seats.length);
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    t.seats.forEach((s, i) => {
      q.setFromAxisAngle(yAxis, s.yaw);
      mtx.compose(new THREE.Vector3(s.x, s.floorY, s.z + 0.12), q, new THREE.Vector3(1, 1, 1));
      this.seatMesh.setMatrixAt(i, mtx);
    });
    g.add(this.seatMesh);

    // Audience
    const rnd = mulberry(t.seats.length * 31 + 7);
    this.occupied = t.seats.map(() => rnd() < 0.74);
    const personMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 });
    this.people = new THREE.InstancedMesh(personGeometry(), personMat, t.seats.length);
    const tones = ['#2a1d17', '#3b2a21', '#1b1716', '#4a3628', '#25201f', '#5a4234'].map((c) => new THREE.Color(c));
    t.seats.forEach((s, i) => this.people.setColorAt(i, tones[Math.floor(rnd() * tones.length)]));
    g.add(this.people);

    // Selection marker (overview)
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.035, 12, 64),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#f3d9a4').multiplyScalar(2.5) }),
    );
    ring.rotation.x = Math.PI / 2;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 1, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: '#f3d9a4', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    beam.scale.y = 6;
    beam.position.y = 4;
    this.marker = new THREE.Group();
    this.marker.add(ring, beam);
    this.marker.visible = false;
    g.add(this.marker);

    // Fill light
    g.add(new THREE.AmbientLight('#2a2f45', 0.35));
    g.add(new THREE.HemisphereLight('#3a4a7a', '#0a0808', 0.25));

    this._applySeatColors();
    this._applyAudience();
    this.setContent(this.content);

    const midZ = (t.rows[0].z + backZ) / 2;
    this.overviewTarget = new THREE.Vector3(0, t.kind === 'dome' ? t.screen.center.y * 0.5 : t.hall.ceilingY * 0.22, midZ * (t.kind === 'dome' ? 1 : 0.8));
    const span = Math.max(t.screen.W, backZ - frontZ);
    this.overviewPos = new THREE.Vector3(span * 0.6, span * 1.15, backZ + span * 0.85);
  }

  _buildFlatHall(t, wallMat, black) {
    const g = this.root;
    const { frontZ, backZ, ceilingY } = t.hall;
    const hwF = t.hall.halfW(frontZ) + 0.6;
    const hwB = t.hall.halfW(backZ) + 0.6;
    const scr = t.screen;

    const wallTex = wallMat.map;
    const lenSide = Math.hypot(backZ - frontZ, hwB - hwF);
    const lw = wallMat.clone();
    lw.map = wallTex.clone();
    lw.map.repeat.set(lenSide / 3, 1);
    lw.map.needsUpdate = true;
    // Inward-facing walls (outside view sees through them for the overview)
    g.add(new THREE.Mesh(quad([-hwF, 0, frontZ], [-hwB, 0, backZ], [-hwB, ceilingY, backZ], [-hwF, ceilingY, frontZ]), lw));
    g.add(new THREE.Mesh(quad([hwB, 0, backZ], [hwF, 0, frontZ], [hwF, ceilingY, frontZ], [hwB, ceilingY, backZ]), lw));
    const bw = wallMat.clone();
    bw.map = wallTex.clone();
    bw.map.repeat.set((2 * hwB) / 3, 1);
    bw.map.needsUpdate = true;
    g.add(new THREE.Mesh(quad([-hwB, 0, backZ], [hwB, 0, backZ], [hwB, ceilingY, backZ], [-hwB, ceilingY, backZ]), bw));
    // Front masking wall + ceiling
    g.add(new THREE.Mesh(quad([hwF, 0, frontZ], [-hwF, 0, frontZ], [-hwF, ceilingY, frontZ], [hwF, ceilingY, frontZ]), black));
    const ceil = new THREE.MeshStandardMaterial({ color: '#0b0b10', roughness: 1 });
    g.add(new THREE.Mesh(quad([-hwF, ceilingY, frontZ], [-hwB, ceilingY, backZ], [hwB, ceilingY, backZ], [hwF, ceilingY, frontZ]), ceil));

    // Screen (curved)
    const U = 96, V = 6;
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= V; j++) {
      for (let i = 0; i <= U; i++) {
        const p = scr.surface(i / U, j / V);
        pos.push(p.x, p.y, p.z);
        uv.push(i / U, j / V);
      }
    }
    for (let j = 0; j < V; j++) {
      for (let i = 0; i < U; i++) {
        const a = j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1;
        idx.push(a, b, d, a, d, c);
      }
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    sg.setIndex(idx);
    sg.computeVertexNormals();
    this.screenMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
    this.screenMesh = new THREE.Mesh(sg, this.screenMat);
    g.add(this.screenMesh);

    // Screen as an area light onto the room
    this.screenLight = new THREE.RectAreaLight('#ffffff', 4, scr.W, scr.H);
    this.screenLight.position.set(0, scr.bottom + scr.H / 2, 0.6);
    this.screenLight.lookAt(0, scr.bottom + scr.H / 2, 20);
    g.add(this.screenLight);

    // Projection booth window + beam
    const lastRow = t.rows[t.rows.length - 1];
    const boothY = Math.min(ceilingY - 1, lastRow.floorY + 4.2);
    const booth = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.9),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#bcd2ff').multiplyScalar(1.6) }),
    );
    booth.position.set(0, boothY, backZ - 0.02);
    booth.rotation.y = Math.PI;
    g.add(booth);
    const lens = new THREE.Vector3(0, boothY, backZ - 0.05);
    const corners = [scr.surface(0, 0), scr.surface(1, 0), scr.surface(1, 1), scr.surface(0, 1)];
    const bp = [];
    for (let k = 0; k < 4; k++) {
      const a = corners[k], b = corners[(k + 1) % 4];
      bp.push(lens.x, lens.y, lens.z, a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
    this.beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({
      color: '#8fb1ff', transparent: true, opacity: 0.025, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    g.add(this.beam);

    // Low wall sconces along the sides
    const sconceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf9a').multiplyScalar(1.4) });
    const sconceGeo = new THREE.BoxGeometry(0.05, 1.2, 0.5);
    for (let z = Math.max(2, frontZ + 4); z < backZ - 1; z += 4.5) {
      for (const sx of [-1, 1]) {
        const hw = t.hall.halfW(z) + 0.6 - 0.04;
        const row = t.rows.reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a));
        const s = new THREE.Mesh(sconceGeo, sconceMat);
        s.position.set(sx * hw, row.floorY + 2.6, z);
        g.add(s);
      }
    }
  }

  _buildDomeHall(t, black) {
    const g = this.root;
    const { R, center: C, tilt } = t.screen;
    const geo = new THREE.SphereGeometry(R, 128, 64, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / R, y = p.getY(i) / R, z = p.getZ(i) / R;
      const a = Math.acos(Math.max(-1, Math.min(1, y)));
      const s = Math.sin(a);
      const r = a / (Math.PI / 2);
      uv.setXY(i, s > 1e-6 ? 0.5 + 0.5 * r * (x / s) : 0.5, s > 1e-6 ? 0.5 + 0.5 * r * (z / s) : 0.5);
    }
    this.screenMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.BackSide });
    this.screenMesh = new THREE.Mesh(geo, this.screenMat);
    this.screenMesh.position.set(C.x, C.y, C.z);
    this.screenMesh.rotation.x = -tilt;
    g.add(this.screenMesh);

    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.004, 64, 32, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#0c0c12', roughness: 1, side: THREE.BackSide }),
    );
    shell.position.copy(this.screenMesh.position);
    shell.rotation.x = -tilt;
    g.add(shell);

    const f = t.screen.surface(0.5, 0.25);
    this.screenLight = new THREE.RectAreaLight('#ffffff', 3, R * 1.6, R);
    this.screenLight.position.set(f.x, f.y, f.z + 0.5);
    this.screenLight.lookAt(C.x, C.y - 2, C.z + 4);
    g.add(this.screenLight);
    void black;
  }

  _dispose() {
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
    });
    this.seatStd?.dispose();
    this.seatBasic?.dispose();
    this.root.clear();
    this.beam = null;
  }

  /* ------------------------------------------------------------ state */

  setContent(content) {
    this.content = { ...this.content, ...content };
    if (!this.theater) return;
    const scr = this.theater.screen;
    const { canvas, avg } = renderScreenContent({
      aspect: scr.aspect, dome: scr.kind === 'dome', mode: this.content.mode, frame: this.content.frame,
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    if (this.screenMat.map) this.screenMat.map.dispose();
    this.screenMat.map = tex;
    this.screenMat.color.setScalar(1.35);
    this.screenMat.needsUpdate = true;
    const lum = Math.max(0.05, 0.2126 * avg[0] + 0.7152 * avg[1] + 0.0722 * avg[2]);
    this.screenLight.color.setRGB(avg[0] / lum, avg[1] / lum, avg[2] / lum).multiplyScalar(0.5).addScalar(0.5);
    this.screenLight.intensity = (this.theater.kind === 'dome' ? 14 : 22) * lum;
  }

  setHeatPOV(on) {
    this.heatPOV = on;
    this._applySeatColors();
  }

  setAudience(on) {
    this.audienceOn = on;
    this._applyAudience();
  }

  _applyFov() {
    if (this.mode === 'pov') {
      // Fixed human field of view: ~100° covers the binocular field you actually attend to,
      // the widest a flat display can show before perspective stretches the edges.
      // It applies to the wider screen dimension (portrait phones use it vertically).
      const a = Math.max(1, this.camera.aspect);
      const v = 2 * Math.atan(Math.tan((Math.min(this.hFov, this.camera.aspect < 1 ? 95 : 179) * Math.PI) / 360) / a);
      this.camera.fov = Math.min(150, (v * 180) / Math.PI);
    } else {
      this.camera.fov = 42;
    }
    this.camera.updateProjectionMatrix();
  }

  _applySeatColors() {
    if (!this.seatMesh) return;
    const heat = this.mode === "overview" || this.heatPOV;
    this.seatMesh.material = this.mode === "overview" ? this.seatBasic : this.seatStd;
    const c = new THREE.Color();
    this.theater.seats.forEach((s, i) => {
      if (heat) {
        const [r, g, b] = scoreRGB(this.scores.byId.get(s.id).score);
        c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
        if (this.mode === 'pov') c.multiplyScalar(0.75);
      } else c.copy(PLUSH);
      if (this.mode === 'overview' && this.selected && s.id === this.selected.id) c.set('#fff4d6');
      this.seatMesh.setColorAt(i, c);
    });
    this.seatMesh.instanceColor.needsUpdate = true;
  }

  _applyAudience() {
    if (!this.people) return;
    const show = this.audienceOn && this.mode === 'pov';
    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const y = new THREE.Vector3(0, 1, 0);
    const zero = new THREE.Vector3(0, 0, 0);
    const one = new THREE.Vector3(1, 1, 1);
    this.theater.seats.forEach((s, i) => {
      const on = show && this.occupied[i] && !(this.selected && this.selected.id === s.id);
      q.setFromAxisAngle(y, s.yaw);
      mtx.compose(new THREE.Vector3(s.x, s.floorY, s.z + 0.12), q, on ? one : zero);
      this.people.setMatrixAt(i, mtx);
    });
    this.people.instanceMatrix.needsUpdate = true;
    this.people.computeBoundingSphere();

    // Hide your own seat in seat view so you can turn around freely.
    const hideId = this.mode === 'pov' && this.selected ? this.selected.id : null;
    this.theater.seats.forEach((s, i) => {
      const hidden = s.id === hideId;
      if (!hidden && !s._hidden) return;
      s._hidden = hidden;
      q.setFromAxisAngle(y, s.yaw);
      mtx.compose(new THREE.Vector3(s.x, s.floorY, s.z + 0.12), q, hidden ? zero : one);
      this.seatMesh.setMatrixAt(i, mtx);
    });
    this.seatMesh.instanceMatrix.needsUpdate = true;
  }

  /* ------------------------------------------------------------ camera */

  _lookAngles(from, to) {
    const d = new THREE.Vector3().subVectors(to, from);
    return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
  }

  _focusPoint() {
    const f = this.theater.screen.surface(...this.theater.screen.focusUV);
    return new THREE.Vector3(f.x, f.y, f.z);
  }

  selectSeat(seat, { animate = true } = {}) {
    this.selected = seat;
    this.marker.visible = this.mode === 'overview';
    this.marker.position.set(seat.x, seat.floorY + 0.05, seat.z + 0.1);
    this._applySeatColors();
    this._applyAudience();
    if (this.mode === 'pov') this._flyToSeat(animate);
  }

  _eyeVec() {
    const e = this.selected.eye;
    return new THREE.Vector3(e.x, e.y, e.z + 0.06);
  }

  _flyToSeat(animate) {
    const eye = this._eyeVec();
    const { yaw, pitch } = this._lookAngles(eye, this._focusPoint());
    this.look.vy = this.look.vp = 0;
    const toQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    const done = () => {
      this.look.yaw = yaw;
      this.look.pitch = pitch;
    };
    if (!animate) {
      this.camera.position.copy(eye);
      this.camera.quaternion.copy(toQ);
      done();
      return;
    }
    const dist = this.camera.position.distanceTo(eye);
    this._tween(eye, toQ, Math.min(1.8, 0.7 + dist * 0.03), done);
  }

  recenter() {
    if (this.mode !== 'pov' || !this.selected) return;
    this._flyToSeat(true);
  }

  setMode(mode) {
    if (!this.theater) return;
    this.mode = mode;
    this._applyFov();
    this._applySeatColors();
    this._applyAudience();
    this.marker.visible = mode === 'overview' && !!this.selected;
    if (mode === 'overview') {
      this.controls.target.copy(this.overviewTarget);
      const toQ = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(this.overviewPos, this.overviewTarget, new THREE.Vector3(0, 1, 0)),
      );
      this._tween(this.overviewPos.clone(), toQ, 1.4, () => { this.controls.enabled = true; });
    } else {
      this.controls.enabled = false;
      if (this.selected) this._flyToSeat(true);
    }
  }

  _tween(toPos, toQ, dur, onDone) {
    this.controls.enabled = false;
    this.tween = {
      fromPos: this.camera.position.clone(), toPos,
      fromQ: this.camera.quaternion.clone(), toQ,
      t: 0, dur, onDone,
    };
  }

  /* ------------------------------------------------------------ input */

  _bindInput() {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() };
      if (this.mode === 'pov') el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (this.mode === 'overview' && !this.drag) this._hover(e);
      if (!this.drag || this.mode !== 'pov' || this.tween) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      const k = ((this.camera.fov * Math.PI) / 180) / el.clientHeight;
      this.look.yaw += dx * k;
      this.look.pitch = THREE.MathUtils.clamp(this.look.pitch + dy * k, -1.45, 1.45);
      this.look.vy = dx * k * 60;
      this.look.vp = dy * k * 60;
      el.style.cursor = 'grabbing';
    });
    const end = (e) => {
      if (!this.drag) return;
      const moved = Math.hypot(e.clientX - this.drag.sx, e.clientY - this.drag.sy);
      if (moved < 6 && performance.now() - this.drag.t < 500) this._pick(e);
      if (performance.now() - this.drag.t > 80 && moved < 2) this.look.vy = this.look.vp = 0;
      this.drag = null;
      el.style.cursor = '';
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  _ray(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(p, this.camera);
    const targets = [this.seatMesh];
    if (this.mode === 'pov' && this.audienceOn) targets.push(this.people);
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    return hit && hit.instanceId != null ? this.theater.seats[hit.instanceId] : null;
  }

  _hover(e) {
    if (!this.seatMesh) return;
    const s = this._ray(e);
    this.renderer.domElement.style.cursor = s ? 'pointer' : '';
    this.onSeatHover?.(s, e);
  }

  _pick(e) {
    if (!this.theater || this.tween) return;
    const s = this._ray(e);
    if (s) this.onSeatPick?.(s.id);
  }

  /* ------------------------------------------------------------ loop */

  _resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    this._applyFov();
  }

  _frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const k = ease(tw.t);
      this.camera.position.lerpVectors(tw.fromPos, tw.toPos, k);
      // Arc upward while flying between seats for a cinematic move
      if (this.mode === 'pov') this.camera.position.y += Math.sin(Math.PI * k) * Math.min(3, tw.fromPos.distanceTo(tw.toPos) * 0.15);
      this.camera.quaternion.slerpQuaternions(tw.fromQ, tw.toQ, k);
      if (tw.t >= 1) {
        this.tween = null;
        tw.onDone?.();
      }
    } else if (this.mode === 'pov' && this.selected) {
      if (!this.drag) {
        this.look.yaw += this.look.vy * dt;
        this.look.pitch = THREE.MathUtils.clamp(this.look.pitch + this.look.vp * dt, -1.45, 1.45);
        const damp = Math.exp(-dt * 5);
        this.look.vy *= damp;
        this.look.vp *= damp;
      }
      this.camera.position.copy(this._eyeVec());
      this.camera.rotation.set(this.look.pitch, this.look.yaw, 0, 'YXZ');
      this.onLook?.(this.look);
    } else if (this.controls.enabled) {
      this.controls.update();
    }
    if (this.marker?.visible) {
      const s = 1 + Math.sin(performance.now() / 380) * 0.08;
      this.marker.children[0].scale.set(s, s, s);
    }
    this.composer.render();
  }
}

function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
