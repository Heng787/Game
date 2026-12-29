// Sky dome, sun or moon, fog and shadows for each time of day.
import * as THREE from '/vendor/three/three.module.js';

export const TIMES = {
  day: { label: 'Day', night: 0, top: 0x3f77b5, low: 0xc3d3da, glow: 0xfff0cf, sun: 0xfff1d8, power: 3.3, dir: [0.55, 0.75, 0.42], hemi: [0xbfd6ea, 0x5d5a40, 1.25], fog: 0xb4c4cb, density: 0.0034, stars: 0, exposure: 0.95 },
  dusk: { label: 'Dusk', night: 0.65, top: 0x27304f, low: 0xc56a3f, glow: 0xff9a4d, sun: 0xffa766, power: 2.7, dir: [-0.78, 0.36, 0.5], hemi: [0x949cc4, 0x64503f, 2.3], fog: 0x6d5458, density: 0.0052, stars: 0.35, exposure: 1.05 },
  night: { label: 'Night', night: 1, top: 0x070c1c, low: 0x1d2a42, glow: 0x7f96c8, sun: 0xa3b8ea, power: 1.15, dir: [0.5, 0.62, -0.6], hemi: [0x4a5f92, 0x232631, 1.7], fog: 0x121a2b, density: 0.0078, stars: 1, exposure: 1.15 },
};

export function createSky(scene, renderer, quality) {
  const uniforms = {
    top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, glow: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, stars: { value: 0 }, night: { value: 0 }, time: { value: 0 },
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 40, 24), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 top, low, glow, sunDir; uniform float stars, night, time; varying vec3 d;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fb(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a*n(p); p = p*2.03 + 7.1; a *= 0.5; } return v; }
      void main(){
        vec3 v = normalize(d); float up = max(v.y, 0.0);
        vec3 c = mix(low, top, pow(smoothstep(0.0, 0.62, up), 0.7));
        float s = max(dot(v, sunDir), 0.0);
        c += glow * (pow(s, 7.0) * 0.32 + pow(s, 90.0) * 0.45) * mix(1.0, 0.45, night * step(0.9, night));
        if (stars > 0.01 && up > 0.02) {
          vec2 g = vec2(atan(v.z, v.x) * 90.0, asin(v.y) * 100.0); vec2 id = floor(g); float r = h(id);
          vec2 o = vec2(h(id + 3.1), h(id + 8.7)) * 0.6 + 0.2;
          float tw = 0.7 + 0.3 * sin(time * 1.6 + r * 90.0);
          c += vec3(0.85, 0.9, 1.0) * step(0.965, r) * smoothstep(0.16, 0.0, length(fract(g) - o)) * stars * tw * smoothstep(0.02, 0.3, up);
        }
        float disc = smoothstep(night > 0.9 ? 0.99905 : 0.99935, night > 0.9 ? 0.9992 : 0.9996, s);
        float crater = night > 0.9 ? 0.72 + 0.4 * fb(v.xy * 55.0) : 1.6;
        c = mix(c, mix(glow, vec3(1.0), 0.55) * crater, disc);
        if (up > 0.015) {
          vec2 p = v.xz / (up + 0.18) * 1.15 + time * 0.004;
          float cl = smoothstep(0.5, 0.86, fb(p)) * smoothstep(0.015, 0.22, up);
          vec3 cc = mix(mix(low, top, 0.35) * 0.75, mix(glow, vec3(1.0), 0.35), 0.25 + 0.6 * pow(s, 3.0) + 0.35 * (1.0 - night));
          c = mix(c, cc, cl * mix(0.75, 0.4, night));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);

  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  const size = quality === 'high' ? 2048 : 1024;
  const span = quality === 'high' ? 48 : 34;
  sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 260 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  const hemi = new THREE.HemisphereLight();
  scene.add(sun, sun.target, hemi);
  scene.fog = new THREE.FogExp2(0, 0.005);

  const step = (span * 2) / size * 8;
  const dir = uniforms.sunDir.value;
  return {
    set(key) {
      const t = TIMES[key];
      uniforms.top.value.set(t.top); uniforms.low.value.set(t.low); uniforms.glow.value.set(t.glow);
      uniforms.stars.value = t.stars; uniforms.night.value = t.night;
      dir.set(...t.dir).normalize();
      sun.color.set(t.sun); sun.intensity = t.power;
      hemi.color.set(t.hemi[0]); hemi.groundColor.set(t.hemi[1]); hemi.intensity = t.hemi[2];
      scene.fog.color.set(t.fog); scene.fog.density = t.density;
      renderer.toneMappingExposure = t.exposure;
    },
    /** Move part of the way (k, 0..1) from the light of now to another time of day. */
    mix(key, k) {
      const t = TIMES[key], u = uniforms, go = (a, b) => a + (b - a) * k, tint = (c, hex) => c.lerp(new THREE.Color(hex), k);
      tint(u.top.value, t.top); tint(u.low.value, t.low); tint(u.glow.value, t.glow);
      u.stars.value = go(u.stars.value, t.stars); u.night.value = go(u.night.value, t.night);
      dir.lerp(new THREE.Vector3(...t.dir).normalize(), k).normalize();
      tint(sun.color, t.sun); sun.intensity = go(sun.intensity, t.power);
      tint(hemi.color, t.hemi[0]); tint(hemi.groundColor, t.hemi[1]); hemi.intensity = go(hemi.intensity, t.hemi[2]);
      tint(scene.fog.color, t.fog); scene.fog.density = go(scene.fog.density, t.density);
      renderer.toneMappingExposure = go(renderer.toneMappingExposure, t.exposure);
    },
    setShadows(on) { sun.castShadow = on; },
    update(time, cam) {
      uniforms.time.value = time;
      dome.position.copy(cam);
      // Shadows follow the player in whole steps, so their edges don't shimmer.
      sun.target.position.set(Math.round(cam.x / step) * step, Math.round(cam.y / step) * step, Math.round(cam.z / step) * step);
      sun.position.copy(sun.target.position).addScaledVector(dir, 130);
    },
  };
}
