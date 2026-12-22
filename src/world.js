// Turns a road path into scenery: sky, terrain, road, rails, props. All textures are painted at runtime.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STEP, ROAD, WALL, rng, noise, fbm, smooth, clamp, lerp, sample } from './sim.js';

const AZ = [.83, -.56]; // sun azimuth (x, z), shared by every stage so the fog glow can be a constant
export const THEMES = {
  coast: { elev: .2, sun: 0xffb673, sunI: 4.6, hemi: [0xd8c4cf, 0x7a6248, 1.5], fog: 0xe0a184, fogD: .00052, top: 0x2b4f8c, mid: 0xc98f92, glow: 0xffa04d, ridge: 0x8d6a78, ridgeH: .1, cloud: .55, env: .95, exposure: .95 },
  pass: { elev: .62, sun: 0xfff1d8, sunI: 4.4, hemi: [0xd2e0f2, 0x7c8078, 2.0], fog: 0xaec6de, fogD: .0006, top: 0x1d56a8, mid: 0x86b3de, glow: 0xfff3da, ridge: 0x8ba6c4, ridgeH: .24, cloud: .5, tint: [1.05, 1, .93], env: 1.05, exposure: .95 },
  city: { elev: .55, sun: 0x8fa8ff, sunI: .55, hemi: [0x5868a8, 0x4a3040, 1.6], fog: 0x1a1830, fogD: .0014, top: 0x04050c, mid: 0x15152c, glow: 0x5a2c58, ridge: 0x0d0e1c, ridgeH: .07, cloud: .35, env: 1.5, exposure: 1.2, night: true },
};
// Fog that warms up toward the sun.
THREE.ShaderChunk.fog_pars_vertex = THREE.ShaderChunk.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogV;');
THREE.ShaderChunk.fog_vertex = THREE.ShaderChunk.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = length(mvPosition.xyz); vFogV = mvPosition.xyz;');
THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogV;');
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('mix( gl_FragColor.rgb, fogColor, fogFactor )', `mix( gl_FragColor.rgb, fogColor * (1. + vec3(.55,.3,.08) * pow(max(0., dot(normalize(vFogV), normalize((viewMatrix * vec4(${AZ[0]}, .08, ${AZ[1]}, 0.)).xyz))), 6.)), fogFactor )`);

function canvas(w, h, draw, opt = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = opt.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.anisotropy = 16; if (!opt.data) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function speckle(x, w, h, n, R, f) { for (let i = 0; i < n; i++) { x.fillStyle = f(R()); const s = 1 + R() * 2; x.fillRect(R() * w, R() * h, s, s); } }
function roadTexture(st, R, oneWay) { // 1024 px across the road = 2 * ROAD metres; 20 m long
  return canvas(1024, 1024, (x, w, h) => {
    const px = m => (m + ROAD) / (2 * ROAD) * w, city = st.id === 'city';
    x.fillStyle = city ? '#34363c' : st.id === 'pass' ? '#54565a' : '#4b4847'; x.fillRect(0, 0, w, h);
    speckle(x, w, h, 60000, R, r => r < .5 ? `rgba(0,0,0,${r * .3})` : `rgba(255,255,255,${(r - .5) * .22})`);
    x.filter = 'blur(12px)'; for (const l of [-5.3, -1.8, 1.8, 5.3]) for (const o of [-.75, .75]) { x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(px(l + o - .22), -20, .44 / 16.8 * w, h + 40); }
    x.fillStyle = 'rgba(110,95,75,.35)'; x.fillRect(-10, -20, px(-7.7), h + 40); x.fillRect(px(7.7), -20, 80, h + 40); x.filter = 'none';
    x.strokeStyle = 'rgba(12,12,12,.55)'; x.lineWidth = 3; for (let i = 0; i < 7; i++) { let a = R() * w, b = R() * h; x.beginPath(); x.moveTo(a, b); for (let j = 0; j < 14; j++) x.lineTo(a += (R() - .5) * 46, b += R() * 26); x.stroke(); }
    const line = (m, wd, col, y0 = 0, y1 = h) => { x.fillStyle = col; x.fillRect(px(m) - wd / 16.8 * w / 2, y0, wd / 16.8 * w, y1 - y0); };
    if (oneWay) for (const o of [0, .5]) line(0, .14, '#cfcdc4', h * o, h * (o + .2)); else { line(-.16, .13, '#d59a1c'); line(.16, .13, '#d59a1c'); } for (const s of [-1, 1]) { line(s * 7.25, .15, oneWay && s < 0 ? '#d59a1c' : '#cfcdc4'); for (const o of [0, .5]) line(s * 3.55, .13, '#cfcdc4', h * o, h * (o + .2)); }
    speckle(x, w, h, 9000, R, r => `rgba(60,58,56,${r * .5})`);
  });
}
const grain = R => canvas(512, 512, (x, w, h) => { const im = x.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const u = i / w * 16, v = j / h * 16, bl = smooth(.7, 1, i / w), bm = smooth(.7, 1, j / h); const f = (a, b) => fbm(a, b, 5); let q = lerp(lerp(f(u, v), f(u - 16, v), bl), lerp(f(u, v - 16), f(u - 16, v - 16), bl), bm); q = clamp(130 + q * 120 + (R() - .5) * 34, 0, 255); const o = (j * w + i) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = q; im.data[o + 3] = 255; } x.putImageData(im, 0, 0); });

