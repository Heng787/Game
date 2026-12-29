// Procedural moonlit-forest background. Exposes window.WWScene and fires 'wwscene-ready'.
import * as THREE from '/vendor/three/three.module.js';

const noop = () => {};
try { init(); }
catch (err) {
  console.warn('WWScene disabled:', err);
  document.getElementById('scene')?.remove();
  window.WWScene = { setMood: noop, setColors: noop, setQuality: noop };
}
window.dispatchEvent(new Event('wwscene-ready'));

function init() {
  const canvas = document.createElement('canvas');
  canvas.id = 'scene';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;display:block';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  document.body.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 250);
  const TARGET = new THREE.Vector3(0, 4.2, -10);
  const V = THREE.Vector3, C = THREE.Color;
  const TAU = Math.PI * 2;

  // Deterministic random so the forest looks the same on every load and resize.
  let seed = 7;
  const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const MOODS = {
    menu:  { fog: '#2b1a27', top: '#07050b', moon: '#e0492c', density: 0.026, hemi: 2.2, dir: 2.6, eyes: 4, z: 12,   y: 3.0 },
    lobby: { fog: '#2d1d29', top: '#08060d', moon: '#e25032', density: 0.025, hemi: 2.4, dir: 2.8, eyes: 3, z: 10.8, y: 2.9 },
    night: { fog: '#141526', top: '#030308', moon: '#c92f22', density: 0.029, hemi: 1.6, dir: 2.0, eyes: 8, z: 12,   y: 3.0 },
    day:   { fog: '#57523f', top: '#1d1f22', moon: '#d9c49a', density: 0.022, hemi: 3.0, dir: 3.0, eyes: 1, z: 12.4, y: 3.3 },
    over:  { fog: '#3d0f14', top: '#0c0204', moon: '#ff2a18', density: 0.028, hemi: 2.0, dir: 2.6, eyes: 6, z: 11.4, y: 2.8 },
  };
  let mood = MOODS.menu, moodName = 'menu';
  const user = { accent: null, fog: null, moon: null };

  const goal = { fog: new C(), top: new C(), moon: new C(), accent: new C('#8a2430') };
  const cur = { fog: new C(), top: new C(), moon: new C(), accent: new C(), density: mood.density, hemi: mood.hemi, dir: mood.dir, z: mood.z, y: mood.y };
  function retarget() {
    goal.fog.set(mood.fog); goal.top.set(mood.top); goal.moon.set(mood.moon);
    // User theme colours are blended in so each mood keeps its own character.
    if (user.fog) goal.fog.lerp(tmp.set(user.fog), moodName === 'day' || moodName === 'over' ? 0.2 : 0.5);
    if (user.moon) goal.moon.lerp(tmp.set(user.moon), moodName === 'day' ? 0.25 : 0.75);
    goal.accent.set(user.accent || '#8a2430');
  }
  const tmp = new C();
  retarget();
  cur.fog.copy(goal.fog); cur.top.copy(goal.top); cur.moon.copy(goal.moon); cur.accent.copy(goal.accent);

  scene.fog = new THREE.FogExp2(cur.fog, cur.density);
  const hemi = new THREE.HemisphereLight(0x8d8fb8, 0x1a1210, cur.hemi);
  const moonLight = new THREE.DirectionalLight(0xff8a70, cur.dir);
  const rim = new THREE.DirectionalLight(0x8a2430, 2.2);
  rim.position.set(-12, 6, 4);
  scene.add(hemi, moonLight, rim);

  function canvasTex(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function radial(g, x, y, r, stops) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(([o, c]) => gr.addColorStop(o, c));
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  const white = a => `rgba(255,255,255,${a})`;
  const softTex = canvasTex(128, g => radial(g, 64, 64, 64, [[0, white(1)], [0.4, white(0.45)], [1, white(0)]]));
  const haloTex = canvasTex(256, g => radial(g, 128, 128, 128, [[0, white(0.55)], [0.25, white(0.4)], [0.45, white(0.12)], [1, white(0)]]));
  const moonTex = canvasTex(512, (g, s) => {
    radial(g, s / 2, s / 2, s / 2, [[0, '#fff4ea'], [0.7, '#e9d3c4'], [1, '#a8847a']]);
    for (let i = 0; i < 14; i++) // maria
      radial(g, rnd(90, 420), rnd(90, 420), rnd(30, 95), [[0, 'rgba(90,50,50,.42)'], [1, 'rgba(90,50,50,0)']]);
    for (let i = 0; i < 160; i++) { // craters
      const a = rnd(0, TAU), d = Math.sqrt(rnd()) * 240, r = 2 + Math.pow(rnd(), 4) * 30;
      const x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d;
      radial(g, x, y, r, [[0, 'rgba(100,60,55,.35)'], [0.75, 'rgba(100,60,55,.25)'], [0.88, 'rgba(255,240,230,.4)'], [1, 'rgba(255,240,230,0)']]);
    }
  });

  // Sky dome: vertical gradient plus a glow around the moon.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { fog: { value: cur.fog }, top: { value: cur.top }, moon: { value: cur.moon }, dir: { value: new V(0, 0, -1) }, flash: { value: 0 } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 fog, top, moon, dir; uniform float flash; varying vec3 p;
      void main(){ vec3 d = normalize(p);
        vec3 c = mix(fog * 1.25, top, smoothstep(0.02, 0.5, d.y));
        float m = max(dot(d, dir), 0.0);
        c += moon * (pow(m, 24.0) * 0.16 + pow(m, 140.0) * 0.22);
        c += vec3(0.16, 0.18, 0.3) * flash * smoothstep(0.7, 1.0, dot(d, normalize(vec3(-0.6, 0.35, -0.7))));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -2;
  scene.add(sky);

  const moon = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({ map: moonTex, fog: false }));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(moon, halo);

  // Uneven ground.
  const groundY = (x, z) => Math.sin(x * 0.21) * Math.cos(z * 0.17) * 0.8 + Math.sin(x * 0.63 + z * 0.41) * 0.22 + Math.sin(z * 1.3 - x * 0.9) * 0.07 - 0.5;
  const groundGeo = new THREE.PlaneGeometry(220, 160, 160, 120).rotateX(-Math.PI / 2).translate(0, 0, -55);
  const gp = groundGeo.attributes.position;
  for (let i = 0; i < gp.count; i++) gp.setY(i, groundY(gp.getX(i), gp.getZ(i)) + rnd(-0.06, 0.06));
  groundGeo.computeVertexNormals();
  scene.add(new THREE.Mesh(groundGeo, new THREE.MeshLambertMaterial({ color: 0x2b2a2e })));

  // Gnarled trees: recursive tapered tubes merged into one geometry per variant.
  function treeGeometry() {
    const pos = [], idx = [];
    const up = new V(0, 1, 0), side = new V(), fwd = new V();
    function ring(c, d, r, sides) {
      side.crossVectors(d, Math.abs(d.y) > 0.9 ? fwd.set(1, 0, 0) : up).normalize();
      fwd.crossVectors(d, side);
      const start = pos.length / 3;
      for (let i = 0; i < sides; i++) {
        const a = i / sides * TAU, rr = r * rnd(0.8, 1.2);
        pos.push(c.x + (side.x * Math.cos(a) + fwd.x * Math.sin(a)) * rr,
                 c.y + (side.y * Math.cos(a) + fwd.y * Math.sin(a)) * rr,
                 c.z + (side.z * Math.cos(a) + fwd.z * Math.sin(a)) * rr);
      }
      return start;
    }
    function branch(origin, dir, len, rad, depth) {
      const sides = rad > 0.18 ? 7 : rad > 0.06 ? 5 : 3;
      const segs = depth > 2 ? 4 : 3;
      const p = origin.clone(), d = dir.clone();
      let prev = ring(p, d, depth === 5 ? rad * 1.7 : rad, sides);
      for (let s = 1; s <= segs; s++) {
        d.x += rnd(-0.3, 0.3); d.y += rnd(-0.16, 0.22); d.z += rnd(-0.3, 0.3); d.normalize();
        p.addScaledVector(d, len / segs);
        const r = rad * (1 - 0.45 * s / segs);
        const next = ring(p, d, depth === 0 && s === segs ? 0.004 : r, sides);
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides;
          idx.push(prev + i, prev + j, next + i, prev + j, next + j, next + i);
        }
        prev = next;
        if (depth > 0 && (s === segs || (s > 1 && rnd() < 0.55))) {
          const n = s === segs ? 2 : 1;
          for (let k = 0; k < n; k++) {
            const nd = new V(rnd(-1, 1), rnd(-0.25, 0.8), rnd(-1, 1)).normalize().addScaledVector(d, 0.8).normalize();
            branch(p, nd, len * rnd(0.55, 0.8), r * rnd(0.6, 0.75), depth - 1);
          }
        }
      }
    }
    branch(new V(0, -0.6, 0), new V(rnd(-0.15, 0.15), 1, rnd(-0.15, 0.15)).normalize(), rnd(3.6, 4.8), rnd(0.32, 0.46), 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  const barkMat = new THREE.MeshLambertMaterial({ color: 0x1d161a });
  const PER = 16;
  const trees = Array.from({ length: 6 }, () => {
    const m = new THREE.InstancedMesh(treeGeometry(), barkMat, PER);
    m.frustumCulled = false;
    scene.add(m);
    return m;
  });

  // Rock crag with the werewolf silhouette.
  const lair = new THREE.Group();
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x17131a, flatShading: true });
  function rock(x, y, z, sx, sy, sz) {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.22 * Math.sin(p.getX(i) * 7.1 + p.getY(i) * 4.3) * Math.cos(p.getZ(i) * 5.7);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, rockMat);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = rnd(0, TAU);
    lair.add(m);
  }
  rock(0.3, -1.3, -0.3, 3.4, 1.4, 1.8);
  rock(1.6, -3.8, -0.8, 4.2, 2.8, 2.4);
  rock(-0.2, -7, -1, 4.6, 4, 2.8);
  rock(1, -11, -1.5, 7, 5, 3.5);
  const WOLF = [-2.35,5.4, -1.55,4.5, -2.2,4.7, -1.35,3.95, -1.2,3.45, -1.5,3.0, -1.15,2.95, -1.35,2.45, -0.95,2.45, -1.45,1.6,
    -1.85,0.5, -2.35,0, -1.9,0.2, -1.85,-0.08, -1.57,0.2, -1.35,-0.05, -1.25,0.45, -0.75,1.55, -0.15,1.9, 0.3,1.55, -0.4,0.85,
    0.2,0.4, -0.3,0, 0.05,0.12, 0.2,-0.05, 0.45,0.12, 0.95,0, 0.9,0.45, 0.65,0.8, 1.45,1.25, 1.7,1.8, 2.4,1.5, 3.15,0.6,
    3.05,1.4, 3.5,1.4, 2.8,2.25, 1.85,2.5, 1.65,3.0, 2.05,3.3, 1.35,3.45, 1.55,3.95, 0.8,3.95, 0.75,4.45, 0.15,4.2,
    -0.15,4.55, -0.45,4.25, -0.3,5.25, -0.8,4.75, -0.85,5.45, -1.25,4.8, -1.65,4.95];
  const shape = new THREE.Shape();
  const outline = [];
  for (let i = 0; i < WOLF.length; i += 2) {
    shape[i ? 'lineTo' : 'moveTo'](WOLF[i], WOLF[i + 1]);
    outline.push(new V(WOLF[i], WOLF[i + 1], 0.27));
  }
  const wolf = new THREE.Group();
  wolf.add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: false }),
    new THREE.MeshBasicMaterial({ color: 0x030204, fog: false })));
  const rimLine = new THREE.LineBasicMaterial({ color: 0x8a2430, fog: false, transparent: true, opacity: 0.55 });
  wolf.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(outline), rimLine));
  const glowMat = (color) => new THREE.SpriteMaterial({ map: softTex, color, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const wolfEye = new THREE.Sprite(glowMat(0xffb020));
  wolfEye.position.set(-1.35, 4.6, 0.35); wolfEye.scale.set(0.42, 0.24, 1);
  wolf.add(wolfEye);
  wolf.position.set(0, -0.15, 0);
  lair.add(wolf);
  scene.add(lair);

  // Crooked gravestones.
  const slab = new THREE.Shape();
  slab.moveTo(-0.45, 0); slab.lineTo(-0.45, 1); slab.absarc(0, 1, 0.45, Math.PI, 0, true); slab.lineTo(0.45, 0);
  const cross = new THREE.Shape([[-0.12,0],[-0.12,0.95],[-0.5,0.95],[-0.5,1.2],[-0.12,1.2],[-0.12,1.65],[0.12,1.65],[0.12,1.2],[0.5,1.2],[0.5,0.95],[0.12,0.95],[0.12,0]].map(p => new THREE.Vector2(p[0], p[1])));
  const opts = { depth: 0.18, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 };
  const graveGeos = [new THREE.ExtrudeGeometry(slab, opts), new THREE.ExtrudeGeometry(cross, opts)];
  const graveMat = new THREE.MeshLambertMaterial({ color: 0x55535c, flatShading: true });
  const graves = Array.from({ length: 10 }, (_, i) => scene.add(new THREE.Mesh(graveGeos[i % 3 === 2 ? 1 : 0], graveMat)).children.at(-1));

  // Drifting mist.
  const mist = Array.from({ length: 28 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, transparent: true, depthWrite: false, opacity: rnd(0.07, 0.17) }));
    s.position.set(rnd(-30, 30), rnd(-0.2, 1.3), rnd(-38, 3));
    s.scale.set(rnd(9, 20), rnd(1.6, 3.6), 1);
    s.userData = { speed: rnd(0.12, 0.5) * (rnd() < 0.5 ? -1 : 1), y: s.position.y, phase: rnd(0, TAU) };
    scene.add(s);
    return s;
  });

  // Embers / ash.
  const EMBERS = 260;
  const ep = new Float32Array(EMBERS * 3);
  for (let i = 0; i < EMBERS; i++) ep.set([rnd(-20, 20), rnd(0, 13), rnd(-22, 8)], i * 3);
  const emberGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(ep, 3));
  const embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({ map: softTex, color: 0xff7a45, size: 0.11, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
  embers.frustumCulled = false;
  scene.add(embers);

  // Watching eyes.
  const eyes = Array.from({ length: 8 }, (_, i) => {
    const g = new THREE.Group(), mat = glowMat(i % 3 ? 0xffc23a : 0xff3a22);
    for (const x of [-0.17, 0.17]) {
      const s = new THREE.Sprite(mat);
      s.position.x = x; s.scale.set(0.27, 0.15, 1);
      g.add(s);
    }
    g.visible = false;
    scene.add(g);
    return { g, mat, t: -rnd(0, 7), life: 0, blink: 0 };
  });
  let halfTan = 0.5; // horizontal half-width per unit of depth
  function placeEyes(e) {
    const z = rnd(-18, 1), w = (12 - z) * halfTan;
    const x = (Math.random() < 0.5 ? -1 : 1) * w * rnd(0.55, 0.92);
    e.g.position.set(x, groundY(x, z) + rnd(0.7, 2.4), z);
    e.life = rnd(3, 8); e.blink = rnd(1, 2.5); e.t = 0;
  }

  // Layout depends on aspect ratio: moon, wolf, trees and graves stay on screen.
  const ray = new V(), eye = new V(0, 3, 12), dummy = new THREE.Object3D();
  let quality = 'high';
  function layout() {
    const w = window.innerWidth, h = window.innerHeight || 1, aspect = w / h, tall = aspect < 0.9;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1 : 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    camera.fov = tall ? 70 : 55;
    camera.updateProjectionMatrix();
    halfTan = Math.tan(camera.fov * Math.PI / 360) * aspect;
    camera.position.copy(eye); camera.lookAt(TARGET); camera.updateMatrixWorld();

    ray.set(tall ? 0.34 : 0.58, tall ? 0.64 : 0.46, 0.5).unproject(camera).sub(eye).normalize();
    const s = THREE.MathUtils.clamp(halfTan * 1.7, 0.52, 1);
    moon.position.copy(eye).addScaledVector(ray, 70); moon.scale.setScalar(9 * s); moon.lookAt(eye);
    halo.position.copy(eye).addScaledVector(ray, 68); halo.scale.setScalar(44 * s);
    sky.material.uniforms.dir.value.copy(moon.position).normalize();
    moonLight.position.copy(moon.position).add(dummy.position.set(0, 10, 20));
    lair.position.copy(eye).addScaledVector(ray, 24); lair.position.y -= 2.5 * s;
    lair.scale.setScalar(s);

    seed = 99;
    const moonSlope = ray.x / -ray.z;
    trees.forEach((mesh, v) => {
      for (let i = 0; i < PER; i++) {
        const n = i * 6 + v, side = n % 2 ? 1 : -1;
        let x, z, k = rnd(0.75, 1.35);
        if (n < 4) { // framing trees near the camera
          z = n < 2 ? -0.5 : -6; x = side * (12 - z) * halfTan * (n < 2 ? 0.93 : 0.7); k = rnd(1.1, 1.4);
        } else {
          z = rnd(-52, -4);
          x = side * rnd(Math.max(3, (12 - z) * halfTan * 0.3), (12 - z) * halfTan * 1.25 + 4);
          // Keep the sight line to the wolf clear, and thin it towards the moon.
          const off = Math.abs(x - (12 - z) * moonSlope);
          if (off < (z > -16 ? 5 * s + 1 : 3.5 * s)) { x += (x < (12 - z) * moonSlope ? -1 : 1) * 6 * s; k *= 0.7; }
        }
        dummy.position.set(x, groundY(x, z), z);
        dummy.rotation.set(rnd(-0.08, 0.08), rnd(0, TAU), rnd(-0.1, 0.1));
        dummy.scale.setScalar(k);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    graves.forEach((g, i) => {
      const z = rnd(-13, 1), x = (i % 2 ? 1 : -1) * (12 - z) * halfTan * rnd(0.45, 0.92);
      g.position.set(x, groundY(x, z) - 0.12, z);
      g.rotation.set(rnd(-0.18, 0.12), rnd(-0.5, 0.5), rnd(-0.26, 0.26));
      g.scale.setScalar(rnd(0.75, 1.25));
    });
    for (const e of eyes) { e.g.visible = false; e.t = -rnd(0.5, 5); }
  }

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = { x: 0, y: 0 }, para = { x: 0, y: 0 };
  window.addEventListener('pointermove', ev => {
    pointer.x = ev.clientX / window.innerWidth * 2 - 1;
    pointer.y = ev.clientY / window.innerHeight * 2 - 1;
  }, { passive: true });

  let raf = 0, last = 0, time = 0, flashAt = 14, lost = false, paused = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const still = calm.matches;
    const gap = still ? 100 : quality === 'low' ? 32 : 0;
    if (now - last < gap) return;
    const dt = Math.min((now - last) / 1000 || 0.016, 0.1);
    last = now; time += dt;

    const k = 1 - Math.exp(-dt * 1.4);
    cur.fog.lerp(goal.fog, k); cur.top.lerp(goal.top, k); cur.moon.lerp(goal.moon, k); cur.accent.lerp(goal.accent, k);
    for (const key of ['density', 'hemi', 'dir', 'z', 'y']) cur[key] += (mood[key] - cur[key]) * k;

    let flash = 0;
    if (!still && time > flashAt) {
      const p = (time - flashAt) / 1.6; // one slow swell, no strobing
      if (p >= 1) flashAt = time + 14 + Math.random() * 22;
      else flash = Math.pow(Math.sin(p * Math.PI), 2);
    }
    scene.fog.color.copy(cur.fog); scene.fog.density = cur.density;
    hemi.intensity = cur.hemi + flash * 1.6;
    moonLight.intensity = cur.dir;
    moonLight.color.copy(cur.moon).lerp(tmp.set(0xb8c0e0), 0.35);
    rim.color.copy(cur.accent); rimLine.color.copy(cur.accent).lerp(cur.moon, 0.5);
    moon.material.color.copy(cur.moon); halo.material.color.copy(cur.moon);
    sky.material.uniforms.flash.value = flash;

    para.x += ((still ? 0 : pointer.x) - para.x) * Math.min(1, dt * 2);
    para.y += ((still ? 0 : pointer.y) - para.y) * Math.min(1, dt * 2);
    const sway = still ? 0 : 1;
    camera.position.set(
      para.x * 0.7 + Math.sin(time * 0.13) * 0.3 * sway,
      cur.y - para.y * 0.3 + Math.sin(time * 0.21) * 0.1 * sway,
      cur.z);
    camera.lookAt(TARGET);
    sky.position.copy(camera.position);

    wolf.scale.y = 1 + Math.sin(time * 1.5) * 0.014 * sway;
    wolf.scale.x = 1 + Math.sin(time * 1.5) * 0.005 * sway;

    for (const s of mist) {
      const u = s.userData;
      s.position.x += u.speed * dt;
      if (Math.abs(s.position.x) > 34) s.position.x = -Math.sign(s.position.x) * 34;
      s.position.y = u.y + Math.sin(time * 0.3 + u.phase) * 0.25;
      s.material.color.copy(cur.fog).lerp(tmp.set(0x9c94ac), 0.3);
    }
    for (let i = 0; i < EMBERS; i++) {
      const j = i * 3;
      ep[j] += Math.sin(time * 0.6 + i) * 0.25 * dt;
      ep[j + 1] += (0.15 + (i % 7) * 0.04) * dt;
      if (ep[j + 1] > 13) ep[j + 1] = 0;
    }
    emberGeo.attributes.position.needsUpdate = true;

    for (let i = 0; i < eyes.length; i++) {
      const e = eyes[i];
      e.t += dt;
      if (!e.g.visible) {
        if (e.t < 0 || i >= mood.eyes) continue;
        placeEyes(e); e.g.visible = true;
      }
      let a = Math.min(1, e.t / 1.2, Math.max(0, e.life - e.t) / 0.25);
      if (e.t > e.blink && e.t < e.blink + 0.13) a = 0;
      else if (e.t >= e.blink + 0.13) e.blink += 1.5 + Math.random() * 3;
      e.mat.opacity = a;
      if (e.t > e.life) { e.g.visible = false; e.t = -(2 + Math.random() * 7); }
    }
    renderer.render(scene, camera);
  }

  function run() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (quality !== 'off' && !document.hidden && !lost && !paused) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function applyQuality() {
    const low = quality === 'low';
    canvas.style.display = quality === 'off' ? 'none' : 'block';
    for (const t of trees) t.count = low ? 9 : PER;
    mist.forEach((s, i) => { s.visible = !low || i < 14; });
    emberGeo.setDrawRange(0, low ? 80 : EMBERS);
    layout();
    run();
  }

  let resizeQueued = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeQueued);
    resizeQueued = setTimeout(() => { layout(); if (quality !== 'off' && !lost) renderer.render(scene, camera); }, 120);
  });
  document.addEventListener('visibilitychange', run);
  canvas.addEventListener('webglcontextlost', ev => { ev.preventDefault(); lost = true; run(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; applyQuality(); });

  window.WWScene = {
    setPaused(on) { paused = !!on; run(); },
    setMood(name) {
      if (!MOODS[name]) return;
      moodName = name; mood = MOODS[name]; retarget();
    },
    setColors(colors = {}) {
      for (const key of ['accent', 'fog', 'moon'])
        if (key in colors) user[key] = /^#([0-9a-f]{3}){1,2}$/i.test(colors[key]) ? colors[key] : null;
      retarget();
    },
    setQuality(q) {
      if (q !== 'high' && q !== 'low' && q !== 'off') return;
      quality = q; applyQuality();
    },
  };
  applyQuality();
}