function sky(T, sun) {
  const c = h => new THREE.Color(h);
  return new THREE.Mesh(new THREE.SphereGeometry(3500, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: c(T.top) }, mid: { value: c(T.mid) }, hor: { value: c(T.fog) }, glow: { value: c(T.glow) }, ridge: { value: c(T.ridge) }, sun: { value: sun }, rh: { value: T.ridgeH }, cl: { value: T.cloud }, night: { value: T.night ? 1 : 0 }, t: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: `varying vec3 d; uniform vec3 top,mid,hor,glow,ridge,sun; uniform float rh,cl,night,t;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
      float fb(vec2 p){ float a=.5,r=0.; for(int i=0;i<6;i++){ r+=a*n(p); p=p*2.03+17.; a*=.5; } return r; }
      void main(){ vec3 v=normalize(d); float y=v.y, sd=max(0.,dot(v,sun)); vec2 az=normalize(v.xz);
        vec3 c=mix(hor,mid,smoothstep(0.,.2,y)); c=mix(c,top,smoothstep(.1,.75,y));
        float az2=max(0.,dot(az,normalize(sun.xz)));
        c*=1.+vec3(.55,.3,.08)*pow(az2,6.)*smoothstep(.35,-.02,y);
        c+=glow*(pow(sd,8.)*.35+pow(sd,90.)*.9);
        if(y>.01){ vec2 q=v.xz/(y+.13)*1.1; float f=fb(q+t*.004), e=fb(q+sun.xz*.12+t*.004); float m=smoothstep(.5-cl*.12,.78,f)*smoothstep(.01,.16,y); vec3 cc=mix(hor*1.25+glow*(.25+pow(sd,3.)*.9), mid*.55, clamp((e-.38)*2.3,0.,1.)); c=mix(c,cc,m*.88); }
        c+=night*smoothstep(.9975,1.,h(floor(v.xy*330.)+floor(v.z*330.)*vec2(17.3,41.7)))*smoothstep(.1,.5,y)*.7;
        c+=(night>.5?vec3(1.6,1.8,2.3):vec3(9.,7.,4.5))*smoothstep(.99965,.9998,sd);
        for(int i=0;i<2;i++){ float fi=float(i); float r=rh*(1.-.42*fi)*(fb(az*(4.+fi*3.)+fi*9.)*1.7-.25); r*=mix(1.,smoothstep(.45,-.1,az.x),step(rh,.15)*(1.-night)); float k=smoothstep(r+.0016,r-.0016,y); vec3 rc=mix(ridge,hor,.62-.3*fi); if(rh>.2) rc=mix(rc,vec3(.86,.92,1.),smoothstep(.09,.17,y+fb(v.xz*40.)*.05-.02)*.6*(1.-.5*fi)); c=mix(c,mix(rc,hor,smoothstep(.05,-.01,y)),k*step(.004,r)); }
        gl_FragColor=vec4(c,1.); }`,
  }));
}
function ocean(T, sun) {
  const m = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, sun: { value: sun }, deep: { value: new THREE.Color(0x0a3140) }, hor: { value: new THREE.Color(T.fog) }, mid: { value: new THREE.Color(T.mid) }, sc: { value: new THREE.Color(T.sun) }, fd: { value: T.fogD } },
    vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: `varying vec3 w; uniform float t,fd; uniform vec3 sun,deep,hor,mid,sc;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
      float H(vec2 p){ return n(p*.05+t*.25)*2.2+n(p*.17-t*.5)*.8+n(p*.6+t*.9)*.22; }
      void main(){ vec3 V=cameraPosition-w; float D=length(V); V/=D; float e=.4+D*.004; float a=H(w.xz),b=H(w.xz+vec2(e,0)),c=H(w.xz+vec2(0,e)); vec3 N=normalize(vec3((a-b)/e*.55,1.,(a-c)/e*.55));
        float F=.03+.97*pow(1.-max(0.,dot(N,V)),5.); vec3 R=reflect(-V,N); vec3 S=mix(hor,mid,smoothstep(0.,.4,R.y)); vec3 col=mix(deep*(.7+a*.2),S,min(1.,F));
        col+=sc*pow(max(0.,dot(R,sun)),180.)*7.; col+=sc*pow(max(0.,dot(R,normalize(sun+vec3(0,.12,0)))),14.)*.25;
        vec3 fc=hor*(1.+vec3(.55,.3,.08)*pow(max(0.,dot(-V,normalize(vec3(${AZ[0]},.08,${AZ[1]})))),6.)); gl_FragColor=vec4(mix(col,fc,1.-exp(-fd*fd*D*D*.55)),1.); }`,
  });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), m); o.frustumCulled = false; return o;
}

// ---- art baked by blender/nature.py ----
const tl = new THREE.TextureLoader(), [plantT, rockT, turfT, tarT] = await Promise.all(['plants', 'rock', 'turf', 'asphalt'].map(f => tl.loadAsync(new URL(`../models/${f}.png`, import.meta.url).href)));
plantT.colorSpace = THREE.SRGBColorSpace; for (const t of [rockT, turfT, tarT]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
// Relief textures hold brightness in R and the normal in GB; bump() tilts the shading normal using the uv's own direction on screen.
const BUMP = 'vec3 bump(vec3 N, vec2 n, vec2 uv, vec3 P){ vec3 px=dFdx(P), py=dFdy(P), a=cross(py,N), b=cross(N,px); vec2 ux=dFdx(uv), uy=dFdy(uv); vec3 T=a*ux.x+b*uy.x, B=a*ux.y+b*uy.y; float d=max(dot(T,T),dot(B,B)); return normalize(N+(T*n.x+B*n.y)*(d==0.?0.:inversesqrt(d))); }\n';
const relief = (m, key, uni, vs, map, normal) => { m.customProgramCacheKey = () => key; m.onBeforeCompile = s => {
  for (const k in uni) s.uniforms[k] = { value: uni[k] };
  if (vs) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float k; varying float vK; varying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = k; vG = uv;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (vs ? 'varying float vK; varying vec2 vG;' : '') + Object.keys(uni).map(k => `uniform sampler2D ${k};`).join('') + BUMP).replace('#include <map_fragment>', map).replace('#include <normal_fragment_maps>', normal);
}; return m; };
const landMat = c => relief(new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color().setScalar(c) }), 'land', { rockT, turfT }, true,
  `vec3 rA=texture2D(rockT,vG*1.9).rgb, tA=texture2D(turfT,vG*4.7).rgb; float mR=texture2D(rockT,vG*.31).r, mT=texture2D(turfT,vG*.53).r, kk=smoothstep(.25,.75,vK+(rA.r-.5)*.9);
   diffuseColor.rgb*=mix((.25+1.5*tA.r)*(.45+1.1*mT),(.2+1.6*rA.r)*(.4+1.2*mR),kk);`,
  'normal=bump(normal,mix((tA.gb-.5)*1.5,(rA.gb-.5)*2.3,kk),vG,-vViewPosition);');
const leafMat = () => { const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: plantT, alphaTest: .42, alphaToCoverage: true, side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;'); }; return m; }; // both sides of a leaf card shade like the crown they belong to
// Plants are a trunk plus cards. card(centre-line start, direction, width axis, length, width, atlas cell, dark-to-light colours, normal)
const CELL = { fir: [0, .5, .5, 1], leaf: [.5, .5, 1, 1], tuft: [0, 0, .5, .5], scrub: [.5, .042, .958, .5] };
function plant() {
  const P = [], N = [], U = [], C = [], v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const o = { v3, card(p, d, w, L, W, cell, c0, c1, nrm) { const [u0, v0, u1, v1] = CELL[cell], q = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([a, b]) => ({ p: p.clone().addScaledVector(w, a * W / 2).addScaledVector(d, b * L), u: [a < 0 ? u0 : u1, b ? v1 : v0], c: b ? c1 : c0 })); for (const i of [0, 1, 2, 0, 2, 3]) { const e = q[i]; P.push(...e.p); N.push(...(typeof nrm === 'function' ? nrm(e.p) : nrm)); U.push(...e.u); C.push(e.c.r, e.c.g, e.c.b); } return o; },
    trunk(r0, r1, h, hex, lean = 0) { const g = new THREE.CylinderGeometry(r1, r0, h, 7, 1, true).rotateZ(lean).translate(-Math.sin(lean) * h / 2, h / 2, 0).toNonIndexed(), c = new THREE.Color(hex); P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) { U.push(.99, .01); C.push(c.r, c.g, c.b); } return o; },
    done() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); return g; } };
  return o;
}
const col3 = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
function firTree(R, lo, snow) {
  const o = plant().trunk(.13, .03, 8.6, 0x5a4a38), n = lo ? 8 : 17, hi = col3(snow ? 0x7f9a86 : 0x4f7a3c);
  for (let i = 0; i < n; i++) { const t = i / (n - 1), y = 1.1 + t * 7.3, L = (2.5 * (1 - t) ** .85 + .4) * (lo ? 1.12 : 1), c = lo ? 4 : 7 - (t * 3 | 0), a0 = i * 2.4;
    for (let j = 0; j < c; j++) { const a = a0 + (j + R() * .5) / c * 6.283, dr = -.34 + t * .75 + R() * .16, d = o.v3(Math.cos(a) * Math.cos(dr), Math.sin(dr), Math.sin(a) * Math.cos(dr)), s = o.v3(-Math.sin(a), 0, Math.cos(a)), up = s.clone().cross(d), roll = (j % 2 ? 1 : -1) * (.45 + R() * .35), k = .8 + R() * .4;
      o.card(o.v3(0, y + .2, 0), d, s.multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll)), L * (.9 + R() * .25), L * (lo ? 1.35 : 1.15), 'fir', hi.clone().multiplyScalar(.38 * k), hi.clone().multiplyScalar(1.1 * k), [d.x * .7, .65, d.z * .7]); } }
  for (const a of [0, 1.57]) o.card(o.v3(0, 7.7, 0), o.v3(0, 1, 0), o.v3(Math.cos(a), 0, Math.sin(a)), 1.9, 1.3, 'fir', hi.clone().multiplyScalar(.6), hi, [0, 1, 0]);
  return o.done();
}
function leafy(R, o, blobs, per, cell, hi, size = 1.7) { // clumps of leaf cards around blob centres
  for (const [x, y, z, r, sq = 1] of blobs) for (let i = 0; i < per; i++) {
    const a = i * 2.4 + R(), e = 1 - 2 * (i + .5) / per, h = Math.sqrt(1 - e * e), c = o.v3(x + Math.cos(a) * h * r * .6, y + e * r * .55 * sq, z + Math.sin(a) * h * r * .6), f = R() * 6.283, tl = (R() - .5) * 1.1, d = o.v3(Math.sin(tl) * Math.cos(f), Math.cos(tl), Math.sin(tl) * Math.sin(f)), w = o.v3(-Math.sin(f + 1.2), 0, Math.cos(f + 1.2)), L = r * size * (.85 + R() * .3), k = (.8 + R() * .4) * (.75 + .25 * e);
    o.card(c.addScaledVector(d, -L / 2), d, w, L, L * 1.1, cell, col3(hi, k * .5), col3(hi, k * 1.15), p => { const n = o.v3(p.x - x, (p.y - y) + r * .55, p.z - z).normalize(); return [n.x, n.y, n.z]; }); }
  return o;
}
const tuftG = (R, hex) => { const o = plant(); for (let i = 0; i < 3; i++) { const a = i * 1.05 + R() * .3; o.card(o.v3(Math.cos(i * 2) * .1, -.03, Math.sin(i * 2) * .1), o.v3(0, 1, 0), o.v3(Math.cos(a), 0, Math.sin(a)), .95, 1.25, 'tuft', col3(hex, .75), col3(hex, 1.5), [0, 1, 0]); } return o.done(); };
const stone = (R, hex, top) => { const g = lump(1.4, 4, R, hex, top, .72), p = g.attributes.position, uv = [], k = []; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = 1 + .16 * (fbm(x * 2 + 20, y * 2 + z * 1.6 + 20, 4) - .5); p.setXYZ(i, x * q, y * q, z * q); uv.push((x + z * .8) / 6, (y + z * .3) / 6); k.push(1); } g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 1)); return g; };

// ---- prop geometry (vertex-coloured, one material) ----
const tint = (g, hex, top) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const p = g.attributes.position, c = new THREE.Color(hex), d = new THREE.Color(top ?? hex), a = []; g.computeBoundingBox(); const b = g.boundingBox; for (let i = 0; i < p.count; i++) { const q = c.clone().lerp(d, (p.getY(i) - b.min.y) / (b.max.y - b.min.y || 1)); a.push(q.r, q.g, q.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); return g; };
const bx = (w, h, d, x, y, z, c, t) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c, t);
function lump(r, det, R, c, t, sq = 1) { const g = new THREE.IcosahedronGeometry(r, det), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = .72 + .56 * noise(x * 2.1 / r + 9 + r, y * 2.1 / r + z * 1.7 / r + 20); p.setXYZ(i, x * q, y * q * sq, z * q); } g.computeVertexNormals(); return tint(g, c, t); }
function propGeos(st, R) {
  if (st.id === 'coast') { // umbrella pines, cypresses, dry scrub
    const pineT = lo => leafy(R, plant().trunk(.3, .14, 5, 0x5a4232, .08), [[-.4, 5.3, 0, 1.9, .5], [1.3, 5, .7, 1.5, .5], [-1.9, 4.9, -.5, 1.4, .5], [.2, 5, -1.5, 1.4, .5], [-.4, 4.9, 1.6, 1.3, .5]], lo ? 4 : 11, 'leaf', 0x55762f, lo ? 2.3 : 1.45).done();
    const cyp = lo => leafy(R, plant().trunk(.16, .1, 1.5, 0x4a3a2c), Array.from({ length: lo ? 5 : 9 }, (_, i, n = lo ? 4 : 8) => [0, 1.2 + i / n * 6.6, 0, .95 * Math.sin(.55 + i / n * 2.3) + .1, 1.3]), lo ? 3 : 6, 'scrub', 0x38552a, 2.1).done();
    return { tree: pineT(0), tall: cyp(0), bush: leafy(R, plant(), [[0, .45, 0, .95, .7], [.7, .3, .3, .6, .7]], 6, 'scrub', 0xaaa058, 1.8).done(), rock: stone(R, 0x6a5748, 0xa8937c), grass: tuftG(R, 0xb79a4c), lo: { tree: pineT(1), tall: cyp(1) } };
  }
  if (st.id === 'pass') return { tree: firTree(R, 0), tall: firTree(R, 0, 1), bush: leafy(R, plant(), [[0, .45, 0, .95, .7], [.7, .3, .3, .6, .7]], 6, 'leaf', 0x6c8c44, 1.7).done(), rock: stone(R, 0x585c60, 0xaab0b6), grass: tuftG(R, 0x6f8c40), lo: { tree: firTree(R, 1), tall: firTree(R, 1, 1) } };
  return { bush: lump(1, 1, R, 0x0c1410, 0x1a2a20, .7) };
}

export function buildWorld(st, p, oneWay) {
  const T = THEMES[st.id], R = rng(st.seed + 5), root = new THREE.Group(), trash = [], city = st.id === 'city', coast = st.id === 'coast', pass = st.id === 'pass';
  const sun = new THREE.Vector3(AZ[0], T.elev, AZ[1]).normalize(), own = o => (trash.push(o), o);
  const dome = sky(T, sun); dome.frustumCulled = false; dome.renderOrder = 10; root.add(dome); own(dome.geometry); own(dome.material);
  let sea; if (coast) { sea = ocean(T, sun); root.add(sea); own(sea.geometry); own(sea.material); }
  const n = p.n, CH = 40, chunks = [];
  for (let c = 0; c * CH < n - 1; c++) { const g = new THREE.Group(); g.userData.s = (c + .5) * CH * STEP; root.add(g); chunks.push(g); }
  // tunnels through the pass
  const tun = new Uint8Array(n), tunnels = []; if (pass) for (const f of [.27, .56, .8]) { const a = n * f | 0, b = a + 26 + R() * 14 | 0; tunnels.push([a, b]); for (let i = a; i <= b; i++) tun[i] = 1; }
  // ---- terrain ----
  const COL = [ROAD, 10.4, 13, 17, 23, 32, 46, 68, 100, 150, 230, 360, 620], m = COL.length, V = [], cliff = s => smooth(.36, .64, noise(s / 700, 3));
  const landM = own(landMat(city ? 1.3 : 1.45)); landM.side = THREE.DoubleSide; V.tex = own(grain(R));
  for (const side of [-1, 1]) {
    const pos = new Float32Array(n * m * 3), nor = new Float32Array(n * m * 3), col = new Float32Array(n * m * 3), uv = new Float32Array(n * m * 2), rk = new Float32Array(n * m);
    for (let i = 0; i < n; i++) {
      const ch = Math.cos(p.h[i]), sh = Math.sin(p.h[i]); let arc = 0;
      for (let j = 0; j < m; j++) {
        // Perpendicular near the road, then due east/west: rows never cross, however tight the bend.
        const o = COL[j], a = Math.min(o, 13), b = o - a, x = p.x[i] + side * (ch * a + b), z = p.z[i] + side * sh * a, d = a + b * ch;
        const N = fbm(x * .018 + 50, z * .018 + 50, 5), N2 = fbm(x * .0045 + 9, z * .0045 + 9, 4); let y = p.y[i] - side * Math.min(o, 10.4) * p.bank[i];
        if (j < 2) y -= j * .12;
        else if (city) y = lerp(y, 12, smooth(13, 120, d)) - .15;
        else if (coast) {
          if (side > 0) y = Math.max(-14, y - smooth(10.5, 20 + N * 38, d) * (y + 16) * (.55 + N * .9) - (d - 10) * .12);
          else y += smooth(13, 34, d) * (4 + N * 26) * smooth(.25, .6, N2 + .1) + smooth(24, 330, d) * 150 * N2 + (N - .45) * Math.min(d, 60) * .2;
        } else {
          const w = side > 0 ? cliff(i * STEP) : 1 - cliff(i * STEP), up = smooth(12, 36, d) * (8 + N * 42) + smooth(30, 480, d) * 330 * N2, dn = -smooth(12, 60 + N * 60, d) * (30 + N * 60) + smooth(180, 620, d) * 330 * N2;
          y += lerp(dn, up, w); if (tun[i]) y = Math.max(y, p.y[i] + 10 + Math.min(d - 10, 40) * .5);
        }
        if (tun[i] && j === 1) y = p.y[i] + 9;
        const q = (i * m + j) * 3; pos[q] = x; pos[q + 1] = y; pos[q + 2] = z;
        if (j) arc += Math.hypot(x - pos[q - 3], y - pos[q - 2], z - pos[q - 1]); uv[(i * m + j) * 2] = arc / 14; uv[(i * m + j) * 2 + 1] = i * STEP / 14;
      }
    }
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Color(), D = new THREE.Color(), get = (i, j, v) => v.fromArray(pos, (clamp(i, 0, n - 1) * m + clamp(j, 0, m - 1)) * 3), t = new THREE.Vector3();
    const pal = (coast ? [0x857a3c, 0x59652c, 0x8a6448, 0xb08a62] : pass ? [0x4c6330, 0x35502a, 0x5e6064, 0x8b8c8e] : [0x1b1c22, 0x15161b, 0x22232a, 0x22232a]).map(h => new THREE.Color(h)), snow = new THREE.Color(0xe8eff6), sand = new THREE.Color(coast ? 0x9a8262 : 0x77736a), P = new THREE.Vector3();
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      get(i, j + 1, A).sub(get(i, j - 1, t)); get(i + 1, j, B).sub(get(i - 1, j, t)); A.cross(B).normalize(); if (A.y < 0) A.negate(); const q = (i * m + j) * 3; A.toArray(nor, q); get(i, j, P);
      const v = fbm(P.x * .03, P.z * .03, 3), v2 = noise(P.x * .13, P.y * .3 + P.z * .13);
      C.copy(pal[0]).lerp(pal[1], smooth(.3, .6, v)); D.copy(pal[2]).lerp(pal[3], v2); rk[i * m + j] = smooth(.88, .66, A.y); C.lerp(D, rk[i * m + j]);
      if (pass) C.lerp(snow, smooth(150, 235, P.y + v * 70 - 20) * smooth(.45, .75, A.y));
      if (j < 2 && !city) C.lerp(sand, .75); if (coast && P.y < 5) C.lerp(sand, .6); C.toArray(col, q);
    }
    V.push({ pos, side });
    const mat = landM;
    chunks.forEach((g, c) => {
      const a = c * CH, b = Math.min(n - 1, a + CH), rows = b - a + 1, G = own(new THREE.BufferGeometry()), cut = (arr, k) => new THREE.BufferAttribute(arr.slice(a * m * k, (b + 1) * m * k), k), ix = [];
      G.setAttribute('position', cut(pos, 3)); G.setAttribute('normal', cut(nor, 3)); G.setAttribute('color', cut(col, 3)); G.setAttribute('uv', cut(uv, 2)); G.setAttribute('k', cut(rk, 1));
      for (let i = 0; i < rows - 1; i++) for (let j = 0; j < m - 1; j++) { const e = i * m + j; side > 0 ? ix.push(e, e + 1, e + m, e + 1, e + m + 1, e + m) : ix.push(e, e + m, e + 1, e + 1, e + m, e + m + 1); }
      G.setIndex(ix); const me = new THREE.Mesh(G, mat); me.receiveShadow = true; me.castShadow = !city; g.add(me);
    });
  }
  const ground = (row, side, off) => { row = clamp(row, 0, n - 2); const i = row | 0, f = row - i, { pos } = V[side > 0 ? 1 : 0]; let j = 0; while (j < m - 2 && COL[j + 1] < off) j++; const u = clamp((off - COL[j]) / (COL[j + 1] - COL[j]), 0, 1), g = (r, c, k) => pos[(r * m + c) * 3 + k], r = [0, 1, 2].map(k => lerp(lerp(g(i, j, k), g(i, j + 1, k), u), lerp(g(i + 1, j, k), g(i + 1, j + 1, k), u), f)); return new THREE.Vector3(...r); };

  // ---- ribbons that follow the road ----
  const S = {};
  function ribbon(prof, mat, a0, b0, { uvL = 20, us, cast, skip, dbl } = {}) { // prof: [[d, dy], ...]
    chunks.forEach((g, c) => {
      const a = Math.max(a0, c * CH), b = Math.min(b0, (c + 1) * CH, n - 1); if (b <= a) return; const ps = [], uv = [], ix = [], w = prof.length;
      for (let i = a; i <= b; i++) prof.forEach(([d, y], j) => { sample(p, i * STEP, d, S); ps.push(S.x, p.y[i] - d * p.bank[i] + y, S.z); uv.push(us ? us[j] : j / (w - 1), i * STEP / uvL); });
      for (let i = 0; i < b - a; i++) if (!skip || !skip(a + i)) for (let j = 0; j < w - 1; j++) { const e = i * w + j; ix.push(e, e + 1, e + w, e + 1, e + w + 1, e + w); }
      const G = own(new THREE.BufferGeometry()); G.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(ix); G.computeVertexNormals();
      const me = new THREE.Mesh(G, mat); me.receiveShadow = true; me.castShadow = !!cast; g.add(me);
    });
  }
  const std = o => own(new THREE.MeshStandardMaterial(o));
  const rough = city ? own(canvas(512, 512, (x, w, h) => { const im = x.createImageData(w, h); for (let i = 0; i < w * h; i++) { const q = clamp(60 + 330 * (fbm((i % w) / 60, (i / w | 0) / 60, 4) - .3), 25, 190); im.data.set([q, q, q, 255], i * 4); } x.putImageData(im, 0, 0); }, { data: true })) : null;
  if (rough) rough.wrapS = rough.wrapT = THREE.MirroredRepeatWrapping; // the puddles don't tile, so mirror them: no seam every 20 m
  const roadM = std({ map: own(roadTexture(st, R, oneWay)), roughness: city ? 1 : .88, roughnessMap: rough, envMapIntensity: city ? 1.6 : 1 }); relief(roadM, 'road' + city, { tarT }, false, `#include <map_fragment>
 vec2 aU=vMapUv*vec2(6.,7.2); vec3 aT=texture2D(tarT,aU).rgb; float aM=texture2D(tarT,vMapUv*vec2(1.3,1.1)).r; diffuseColor.rgb*=(.3+1.4*aT.r)*(.55+.9*aM);`, `normal=bump(normal,(aT.gb-.5)*${city ? '.35' : '1.5'},aU,-vViewPosition);`);
  ribbon([[-ROAD, 0], [-4, 0], [0, 0], [4, 0], [ROAD, 0]], roadM, 0, n - 1, { us: [0, .5 - 4 / 16.8, .5, .5 + 4 / 16.8, 1] });
  const skip = i => tun[i];
  if (city) for (const s of [-1, 1]) { const q = [[s * (WALL + .35), -.4], [s * (WALL + .3), .85], [s * (WALL + .1), .9], [s * (WALL - .02), .3], [s * (WALL - .15), 0]]; ribbon(q, std({ color: 0x74767e, roughness: .8, side: THREE.DoubleSide }), 0, n - 1); ribbon([[s * (WALL + .09), .92], [s * (WALL + .09), 1.0]], std({ color: 0, emissive: s > 0 ? 0x18c8ff : 0xff2a7a, emissiveIntensity: 1.5, side: THREE.DoubleSide }), 0, n - 1); }
  else { const mat = std({ color: 0xaab0b6, roughness: .42, metalness: .75, side: THREE.DoubleSide }); for (const s of [-1, 1]) ribbon([.45, .52, .58, .64, .7, .76].map((y, i) => [s * (WALL + [.02, -.06, .02, .02, -.06, .02][i]), y]), mat, 0, n - 1, { skip, cast: true }); }

  // ---- instanced props ----
  const mats = { prop: own(new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color().setScalar(1.35), side: THREE.DoubleSide })), leaf: own(leafMat()), rock: landM }, mx = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), sc = new THREE.Vector3(), batch = new Map();
  const put = (geo, mat, row, pos, ry, s = 1, sy = s, color, rx = 0, rz = 0) => { const c = clamp(row / CH | 0, 0, chunks.length - 1), key = geo.uuid + mat.uuid + c; let b = batch.get(key); if (!b) batch.set(key, b = { geo, mat, c, m: [], col: [] }); b.m.push(mx.compose(pos, qt.setFromEuler(eu.set(rx, ry, rz, 'YXZ')), sc.set(s, sy, s)).clone()); if (color) b.col.push(color); };
  const { lo = {}, ...G } = propGeos(st, R); [...Object.values(G), ...Object.values(lo)].forEach(own);
  const hue = red => { const c = new THREE.Color(), q = R(); return red ? c.setRGB(2.6, 1.1, .5) : c.setRGB(.78 + q * .55, .82 + R() * .36, .7 + R() * .4); };
  const roadPos = (row, d, y = 0) => { sample(p, row * STEP, d, S); return new THREE.Vector3(S.x, S.y + y, S.z); };
  const post = own(city ? bx(.1, .1, .1, 0, -5, 0, 0) : bx(.1, .8, .12, 0, .3, 0, 0x6d7276));
  for (let i = 0; i < n - 1; i++) {
    if (tun[i] || city) { if (city && R() < .3) put(G.bush, mats.prop, i, ground(i, R() < .5 ? -1 : 1, 13 + R() * 6), R() * 6, 1 + R()); continue; }
    if (i % 1 === 0) for (const s of [-1, 1]) put(post, mats.prop, i, roadPos(i, s * (WALL + .12)), -p.h[i]);
    for (const s of [-1, 1]) for (let q = 0; q < (pass ? 8 : 5); q++) {
      const off = 12.5 + R() ** 1.7 * 190, v = ground(i + R(), s, off), w = ground(i, s, off + 3), sl = Math.abs(w.y - v.y) / 3, r = R(), dens = fbm(v.x * .02, v.z * .02, 2);
      if (tun[clamp(i + 2, 0, n - 1)] || tun[Math.max(0, i - 2)] || v.y < 4) continue; v.y -= .25;
      if (sl > 1.1) { if (r < .12) put(G.rock, mats.rock, i, v, R() * 6, .4 + R() * 1.1); }
      else if (r < .5 && dens > (pass ? .24 : .4) && off > 14) put(pass ? (v.y > 175 ? G.tall : G.tree) : (R() < .3 ? G.tall : G.tree), mats.leaf, i, v, R() * 6, .7 + R() * .8, .75 + R() * .85, hue(pass && R() < .12 && v.y < 170 ? 1 : 0));
      else if (r < .85) put(G.bush, mats.leaf, i, v, R() * 6, .5 + R() * .9); else if (r < .92) put(G.rock, mats.rock, i, v, R() * 6, .3 + R() * .9);
    }
  }
  // verge grass: dense tufts hugging the road, where speed is felt most
  if (!city) for (let i = 0; i < n - 1; i++) if (!tun[i]) for (const s of [-1, 1]) for (let q = 0; q < 9; q++) { const off = 10.7 + R() ** 1.7 * 13, v = ground(i + R(), s, off); if (v.y < 5 || Math.abs(ground(i, s, off + 1).y - v.y) > 1.3) continue; v.y -= .05; put(G.grass, mats.leaf, i, v, R() * 6, .7 + R() * .7, .6 + R() * .9, hue(0)); }
  // reflector posts
  const refG = own(new THREE.BoxGeometry(.09, .14, .03)), refM = [0xff5a20, 0xf4f6ff].map(c => std({ color: c, emissive: c, emissiveIntensity: city ? 2.4 : .7 })); for (let i = 2; i < n - 1; i += 4) for (const s of [-1, 1]) put(refG, refM[s > 0 ? 0 : 1], i, roadPos(i, s * (WALL - .06), city ? .72 : .62), -p.h[i]);
  // chevrons on the outside of tight bends
  const chevT = own(canvas(256, 128, (x) => { x.fillStyle = '#f2c21a'; x.fillRect(0, 0, 256, 128); x.strokeStyle = '#141414'; x.lineWidth = 24; for (const o of [40, 120, 200]) { x.beginPath(); x.moveTo(o - 14, 12); x.lineTo(o + 26, 64); x.lineTo(o - 14, 116); x.stroke(); } }, { clamp: true }));
  const chevM = std({ map: chevT, roughness: .5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: chevT, emissiveIntensity: city ? .5 : .06 }), chR = own(new THREE.PlaneGeometry(1.9, .95).translate(0, 1.55, 0)), chL = own(chR.clone()); { const u = chL.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 1 - u.getX(i)); }
  for (let i = 10; i < n - 10; i += 4) if (Math.abs(p.k[i]) > (city ? .0042 : .0062) && !tun[i]) { const s = p.k[i] > 0 ? -1 : 1; put(s < 0 ? chR : chL, chevM, i, roadPos(i, s * (WALL + .9)), -p.h[i] - s * .35); }
  // tunnels: lining, lamps, portals, hill on top
  if (pass) {
    const arch = []; for (let i = 0; i <= 16; i++) { const a = Math.PI * i / 16; arch.push([-Math.cos(a) * 10.35, i === 0 || i === 16 ? -.3 : 2.2 + Math.sin(a) * 5.4]); }
    const lining = std({ color: 0x8a867d, roughness: .75, side: THREE.DoubleSide }), rockM = std({ color: 0x66686a, roughness: .95, map: V.tex, side: THREE.DoubleSide }), lampM = std({ color: 0, emissive: 0xffb45e, emissiveIntensity: 5 }), lampG = own(new THREE.BoxGeometry(.35, .12, 2.4)), conc = std({ color: 0xa29d92, roughness: .9, side: THREE.DoubleSide });
    for (const [a, b] of tunnels) {
      ribbon(arch, lining, a, b, { cast: true }); ribbon([[-10.4, 9], [-6, 10.6], [0, 11.6], [6, 10.6], [10.4, 9]], rockM, a, b, { uvL: 14, cast: true });
      for (let i = a + 1; i < b; i += 2) for (const s of [-1, 1]) put(lampG, lampM, i, roadPos(i, s * 5.2, 6.6), -p.h[i]);
      const sh = new THREE.Shape([[-15, -3], [15, -3], [14, 11], [6, 12.8], [-6, 12.8], [-14, 11]].map(q => new THREE.Vector2(...q))); sh.holes.push(new THREE.Path([...arch.map(q => new THREE.Vector2(q[0] * .99, q[1])), new THREE.Vector2(10.2, -2.9), new THREE.Vector2(-10.2, -2.9)]));
      const g = own(new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: false })); for (const e of [a, b]) put(g, conc, e, roadPos(e, 0), -p.h[e]);
    }
  }
  if (city) {
    // buildings: a few window-lit boxes, instanced
    const winT = [0xffc98a, 0x9fd0ff, 0xffe9c8].map(h => own(canvas(256, 512, (x, w, H) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, H); const c = new THREE.Color(h); for (let j = 0; j < 32; j++) { const fl = R(); for (let i = 0; i < 16; i++) { const r = R(); if (r < (fl < .15 ? .85 : .28)) { const q = .25 + R() * .75; x.fillStyle = `rgb(${[c.r, c.g, c.b].map(v => Math.sqrt(v) * 255 * q | 0)})`; x.fillRect(i * 16 + 3, j * 16 + 4, 10, 8); } } } })));
    const bm = winT.map(t => std({ color: 0x15171f, roughness: .35, metalness: .3, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.15 }));
    const bg = [[18, 42], [26, 30], [16, 74], [30, 58], [22, 110], [36, 22]].map(([w, h]) => { const g = own(new THREE.BoxGeometry(w, h, w).translate(0, h / 2, 0)), u = g.attributes.uv, nn = g.attributes.normal; for (let i = 0; i < u.count; i++) Math.abs(nn.getY(i)) > .5 ? u.setXY(i, 0, 0) : u.setXY(i, Math.round(w / 2) / 16 * u.getX(i), Math.round(h / 3.2) / 32 * u.getY(i)); return g; });
    for (let i = 0; i < n; i += 5) for (const s of [-1, 1]) for (const [o, far] of [[34, 0], [78, 1], [140, 1], [230, 1]]) if (R() < .74) put(bg[R() * (far ? 6 : 4) | 0], bm[R() * 3 | 0], i, ground(i, s, o + R() * 14).setY(9), (R() * 4 | 0) * Math.PI / 2 - p.h[i] * .5, .9 + R() * .3, .8 + R() * .6);
    // neon signs facing the road, and red roof beacons
    const NEON = [['RAMEN 24H', '#ff3d7f'], ['CLUB VOLTA', '#35d6ff'], ['ARCADE', '#ffd23d'], ['MOTEL', '#ff5a36'], ['KARAOKE', '#b46bff'], ['NOODLE BAR', '#3dffa2']].map(([a, c], q) => { const tall = q % 2, W = tall ? 128 : 512, H = tall ? 640 : 128, t = own(canvas(W, H, x => { x.fillStyle = '#050509'; x.fillRect(0, 0, W, H); x.strokeStyle = c; x.lineWidth = 7; x.strokeRect(9, 9, W - 18, H - 18); x.fillStyle = c; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `900 ${tall ? 74 : 82}px "Avenir Next Condensed"`; if (tall) [...a.replace(' ', '')].forEach((l, i, z) => x.fillText(l, W / 2, 50 + (i + .5) * (H - 100) / z.length)); else x.fillText(a, W / 2, H / 2 + 5); }, { clamp: true })); return [own(new THREE.PlaneGeometry(tall ? 3.4 : 13, tall ? 17 : 3.3)), std({ color: 0, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 2.6, side: THREE.DoubleSide })]; });
    for (let i = 14; i < n - 8; i += 7) for (const s of [-1, 1]) if (R() < .7) { const q = R() * 6 | 0, v = roadPos(i, s * (20 + R() * 2)); v.y += q % 2 ? 11 + R() * 5 : 5 + R() * 7; put(NEON[q][0], NEON[q][1], i, v, -p.h[i] - s * .55); }
    // street lights with pools of light on the wet road
    const poleG = own(mergeGeometries([bx(.16, 9, .16, 0, 4.5, 0, 0x2a2c33), bx(3.4, .12, .16, -1.6, 9, 0, 0x2a2c33)])), headG = own(new THREE.BoxGeometry(1.1, .1, .4).translate(-2.9, 8.9, 0)), headM = std({ color: 0, emissive: 0xffc27a, emissiveIntensity: 7 });
    const poolT = own(canvas(128, 128, x => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,190,120,.62)'); g.addColorStop(.4, 'rgba(255,170,95,.22)'); g.addColorStop(1, 'rgba(255,160,80,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }, { clamp: true })), poolM = own(new THREE.MeshBasicMaterial({ map: poolT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, opacity: .95 })), poolG = own(new THREE.PlaneGeometry(15, 24).rotateX(-Math.PI / 2));
    for (let i = 4; i < n - 1; i += 8) { const s = i % 16 < 8 ? 1 : -1; put(poleG, mats.prop, i, roadPos(i, s * (WALL + .6)), -p.h[i] + (s < 0 ? Math.PI : 0)); put(headG, headM, i, roadPos(i, s * (WALL + .6)), -p.h[i] + (s < 0 ? Math.PI : 0)); const a = roadPos(i - 1, 0), b = roadPos(i + 1, 0), l = roadPos(i, -5), q = roadPos(i, 5); put(poolG, poolM, i, roadPos(i, s * 5.5, .09), -p.h[i], 1, 1, undefined, Math.atan((b.y - a.y) / Math.hypot(b.x - a.x, b.z - a.z)), Math.atan((q.y - l.y) / 10)); /* lie along the slope */ }
    // overpasses
    const deck = own(mergeGeometries([bx(64, 1.3, 9, 0, 8.2, 0, 0x3a3c44), bx(64, .9, .3, 0, 9.2, 4.4, 0x4a4c55), bx(64, .9, .3, 0, 9.2, -4.4, 0x4a4c55), ...[-13, 13].map(x => bx(1.6, 9, 2.4, x, 3.4, 0, 0x33353c))])); for (const f of [.17, .34, .49, .63, .82]) { const i = n * f | 0; put(deck, mats.prop, i, roadPos(i, 0), -p.h[i]); }
  }
  // billboards and gantries
  const ADS = [['TIDEWATER RADIO', '98.6 all night long', '#0f3b52', '#ffd9a0'], ['MOTH & LANTERN', 'late diner, exit 12', '#5a1533', '#ffe0ea'], ['OKTANE GUM', 'chew the redline', '#e8b310', '#1a1a1a'], ['PELICAN TYRES', 'stick around', '#e9e4d8', '#b3261e'], ['HOTEL MIRADA', 'sleep above it all', '#123524', '#f3e8c8']];
  const sign = (w, h, draw, pw, ph, em) => { const t = own(canvas(w, h, draw, { clamp: true })); return [own(new THREE.PlaneGeometry(pw, ph)), std({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: em, roughness: .6 })]; };
  const ads = ADS.map(([a, b, bg, fg]) => sign(1024, 384, (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(22, 22, w - 44, h - 44); x.fillStyle = fg; x.textAlign = 'center'; x.font = 'italic 900 104px "Avenir Next Condensed", Helvetica'; x.fillText(a, w / 2, 200); x.font = '500 50px "Avenir Next", Helvetica'; x.fillText(b, w / 2, 290); }, 12, 4.5, city ? 1.1 : .12));
  const legs = own(mergeGeometries([bx(.3, 7, .3, -4, 1.6, -.3, 0x3c3f42), bx(.3, 7, .3, 4, 1.6, -.3, 0x3c3f42), bx(12.4, 4.9, .2, 0, 7, -.15, 0x2b2d30)]));
  for (let i = 60, q = 0; i < n - 90; i += 95 + R() * 60 | 0) { if (tun[i] || tun[i + 6] || tun[i - 6]) continue; const s = coast || R() < .5 ? -1 : 1, v = roadPos(i, s * 18.5); const gy = ground(i, s, 18.5).y; v.y = Math.max(roadPos(i, 0).y, gy) + .4; const [g, mt] = ads[q++ % 5]; put(legs, mats.prop, i, v, -p.h[i] - s * .3); put(g, mt, i, v.clone().add(new THREE.Vector3(0, 7, 0)), -p.h[i] - s * .3); }
  const gate = own(mergeGeometries([bx(.7, 8, .7, -11.2, 3.6, 0, 0x22252a), bx(.7, 8, .7, 11.2, 3.6, 0, 0x22252a), bx(23, 2.2, .7, 0, 7.2, 0, 0x1a1c20)]));
  for (const [txt, s] of [['COASTBREAKER', 110], ['FINISH', p.finish]]) { const i = s / STEP; const [g, mt] = sign(2048, 192, (x, w, h) => { x.fillStyle = '#ff5a1f'; x.fillRect(0, 0, w, h); for (let a = 0; a < w; a += 32) for (let b = 0; b < 2; b++) if ((a / 32 + b) % 2) { x.fillStyle = '#111'; x.fillRect(a, b * 16, 32, 16); x.fillRect(a, h - 32 + b * 16, 32, 16); } x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'italic 900 118px "Avenir Next Condensed", Helvetica'; x.fillText(txt, w / 2, 136); }, 22, 2.06, city ? .9 : .35); put(gate, mats.prop, i, roadPos(i, 0), -p.h[i | 0]); put(g, mt, i, roadPos(i, 0, 7.2).add(new THREE.Vector3(-Math.sin(p.h[i | 0]) * .4, 0, Math.cos(p.h[i | 0]) * .4)), -p.h[i | 0]); }
  for (const b of batch.values()) { const im = new THREE.InstancedMesh(b.geo, b.mat, b.m.length); b.m.forEach((q, i) => im.setMatrixAt(i, q)); if (b.col.length) b.col.forEach((q, i) => im.setColorAt(i, q)); im.castShadow = b.geo !== G.grass && (b.mat === mats.prop || b.mat === mats.leaf || b.mat === landM); const k = Object.keys(lo).find(k => G[k] === b.geo); if (k) (chunks[b.c].userData.lod ||= []).push([im, G[k], lo[k]]); im.receiveShadow = !b.mat.transparent; im.computeBoundingSphere(); trash.push(im); chunks[b.c].add(im); }

  let rain; if (city) { const N = 1400, a = new Float32Array(N * 6), e = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const x = R() * 40, y = R() * 18, z = R() * 40; a.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; } const g = own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1));
    rain = new THREE.LineSegments(g, own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, o: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3() } }, vertexShader: 'attribute float e; uniform float t; uniform vec3 o,vel; varying float a; void main(){ vec3 b=vec3(40.,18.,40.), q=mod(position-vec3(0.,t*26.,0.)-o,b)-b*.5; q+=o; q-=e*(vec3(0.,-26.,0.)-vel)*.016; vec4 m=viewMatrix*vec4(q,1.); a=smoothstep(1.,5.,-m.z)*(1.-e*.7); gl_Position=projectionMatrix*m; }', fragmentShader: 'varying float a; void main(){ gl_FragColor=vec4(.62,.7,.9,a*.3); }' }))); rain.frustumCulled = false; root.add(rain); }
  const lastCam = new THREE.Vector3();
  return {
    root, T, sun, dome, ground, tunnelAt: s => tun[clamp(Math.round(s / STEP), 0, n - 1)],
    update(t, cam, s, dt) { if (rain) { const u = rain.material.uniforms; u.t.value = t; u.o.value.copy(cam); if (dt > 0) u.vel.value.copy(cam).sub(lastCam).divideScalar(dt).clampLength(0, 90); lastCam.copy(cam); } dome.position.copy(cam); dome.material.uniforms.t.value = t; if (sea) { sea.position.set(cam.x, 0, cam.z); sea.material.uniforms.t.value = t; } const far = city ? 1300 : 2300; for (const g of chunks) { const d = g.userData.s - s; g.visible = d > -420 && d < far; if (g.visible && g.userData.lod) for (const [im, a, b] of g.userData.lod) im.geometry = Math.abs(d) < 260 ? a : b; } },
    dispose() { trash.forEach(o => o.dispose()); },
  };
}
