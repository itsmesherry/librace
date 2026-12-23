// Turns a road path into scenery: sky, terrain, road, rails, props. All textures are painted at runtime.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STEP, ROAD, WALL, rng, noise, fbm, smooth, clamp, lerp, sample } from './sim.js';
import { buildRing } from './circuit.js';

const AZ = [.83, -.56]; // sun azimuth (x, z), shared by every stage so the fog glow can be a constant
// Photographed skies (Poly Haven, CC0; see blender/scans.py). el = the real sun's height in degrees; the colours are measured from the photo, so fog, sea and far hills match it.
const SKIES = {
  belfast_sunset: { hor: [.872, .643, .620], mid: [.993, .944, 1.299], top: [.807, .873, 1.387] },
  industrial_sunset: { hor: [.645, .795, .998], mid: [.676, 1.087, 1.632], top: [.722, .870, 1.145] },
  kloofendal_48d_partly_cloudy: { el: 48.2, hor: [1.008, 1.053, 1.297], mid: [.691, .849, 1.367], top: [1.147, 1.267, 1.708] },
  kloppenheim_02: { el: 17.2, hor: [1.522, 1.837, 2.202], mid: [1.005, 1.251, 1.717], top: [.478, .620, .892] },
  mud_road: { hor: [.583, .583, .623], mid: [.817, .826, .918], top: [1.297, 1.340, 1.545] },
  overcast_soil: { hor: [.508, .495, .481], mid: [.714, .712, .715], top: [1.219, 1.210, 1.222] },
  qwantani_dusk_2: { el: 12.3, hor: [.641, .542, .752], mid: [1.061, 1.003, 1.443], top: [.650, .744, 1.295] },
  rustig_koppie: { el: 28.5, hor: [2.242, 2.919, 3.895], mid: [.602, 1.219, 2.923], top: [.231, .463, 1.201] },
  snow_field: { hor: [.740, .751, .741], mid: [.931, .957, .960], top: [.842, .888, .927] },
  sunflowers: { el: 43.2, hor: [1.074, 1.204, 1.120], mid: [.835, 1.018, 1.123], top: [.457, .553, .640] },
  wasteland_clouds: { el: 7.4, hor: [.863, .990, .950], mid: [.748, 1.224, 1.532], top: [.280, .580, .911] },
};
export const THEMES = {
  ring: { elev: .9, photo: ['kloofendal_48d_partly_cloudy', .4, [.92, 1, 1.02]], sun: 0xfff3e0, sunI: 4.4, hemi: [0xc4dcf4, 0x7e8488, 1.9], fog: 0xb6d0e2, fogD: .00042, cloud: .35, haze: .5, rays: .35, env: 1, exposure: .9 },
  coast: { elev: .2, photo: ['belfast_sunset', .4, [1.05, 1, .92]], sun: 0xffb673, sunI: 4.6, hemi: [0xd8c4cf, 0x7a6248, 1.5], fog: 0xe0a184, fogD: .00052, top: 0x2b4f8c, mid: 0xc98f92, glow: 0xffa04d, cloud: .55, haze: .62, rays: 1, env: .95, exposure: .95, tint: [.98, 1.015, 1] },
  pass: { wood: 1, elev: .62, photo: ['sunflowers', .42, [.95, 1, 1.12]], sun: 0xfff1d8, sunI: 4.4, hemi: [0xd2e0f2, 0x7c8078, 2.0], fog: 0xaec6de, fogD: .0006, top: 0x1d56a8, mid: 0x86b3de, glow: 0xfff3da, cloud: .5, haze: .42, rays: .55, tint: [1.03, 1, .97], env: .85, exposure: .78 },
  mesa: { elev: .5, photo: ['rustig_koppie', .2, [1.22, 1, .76]], sun: 0xffefd6, sunI: 4.7, hemi: [0xbcd2ee, 0x9a6040, 1.7], fog: 0xd8bfa6, fogD: .0004, top: 0x1f5cab, mid: 0x8db6da, glow: 0xffe4be, cloud: .3, env: 1, exposure: .92, haze: .5, rays: .5 },
  city: { elev: .55, sun: 0x8fa8ff, sunI: .55, hemi: [0x5a6688, 0x40352e, 1.5], fog: 0x191b22, fogD: .0015, top: 0x05060a, mid: 0x14161d, glow: 0x5c4030, cloud: .35, env: 1.5, exposure: 1.2, night: true, haze: .5, rays: 0, wet: 1, rain: 1, grip: .95 },
};
const NIGHT = { night: true, photo: ['kloppenheim_02', .02, [.8, .95, 1.3]], rays: 0, sun: 0x9db4ea, sunI: .75, elev: .5, top: 0x03060f, mid: 0x0f182c, glow: 0x24345a, exposure: 1.25, env: 1.1, haze: .45 };
// Weather and time of day. Entry 0 is the region's normal look; the rest override its theme. grip scales tyre grip in the simulation.
let cloudData;
export const MOODS = {
  coast: [{ name: 'Golden hour' },
    { name: 'Clear noon', photo: ['kloofendal_48d_partly_cloudy', .4, [.9, 1, .97]], elev: .85, sun: 0xfff4e2, sunI: 4.5, hemi: [0xc4dcf4, 0x8a7c58, 1.9], fog: 0xb6d0e2, fogD: .00034, top: 0x1c59ae, mid: 0x7fb2de, glow: 0xfff0d4, cloud: .4, haze: .5, rays: .35, env: 1.05 },
    { name: 'Storm front', photo: ['overcast_soil', .16, [.92, 1, 1.08]], elev: .5, sun: 0xcad6e0, sunI: 1, hemi: [0xa9b6c2, 0x5a564a, 2.2], fog: 0x77848e, fogD: .0013, top: 0x323d47, mid: 0x5b6974, glow: 0x7c8a94, cloud: 1.3, haze: .75, rays: 0, wet: 1, rain: 1, grip: .9, env: .85 },
    { name: 'Moonlight', ...NIGHT, hemi: [0x5468a0, 0x2e3038, 1.25], fog: 0x141c30, fogD: .0006, cloud: .4 }],
  pass: [{ name: 'Clear morning' },
    { name: 'Snowfall', wood: 0, photo: ['snow_field', .46, [.96, 1, 1.06]], elev: .6, sun: 0xdfe8f4, sunI: 1.3, hemi: [0xc2cedc, 0x9aa2ac, 2.3], fog: 0xb0bcc8, fogD: .0021, top: 0x7e8c9a, mid: 0xa2aebb, glow: 0xb4c0cc, cloud: 1.2, tint: [.98, 1, 1.03], haze: .85, rays: 0, wet: .5, snow: 1, grip: .88, env: .9 },
    { name: 'Alpenglow', wood: 0, photo: ['qwantani_dusk_2', .13, [1.4, .85, .95]], elev: .17, sun: 0xff9466, sunI: 4.4, hemi: [0xa9b0dc, 0x5e5a6a, 1.5], fog: 0xc79aa6, fogD: .0005, top: 0x27407f, mid: 0xb07f9e, glow: 0xff9a5e, cloud: .5, haze: .4, rays: .9, exposure: 1.01 },
    { name: 'Starlight', ...NIGHT, hemi: [0x5a70a8, 0x343840, 1.35], fog: 0x121b2e, fogD: .0007, cloud: .2, haze: .3 },
    { name: 'Rain forest', mist: 1, photo: ['overcast_soil', .62, [.88, 1, 1.03]], elev: .6, sun: 0xdfe6e4, sunI: 1.1, hemi: [0xb4c0c0, 0x4c5244, 2.2], fog: 0x8c9896, fogD: .0052, top: 0x7c8886, mid: 0x98a4a2, glow: 0xb0bab8, cloud: 1.2, haze: 5, rays: 0, wet: 1, rain: 1, grip: .9, env: .9 }],
  city: [{ name: 'Midnight rain' },
    { name: 'Clear night', wet: 0, rain: 0, grip: 1, fog: 0x12151d, fogD: .0009, cloud: .1, haze: .35, env: 1.3 },
    { name: 'Blue hour', photo: ['industrial_sunset', .1, [.9, .85, 1.25]], wet: .6, rain: 0, grip: .97, sun: 0xb8b4e8, sunI: .9, hemi: [0x7c8cd0, 0x5a4454, 2], fog: 0x39406c, fogD: .0009, top: 0x131f4c, mid: 0x4a4f86, glow: 0xd07a78, cloud: .5, env: 1.3, exposure: 1.1 },
    { name: 'Grey dawn', photo: ['mud_road', .3], night: false, wet: 1, rain: 1, grip: .92, elev: .4, sun: 0xe2dccf, sunI: 1.5, hemi: [0xa4b0be, 0x5c5a5a, 2.1], fog: 0x8c97a2, fogD: .0014, top: 0x54636f, mid: 0x8594a0, glow: 0xc8b49c, cloud: 1.1, haze: .75, env: .9, exposure: .95 }],
  ring: [{ name: 'Clear day' },
    { name: 'Golden evening', photo: ['belfast_sunset', .4, [1.05, 1, .92]], elev: .24, sun: 0xffb673, sunI: 4.6, hemi: [0xd8c4cf, 0x806c54, 1.5], fog: 0xe0a184, fogD: .00055, cloud: .5, haze: .6, rays: 1, env: .95, exposure: .9 },
    { name: 'Floodlights', ...NIGHT, high: 1, sun: 0xe6eeff, sunI: 3, hemi: [0x66708c, 0x303236, 1.1], fog: 0x10172a, fogD: .0007, cloud: .3 },
    { name: 'Heavy rain', photo: ['overcast_soil', .16, [.92, 1, 1.08]], elev: .5, sun: 0xcad6e0, sunI: 1, hemi: [0xa9b6c2, 0x5a564a, 2.2], fog: 0x77848e, fogD: .0015, cloud: 1.3, haze: .75, rays: 0, wet: 1, rain: 1, grip: .9, env: .9, exposure: 1.1 }],
  mesa: [{ name: 'High sun' },
    { name: 'Red dusk', photo: ['wasteland_clouds', .3, [1.7, .8, .55]], elev: .15, sun: 0xff9250, sunI: 4.8, hemi: [0xc4a4bc, 0x7c4a38, 1.4], fog: 0xd68a62, fogD: .00045, top: 0x2f3f80, mid: 0xc97c70, glow: 0xff8a3c, cloud: .55, haze: .55, rays: 1 },
    { name: 'Dust storm', photo: null, elev: .5, sun: 0xffcf96, sunI: 2.1, hemi: [0xd8b48c, 0x8c5c3c, 2], fog: 0xc09468, fogD: .0036, top: 0xa88258, mid: 0xbc9266, glow: 0xffd8a0, cloud: .9, haze: .93, rays: .2, grip: .95, env: .85 },
    { name: 'Desert stars', ...NIGHT, hemi: [0x5868a0, 0x40302c, 1.3], fog: 0x171a2c, fogD: .0005, cloud: .1 }],
};
// Cars, road and metal already take their sky light from the reflections, so the plain fill light only adds a little: counting both is what flattens a picture.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace('irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );', `#ifdef STANDARD\n irradiance += .3 * getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );\n#else\n irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ) * ( 1. + .38 * dot( geometryNormal, ( viewMatrix * vec4( ${AZ[0]}, .12, ${AZ[1]}, 0. ) ).xyz ) );\n#endif`);
// Fog that warms up toward the sun.
THREE.ShaderChunk.fog_pars_vertex = THREE.ShaderChunk.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogV;');
THREE.ShaderChunk.fog_vertex = THREE.ShaderChunk.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = length(mvPosition.xyz); vFogV = mvPosition.xyz;');
THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogV;');
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix(', 'fogFactor = max(fogFactor, .62 * smoothstep(-6., -75., dot(viewMatrix[1].xyz, vFogV)) * (1. - exp(-vFogDepth * fogDensity * 6.)));\n vec3 air = 1. - pow(vec3(1. - min(fogFactor, .999)), vec3(.82, 1., 1.28));\n gl_FragColor.rgb = mix(').replace('mix( gl_FragColor.rgb, fogColor, fogFactor )', `mix( gl_FragColor.rgb, fogColor * (1. + vec3(.55,.3,.08) * pow(max(0., dot(normalize(vFogV), normalize((viewMatrix * vec4(${AZ[0]}, .08, ${AZ[1]}, 0.)).xyz))), 6.)), air )`);

export function canvas(w, h, draw, opt = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = opt.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.anisotropy = 16; if (!opt.data) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function speckle(x, w, h, n, R, f) { for (let i = 0; i < n; i++) { x.fillStyle = f(R()); const s = 1 + R() * 2; x.fillRect(R() * w, R() * h, s, s); } }
function roadTexture(st, R, oneWay, snow) { // 1024 px across the road = 2 * ROAD metres; 20 m long
  return canvas(1024, 1024, (x, w, h) => {
    const px = m => (m + ROAD) / (2 * ROAD) * w, city = st.id === 'city';
    x.fillStyle = city ? '#34363c' : st.id === 'pass' ? '#54565a' : st.id === 'mesa' ? '#565049' : '#4b4847'; x.fillRect(0, 0, w, h);
    speckle(x, w, h, 60000, R, r => r < .5 ? `rgba(0,0,0,${r * .3})` : `rgba(255,255,255,${(r - .5) * .22})`);
    x.filter = 'blur(12px)'; for (const l of [-5.3, -1.8, 1.8, 5.3]) for (const o of [-.75, .75]) { x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(px(l + o - .22), -20, .44 / 16.8 * w, h + 40); }
    x.fillStyle = 'rgba(110,95,75,.35)'; x.fillRect(-10, -20, px(-7.7), h + 40); x.fillRect(px(7.7), -20, 80, h + 40); x.filter = 'none';
    x.globalAlpha = snow ? 1 : 0; /* dry and wet roads get theirs in the shader, where they never repeat */ x.strokeStyle = `rgba(12,12,12,${st.id === 'mesa' ? .3 : .5})`; x.lineWidth = 3; for (let i = 0; i < 7; i++) { let a = R() * w, b = R() * h; x.beginPath(); x.moveTo(a, b); for (let j = 0; j < 14; j++) x.lineTo(a += (R() - .5) * 46, b += R() * 26); x.stroke(); }
    if (!snow) { for (let i = 0; i < 5; i++) { const a = px([-6.6, -3.4, .3, 3.7][R() * 4 | 0]), b = R() * h, q = (1.2 + R() * 1.6) / 16.8 * w, e = 60 + R() * 260; x.fillStyle = `rgba(${R() < .6 ? '18,18,20' : '120,116,108'},${.2 + R() * .22})`; x.filter = 'blur(2px)'; x.fillRect(a, b, q, e); x.strokeStyle = 'rgba(8,8,9,.22)'; x.lineWidth = 3; x.strokeRect(a, b, q, e); x.filter = 'none'; } x.globalAlpha = 1;
      for (let i = 0; i < 260; i++) { const s = R() < .5 ? 1 : -1, d = 8.5 - R() ** 2 * 1.3, q = 6 + R() * 26; x.fillStyle = city ? `rgba(10,10,12,${R() * .3})` : `rgba(${st.id === 'mesa' ? '150,100,66' : '122,106,82'},${.1 + R() * .3})`; x.beginPath(); x.ellipse(px(s * d), R() * h, q * .5, q * 1.6, 0, 0, 7); x.fill(); } }
    const line = (m, wd, col, y0 = 0, y1 = h) => { x.fillStyle = col; x.fillRect(px(m) - wd / 16.8 * w / 2, y0, wd / 16.8 * w, y1 - y0); };
    if (oneWay) for (const o of [0, .5]) line(0, .14, '#cfcdc4', h * o, h * (o + .2)); else { line(-.16, .13, '#d59a1c'); line(.16, .13, '#d59a1c'); } for (const s of [-1, 1]) { line(s * 7.25, .15, oneWay && s < 0 ? '#d59a1c' : '#cfcdc4'); for (const o of [0, .5]) line(s * 3.55, .13, '#cfcdc4', h * o, h * (o + .2)); }
    speckle(x, w, h, 26000, R, r => `rgba(60,58,56,${r * .62})`);
    if (snow) { x.filter = 'blur(14px)'; x.fillStyle = 'rgba(226,234,242,.72)'; for (const [a, b] of [[-9, -6.7], [-4.2, -2.95], [-.7, .7], [2.95, 4.2], [6.7, 9]]) x.fillRect(px(a), -30, px(b) - px(a), h + 60); x.filter = 'none'; }
  });
}
const grain = R => canvas(512, 512, (x, w, h) => { const im = x.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const u = i / w * 16, v = j / h * 16, bl = smooth(.7, 1, i / w), bm = smooth(.7, 1, j / h); const f = (a, b) => fbm(a, b, 5); let q = lerp(lerp(f(u, v), f(u - 16, v), bl), lerp(f(u, v - 16), f(u - 16, v - 16), bl), bm); q = clamp(130 + q * 120 + (R() - .5) * 34, 0, 255); const o = (j * w + i) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = q; im.data[o + 3] = 255; } x.putImageData(im, 0, 0); });

export function sky(T, sun) {
  const c = h => new THREE.Color(h);
  if (T.photo) { const [f, gain, tint = [1, 1, 1]] = T.photo; return new THREE.Mesh(new THREE.SphereGeometry(3500, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { map: { value: skyT[f] }, k: { value: new THREE.Vector3(...tint).multiplyScalar(gain) }, hor: { value: c(T.fog) }, a0: { value: Math.atan2(sun.z, sun.x) }, hz: { value: T.haze ?? .5 }, sun: { value: sun }, t: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: `varying vec3 d; uniform sampler2D map; uniform vec3 k,hor,sun; uniform float a0,hz;
      void main(){ vec3 v=normalize(d); float e=asin(clamp(v.y,-1.,1.))/1.5708; vec3 q=textureLod(map,vec2((atan(v.z,v.x)-a0)/6.28319+.5,max(e,.004)),0.).rgb; q*=q; vec3 c=min(q/(1.004-q),vec3(60.))*k;
        vec3 h=hor*(1.+vec3(.55,.3,.08)*pow(max(0.,dot(normalize(v.xz),normalize(sun.xz))),6.)); gl_FragColor=vec4(mix(h,c,smoothstep(-.01,.05+.1*hz,v.y)),1.); }` })); }
  return new THREE.Mesh(new THREE.SphereGeometry(3500, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: c(T.top) }, mid: { value: c(T.mid) }, hor: { value: c(T.fog) }, glow: { value: c(T.glow) }, sun: { value: sun }, cl: { value: T.cloud }, night: { value: T.night ? 1 : 0 }, t: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: `varying vec3 d; uniform vec3 top,mid,hor,glow,sun; uniform float cl,night,t;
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
        gl_FragColor=vec4(c,1.); }`,
  }));
}
// The far country: real relief, lit once here and carried along with the sky, so it never gets nearer. Cheaper per pixel than painting ridges in the sky shader.
const ridged = (x, z, o) => { let a = .5, h = 0, w = 1; for (; o--;) { let q = 1 - Math.abs(2 * noise(x + 90, z + 90) - 1); q *= q * w; w = Math.min(1, q * 1.7); h += a * q; x = x * 2.1 + 13; z = z * 2.1 + 7; a *= .5; } return h; };
const FAR = {
  ring: (x, z, r) => (420 * fbm(x / 1100 + 9, z / 1100 + 4, 5) ** 1.5 + 120 * ridged(x / 700, z / 700, 4)) * smooth(1700, 2700, r),
  pass: (x, z, r) => (1050 * ridged(x / 1900 + 3, z / 1900, 7) + 330 * ridged(x / 420, z / 420, 4)) * smooth(1700, 2700, r) + 90 * fbm(x / 300, z / 300, 3),
  coast: (x, z, r) => (760 * ridged(x / 1500 + 4, z / 1500, 5) + 240 * fbm(x / 500, z / 500, 4)) * smooth(1700, 2900, r) * smooth(.42, -.25, x / r),
  mesa: (x, z, r) => { const q = fbm(x / 620 + 60, z / 620 + 60, 4) + (ridged(x / 160, z / 160, 2) - .4) * .035; return (330 * smooth(.53, .56, q) + 170 * smooth(.49, .515, q) + 90 * smooth(.38, .5, q)) * smooth(1700, 2300, r) + 60 * fbm(x / 200, z / 200, 3); },
  city: (x, z, r) => { const c = Math.floor(Math.atan2(z, x) * 42), k = noise(c * 7.31 + 500, 3.7), b = fbm(x / 1500 + 40, z / 1500 + 40, 2); return r > 2100 ? 60 + 620 * k * k * smooth(.35, .62, b) * (r < 2700 ? .7 : 1) : 0; },
};
export function range(st, T, sun, own, rockT) {
  const NA = 640, NR = 15, H = FAR[st.id], g = new THREE.Group(), sunC = new THREE.Color(T.sun).multiplyScalar(T.high ? .12 : T.sunI / Math.PI), h0 = new THREE.Color(T.hemi[0]).multiplyScalar(T.hemi[2] / Math.PI), h1 = new THREE.Color(T.hemi[1]).multiplyScalar(T.hemi[2] / Math.PI);
  const [lo, hi, rk, rk2] = { pass: [0x33472c, 0x54603a, 0x55585c, 0x7c8086], coast: [0x5c5c34, 0x7c7446, 0x7a6350, 0x9a8264], mesa: [0x9a6844, 0xb48458, 0x8c4228, 0xb86a40], city: [0x14161e, 0x1c1e28, 0x1a1c26, 0x242632] , ring: [0x33472a, 0x4c5c34, 0x46543a, 0x5c6648] }[st.id].map(q => new THREE.Color(q)), snow = new THREE.Color(0xe6edf5);
  const pos = new Float32Array(NA * NR * 3), col = new Float32Array(NA * NR * 3), uv = new Float32Array(NA * NR * 2), N = new THREE.Vector3(), C = new THREE.Color(), D = new THREE.Color();
  for (let a = 0; a < NA; a++) for (let j = 0; j < NR; j++) {
    const w = a / NA * Math.PI * 2, r = 1700 + 1700 * j / (NR - 1), x = Math.cos(w) * r, z = Math.sin(w) * r, y = H(x, z, r), e = 14, q = (a * NR + j) * 3;
    N.set(y - H(x + e, z, r), e, y - H(x, z + e, r)).normalize(); const v = noise(x / 90 + 70, z / 90 + 70), steep = smooth(.86, .62, N.y);
    C.copy(lo).lerp(hi, v).lerp(D.copy(rk).lerp(rk2, st.id === 'mesa' ? noise(y / 22 + 40, 2) : v), steep); if (st.id === 'pass') C.lerp(snow, smooth(T.snow ? -200 : 300, T.snow ? 0 : 520, y + v * 170) * smooth(.42, .72, N.y + (noise(x / 35 + 50, z / 35 + 50) - .5) * .3));
    const l = Math.max(0, N.dot(sun)), u = N.y * .5 + .5; pos.set([x, y - 110, z], q); for (const [k, ch] of ['r', 'g', 'b'].entries()) col[q + k] = C[ch] * (sunC[ch] * l + lerp(h1[ch], h0[ch], u)); uv.set([w * 14 / (Math.PI * 2), y / 760 + r / 1900], (a * NR + j) * 2);
  }
  const m = own(new THREE.ShaderMaterial({ side: THREE.DoubleSide, fog: false, uniforms: { rockT: { value: rockT }, hor: { value: new THREE.Color(T.fog) }, sun: { value: sun }, hz: { value: T.haze }, lit: { value: st.id === 'city' && T.night ? 1 : 0 } },
    vertexShader: 'attribute vec3 color; varying vec3 c, d; varying vec2 u; void main(){ c=color; d=position; u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*mix(.99995,.99998,(length(position.xz)-1700.)/1700.); }',
    fragmentShader: `varying vec3 c, d; varying vec2 u; uniform sampler2D rockT; uniform vec3 hor, sun; uniform float hz, lit;
      void main(){ vec3 v=normalize(d), t=texture2D(rockT,u).rgb; vec3 k=c*(.25+1.5*t.r)*(1.+(t.g-.5)*1.7);
        if(lit>.5){ vec2 q=floor(vec2(atan(v.z,v.x)*420.,d.y*.11)); float h=fract(sin(dot(q,vec2(12.9,78.2)))*43758.5); k+=step(.8,h)*mix(vec3(1.,.62,.3),vec3(.5,.7,1.),fract(h*37.))*.55*step(-40.,d.y); }
        vec3 f=hor*(1.+vec3(.55,.3,.08)*pow(max(0.,dot(normalize(v.xz),normalize(sun.xz))),6.));
        gl_FragColor=vec4(mix(k,f,mix(1.,hz*(.72+.28*smoothstep(1700.,3400.,length(d.xz))),smoothstep(-.03,.06,v.y))),1.); }` }));
  for (let s = 0; s < NA; s += 64) { const G = own(new THREE.BufferGeometry()), ix = [], cut = (A, k) => { const o = new Float32Array(65 * NR * k); for (let a = 0; a <= 64; a++) o.set(A.subarray(((s + a) % NA) * NR * k, ((s + a) % NA + 1) * NR * k), a * NR * k); if (k === 2) for (let i = 64 * NR * 2; i < o.length; i += 2) if (s + 64 === NA) o[i] = 14; return new THREE.BufferAttribute(o, k); };
    G.setAttribute('position', cut(pos, 3)); G.setAttribute('color', cut(col, 3)); G.setAttribute('uv', cut(uv, 2)); for (let a = 0; a < 64; a++) for (let j = 0; j < NR - 1; j++) { const e = a * NR + j; ix.push(e, e + 1, e + NR, e + 1, e + NR + 1, e + NR); } G.setIndex(ix); const o = new THREE.Mesh(G, m); o.renderOrder = 9; g.add(o); }
  return g;
}
// The sea: one tile of wind waves (blender/water.py) laid at four sizes, each running its own way. It mirrors the photographed sky, less so where the waves are too far off
// to see one by one (Bruneton's average for a rough sea), and the sun glitters off every slope that faces it.
function ocean(T, sun) {
  const [f, gain, tint = [1, 1, 1]] = T.photo, wind = T.rain ? 1.7 : 1, m = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, sun: { value: sun }, map: { value: skyT[f] }, k: { value: new THREE.Vector3(...tint).multiplyScalar(gain) }, a0: { value: Math.atan2(sun.z, sun.x) }, wT: { value: seaT }, hor: { value: new THREE.Color(T.fog) }, sc: { value: new THREE.Color(T.sun) }, fd: { value: T.fogD }, shT: { value: null }, shK: { value: new THREE.Vector4() }, sunI: { value: T.night ? .5 : T.sunI }, lit: { value: T.night ? .06 : Math.min(1.1, .45 + T.sunI * .14) } },
    vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: `varying vec3 w; uniform sampler2D shT,wT,map; uniform vec4 shK; uniform float t,fd,lit,a0,sunI; uniform vec3 sun,hor,sc,k;
      vec3 W(vec2 p,float size,vec2 dir,float v){ vec2 q=vec2(dot(p,dir),dot(p,vec2(-dir.y,dir.x)))/size; q.x-=t*v/size; vec3 s=(texture2D(wT,q).rgb-.5)*7.1; return vec3(s.x,s.y*dir.x-s.z*dir.y,s.y*dir.y+s.z*dir.x); } // height, slope in the world's x and z
      void main(){ vec3 V=cameraPosition-w; float D=length(V); V/=D; vec2 p=w.xz;
        vec3 a=W(p,310.,vec2(.94,.34),9.), b=W(p,83.,vec2(.77,-.64),5.), c=W(p,23.,vec2(.995,.1),2.6), d=W(p,6.1,vec2(.6,.8),1.3);
        float near=exp(-D/260.), gust=.7+.6*texture2D(wT,p/1900.+t*.0006).r; vec2 sl=(a.yz*.06+b.yz*.085+(c.yz*.085+d.yz*.07*exp(-D/90.))*gust)*${wind.toFixed(1)};
        float sg=mix(.17,.035,near)*gust*${wind.toFixed(1)}; vec3 N=normalize(vec3(-sl.x,1.,-sl.y)); float nv=max(.02,dot(N,V)); // sg: slopes too fine to see
        float F=.02+.98*pow(1.-nv,5.*exp(-2.69*sg))/(1.+22.7*pow(sg,1.5))*mix(.72,1.,near); vec3 R=reflect(-V,N); R.y=abs(R.y)+sg*1.7; R=normalize(R);
        vec2 su=vec2((atan(R.z,R.x)-a0)/6.28319+.5,max(asin(min(R.y,1.))/1.5708,.02)); vec3 q=vec3(0.); for(float i=-1.;i<1.5;i++) q+=textureLod(map,su+vec2(i*sg*.2,0.),mix(6.5,3.5,near)).rgb*(2.-abs(i))/4.; q*=q; vec3 S=min(q/(1.004-q),vec3(3.))*k; // smeared sideways, or a cloud's edge draws a line down the sea
        float hgt=a.x*.5+b.x*.35+c.x*.15; vec3 body=(vec3(.004,.030,.058)+vec3(.0,.040,.038)*smoothstep(-.5,2.2,hgt)*(.4+.6*max(0.,dot(V,vec3(-sun.x,0.,-sun.z)))+.3))*lit*1.25${T.rain ? '*vec3(1.1,.72,.52)' : ''};
        vec3 col=mix(body,S,F);
        vec3 hv=normalize(V+sun); vec2 ds=-hv.xz/hv.y-sl; float s2=2.*sg*sg+.0022; col+=sc*sunI*min(14.,exp(-dot(ds,ds)/s2)/s2*.028*(.02+.98*pow(1.-max(0.,dot(hv,V)),5.))/max(.12,nv)); // sun glitter
        float torn=c.x*.5+d.x*.35, cap=smoothstep(${T.rain ? '1.05,1.9' : '2.0,2.9'},a.x*.55+b.x*.8+(gust-1.)*.8)*smoothstep(-.1,.9,torn+.25); col=mix(col,mix(sc,vec3(1.),.6)*lit*${T.rain ? '.4' : '.62'},cap*.75);
        float s=texture2D(shT,(p-shK.xy)*shK.zw).r; if(s>.01){ float wave=fract(s*2.6-t*.13+b.x*.09+c.x*.03); // each swell runs in, breaks and thins out
          float f=smoothstep(.62,.98,s+b.x*.03)*.95+smoothstep(.66,1.,wave)*smoothstep(.2,.65,s)*.85; f*=smoothstep(-.7,.7,torn+f*.55-.25+max(0.,s-.92)*4.); col=mix(mix(col,vec3(.035,.24,.26)*lit,.5*s),mix(sc,vec3(1.),.6)*lit*.78,clamp(f,0.,1.)); }
        vec3 fc=hor*(1.+vec3(.55,.3,.08)*pow(max(0.,dot(-V,normalize(vec3(${AZ[0]},.08,${AZ[1]})))),6.)); gl_FragColor=vec4(mix(col,fc,1.-exp(-fd*fd*D*D*.55)),1.); }`,
  });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), m); o.frustumCulled = false; o.renderOrder = 9; /* after the land, so hidden water costs nothing */ return o;
}

// ---- art baked by blender/nature.py ----
const tl = new THREE.TextureLoader(), pic = f => tl.loadAsync(new URL(`../models/${f}`, import.meta.url).href), tile = async f => { const q = await pic(f); q.wrapS = q.wrapT = THREE.RepeatWrapping; q.anisotropy = 8; return q; };
export const bc3 = async (f, w, H = w / 2) => { // GPU block compression with every mip level (blender/plants.py)
  const d = new Uint8Array(await new Response((await fetch(new URL(`../models/${f}.bc3.gz`, import.meta.url))).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), mips = []; let h = H, o = 0;
  for (let W = w; ; W /= 2, h /= 2) { const l = W * h; mips.push({ data: d.subarray(o, o += l), width: W, height: h }); if (h <= 4) break; }
  const q = new THREE.CompressedTexture(mips, w, H, THREE.RGBA_S3TC_DXT5_Format); q.minFilter = THREE.LinearMipmapLinearFilter; q.magFilter = THREE.LinearFilter; q.anisotropy = 4; q.needsUpdate = true; return q; };
export const scan = {}, skyT = {}, SURF = {}, PLANT = {}, NEAR3 = {}, WALL_T = []; // GPU copies are dropped with each road and come back by themselves when a road needs them again
export const [tarT, conT, paveT, wearT, aspT, seaT, railT, zincT, builtT, BUILT] = await Promise.all([tile('s_tarred_gravel.png'), tile('s_concrete.png'), tile('s_paving.png'), tile('s_wear.png'), tile('s_asphalt.png'), tile('s_water.png'), tile('t_rail.png'), tile('s_rail.png'), bc3('b_road', 4096, 4096), new GLTFLoader().loadAsync(new URL('../models/roadside.glb', import.meta.url).href).then(({ scene }) => Object.fromEntries(scene.children.map(o => (o.geometry.userData.id = o.name, [o.name, o.geometry])))), ...['rock_face_03', 'rock_08', 'cliff_side', 'withered_grass', 'sparse_grass', 'snow_02', 'dry_ground_rocks'].flatMap(n => [tile(`s_${n}.png`).then(q => { scan[n] = [q, scan[n]?.[1]]; }), tile(`c_${n}.jpg`).then(q => { scan[n] = [scan[n]?.[0], q]; })]),
  ...Object.keys(SKIES).map(n => pic(`sky_${n}.jpg`).then(q => { q.wrapS = THREE.RepeatWrapping; skyT[n] = q; })), ...['pass', 'coast', 'mesa', 'wood'].map(n => Promise.all([bc3(`p_${n}`, 8192), bc3(`n_${n}`, 4096)]).then(q => { PLANT[n] = q; })), ...['pass', 'coast'].map(n => Promise.all([bc3(`b_${n}`, 2048), fetch(new URL(`../models/b_${n}.json`, import.meta.url)).then(q => q.json())]).then(q => { q[0].colorSpace = THREE.SRGBColorSpace; NEAR3[n] = q; })), ...[0, 1, 2, 3].map(k => Promise.all([pic(`f_${k}.webp`), pic(`g_${k}.webp`)]).then(q => { q[0].colorSpace = THREE.SRGBColorSpace; q.forEach(o => { o.anisotropy = 8; }); WALL_T[k] = q; }))]);
for (const [k, a, b] of [['coast', 'rock_face_03', 'withered_grass'], ['pass', 'rock_08', 'sparse_grass'], ['snow', 'rock_08', 'snow_02'], ['mesa', 'cliff_side', 'dry_ground_rocks'], ['city', 'rock_08', 'dry_ground_rocks']]) SURF[k] = [scan[a][0], scan[b][0], scan[a][1], scan[b][1]];
railT.colorSpace = builtT.colorSpace = THREE.SRGBColorSpace; for (const [q] of Object.values(PLANT)) q.colorSpace = THREE.SRGBColorSpace;
// City walls (blender/facades.py). uv counts bays (2.6 m) and floors (3.2 m); uv.x < -5 means plain trim whose tone is uv.y. Behind the glass every bay is a real room: the shader walks the view ray to its walls, floor and ceiling.
function wallMat(k, lit) {
  const [col, nrm] = WALL_T[k], m = new THREE.MeshStandardMaterial({ roughness: .85 }); m.customProgramCacheKey = () => 'wall' + (k && 1 + (k === 2)) + lit; m.onBeforeCompile = s => {
    s.uniforms.fT = { value: col }; s.uniforms.gT = { value: nrm }; s.uniforms.uTr = { value: new THREE.Color([0x3a3e42, 0x989184, 0x8c8474, 0x8e8e8c][k]) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; varying vec3 vE, vX, vN0, vWp; varying float vS;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vB = uv; vN0 = normal; mat3 iM = mat3(instanceMatrix); vec4 wq = instanceMatrix * vec4(position, 1.); vWp = vec3(wq.x, position.y, wq.z); vec3 e0 = transpose(iM) * (cameraPosition - wq.xyz); vE = e0 / vec3(dot(iM[0], iM[0]), dot(iM[1], iM[1]), dot(iM[2], iM[2])); vS = fract(instanceMatrix[3].x * .137 + instanceMatrix[3].z * .071); vX = normalMatrix * iM * cross(vec3(0., 1., 0.), normal);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vB; varying vec3 vE, vX, vN0, vWp; varying float vS; uniform sampler2D fT, gT; uniform vec3 uTr; vec4 fB = vec4(.5, .5, 1., 1.); float gl = 0.;
      float h1(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`)
    .replace('#include <map_fragment>', `bool wall = vB.x > -5.; vec2 bc = floor(vB), bf = fract(vB); float shop = step(bc.y, .5), row = shop > .5 ? 0. : 1. + mod(bc.y - 1., 3.), seed = vS * 91. + dot(vN0, vec3(3., 0., 7.)) * 5.;
      vec2 dx = dFdx(vB) * .25, dy = dFdy(vB) * .25;
      if (wall) { vec2 tu = (vec2(mod(bc.x, 4.), row) + bf) * .25; vec4 A = textureGrad(fT, tu, dx, dy); fB = textureGrad(gT, tu, dx, dy); gl = clamp(A.a * 2. - 1., 0., 1.); diffuseColor.rgb *= mix(mix(vec3(dot(A.rgb, vec3(.33))), A.rgb, ${k === 2 ? '1.' : '.55'}), vec3(.012, .016, .02), gl); } else diffuseColor.rgb *= vB.y < .02 ? vec3(.02) : uTr * vB.y;
      if (wall) { vec2 cq = vec2(vB.x * .37 + vS * 7., vB.y * .43 + vS * 3.), cd = dFdx(cq), ce = dFdy(cq); float ct = textureGrad(cT, .02 + .96 * fract(cq), cd, ce).r; diffuseColor.rgb *= mix(clamp(1. + (ct - .5) * 2.6, .35, 1.3), 1., gl); } // the same rain streaks and patchy tone as the cast concrete, so no wall is one flat colour`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.82, .05, gl);')
    .replace('#include <normal_fragment_maps>', `vec3 wallN = normal; if (wall) { vec2 q = fB.rg * 2. - 1.; vec2 pane = (vec2(h1(vec3(bc, seed)), h1(vec3(bc, seed + 9.))) - .5) * .03; q = mix(q * 1.3, pane, gl); normal = normalize(normalize(vX) * q.x + (viewMatrix * vec4(0., 1., 0., 0.)).xyz * q.y + normal * sqrt(max(.05, 1. - dot(q, q)))); }`)
    .replace('#include <emissivemap_fragment>', `vec3 T0 = cross(vec3(0., 1., 0.), vN0);
      if (gl > .01) { // the room behind this pane
        float two = ${k ? '0.' : '1.'} + shop > .5 ? 2. : 1.; vec2 rc = vec2(floor(vB.x / two), bc.y); vec3 S = vec3(2.6 * two, 3.2, shop > .5 ? 7. : ${k ? '4.' : '7.'}), p = vec3((vB.x / two - rc.x) * S.x, bf.y * 3.2, 0.), d = vec3(-dot(vE, T0), -vE.y, max(dot(vE, vN0), .001)); d = normalize(d);
        vec3 id = vec3(rc, seed); float a = h1(id), b = h1(id + 17.), c = h1(id + 31.), busy = h1(vec3(3., bc.y, seed));
        vec3 q = (step(0., d) * S - p) / (d + vec3(1e-5)); float t = min(q.x, min(q.y, q.z)); vec3 h = p + d * t; bool back = t == q.z, side = t == q.x, up = !back && !side && d.y > 0.;
        vec3 wc = mix(vec3(.62, .52, .40), mix(vec3(.38, .47, .50), vec3(.66, .62, .55), c), step(.45, b)), kc = up ? vec3(.75) : back || side ? wc : vec3(.20, .13, .08);
        if (back) { float px = h.x / S.x; kc *= smoothstep(.02, .03, abs(px - .3 - c * .3) - .13) * .55 + .45; if (h.y < .9 + .5 * h1(id + floor(px * 4.))) kc *= .4; } // a picture or doorway, and furniture along the wall
        if (shop > .5 && c > .38 && (side || back)) { vec2 g = vec2(side ? h.z : h.x, h.y) * vec2(3.1 + b * 5., 2.6); vec3 it = vec3(floor(g), seed + rc.x); kc = h.y < 2.2 ? mix(vec3(.10), mix(vec3(.15 + .6 * h1(it + 2.)), vec3(h1(it), h1(it + 5.), h1(it + 9.)), .3) * mix(vec3(1.), vec3(h1(id + 3.), h1(id + 4.), h1(id + 6.)) + .35, .5), step(.16, fract(g.y)) * step(.12, fract(g.x))) : kc; } // stocked shelves
        float tf = (S.z * .35) / d.z; vec3 f = p + d * tf; if (tf < t && f.y < .75 + .35 * step(.5, h1(id + floor(f.x * 1.4))) && h1(id + floor(f.x * 1.4) + 3.) > .4) { kc = vec3(.10, .08, .07); h = f; } // chairs, desks, plants in front
        vec3 L = vec3(S.x * .5, 2.7, S.z * .45) - h; float lum = 1.5 / (1. + dot(L, L) * .28); if (up) lum += 3. * step(abs(h.x / S.x - .5), ${k ? '.12' : '.4'}) * step(abs(fract(h.z / ${k ? '4.' : '1.8'}) - .5), ${k ? '.1' : '.12'});
        float on = shop > .5 ? step(.16, a) : step(a, ${k ? '.34' : '(busy < .3 ? .92 : .22)'}); vec3 lc = mix(vec3(1., .66, .34), vec3(1., .84, .62), c); lc = b > .86 ? vec3(.62, .80, 1.) : lc; ${k ? '' : 'lc = mix(vec3(.86, .94, 1.), vec3(1., .90, .74), step(.6, c));'} if (shop > .5) lc = mix(vec3(1., .82, .58), vec3(.88, .95, 1.), step(.5, c));
        vec3 room = kc * lc * lum; float blind = shop > .5 ? 0. : h1(id + 47.); vec2 w = vec2(fract(vB.x), bf.y);
        float cover = blind > .55 ? step(1. - (blind - .55) * 1.7, w.y) : blind > .25 ? step(.62 - blind * .5, abs(w.x - .5) * 2.) : 0.; vec3 cloth = lc * mix(vec3(.5, .42, .32), vec3(.62, .60, .55), b) * (blind > .55 ? .8 + .2 * sin(w.y * 170.) : .7 + .3 * sin(w.x * 95.)) * .55; room = mix(room, cloth, cover);
        float far = smoothstep(.3, 1.1, length(fwidth(vB))); room = mix(room, lc * .30, far); // too small to see: just its light
        if (b < .05 && shop < .5) { on = 1.; room = vec3(.10, .16, .30) * (cover > .5 ? .5 : 1.); } // someone watching television
        totalEmissiveRadiance += gl * room * (on * (.55 + .9 * h1(id + 71.)) + .012) * ${lit.toFixed(2)};
      }
      if (wall && shop > .5 && bf.y > .765 && bf.y < .925 && abs(bf.x - .5) < .43) { float g = h1(vec3(floor(vB.x / 2.), 5., seed)); vec3 sc = g < .3 ? vec3(1., .30, .16) : g < .5 ? vec3(.20, .65, 1.) : g < .75 ? vec3(1., .72, .35) : vec3(.9, .95, 1.); vec2 z = vec2((bf.x - .07) * 12., (bf.y - .765) / .16); float ink = step(.3, h1(vec3(floor(z.x * 1.6), floor(z.y * 3.), g * 50.))) * step(abs(z.y - .5), .3) * step(.12, fract(z.x * .8)); totalEmissiveRadiance += sc * (.07 + ink * .9) * step(.12, g) * ${lit.toFixed(2)}; } // lit shop signs
      { // street lamps light the walls from below, unevenly; the overcast sky gives the rest
        vec3 un = (vec4(normal, 0.) * viewMatrix).xyz; float pool = .45 + .9 * texture2D(uCl, vWp.xz * .011).r, low = max(0., dot(un, normalize(vec3(0., -.75, 0.) + (vec4(wallN, 0.) * viewMatrix).xyz + vec3(.001)))); vec3 lamp = mix(vec3(1., .70, .42), vec3(.95, .88, .78), step(.45, vS));
        totalEmissiveRadiance += diffuseColor.rgb * (1. - gl) * fB.b * fB.b * (lamp * 1.15 * pool * low * exp(-max(vWp.y, 0.) * .075) + vec3(.075, .08, .10) * (.6 + .4 * un.y)) * ${lit.toFixed(2)}; }`)
    .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= fB.b; reflectedLight.indirectSpecular *= fB.b; reflectedLight.directDiffuse *= .4 + .6 * fB.b;')
    .replace('uniform sampler2D fT, gT;', 'uniform sampler2D fT, gT, uCl, cT;'); s.uniforms.cT = { value: conT }; s.uniforms.uCl = CLOUD.tex; }; return m;
}
// Relief textures hold brightness in R and the normal in GB; bump() tilts the shading normal using the uv's own direction on screen.
const BUMP = 'vec3 bump(vec3 N, vec2 n, vec2 uv, vec3 P){ vec3 px=dFdx(P), py=dFdy(P), a=cross(py,N), b=cross(N,px); vec2 ux=dFdx(uv), uy=dFdy(uv); vec3 T=a*ux.x+b*uy.x, B=a*ux.y+b*uy.y; float d=max(dot(T,T),dot(B,B)); return normalize(N+(T*n.x+B*n.y)*(d==0.?0.:inversesqrt(d))); }\n';
// l holds baked darkness: x = sun blocked by the landscape, y = sky blocked. Meshes without it read 0, fully lit. Clouds drift over everything as a second, moving shadow.
export const CLOUD = { tex: { value: null }, k: { value: new THREE.Vector3() } }, SHADE = `float cs=1.-uCk.z*smoothstep(.4,.62,texture2D(uCl,vW*.00085+uCk.xy).r), sv=max(0.,1.-vL.x)*cs; reflectedLight.directDiffuse*=sv; reflectedLight.indirectDiffuse*=(1.-vL.y*.75)*(1.+.3*(1.-sv));`;
export const FOOT = { t: { value: null }, k: { value: new THREE.Vector4() } }; // where plants and stones stand: 2 m squares of shade and leaf litter that the ground is drawn with
export const relief = (m, key, uni, vs, map, normal, light = '') => { m.customProgramCacheKey = () => key; m.onBeforeCompile = s => {
  for (const k in uni) s.uniforms[k] = { value: uni[k] }; s.uniforms.uCl = CLOUD.tex; s.uniforms.uCk = CLOUD.k; s.uniforms.uFt = FOOT.t; s.uniforms.uFk = FOOT.k; const std = s.fragmentShader.includes('directSpecular *') || m.isMeshStandardMaterial;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 l; varying vec2 vL, vW;' + (vs ? 'attribute float k; varying float vK, vY; varying vec2 vG;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = l;' + (vs ? 'vK = k; vG = uv; vY = position.y;' : '')).replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 q = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n q = instanceMatrix * q;\n#endif\n vW = (modelMatrix * q).xz; }');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vL, vW; uniform sampler2D uCl, uFt; uniform vec3 uCk; uniform vec4 uFk;' + (vs ? 'varying float vK, vY; varying vec2 vG;' : '') + Object.keys(uni).map(k => `uniform sampler2D ${k};`).join('') + BUMP).replace('#include <map_fragment>', map).replace('#include <normal_fragment_maps>', normal).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SHADE + (std ? 'reflectedLight.directSpecular*=sv; reflectedLight.indirectSpecular*=1.-vL.y*.8;' : '') + light);
}; return m; };
// What traffic does to tarmac, placed by metres along (rS) and across (rD) the road so it never repeats: packed stones (blender/asphalt.py), polished wheel tracks with
// an oily stripe between them, rubber laid along the racing line of each bend (lineT: where it runs, how much), now and then newer asphalt or hairline cracks, worn paint.
const ROADWEAR = `float rD=(vMapUv.x-.5)*16.8, rS=vMapUv.y*20., aD=abs(rD), pt=smoothstep(.15,.28,diffuseColor.r); vec3 sT=texture2D(aspT,vec2(rD,rS)/2.1).rgb; vec2 wW=mat2(.803,.596,-.596,.803)*vW/12.; vec3 wT=texture2D(wearT,wW).rgb; float wN=texture2D(uCl,vW*.0061).r, wB=texture2D(wearT,wW*.21+.4).b;
   float ln=aD-mix(1.8,5.3,step(3.55,aD))+(texture2D(uCl,vec2(rS*.0009,.3)).r-.5)*.35, on=smoothstep(7.2,6.9,aD), track=exp(-pow((abs(ln)-.78)/.27,2.))*on, oil=exp(-pow(ln/.36,2.))*on*(.5+wB);
   vec2 rl=texture2D(lineT,vec2(rS*LK,.5)).rg; float q1=rD-rl.x, q2=rD-rl.x*.55+.9; // two favourite lines through a bend, each many tyres wide
   float s1=texture2D(wearT,vec2(q1*.47,rS*.0031)).b, s2=texture2D(wearT,vec2(q2*.71+.5,rS*.0047)).b, rub=rl.y*on*max(smoothstep(.54,.40,s1)*exp(-q1*q1/9.),.8*smoothstep(.50,.38,s2)*exp(-q2*q2/12.)); rub=min(1.,rub+rl.y*.22*exp(-q1*q1/5.))*(.72+.5*(1.-sT.r));
   float lane=floor((rD+7.1)/3.55), lx=fract((rD+7.1)/3.55)*3.55; vec2 id=vec2(floor(rS/71.+lane*.37),lane); vec4 h=fract(sin(dot(id,vec2(12.99,78.23))*vec4(1.,1.31,1.73,2.17))*43758.5); float py=mod(rS+lane*.37*71.,71.)-4.-h.y*18., pl=9.+h.z*32.;
   float edge=min(min(lx-.12,3.43-lx),min(py,pl-py))+(sT.r-.4)*.05, newer=step(h.x,.16)*smoothstep(0.,.03,edge)*on;
   float crack=(1.-wT.r)*smoothstep(.60,.74,wN)*(1.-newer)*.55, seam=smoothstep(.022,.008,abs(aD-3.78+(wB-.5)*.22))*.3;
   float bare=pt*smoothstep(.50,.74,(1.-sT.r)*.40+wT.b*.42+track*.10+wN*.14); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.044,.043),bare*.85); pt*=1.-bare;
   vec3 dry=diffuseColor.rgb*mix(.62*(.10+1.3*sT.r+3.4*max(0.,sT.r-.58)),.8+.45*sT.r,pt)*(.80+.40*aL)*(.76+.48*wB)*(.86+.28*wT.b);
   dry*=(1.+.10*track)*(1.-.28*oil)*mix(1.,.72+.1*h.w,newer)*(1.-crack)*(1.-seam); diffuseColor.rgb=dry*(1.-.86*rub);
`;
// Cliffs: the broad layer of rock is stretched into level beds in the desert, and into upright weathering streaks elsewhere.
const landMat = (c, beds, city, [rockT, turfT, rockC, turfC]) => relief(new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color().setScalar(c) }), 'land' + !!beds + !!city, { rockT, turfT, rockC, turfC, ...(city && { paveT }) }, true,
  `vec3 rA=texture2D(rockT,vG*2.6).rgb, tA=texture2D(turfT,vG*4.7).rgb; float mR=texture2D(rockT,${beds ? 'vec2(vG.y*.07+rA.r*.03,vY*.043+rA.r*.02)' : 'vec2(vG.y*.75,vY*.028+vG.x*.1)'}).r, mT=texture2D(turfT,vG*.53).r, kk=smoothstep(.25,.75,vK+(rA.r-.5)*.9), mm=texture2D(turfT,vW*.0041).r, m2; vec3 rB=texture2D(rockT,vG*.55).rgb, rD=texture2D(rockT,vW*.013+.3).rgb; m2=rD.r;
   diffuseColor.rgb*=mix(vec3((.25+1.5*tA.r)*(.45+1.1*mT)),${beds ? '(.35+1.3*rA.r)*mix(vec3(.62,.5,.5),vec3(1.32,1.22,1.12),smoothstep(.3,.68,mR))' : '(.2+1.6*rA.r)*(.3+1.4*mR)*vec3(1.)'},kk);
   float white=smoothstep(.42,.62,min(vColor.r,vColor.b)+(mix(rA.r,tA.r,.4)-.5)*.55+(m2-.5)*.5); diffuseColor.rgb*=mix(mix(texture2D(turfC,vG*4.7).rgb,texture2D(rockC,vG*2.6).rgb,kk)*2.,vec3(1.),white);
   diffuseColor.rgb*=mix(vec3(.66,.72,.7),vec3(1.3,1.22,1.1),smoothstep(.3,.7,mm*.6+m2*.4))*mix(1.,.45+1.1*rB.r,.35+.5*kk);
   ${city ? `vec2 pU=vG.yx*5.833; vec3 pT=texture2D(paveT,pU).rgb; float kerb=smoothstep(.31,.29,vG.x*14.); // pavement slabs (blender/concrete.py) behind a kerb of 90 cm stones
   diffuseColor.rgb=mix(vec3(.078,.079,.080)*(.12+1.76*pT.r),vec3(.115,.115,.113)*(.6+.8*rA.r)*(1.-.8*smoothstep(.485,.497,abs(fract(vG.y*15.55)-.5)))*(1.-.7*smoothstep(.03,.0,abs(vG.x*14.-.3))),kerb)*(.6+.8*m2)/max(vColor.rgb,vec3(.004)); /* the ground's own tint is multiplied in later: cancel it */` : 'float ft=texture2D(uFt,(vW-uFk.xy)*uFk.zw).r; ft=smoothstep(.04,.85,ft+(tA.r-.5)*.5*min(1.,ft*5.)); diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.50,.45,.34),vec3(.62,.64,.68),white),ft);'}`,
  city ? 'normal=bump(normal,(pT.gb-.5)*1.3*(1.-kerb),pU,-vViewPosition);' : 'normal=bump(bump(normal,(rD.gb-.5)*1.5,vW,-vViewPosition),mix((tA.gb-.5)*1.9+(rB.gb-.5)*.7,(rA.gb-.5)*2.8+(rB.gb-.5)*2.4,kk),vG,-vViewPosition);', city ? 'reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.62,.47,.36)*exp(-vG.x*.9);' : `
   #if NUM_DIR_LIGHTS > 0
   { vec3 L=directionalLights[0].direction, V=normalize(vViewPosition); float b=max(0.,dot(-V,L)), g=1.-abs(dot(normal,V)); reflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*sv*(1.-kk)*(1.-white)*(b*b*b*.3+.08)*g*g; }
   #endif`);
// Scanned plants (Poly Haven, CC0; see blender/plants.py): one upright card each that turns to face whoever is looking, camera or sun, and blends the two nearest of 16 photos.
// Rows: [bottom of the row in the atlas, its height, width m, height m, size in the game].
export const ROWS = {
  wood: [[.75, .25, 5.09, 8.91, 1.25], [.5, .25, 2.97, 14.5, 1.3, .48], [.25, .25, 3.01, 14.67, 1.15, .59], [.125, .125, 3.12, .63, 1.3], [0, .125, 2.39, .52, 1.4]],
  pass: [[.75, .25, 5.09, 8.91, 1.25], [.5, .25, 4.13, 7.87, 1.35], [.25, .25, 4.4, 5.97, 1.4], [.125, .125, 2.19, 2.36, .7], [0, .125, 2.39, .52, 1.3]],
  coast: [[.75, .25, 6.43, 3.44, 1.9], [.5, .25, 5.45, 3.27, 1.3], [.25, .25, 3.23, 2.61, 1.3], [.125, .125, 2.19, 2.36, .75], [0, .125, 2.39, .52, 1.4]],
  mesa: [[.75, .25, 1.16, 2.74, 1.7], [.5, .25, .51, .55, 3], [.25, .25, 1.72, 2.18, .75], [.125, .125, .75, .54, 2.4], [0, .125, 2.39, .52, 1.2]],
};
const TURN = `mat3 iM = mat3(instanceMatrix); vec3 iC = instanceMatrix[3].xyz, toC = projectionMatrix[3][3] > .5 ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : -(transpose(mat3(viewMatrix)) * viewMatrix[3].xyz) - iC;
  vec3 dl = transpose(iM) * vec3(toC.x, 0., toC.z); dl.y = 0.; dl = normalize(dl); vec3 rl = vec3(dl.z, 0., -dl.x); transformed = rl * position.x + vec3(0., position.y, 0.); float vf = fract(atan(-dl.z, dl.x) / 6.28319 + 1.) * 16., v0 = floor(vf);
  vP = vec4((v0 + uv.x) / 16., (mod(v0 + 1., 16.) + uv.x) / 16., uv.y, smoothstep(.3, .7, vf - v0)); vR = normalize(iM * rl); vD = normalize(iM * dl); vS = smoothstep(145., 180., iC.y);
  vH = position.y; vec3 wr = iM * rl * position.x; transformed.y += dot(wr.xz, root.xy) / length(iM[1]) * mix(1., .35 * exp(-position.y * .8), step(1.8, wide)); // the foot of the plant follows the slope it grows on
  { float g = uT * 1.3 + iC.x * .07 + iC.z * .05, a = min(position.y, 6.) * position.y * .0022 * (.6 + sin(g * .37)); transformed += rl * a * (sin(g) + .5 * sin(g * 2.7 + position.x)); } // wind
  vG = vec4(soil, root.z); vN = near3 > .5 && projectionMatrix[3][3] < .5 && projectionMatrix[1][1] < 3. ? 1. - smoothstep(28., 36., length(toC)) : 0.; if (vN > .99) transformed = vec3(0.);`;
const PICK = 'vec4 pc = mix(texture2D(plantT, vP.xz), texture2D(plantT, vP.yz), vP.w); vec2 lx = dFdx(vP.xz) * vec2(8192., 4096.), ly = dFdy(vP.xz) * vec2(8192., 4096.); float far = .5 * log2(max(dot(lx, lx), dot(ly, ly)));'; // far = how many times over the photo has been halved
export const WIND = { value: 0 };
export function plantMats(tex, nrm, snow) {
  const V = s => { s.uniforms.plantT = { value: tex }; s.uniforms.plantN = { value: nrm }; s.uniforms.uT = WIND; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vP; varying vec3 vR, vD; varying float vS, vH; varying vec4 vG; varying float vN; attribute vec3 root, soil; attribute float wide, near3; uniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + TURN); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vP; varying vec3 vR, vD; varying float vS, vH; varying vec4 vG; varying float vN; uniform sampler2D plantT, plantN;'); };
  const m = new THREE.MeshLambertMaterial({ alphaToCoverage: true, side: THREE.DoubleSide }), d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'plant' + snow; d.customProgramCacheKey = () => 'plantD';
  m.onBeforeCompile = s => { V(s); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `${PICK} vec3 pn = mix(texture2D(plantN, vP.xz), texture2D(plantN, vP.yz), vP.w).rga; float low = exp(-vH / vG.w), ground = vG.w < .11 ? .5 : 0.; vec2 pq = pn.rg * 2. - 1.; vec3 wN = vR * pq.x + vec3(0., pq.y, 0.) + vD * sqrt(max(.04, 1. - dot(pq, pq))); wN = normalize(wN); wN = normalize(wN + vec3(0., .25, 0.));
      diffuseColor.rgb *= pc.rgb${snow ? ' * mix(vec3(.42, .56, .5), vec3(1.02, 1.05, .9), smoothstep(.02, .3, pc.g))' : ''}; diffuseColor.a = mix(clamp((pc.a - .4) / max(fwidth(pc.a), .001) + .5, 0., 1.), min(1., pc.a * 1.6), smoothstep(1.8, 4., far)); diffuseColor.a *= smoothstep(-.02, .10 * vG.w, vH - .16 * vG.w * fract(sin(dot(floor(vP.xz * vec2(1600., 900.)), vec2(12.9, 78.2))) * 43758.5)); diffuseColor.a *= 1. - vN; if (diffuseColor.a < .2) discard; // crisp leaves up close, honest see-through crowns far off
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .82, .88), max(${snow.toFixed(2)}, vS * ${snow ? '.9' : '0.'}) * smoothstep(-.3, .4, pq.y + (pn.b - .5) * .5));
      diffuseColor.rgb = mix(diffuseColor.rgb, vG.rgb * (ground > 0. ? .55 + 1.1 * pc.g / .4 : 1.), max(low * .75, ground)); pn.b *= 1. - .55 * low;`) // the foot takes the colour of the soil and sits in its own shade
    .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(wN, 0.)).xyz), nonPerturbedNormal = normal;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= .5 + .7 * pn.b; reflectedLight.directDiffuse *= .6 + .5 * pn.b;
      #if NUM_DIR_LIGHTS > 0
       { vec3 L = directionalLights[0].direction; float back = max(0., dot(-normalize(vViewPosition), L)); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1, 1.1, .6) * directionalLights[0].color * pn.b * (.12 + .25 * back * back * back); } // light coming through the leaves
      #endif`); };
  d.onBeforeCompile = s => { V(s); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `${PICK} if (pc.a < .4) discard;`); };
  return [m, d];
}
// Solid trees for close by (blender/trees3d.py): the same scans as the photo cards, so one can fade into the other. Lit as one round crown, with a little of each branch's own tilt.
function solidMat(tex, snow) {
  const m = new THREE.MeshLambertMaterial({ alphaToCoverage: true, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'solid' + snow; m.onBeforeCompile = s => {
    s.uniforms.t3 = { value: tex }; s.uniforms.uT = WIND;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; attribute vec3 root, soil; uniform float uT; varying vec2 vU; varying vec3 vNw, vSo, vWv; varying vec4 vA;').replace('#include <begin_vertex>', `#include <begin_vertex>
      mat3 iM = mat3(instanceMatrix); vec3 iC = instanceMatrix[3].xyz, wp = iM * position; vU = uv; vSo = soil; vWv = wp + iC; float far = length(iC - cameraPosition), up = length(iM[1]);
      vA = vec4(ao, 1. - smoothstep(35., 42., far), smoothstep(145., 180., iC.y), exp(-position.y / root.z)); vNw = normalize(iM * vec3(position.x, .12 + .22 * length(position.xz), position.z));
      transformed.y += dot(wp.xz, root.xy) / up * .35 * exp(-position.y * .8);
      { float g = uT * 1.3 + iC.x * .07 + iC.z * .05, a = min(position.y, 6.) * position.y * .0022 * (.6 + sin(g * .37)), q = length(position.xz); transformed.x += a * (sin(g) + .5 * sin(g * 2.7)); transformed.y += q * .018 * sin(g * 2.1 + position.x * 1.3 + position.z * 1.7 + position.y); }
      if (vA.y < .01) transformed = vec3(0.);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D t3; varying vec2 vU; varying vec3 vNw, vSo, vWv; varying vec4 vA;').replace('#include <map_fragment>', `vec4 pc = texture2D(t3, vU); vec2 lx = dFdx(vU) * vec2(2048., 1024.), ly = dFdy(vU) * vec2(2048., 1024.); float lod = .5 * log2(max(dot(lx, lx), dot(ly, ly)));
      vec3 fN = normalize(cross(dFdx(vWv), dFdy(vWv))), wN = normalize(vNw); fN *= dot(fN, wN) < 0. ? -1. : 1.; wN = normalize(mix(wN, fN, .5) + vec3(0., .08, 0.));
      diffuseColor.rgb *= pc.rgb${snow ? ' * mix(vec3(.25, .33, .32), vec3(.6, .62, .52), smoothstep(.015, .16, pc.g))' : ''}; diffuseColor.a = mix(clamp((pc.a - .27) / max(fwidth(pc.a), .001) + .5, 0., 1.), min(1., pc.a * 1.5), smoothstep(2., 4., lod)) * vA.y; if (diffuseColor.a < .2) discard;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .82, .88), max(${snow > .5 ? '.9' : '0.'}, vA.z * ${snow ? '.9' : '0.'}) * .7 * smoothstep(.52, .98, abs(fN.y) * .4 + smoothstep(.05, .2, pc.g) * .6 + vA.x * .25 - .1)); diffuseColor.rgb = mix(diffuseColor.rgb, vSo, vA.w * .6);`)
    .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(wN, 0.)).xyz), nonPerturbedNormal = normal;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= .3 + .85 * vA.x; reflectedLight.directDiffuse *= .2 + .75 * vA.x * vA.x;
      #if NUM_DIR_LIGHTS > 0
       { vec3 L = directionalLights[0].direction; float back = max(0., dot(-normalize(vViewPosition), L)); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1, 1.1, .6) * directionalLights[0].color * vA.x * (.12 + .3 * back * back * back); }
      #endif`); }; return m;
}
export function card([v, h, w, H, k, bare]) { // bare = where the crown starts on a tall trunk: below it only a narrow strip is drawn, not the empty air beside it
  const part = (x, a, b) => { const q = new THREE.PlaneGeometry(w * k * x, H * k * (b - a)).translate(0, H * k * (a + b) / 2, 0), u = q.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, .5 + (u.getX(i) - .5) * x, a + (b - a) * u.getY(i)); return q; };
  const g = bare ? mergeGeometries([part(1, bare, 1), part(.34, 0, bare)]) : part(1, 0, 1), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, v + h * (.004 + .992 * u.getY(i))); g.userData.tall = H * k; g.userData.wide = w * k; g.setAttribute('wide', new THREE.Float32BufferAttribute(Array(u.count).fill(H * k * .6), 1)); return g; }
const skin = g => { const p = g.attributes.position, uv = [], k = []; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); uv.push((x + z * .8) / 6, (y + z * .3) / 6); k.push(1); } g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 1)); return g; }; // dresses any rock shape for landMat
const stone = (R, hex, top, det = 4) => { const g = lump(1.4, det, R, hex, top, .72), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = 1 + .16 * (fbm(x * 2 + 20, y * 2 + z * 1.6 + 20, 4) - .5); p.setXYZ(i, x * q, y * q, z * q); } return skin(g); };

// ---- prop geometry (vertex-coloured, one material) ----
const tint = (g, hex, top) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const p = g.attributes.position, c = new THREE.Color(hex), d = new THREE.Color(top ?? hex), a = []; g.computeBoundingBox(); const b = g.boundingBox; for (let i = 0; i < p.count; i++) { const q = c.clone().lerp(d, (p.getY(i) - b.min.y) / (b.max.y - b.min.y || 1)); a.push(q.r, q.g, q.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); return g; };
const bx = (w, h, d, x, y, z, c, t) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c, t);
function lump(r, det, R, c, t, sq = 1) { const g = new THREE.IcosahedronGeometry(r, det), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = .72 + .56 * noise(x * 2.1 / r + 9 + r, y * 2.1 / r + z * 1.7 / r + 20); p.setXYZ(i, x * q, y * q * sq, z * q); } g.computeVertexNormals(); return tint(g, c, t); }
const cactus = lo => { // ribbed columns with raised arms
  const col = (r, h, x, y, z, rz = 0) => { const seg = lo ? 5 : r > .2 ? 14 : 8, g = new THREE.CapsuleGeometry(r, h, lo ? 1 : 2, seg).toNonIndexed(), p = g.attributes.position, c = [], A = new THREE.Color(0x747c58), B = new THREE.Color(0x3c4630), q = new THREE.Color(); g.deleteAttribute('uv'); for (let i = 0; i < p.count; i++) { const rib = lo ? .4 : Math.round(Math.atan2(p.getZ(i), p.getX(i)) / 6.2832 * seg) & 1; p.setX(i, p.getX(i) * (1 - rib * .14)); p.setZ(i, p.getZ(i) * (1 - rib * .14)); q.copy(A).lerp(B, rib); c.push(q.r, q.g, q.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g.rotateZ(rz).translate(x, y, z); };
  const g = mergeGeometries([col(.27, 4.4, 0, 2.2, 0), col(.17, .55, .5, 2.1, 0, 1.45), col(.18, 1.5, .86, 3, 0), col(.16, .5, -.42, 2.8, .1, -1.4), col(.17, 1, -.72, 3.45, .1)]); g.userData.mat = 'prop'; return g; };
const hoodoo = R => { const pr = [2.6, 2.3, 1.8, 1.9, 1.5, 1.6, 1.2, 1.25, 1.6, 1.35].map((x, i) => new THREE.Vector2(x * (.85 + R() * .3), i * 1.05 - 1)); pr.push(new THREE.Vector2(0, 8.7)); const g = new THREE.LatheGeometry(pr, 11), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = .45 + 1.1 * noise(p.getX(i) * .8 + 40, p.getZ(i) * .8 + p.getY(i) * .45 + 40); p.setX(i, p.getX(i) * q); p.setZ(i, p.getZ(i) * q); } g.computeVertexNormals(); return skin(tint(g, 0x9c5030, 0xc47c50)); };
const arch = R => { // natural bridge over the road
  const g = new THREE.TorusGeometry(1, .26, 16, 44, 3.5).rotateZ(-.18), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y), c = 1 + (l - 1) * 1.05, q = 1 + .2 * (noise(x * 5 + 40, y * 5 + z * 9 + 40) - .5) * (l > 1 ? 1.6 : .5); p.setXYZ(i, x / l * c * q * 15.8, y / l * c * q * 14.6 - 1, z * 17 * (.7 + .6 * noise(x * 3 + 20, y * 3 + 20))); } g.computeVertexNormals(); return skin(tint(g, 0x94482a, 0xb86c42)); };
const HOUSES = { coast: ['coast0', 'coast1', 'coast2'], pass: ['pass0', 'pass1'], mesa: ['mesa0', 'mesa1'] }; // blender/roadside.py
function propGeos(st, R, T) {
  if (st.id !== 'city') {
    const [a, b, c, d, grass] = ROWS[T.wood ? 'wood' : st.id].map(card), w = T.snow, S = { coast: [0x6a5748, 0xa8937c], pass: [0x585c60, w ? 0xdde4ec : 0xaab0b6], mesa: [0x96502f, 0xc8875a] }[st.id], K = { coast: [0x7a6450, 0xb09a78], pass: [0x5c5e60, 0x9a9ea2], mesa: [0x9a5634, 0xc88c60] }[st.id];
    const o = { rock: stone(R, ...S), chip: stone(R, ...K, 0), grass, bush: d, lo: { rock: stone(R, ...S, 1) } };
    if (st.id === 'mesa') { Object.assign(o, { tree: cactus(0), tall: a, bush2: b, bush3: c, hoodoo: hoodoo(R) }); o.lo.tree = cactus(1); o.bush.userData.alt = [b, c]; } else { Object.assign(o, { tree: a, tall: b, tree3: c }); b.userData.alt = [c]; if (!T.wood) a.userData.alt = [c]; }
    return o;
  }
  return { bush: lump(1, 1, R, 0x0c1410, 0x1a2a20, .7) };
}

// Birds: flocks that circle over the land, and small ones on the verge that burst into the air as you come. All motion is in the shader.
function flocks(st, own, T, n, ground, tun, R) {
  const A = [], B = [], C = [], c = st.id === 'coast', big = { coast: 1.25, pass: 1.1, mesa: 2.1 }[st.id], col = { coast: [.9, .9, .88], pass: [.06, .06, .065], mesa: [.1, .075, .06] }[st.id];
  const add = (v, r, h, sp, size, up, k) => { A.push(v.x, v.y, v.z, up); B.push(r, h, sp, R() * 6.28); C.push(...k, size); };
  for (let i = 40; i < n - 20; i += 34 + R() * 40 | 0) { const s = c ? (R() < .75 ? 1 : -1) : R() < .5 ? 1 : -1, v = ground(i, s, 30 + R() * 60), y = Math.max(v.y, ground(i, 1, 0).y); v.y = y; const w = (.18 + R() * .1) * (R() < .5 ? -1 : 1) / (st.id === 'mesa' ? 1.8 : 1), m = st.id === 'mesa' ? 2 + R() * 3 : 5 + R() * 9; for (let q = 0; q < m; q++) add(v, 14 + R() * 40, 14 + R() * 26, w * (.8 + R() * .4), big * (.85 + R() * .3), 0, col); }
  for (let i = 60; i < n - 20; i += 45 + R() * 60 | 0) if (!tun[i]) { const s = R() < .5 ? 1 : -1; for (let q = 0, m = 6 + R() * 10; q < m; q++) { const v = ground(i + R() * 3, s, 10.8 + R() * 6), g = .5 + R() * .5; add(v, R() * 6.28, 9 + R() * 12, s * (5 + R() * 12), .42 + R() * .12, 1, [.16 * g, .13 * g, .1 * g]); } }
  const g = own(new THREE.InstancedBufferGeometry()); // x = span, z = length; 2 joints a side, so the wing bends as it beats
  const P = [], tri = (...a) => P.push(...a); tri(0, 0, -.42, .05, .03, -.1, -.05, .03, -.1); tri(.05, .03, -.1, .045, .01, .22, -.05, .03, -.1); tri(-.05, .03, -.1, .045, .01, .22, -.045, .01, .22); tri(0, 0, .16, .1, 0, .44, -.1, 0, .44);
  for (const s of [-1, 1]) { tri(s * .04, .02, -.17, s * .48, 0, -.2, s * .04, .02, .12); tri(s * .48, 0, -.2, s * .45, 0, .05, s * .04, .02, .12); tri(s * .48, 0, -.2, s * 1, 0, .1, s * .45, 0, .05); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); for (const [k, a] of [['a', A], ['b', B], ['c', C]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), 4)); g.instanceCount = A.length / 4;
  const h = new THREE.Color(T.hemi[0]).multiplyScalar(T.hemi[2] / Math.PI), sun = new THREE.Color(T.sun).multiplyScalar(T.sunI / Math.PI * .7);
  const o = new THREE.Mesh(g, own(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: WIND, h: { value: h }, sun: { value: sun }, f: { value: new THREE.Color(T.fog) }, fd: { value: T.fogD } }, vertexShader: `attribute vec4 a,b,c; uniform float t,fd; varying vec4 k;
    void main(){ vec3 p=position, o=a.xyz, F; float beat, flap, id=b.w;
      if(a.w<.5){ float w=t*b.z+id; o+=vec3(cos(w)*b.x,b.y+sin(t*.31+id)*3.,sin(w)*b.x*.7); F=vec3(-sin(w),.0,cos(w)*.7)*sign(b.z); beat=t*(9./c.w)+id*5.; flap=smoothstep(-.2,.5,sin(t*.5+id*3.))*(c.w>1.8?.25:.75); }
      else { float d=length(o-cameraPosition), e=1.-smoothstep(45.,130.,d+sin(id*7.)*14.); F=normalize(vec3(cos(b.x),.0,sin(b.x)*.6-.8)); o+=vec3(0.,.12+e*b.y,0.)+F*(e*18.+26.*smoothstep(60.,0.,d))+vec3(0.,7.*smoothstep(60.,0.,d),0.)+vec3(b.z*e*.8,0.,0.); beat=t*34.+id*5.; flap=step(.004,e); p.x*=mix(.18,1.,flap); }
      F=normalize(F); vec3 S=normalize(cross(F,vec3(0.,1.,0.))); float x=abs(p.x), y=sin(beat)*flap; p.y+=x*(.12+y*.75)-max(0.,x-.46)*y*.5; p.x*=1.-.2*abs(y);
      vec3 q=o+(S*p.x+vec3(0.,p.y,0.)-F*p.z)*c.w; if(a.w<.5) q.y+=p.x*c.w*.3*sign(b.z);
      float D=length(q-cameraPosition); k=vec4(c.rgb*(.75+.25*sin(id*9.)),exp(-fd*fd*D*D)); if(x>.9) k.rgb*=.25; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
    fragmentShader: 'varying vec4 k; uniform vec3 h,sun,f; void main(){ gl_FragColor=vec4(mix(f,k.rgb*(h+sun),k.w),1.); }' }))); o.frustumCulled = false; return o;
}

const MOSS = new THREE.Color(.70, .78, .56);
export function clouds() { // one drifting cloud map, shared by every road
  if (!cloudData) { const N = 256, f = (a, b) => fbm(a, b, 4); cloudData = new Uint8Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = i / 32, v = j / 32, a = smooth(.7, 1, i / N), b = smooth(.7, 1, j / N); cloudData[j * N + i] = 255 * lerp(lerp(f(u, v), f(u - 8, v), a), lerp(f(u, v - 8), f(u - 8, v - 8), a), b); } const c = new THREE.DataTexture(cloudData, N, N, THREE.RedFormat); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.magFilter = THREE.LinearFilter; c.minFilter = THREE.LinearMipmapLinearFilter; c.generateMipmaps = true; c.needsUpdate = true; CLOUD.tex.value = c; }
}
export const cloudAt = (x, z) => { const k = CLOUD.k.value, u = v => ((v % 1) + 1) % 1 * 256 | 0; return 1 - k.z * smooth(.4, .62, cloudData[u(z * .00085 + k.y) * 256 + u(x * .00085 + k.x)] / 255); };
export function rainfall(T, R, own) { // streaks or flakes in a box that wraps round the camera
  const N = 1400, a = new Float32Array(N * 6), e = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const x = R() * 40, y = R() * 18, z = R() * 40; a.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; } const g = own(new THREE.BufferGeometry()), F = T.snow ? '3.2' : '26.'; g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1));
  const rain = new (T.snow ? THREE.Points : THREE.LineSegments)(g, own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, o: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3() }, c: { value: new THREE.Color(T.night ? 0x9eb2e6 : 0xc8d2dc) } }, vertexShader: `attribute float e; uniform float t; uniform vec3 o,vel; varying float a; void main(){ vec3 b=vec3(40.,18.,40.), s=position${T.snow ? '+e*vec3(17.,7.,23.)+vec3(sin(t*.9+position.z),0.,cos(t*.7+position.x))*.5' : ''}, q=mod(s-vec3(0.,t*${F},0.)-o,b)-b*.5; q+=o; ${T.snow ? '' : 'q-=e*(vec3(0.,-26.,0.)-vel)*.016;'} vec4 m=viewMatrix*vec4(q,1.); a=smoothstep(1.,5.,-m.z)*(1.-e*${T.snow ? '.2' : '.7'}); gl_Position=projectionMatrix*m; ${T.snow ? 'gl_PointSize=clamp(46./-m.z,1.5,9.);' : ''} }`, fragmentShader: `uniform vec3 c; varying float a; void main(){ ${T.snow ? 'vec2 p=gl_PointCoord-.5; gl_FragColor=vec4(vec3(1.),a*.8*smoothstep(.25,.05,dot(p,p)));' : 'gl_FragColor=vec4(c,a*.3);'} }` }))); rain.frustumCulled = false;
  const last = new THREE.Vector3(); rain.userData.follow = (t, cam, dt) => { const u = rain.material.uniforms; u.t.value = t; u.o.value.copy(cam); if (dt > 0) u.vel.value.copy(cam).sub(last).divideScalar(dt).clampLength(0, 90); last.copy(cam); }; return rain;
}
export function lightOf(st, mood) { // the region's look with this mood's changes, colours measured from the sky photo
  const T = { night: false, rays: 1, wet: 0, grip: 1, tint: null, ...THEMES[st.id], ...MOODS[st.id][mood] };
  if (T.photo) { const [f, gain, tint = [1, 1, 1]] = T.photo, s = SKIES[f]; for (const [k, q] of [['fog', 'hor'], ['mid', 'mid'], ['top', 'top']]) T[k] = new THREE.Color(...s[q].map((v, i) => v * tint[i] * gain)); if (s.el) T.elev = Math.max(.15, Math.tan(s.el * Math.PI / 180));
    if (!T.night && T.sunI > 2) T.sunI *= 1.14;
    if (!T.night) { // fill light measured from the photo: what the sky gives from above, and what sunlit ground throws back up
      const up = T.mid.clone().lerp(T.top, .4); up.lerp(new THREE.Color().setScalar(up.r * .3 + up.g * .6 + up.b * .1), T.sunI > 2 && T.elev > .3 ? .2 : .5).multiplyScalar(Math.PI * (T.sunI > 2 && T.elev > .3 ? .8 : 1.1)); const was = T.hemi, floor = (T.sunI > 2 && T.elev > .3 ? .42 : .55) * was[2], e = Math.max(up.r, up.g, up.b); if (e < floor) up.multiplyScalar(floor / e);
      const g = new THREE.Color(was[1]), gl = Math.max(g.r, g.g, g.b), k = T.elev / Math.hypot(1, T.elev) * T.sunI; T.hemi = [up, new THREE.Color(T.sun).multiplyScalar(k).add(up).multiply(g.multiplyScalar(.26 / gl)), 1]; } }
  return T;
}
export function buildWorld(st, p, oneWay, mood = 0) {
  if (st.points) return buildRing(st, p, mood);
  const T = lightOf(st, mood), mesa = st.id === 'mesa', lit = T.night && st.id !== 'city', R = rng(st.seed + 5), root = new THREE.Group(), trash = [], city = st.id === 'city', coast = st.id === 'coast', pass = st.id === 'pass';
  const [rockT, turfT, rockC, turfC] = SURF[st.id === 'pass' && T.snow ? 'snow' : st.id];
  const sun = new THREE.Vector3(AZ[0], T.elev, AZ[1]).normalize(), own = o => (trash.push(o), o);
  const dome = sky(T, sun); dome.frustumCulled = false; dome.renderOrder = 10; root.add(dome); own(dome.geometry); own(dome.material); if (T.photo) own(skyT[T.photo[0]]); for (const q of [rockT, turfT, rockC, turfC]) own(q); if (!T.mist) dome.add(range(st, T, sun, own, rockT));
  let sea; if (coast) { sea = ocean(T, sun); root.add(sea); own(sea.geometry); own(sea.material); }
  const n = p.n, CH = 40, chunks = [];
  for (let c = 0; c * CH < n - 1; c++) { const g = new THREE.Group(); g.userData.s = (c + .5) * CH * STEP; root.add(g); chunks.push(g); }
  // tunnels through the pass
  const tun = new Uint8Array(n), tunnels = []; if (pass) for (const f of [.27, .56, .8]) { const a = n * f | 0, b = a + 26 + R() * 14 | 0; tunnels.push([a, b]); for (let i = a; i <= b; i++) tun[i] = 1; }
  // ---- terrain ----
  const COL = mesa ? [ROAD, 10.4, 12.6, 14.5, 16.5, 18.5, 21, 24, 28, 34, 44, 66, 110, 210, 380, 620] : city ? [ROAD, 10.4, 13, 17, 23, 32, 46, 68, 100, 150, 230, 360, 620] : [ROAD, 10.4, 12, 14.5, 17.5, 21, 25, 30, 36, 44, 54, 67, 83, 103, 128, 158, 192, 230, 270, 312, 358, 408, 465, 535, 620], m = COL.length, V = [], cliff = s => smooth(.36, .64, noise(s / 700, 3)), gorge = (s, side) => smooth(.4, .58, noise(s / 620 + st.seed, 5 + side * .35)) * smooth(250, 600, s); // 0 open desert, 1 walls close in
  const LAND = city ? 1.3 : T.snow ? 1.45 : coast ? (T.sunI < 2 ? 1.15 : .86) : pass ? 1.2 : 1.36; // how much light the ground throws back: dry grass must stay well below snow, or the whole picture looks bleached
  const bakes = [], landM = own(landMat(LAND, mesa, city, [rockT, turfT, rockC, turfC])); landM.side = THREE.DoubleSide; V.tex = own(grain(R));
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
          if (side > 0) { const e = Math.max(10, d - (ridged(x / 46, z / 46, 3) - .3) * 34 * smooth(11, 20, d)); y = Math.max(-14, y - smooth(10.5, 20 + N * 38, e) * (y + 16) * (.55 + N * .9) - (d - 10) * .12); }
          else y += smooth(13, 34, d) * (4 + N * 26) * smooth(.25, .6, N2 + .1) + smooth(24, 330, d) * 150 * N2 + (N - .45) * Math.min(d, 60) * .2;
        } else if (mesa) {
          const g = gorge(i * STEP, side), w0 = lerp(46, 13, g) + (N - .5) * lerp(70, 7, g), H = lerp(12 + 70 * smooth(.5, .66, N2), 34 + N2 * 46, g), u = clamp((d - w0) / lerp(60, 24, g), 0, 1) * 3, f = Math.min(2, u | 0), q = (f + smooth(.42, .9, u - f)) / 3; // three ledges, each with a skirt of rubble
          y += H * q + (N - .5) * Math.min(d - 10, 60) * .11 * (1 - q) + smooth(180, 620, d) * 90 * N2 - smooth(14, 80, d) * 9 * (1 - g) * N2;
        } else {
          const w = side > 0 ? cliff(i * STEP) : 1 - cliff(i * STEP), up = smooth(12, 36, d) * (8 + N * 42) + smooth(30, 480, d) * 330 * N2, dn = -smooth(12, 60 + N * 60, d) * (30 + N * 60) + smooth(180, 620, d) * 330 * N2;
          y += lerp(dn, up, w); if (tun[i]) y = Math.max(y, p.y[i] + 10 + Math.min(d - 10, 40) * .5);
        }
        if ((coast && side < 0 || pass) && d > 14) y += (Math.abs(2 * fbm(x * .013 + 7, z * .013 + 7, 3) - 1) - .22) * Math.min(d - 14, 110) * .34 + (d > 40 ? (ridged(x * .021, z * .021, 3) - .38) * Math.min(d - 40, 130) * .2 * smooth(420, 160, d) : 0) + (pass && d > 60 ? (ridged(x * .0065 + 4, z * .0065, 2) - .38) * Math.min(d - 60, 260) * .62 : 0); // gullies and spurs
        const q = (i * m + j) * 3; pos[q] = x; pos[q + 1] = y; pos[q + 2] = z;
        if (j) arc += Math.hypot(x - pos[q - 3], y - pos[q - 2], z - pos[q - 1]); uv[(i * m + j) * 2] = arc / 14; uv[(i * m + j) * 2 + 1] = i * STEP / 14;
      }
    }
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Color(), D = new THREE.Color(), get = (i, j, v) => v.fromArray(pos, (clamp(i, 0, n - 1) * m + clamp(j, 0, m - 1)) * 3), t = new THREE.Vector3();
    const pal = (coast ? [0x77704a, 0x4f5a36, 0x7d6652, 0xa58c70] : pass ? [0x4e5a30, 0x38472a, 0x5a5b5e, 0x8c8c8c] : mesa ? [0xb0764a, 0x94603c, 0x94503a, 0xb27452] : [0x1b1c22, 0x15161b, 0x22232a, 0x22232a]).map(h => new THREE.Color(h)), snow = new THREE.Color(0xd2dae2), sand = new THREE.Color(coast ? 0x9a8262 : mesa ? 0xb88458 : 0x77736a), dry = new THREE.Color(coast ? 0x96845a : pass ? 0x7c7446 : 0x8a8450), P = new THREE.Vector3();
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      get(i, j + 1, A).sub(get(i, j - 1, t)); get(i + 1, j, B).sub(get(i - 1, j, t)); A.cross(B).normalize(); if (A.y < 0) A.negate(); const q = (i * m + j) * 3; A.toArray(nor, q); get(i, j, P);
      const v = fbm(P.x * .03, P.z * .03, 3), v2 = noise(P.x * .13, P.y * .3 + P.z * .13);
      C.copy(pal[0]).lerp(pal[1], smooth(.3, .6, v)); if (!city) C.lerp(dry, .7 * smooth(.5, .72, fbm(P.x * .011 + 30, P.z * .011 + 30, 3))); D.copy(pal[2]).lerp(pal[3], v2); rk[i * m + j] = smooth(.88, .66, A.y); C.lerp(D, rk[i * m + j]);
      if (T.wet && !T.snow) C.multiplyScalar(.72); if (pass) C.lerp(snow, T.snow ? smooth(.4, .7, A.y) * (.55 + .45 * smooth(.3, .5, v)) : T.mist ? 0 : smooth(150, 235, P.y + v * 70 - 20) * smooth(.45, .75, A.y)); if (T.mist) C.multiply(MOSS);
      if (j < 2 && !city) C.lerp(sand, T.snow ? .25 : T.mist ? .15 : T.wood ? .35 : .6); if (coast && P.y < 5) C.lerp(sand, .6); C.toArray(col, q);
    }
    const lit = new Float32Array(n * m * 2); V.push({ pos, side, lit, nor, col });
    const mat = landM;
    chunks.forEach((g, c) => {
      const a = c * CH, b = Math.min(n - 1, a + CH), rows = b - a + 1, G = own(new THREE.BufferGeometry()), cut = (arr, k) => new THREE.BufferAttribute(arr.slice(a * m * k, (b + 1) * m * k), k), ix = [];
      G.setAttribute('position', cut(pos, 3)); G.setAttribute('normal', cut(nor, 3)); G.setAttribute('color', cut(col, 3)); G.setAttribute('uv', cut(uv, 2)); G.setAttribute('k', cut(rk, 1)); G.userData.lit = [lit, a, b]; bakes.push(G);
      for (let i = 0; i < rows - 1; i++) for (let j = 0; j < m - 1; j++) { const e = i * m + j; side > 0 ? ix.push(e, e + 1, e + m, e + 1, e + m + 1, e + m) : ix.push(e, e + m, e + 1, e + 1, e + m, e + m + 1); }
      G.setIndex(ix); const me = new THREE.Mesh(G, mat); me.receiveShadow = true; me.castShadow = !city; g.add(me);
    });
  }
  const ground = (row, side, off) => { row = clamp(row, 0, n - 2); const i = row | 0, f = row - i, { pos, nor, col } = V[side > 0 ? 1 : 0]; let j = 0; while (j < m - 2 && COL[j + 1] < off) j++; const u = clamp((off - COL[j]) / (COL[j + 1] - COL[j]), 0, 1), a = (i * m + j) * 3, b = a + m * 3, at = (q, k) => lerp(lerp(q[a + k], q[a + 3 + k], u), lerp(q[b + k], q[b + 3 + k], u), f), v = new THREE.Vector3(at(pos, 0), at(pos, 1), at(pos, 2)); v.up = [at(nor, 0), at(nor, 1), at(nor, 2)]; v.soil = [at(col, 0) * LAND * .93, at(col, 1) * LAND * .93, at(col, 2) * LAND * .93]; return v; };

  // ---- baked daylight: rasterise the land into a height grid, then march it towards the sun and round the horizon ----
  let x0 = 1e9, x1 = -1e9, z0 = 1e9; for (const { pos } of V) for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); z0 = Math.min(z0, pos[i + 2]); }
  const CELLM = 9, gw = Math.ceil((x1 - x0) / CELLM) + 2, gh = Math.ceil(60 - z0 / CELLM) + 8, HG = new Float32Array(gw * gh).fill(-99), cellAt = (x, z) => { const a = (x - x0) / CELLM | 0, b = (z - z0) / CELLM | 0; return a < 0 || b < 0 || a >= gw || b >= gh ? -1 : b * gw + a; };
  for (const { pos } of V) for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = (i * m + j) * 3, b = a + 3, L = Math.max(1, Math.ceil(Math.hypot(pos[b] - pos[a], pos[b + 2] - pos[a + 2]) / CELLM)); for (let q = 0; q < L; q++) { const f = q / L, c = cellAt(lerp(pos[a], pos[b], f), lerp(pos[a + 2], pos[b + 2], f)); if (c >= 0) HG[c] = Math.max(HG[c], lerp(pos[a + 1], pos[b + 1], f)); } }
  const flatS = Math.hypot(sun.x, sun.z), sx = sun.x / flatS, sz = sun.z / flatS, rise = sun.y / flatS, HOR = Array.from({ length: 8 }, (_, q) => [Math.cos(q * .785), Math.sin(q * .785)]);
  const sunDark = (x, y, z) => { let v = 1; for (let d = 16; d < 1000 && v > 0; d *= 1.22) { const c = cellAt(x + sx * d, z + sz * d); if (c < 0) break; v = Math.min(v, .5 + (y + 1.5 + rise * d - HG[c]) / (d * .07 + 3)); } return 1 - clamp(v, 0, 1); };
  const skyDark = (x, y, z) => { let o = 0; for (const [a, b] of HOR) { let e = 0; for (const d of [14, 30, 65, 140]) { const c = cellAt(x + a * d, z + b * d); if (c >= 0) e = Math.max(e, (HG[c] - y - 1) / Math.hypot(HG[c] - y, d)); } o += e; } return clamp(o / 8 * 1.15, 0, .75); };
  if (!city) for (const { pos, lit } of V) for (let q = 0; q < n * m; q++) { const x = pos[q * 3], y = pos[q * 3 + 1], z = pos[q * 3 + 2]; lit[q * 2] = T.night ? 0 : sunDark(x, y, z); lit[q * 2 + 1] = skyDark(x, y, z); }
  for (const G of bakes) { const [lit, a, b] = G.userData.lit; G.setAttribute('l', new THREE.BufferAttribute(lit.slice(a * m * 2, (b + 1) * m * 2), 2)); delete G.userData.lit; }
  const roadDark = Array.from({ length: n }, (_, i) => city ? [0, 0] : tun[i] ? [2, .55] /* past 1 means: under tunnel lamps */ : [T.night ? 0 : sunDark(p.x[i], p.y[i], p.z[i]), skyDark(p.x[i], p.y[i], p.z[i])]);
  clouds();
  CLOUD.k.value.z = T.night || city || T.sunI < 2 ? 0 : clamp(T.cloud * 1.2, .3, .72);

  // ---- ribbons that follow the road ----
  const S = {};
  function ribbon(prof, mat, a0, b0, { uvL = 20, us, cast, skip, dbl } = {}) { // prof: [[d, dy], ...]
    chunks.forEach((g, c) => {
      const a = Math.max(a0, c * CH), b = Math.min(b0, (c + 1) * CH, n - 1); if (b <= a) return; const ld = [], ps = [], uv = [], ix = [], w = prof.length;
      for (let i = a; i <= b; i++) prof.forEach(([d, y], j) => { sample(p, i * STEP, d, S); ps.push(S.x, p.y[i] - d * p.bank[i] + y, S.z); uv.push(us ? us[j] : j / (w - 1), i * STEP / uvL); ld.push(...roadDark[i]); });
      for (let i = 0; i < b - a; i++) if (!skip || !skip(a + i)) for (let j = 0; j < w - 1; j++) { const e = i * w + j; ix.push(e, e + 1, e + w, e + 1, e + w + 1, e + w); }
      const G = own(new THREE.BufferGeometry()); G.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setAttribute('l', new THREE.Float32BufferAttribute(ld, 2)); G.setIndex(ix); G.computeVertexNormals();
      const me = new THREE.Mesh(G, mat); me.receiveShadow = true; me.castShadow = !!cast; g.add(me);
    });
  }
  const std = o => own(new THREE.MeshStandardMaterial(o));
  const wet = T.wet > .3, rough = wet ? own(canvas(512, 512, (x, w, h) => { const im = x.createImageData(w, h); for (let i = 0; i < w * h; i++) { const q = clamp(60 + 330 * (fbm((i % w) / 60, (i / w | 0) / 60, 4) - .3), 25, 190); im.data.set([q, q, q, 255], i * 4); } x.putImageData(im, 0, 0); }, { data: true })) : null;
  if (rough) rough.wrapS = rough.wrapT = THREE.MirroredRepeatWrapping; // the puddles don't tile, so mirror them: no seam every 20 m
  const mean = (i, r, f) => { let q = 0; for (let j = -r; j <= r; j++) q += f(p.k[clamp(i + j, 0, n - 1)]); return q / (2 * r + 1); }, lineD = new Uint16Array(n * 4); // out wide, in to the apex, out again
  for (let i = 0; i < n; i++) lineD.set([5 * Math.tanh((mean(i, 4, k => k) * 1.5 - mean(i, 18, k => k) * .8) / .004), .1 + .9 * clamp(mean(i, 9, Math.abs) / .006, 0, 1), 0, 1].map(THREE.DataUtils.toHalfFloat), i * 4);
  const lineT = own(new THREE.DataTexture(lineD, n, 1, THREE.RGBAFormat, THREE.HalfFloatType)); lineT.minFilter = lineT.magFilter = THREE.LinearFilter; lineT.needsUpdate = true;
  const roadM = std({ map: own(roadTexture(st, R, oneWay, T.snow)), roughness: wet ? 1 : T.night ? .88 : .6, roughnessMap: rough, envMapIntensity: wet ? (T.night ? 1.6 : T.snow ? .7 : 1.1) : T.night ? 1 : .55 }); if (wet && !city && !T.snow) roadM.color.setScalar(.68); else if (!wet && !T.night) roadM.color.setScalar(.7); relief(roadM, 'road' + wet + !!T.snow + n, T.snow ? { tarT } : { tarT, wearT, aspT, lineT }, false, `#include <map_fragment>
 vec2 aU=vMapUv*vec2(6.,7.2); vec3 aT=texture2D(tarT,aU).rgb; float aM=texture2D(tarT,vMapUv*vec2(1.3,1.1)).r; float aL=texture2D(tarT,vW*.021).r; ${T.snow ? 'diffuseColor.rgb*=(.3+1.4*aT.r)*(.55+.9*aM)*(.62+.76*aL);' : ROADWEAR.replace('LK', (1 / (n * STEP)).toFixed(9))}`, T.snow ? `normal=bump(normal,(aT.gb-.5)*${wet ? ".35" : "1.5"},aU,-vViewPosition);` : `normal=bump(normal,(sT.gb-.5)*${wet ? '.4' : '1.5'}*(1.-.5*max(pt,rub)),vec2(rD,rS)/2.1,-vViewPosition);roughnessFactor*=(1.-.12*track)*(1.-.22*rub)*(1.-.2*pt)*(1.-.1*oil)*(1.12-.3*sT.r);`,
    T.snow ? '' : `{ float al=(abs(fract(vMapUv.y*2.+.5)-.5))*10.; vec2 q=1.+(al*al+vec2(rD-5.2,rD+5.2)*vec2(rD-5.2,rD+5.2))/43.; reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.62,.31)*2.1*clamp(vL.x-1.,0.,1.)*(1./(q.x*q.x)+1./(q.y*q.y)); }`); // tunnel lamps, every 10 m
  ribbon([[-ROAD, 0], [-4, 0], [0, 0], [4, 0], [ROAD, 0]], roadM, 0, n - 1, { us: [0, .5 - 4 / 16.8, .5, .5 + 4 / 16.8, 1] });
  const skip = i => tun[i];
  // Cast concrete (blender/concrete.py): 3 m panels, each with its own tone and mirrored at random; damp and road dirt climb from the foot, tyres leave black scuffs, rain leaves the top edge stained.
  const conc = hex => { const m = std({ color: hex, map: conT, roughness: .85, side: THREE.DoubleSide }); return relief(m, 'concrete', { conT }, false, `float cA=vMapUv.y*20./3., cH=vMapUv.x<.75?.9-(vMapUv.x-.5)*2.4:.3-(vMapUv.x-.75)*1.2, cP=floor(cA), cR=fract(sin(cP*12.99)*43758.5); vec2 cU=vec2(cR>.5?fract(cA):1.-fract(cA),cH); vec3 cT=textureGrad(conT,cU,vec2(dFdx(cA),dFdx(cH)),vec2(dFdy(cA),dFdy(cH))).rgb;
   float cW=texture2D(uCl,vec2(cA*.11,cH*.3)).r, cS=texture2D(conT,vec2(cA*.09+.3,cH*.45+.2)).r; diffuseColor.rgb*=(.12+1.76*cT.r)*(.82+.36*cR)*mix(vec3(1.),vec3(.42,.38,.33),smoothstep(.34+cW*.3,.0,cH)*.85); diffuseColor.rgb*=1.-.6*smoothstep(.53,.62,cS)*smoothstep(.16,.05,abs(cH-.42)); diffuseColor.rgb*=1.-.35*smoothstep(.80,.9,cH);`,
   `normal=bump(normal,(cT.gb-.5)*vec2(cR>.5?1.:-1.,1.)*1.4,vec2(cA*3.,cH),-vViewPosition);`); };
  const barrier = s => [[s * (WALL + .35), -.4], [s * (WALL + .3), .85], [s * (WALL + .1), .9], [s * (WALL - .02), .3], [s * (WALL - .15), 0]]; if (tunnels.length) { const m = conc(0xa8a59e); for (const s of [-1, 1]) ribbon(barrier(s), m, 0, n - 1, { skip: i => !tun[i] }); } // the car stops at WALL in a tunnel too: show what it stops against
  if (city) for (const s of [-1, 1]) { ribbon(barrier(s), conc(0x8f8f90), 0, n - 1); ribbon([[s * (WALL + .09), .92], [s * (WALL + .09), 1.0]], std({ color: 0, emissive: s > 0 ? 0x18c8ff : 0xff2a7a, emissiveIntensity: 1.5, side: THREE.DoubleSide }), 0, n - 1); }
  else { // galvanised W-beam (blender/rail.py): zinc, joints and bolts every 5 m, rust, road dirt
    const mat = relief(std({ map: railT, color: new THREE.Color().setScalar(T.snow ? 1.35 : 1), roughness: .5, metalness: .8, side: THREE.DoubleSide }), 'rail', { zincT }, false, `vec2 rU=vec2(vMapUv.y,vMapUv.x); float rL=texture2D(uCl,vW*.013).r; vec3 rN=texture2D(zincT,rU).rgb; diffuseColor.rgb*=texture2D(map,rU).rgb*(.8+.5*rL);`,
      `normal=bump(normal,(rN.gb-.5)*1.2,vec2(rU.x*5.,rU.y*.46),-vViewPosition); metalnessFactor*=rN.r; roughnessFactor=mix(.95,.52,rN.r);`), beam = [[.03, .44], [-.05, .475], [-.06, .53], [.01, .578], [.01, .622], [-.06, .67], [-.05, .725], [.03, .76]], us = [0]; for (let i = 1; i < 8; i++) us.push(us[i - 1] + Math.hypot(beam[i][0] - beam[i - 1][0], beam[i][1] - beam[i - 1][1])); for (const s of [-1, 1]) ribbon(beam.map(([d, y]) => [s * (WALL + d), y]), mat, 0, n - 1, { skip, cast: true, uvL: STEP, us: us.map(q => q / us[7]) }); }

  // ---- instanced props ----
  const mats = { prop: own(new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color().setScalar(1.35), side: THREE.DoubleSide })), rock: landM, built: relief(std({ map: builtT, color: new THREE.Color().setScalar(1.6), roughness: .88 }), 'built' + T.night + !!T.wet, {}, false, `#include <map_fragment>
 float gl=step(diffuseColor.a,.5), wl=step(.45,fract(sin(dot(floor(vW*.5),vec2(12.99,78.23)))*43758.5));`, `roughnessFactor=mix(roughnessFactor,.1,gl);`, `reflectedLight.indirectDiffuse+=gl*wl*vec3(1.,.55,.2)*${T.night ? '1.6' : T.wet ? '.45' : '0.'};`), ...(city ? {} : (([leaf, leafD]) => ({ leaf: own(leaf), leafD: own(leafD) }))(plantMats(...PLANT[T.wood ? 'wood' : st.id].map(own), T.snow ? .9 : pass && !T.mist ? .12 : 0))) }, mx = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), sc = new THREE.Vector3(), batch = new Map();
  const put = (geo, mat, row, pos, ry, s = 1, sy = s, color, rx = 0, rz = 0) => { const alt = geo.userData.alt; if (alt && R() < .5) geo = alt[R() * alt.length | 0]; const c = clamp(row / CH | 0, 0, chunks.length - 1), key = geo.uuid + mat.uuid + c; let b = batch.get(key); if (!b) batch.set(key, b = { geo, mat, c, m: [], col: [], root: [], soil: [] }); if (!city && (mat === mats.leaf || mat === landM)) { const w = (geo.userData.wide || 2.4) * s, big = (geo.userData.tall || 1) * sy > 2.5; tread(pos.x, pos.z, w * (big ? .5 : .55) + .6, geo === G.grass ? .05 : geo === G.chip ? 0 : big ? .62 : .4); } if (mat === mats.leaf) { const u = pos.up || [0, 1, 0]; b.root.push(clamp(-u[0] / u[1], -1.4, 1.4), clamp(-u[2] / u[1], -1.4, 1.4), Math.min(.5, geo.userData.tall * .14)); b.soil.push(...(pos.soil || [.2, .2, .12])); } b.m.push(mx.compose(pos, qt.setFromEuler(eu.set(rx, ry, rz, 'YXZ')), sc.set(s, sy, s)).clone()); if (mat === mats.leaf && !city) { const q = 1 - .5 * (T.night ? 0 : sunDark(pos.x, pos.y + 3, pos.z)) - .35 * skyDark(pos.x, pos.y, pos.z); color = (color || new THREE.Color(1, 1, 1)).clone().multiplyScalar(q); } if (color) b.col.push(color); if (geo.userData.solid) geo.userData.solid.at.push([row * STEP, b.m[b.m.length - 1], color, b.root.slice(-3), b.soil.slice(-3)]); };
  const FW = Math.ceil((x1 - x0) / 2) + 2, FH = Math.ceil((60 - z0) / 2) + 2, foot = city ? null : new Uint8Array(FW * FH), tread = (x, z, rad, a) => { if (!a) return; const cx = (x - x0) / 2, cz = (z - z0) / 2, q = rad / 2; for (let j = Math.max(0, Math.floor(cz - q)); j <= Math.min(FH - 1, Math.ceil(cz + q)); j++) for (let i = Math.max(0, Math.floor(cx - q)); i <= Math.min(FW - 1, Math.ceil(cx + q)); i++) { const d = Math.hypot(i + .5 - cx, j + .5 - cz) / q; if (d < 1) { const c = j * FW + i; foot[c] = 255 - (255 - foot[c]) * (1 - a * (1 - d * d)); } } };
  const { lo = {}, ...G } = propGeos(st, R, T); [...Object.values(G), ...Object.values(lo)].forEach(own); const solid = []; if (NEAR3[st.id]) { const [tex, trees] = NEAR3[st.id], mat = own(solidMat(own(tex), T.snow ? .9 : pass && !T.mist ? .12 : 0)); (T.wood ? [G.tree] : [G.tree, G.tall, G.tree3]).forEach((c, i) => { // one pool of solid trees per kind, handed out to whichever stand nearest
      const g = own(new THREE.BufferGeometry()), k = ROWS[st.id][i][4], q = trees[i]; g.setAttribute('position', new THREE.Float32BufferAttribute(q.p.map(v => v * k), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.uv, 2)); g.setAttribute('ao', new THREE.Float32BufferAttribute(q.ao, 1)); g.setIndex(q.ix); c.setAttribute('near3', new THREE.Float32BufferAttribute([1, 1, 1, 1], 1)); solid.push(c.userData.solid = { g, mat, at: [] }); }); }
  const matOf = g => mats[g.userData.mat || 'leaf'];
  const hue = red => { if (!red) { const q = (mesa ? 1.7 : T.mist ? .74 : 1) * (.86 + R() * .3); return new THREE.Color(q * (.96 + R() * .12), q, q * (.9 + R() * .12)); } const c = new THREE.Color(), q = R(); return red ? c.setRGB(2.1, 1.25, .5) : c.setRGB(.74 + q * .5, .78 + R() * .34 + q * .1, .7 + R() * .35); };
  const roadPos = (row, d, y = 0) => { sample(p, row * STEP, d, S); return new THREE.Vector3(S.x, S.y + y, S.z); },
    ads = [], AR = rng(st.seed + 77);
  for (let i = 60, k; i < n - 90; i += k) { k = 6; /* too steep here: try 30 m on */ // billboards first, so that no tree is planted between them and the driver
    if (tun[i] || tun[i + 6] || tun[i - 6]) continue; const s = coast || AR() < .5 ? -1 : 1, gy = ground(i, s, 18.5).y; if (Math.max(ground(i, s, 24.5).y, ground(i - 1.5, s, 18.5).y, ground(i + 1.5, s, 18.5).y) > Math.max(p.y[i], gy) + 3) continue; const v = roadPos(i, s * (city ? 16.2 : 18.5)); v.y = Math.max(v.y, gy) + .4; ads.push([i, s, v]); k = 95 + AR() * 60 | 0; }
  const hides = (row, s, off) => ads.some(([i, q]) => q === s && row > i - 15 && row < i + 2 && off < 30);
  for (let i = 0; i < n - 1; i++) {
    if (tun[i] || city) { if (city && R() < .3) put(G.bush, mats.prop, i, ground(i, R() < .5 ? -1 : 1, 13 + R() * 6), R() * 6, 1 + R()); continue; }
    if (i % 1 === 0) for (const s of [-1, 1]) put(BUILT.post, mats.built, i, roadPos(i, s * (WALL + .2)), -p.h[i] - s * Math.PI / 2);
    if (tun[clamp(i + 2, 0, n - 1)] || tun[Math.max(0, i - 2)]) continue;
    for (const s of [-1, 1]) for (let q = 0; q < (T.mist ? 38 : pass ? 26 : mesa ? 9 : 18); q++) { // woods in patches with scrub round their feet and edges, bare rock between them, the far slopes included
      const deep = q > (pass ? 11 : 9), off = deep ? T.mist ? 36 + R() ** 1.3 * 190 : 60 + R() ** 1.4 * 390 : 12.5 + R() ** 1.6 * 80, row = i + R(), v = ground(row, s, off), up = v.up[1], r = R(), wood = Math.max(T.mist ? .82 : 0, smooth(pass ? .36 : .44, pass ? .5 : .58, fbm(v.x * .008 + 11, v.z * .008 + 11, 3))), snowy = pass && !T.mist && (T.snow || v.y > 165); if (v.y < 4) continue; v.y -= .12;
      const near = (g, rad, k, sk) => { const w = ground(row + (R() - .5) * rad / 2.5, s, Math.max(11.6, off + (R() - .5) * 2 * rad)); if (w.y > 4 && w.up[1] > (coast ? .4 : .72)) { w.y -= .06; put(g, mats.leaf, i, w, R() * 6, k * (.7 + R() * .6), sk * (.7 + R() * .6), hue(0)); } };
      if (mesa) { if (up < .72) continue; if (r < .09 && off > 14.5 && up > .9) { const g = r < .055 ? G.tree : G.tall; put(g, matOf(g), i, v, R() * 6, .7 + R() * .7, .7 + R() * .8); near(G.bush, 3, .8, .7); } else if (r < .62) { put(G.bush, mats.leaf, i, v, R() * 6, .5 + R() * .9, .45 + R() * .8, hue(0)); if (!deep) near(G.bush, 3.5, .6, .5); } else if (r < .72) { put(G.rock, mats.rock, i, v, R() * 6, .3 + R() ** 3 * 2.6); near(G.bush, 2, .5, .5); } else if (r < .735 && off > 26) put(G.hoodoo, mats.rock, i, v, R() * 6, .7 + R() * .9, .8 + R() * 1.1); continue; }
      if (up < .66) { if (coast && up > .4 && off < 75 && r < .3 + wood * .5) { put(G.bush, mats.leaf, i, v, R() * 6, .35 + R() ** 2 * .9, .35 + R() ** 2 * .8, hue(0)); near(G.bush, 2.5, .45, .4); near(G.grass, 2.5, 1, .9); near(G.grass, 4, 1.1, .9); } continue; }
      if (r < wood * .92 + .035 && off > 14 && !hides(row, s, off)) { const k = (.62 + R() ** 1.5 * .95) * (.75 + .3 * wood); put(T.wood ? (R() < (off < 24 ? .45 : .72) ? G.tall : G.tree) : pass ? (v.y > 175 ? G.tall : G.tree) : (R() < .3 ? G.tall : G.tree), mats.leaf, i, v, R() * 6, k * (.9 + R() * .2), k * (.92 + R() * .3), hue(pass && !T.wood && !T.snow && R() < .04 && v.y < 170 ? 1 : 0)); if (!deep) { near(G.bush, 3, .6, .55); if (!snowy) { near(G.grass, 3, 1, .9); near(G.grass, 4, 1.1, .8); } } }
      else if (!deep && up > .74 && r < .72 && (!snowy || R() < .25)) { put(G.bush, mats.leaf, i, v, R() * 6, .45 + R() ** 2 * 1.1, .45 + R() ** 2 * 1, hue(0)); if (!snowy) near(G.grass, 2.4, 1.1, .8); } else if (!deep && r > .93) { v.y -= .25; put(G.rock, mats.rock, i, v, R() * 6, .3 + R() ** 2 * 1.3); if (!snowy) near(G.grass, 1.6, .8, .7); }
    }
  }
  if (coast) for (let i = 4; i < n - 4; i += 3) if (R() < .5) { // broken rock at the foot of the cliffs, standing in the surf
    let o = 14; while (o < 190 && ground(i, 1, o).y > 1) o += 4; if (o >= 190) continue;
    for (let q = 0, k = 1 + R() * 4 | 0; q < k; q++) { const v = ground(i + R() * 4, 1, o + R() * 16 - 3), z = 1.2 + R() ** 3 * 5; v.y = -z * .35; put(G.rock, mats.rock, i, v, R() * 6, z, z * (.6 + R() * .8)); const c = cellAt(v.x, v.z); if (c >= 0 && HG[c] <= 0 && z > 2.5) HG[c] = .1; }
  }
  // far shadows: the shadow map ends about 60 m out, past it every tree lays a soft blade of shade down the slope
  if (!city && !T.night && T.sunI > 2) { const g = own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 1], 3)); g.setIndex([0, 2, 1, 0, 3, 2]); const mt = own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60, vertexShader: 'varying vec2 q; varying float a; void main(){ q=vec2(position.x,position.z*2.-1.); vec4 m=modelViewMatrix*instanceMatrix*vec4(position,1.); float d=length(m.xyz); a=smoothstep(48.,80.,d)*exp(-d*.0016); gl_Position=projectionMatrix*m; }', fragmentShader: 'varying vec2 q; varying float a; void main(){ gl_FragColor=vec4(.015,.02,.035,a*.42*smoothstep(1.,.05,dot(q,q))); }' })), up = new THREE.Vector3();
    for (const b of [...batch.values()]) if (b.geo === G.tree || b.geo === G.tall || b.geo === G.tree3 || b.geo === G.hoodoo) for (const [k, q] of b.m.entries()) { const e = q.elements; if (sunDark(e[12], e[13] + 1, e[14]) > .5) continue; /* already in the hill's shade */ const H = Math.hypot(e[4], e[5], e[6]) * (b.geo.userData.tall || 5), W = Math.hypot(e[0], e[1], e[2]) * (b.geo.userData.wide * .34 || .6), y = e[13] + .3, fall = b.root.length ? -(b.root[k * 3] * sx + b.root[k * 3 + 1] * sz) : 0, over = L => { const c = cellAt(e[12] - sx * L, e[14] - sz * L); return c < 0 || HG[c] < y + fall * L - .8; }; let L = Math.min(H / rise, 22); while (L > 3 && (over(L) || over(L / 2))) L *= .75; if (L <= 3) continue; /* the blade lies on the slope the tree stands on, and ends before the ground drops away under it */ const y1 = y + fall * L, M = new THREE.Matrix4().set(sz * W, 0, -sx * L, e[12] + sx * W * .6, 0, 1, y1 - y, y, -sx * W, 0, -sz * L, e[14] + sz * W * .6, 0, 0, 0, 1), key = 'shade' + b.c; let s = batch.get(key); if (!s) batch.set(key, s = { geo: g, mat: mt, c: b.c, m: [], col: [], shade: 1 }); s.m.push(M); } }
  // verge grass: dense tufts hugging the road, where speed is felt most
  if (!city) for (let i = 0; i < n - 1; i++) if (!tun[i]) for (const s of [-1, 1]) for (let q = 0; q < (mesa ? 4 : 13); q++) { const off = 11.4 + R() ** 1.5 * 24, v = ground(i + R(), s, off); if (v.y < 5 || v.up[1] < (coast && s < 0 ? .5 : .78)) continue; if (pass && !T.mist && (T.snow || v.y > 165) && R() < .75) continue; v.y -= .05; if (T.wood && q < (T.mist ? 6 : 3) && off > 12.2) { const k = .7 + R() ** 2 * 1.1; put(G.bush, mats.leaf, i, v, R() * 6, k, k * (.9 + R() * .7), hue(0)); } else { const c = hue(0); if (T.mist) c.multiply(MOSS); put(G.grass, mats.leaf, i, v, R() * 6, .6 + R() * .7, (.7 + R() * .9) * (T.wood ? 1.7 : 1), c); } }
  if (coast || pass && !T.snow) for (let i = 0; i < n - 1; i++) if (!tun[i]) for (const s of [-1, 1]) for (let q = 0; q < (T.mist ? 7 : 5); q++) { const v = roadPos(i + AR(), s * (ROAD + .35 + AR() ** .6 * 1.9), -.05), k = .22 + AR() ** 2 * .4, c = hue(0); if (T.mist) c.multiply(MOSS); v.up = [0, 1, 0]; put(G.grass, mats.leaf, i, v, AR() * 6, k * 1.5, k, c); } // weeds up to the edge of the tarmac
  if (!city) for (let i = 0; i < n - 1; i++) if (!tun[i]) for (const s of [-1, 1]) for (let q = 0; q < 2; q++) { const v = ground(i + R(), s, 10.6 + R() ** 2 * 12); if (v.y > 4) put(G.chip, mats.rock, i, v, R() * 6, .05 + R() ** 4 * .4); } // loose stones
  // reflector posts
  const refG = own(new THREE.BoxGeometry(.09, .14, .03)), refM = [0xff5a20, 0xf4f6ff].map(c => std({ color: c, emissive: c, emissiveIntensity: T.night ? 2.4 : .7 })); for (let i = 2; i < n - 1; i += 4) for (const s of [-1, 1]) put(refG, refM[s > 0 ? 0 : 1], i, roadPos(i, s * (WALL - .06), city ? .72 : .62), -p.h[i]);
  // chevrons on the outside of tight bends
  const chevT = own(canvas(256, 128, (x) => { x.fillStyle = '#f2c21a'; x.fillRect(0, 0, 256, 128); x.strokeStyle = '#141414'; x.lineWidth = 24; for (const o of [40, 120, 200]) { x.beginPath(); x.moveTo(o - 14, 12); x.lineTo(o + 26, 64); x.lineTo(o - 14, 116); x.stroke(); } }, { clamp: true }));
  const chevM = std({ map: chevT, roughness: .5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: chevT, emissiveIntensity: T.night ? .5 : .06 }), chR = own(new THREE.PlaneGeometry(1.9, .95).translate(0, 1.55, 0)), chL = own(chR.clone()); { const u = chL.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 1 - u.getX(i)); }
  for (let i = 10; i < n - 10; i += 4) if (Math.abs(p.k[i]) > (city ? .0042 : .0062) && !tun[i]) { const s = p.k[i] > 0 ? -1 : 1; { const v = roadPos(i, s * (WALL + .9)), ry = -p.h[i] - s * .35; put(s < 0 ? chR : chL, chevM, i, v, ry); put(BUILT.chev, mats.built, i, v, ry); } }
  // tunnels: lining, lamps, portals, hill on top
  if (pass) {
    const vault = []; for (let i = 0; i <= 16; i++) { const a = Math.PI * i / 16; vault.push([-Math.cos(a) * 10.35, i === 0 || i === 16 ? -.3 : 2.2 + Math.sin(a) * 5.4]); }
    // the same cast concrete in rings 3 m long; every lamp (each 10 m, a third of the way up either side) throws a warm pool on it
    const lining = relief(std({ color: 0x8a867d, map: conT, roughness: .8, side: THREE.DoubleSide }), 'lining', { conT }, false, `vec2 cA=vMapUv.yx*vec2(20./3.,9.), cP=floor(cA); float cR=fract(sin(dot(cP,vec2(12.99,78.23)))*43758.5); vec2 cU=vec2(cR>.5?fract(cA.x):1.-fract(cA.x),fract(cA.y)); vec3 cT=textureGrad(conT,cU,dFdx(cA),dFdy(cA)).rgb; float cW=texture2D(uCl,cA*vec2(.05,.11)).r;
      diffuseColor.rgb*=(.1+1.8*cT.r)*(.8+.4*cR)*(.45+1.1*cW)*mix(.4,1.,smoothstep(0.,.13,min(vMapUv.x,1.-vMapUv.x)));`, `normal=bump(normal,(cT.gb-.5)*vec2(cR>.5?1.:-1.,1.)*1.4,cA,-vViewPosition);`,
      `vec2 lp=vec2((abs(fract(vMapUv.y*2.+.5)-.5))*10.,(abs(abs(vMapUv.x-.5)-.1667))*27.); reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.60,.29)*2.6/(1.+dot(lp,lp)*.42);`), rockM = std({ color: 0x66686a, roughness: .95, map: V.tex, side: THREE.DoubleSide }), lampM = std({ color: 0, emissive: 0xffb45e, emissiveIntensity: 5 }), lampG = own(new THREE.BoxGeometry(.35, .12, 2.4)), blocks = bump => { const q = own(canvas(1024, 1024, x => { // squared stone in courses, stained from the joints down; the same drawing in grey gives the relief
      const Q = rng(7); x.fillStyle = bump ? '#222' : '#4c4943'; x.fillRect(0, 0, 1024, 1024); for (let j = 0; j < 16; j++) for (let i = -1; i < 8; i++) { const a = Q(), X = i * 128 + (j & 1) * 64 + 3, w = 122, v = bump ? 150 + a * 90 : 108 + a * 46; x.fillStyle = `rgb(${v},${v * (bump ? 1 : .97)},${v * (bump ? 1 : .91)})`; for (const o of [0, 1024]) x.fillRect(X + o, j * 64 + 3, w, 58); }
      speckle(x, 1024, 1024, 26000, Q, v => `rgba(${v > .5 ? 255 : 0},${v > .5 ? 250 : 0},${v > .5 ? 240 : 0},${bump ? .12 : .06})`); if (!bump) for (let i = 0; i < 60; i++) { const X = Q() * 1024, Y = Q() * 700, h = 120 + Q() * 300, g = x.createLinearGradient(0, Y, 0, Y + h); g.addColorStop(0, 'rgba(24,24,20,.34)'); g.addColorStop(1, 'rgba(24,24,20,0)'); x.fillStyle = g; x.fillRect(X, Y, 4 + Q() * 26, h); } }, { data: bump })); q.repeat.set(.125, .125); return q; },
      conc = std({ color: new THREE.Color(2.1, 2.05, 1.95), roughness: .92, side: THREE.DoubleSide, map: blocks(false), bumpMap: blocks(true), bumpScale: 3 }), ring = new THREE.Shape([...vault.map(q => new THREE.Vector2(q[0] * 1.075, q[1] > 2 ? 2.2 + (q[1] - 2.2) * 1.14 : q[1])), new THREE.Vector2(11.12, -2.9), new THREE.Vector2(-11.12, -2.9)]); ring.holes.push(new THREE.Path([...vault.map(q => new THREE.Vector2(q[0] * .985, q[1])), new THREE.Vector2(10.15, -2.9), new THREE.Vector2(-10.15, -2.9)])); const ringG = own(new THREE.ExtrudeGeometry(ring, { depth: 1.9, bevelEnabled: true, bevelSize: .06, bevelThickness: .06, bevelSegments: 1 }).translate(0, 0, -.35)), cope = own(mergeGeometries([[-21.3, 10.3, -6, 12.9], [-6.1, 12.9, 6.1, 12.9], [6, 12.9, 21.3, 10.3]].map(([a, b, c, d]) => new THREE.BoxGeometry(Math.hypot(c - a, d - b) + .2, .55, 2).rotateZ(Math.atan2(d - b, c - a)).translate((a + c) / 2, (b + d) / 2, .6))));
    for (const [a, b] of tunnels) {
      ribbon(vault, lining, a, b, { cast: true }); ribbon([[-10.4, 9], [-6, 10.6], [0, 11.6], [6, 10.6], [10.4, 9]], rockM, a, b, { uvL: 14, cast: true });
      for (let i = a + 2 - (a & 1); i < b; i += 2) for (const s of [-1, 1]) put(lampG, lampM, i, roadPos(i, s * 5.2, 6.6), -p.h[i]);
      const sh = new THREE.Shape([[-21, -3], [21, -3], [21, 10.2], [6, 12.8], [-6, 12.8], [-21, 10.2]].map(q => new THREE.Vector2(...q))); sh.holes.push(new THREE.Path([...vault.map(q => new THREE.Vector2(q[0] * .99, q[1])), new THREE.Vector2(10.2, -2.9), new THREE.Vector2(-10.2, -2.9)]));
      const g = own(new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: false })); for (const e of [a, b]) for (const q of [g, ringG, cope]) put(q, conc, e, roadPos(e, 0), -p.h[e]);
    }
  }
  if (city) {
    // buildings: stepped towers of four kinds, with real columns, ledges, balconies, fire escapes and roof plant close to the road
    WALL_T.flat().forEach(own); const walls = [0, 1, 2, 3].map(k => own(wallMat(k, T.night ? 1 : .25)));
    const slab = (w, h, d, x, y, z, tone) => { const g = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), u = g.attributes.uv, q = g.attributes.normal, P = g.attributes.position; for (let i = 0; i < u.count; i++) tone != null || Math.abs(q.getY(i)) > .5 ? u.setXY(i, -9, tone ?? .28) : u.setXY(i, Math.round((Math.abs(q.getX(i)) > .5 ? d : w) / 2.6) * u.getX(i), Math.round(P.getY(i) / 3.2)); return g; };
    const tower = (k, tiers, near, junk) => { const L = [], F = 3.2; let y = 0;
      for (const [w, h, d, x = 0, z = 0] of tiers) { L.push(slab(w, h, d, x, y, z)); const top = y + h, crown = k === 1 || k === 2;
        for (const [a, b, c] of crown ? [[.7, .35, -.9], [1.3, .35, -.45], [1.9, .3, -.1]] : [[.3, .9, 0]]) L.push(slab(w + a, b, d + a, x, top + c, z, k ? .8 : .5)); L.push(slab(w - .8, .5, d - .8, x, top + .1, z, .12));
        if (near) for (const [len, W, s, ry] of [[w, d, 1, 0], [w, d, -1, 0], [d, w, 1, 1], [d, w, -1, 1]]) { // relief on each of the four sides
          const on = (a, h, t, u, v, tone) => L.push(ry ? slab(t, h, a, x + s * (W / 2 + t / 2 - .02), v, z + u, tone) : slab(a, h, t, x + u, v, z + s * (W / 2 + t / 2 - .02), tone)), bays = Math.round(len / 2.6), bw = len / bays;
          if (k === 0) for (let i = 0; i <= bays; i++) on(.14, h, i % 2 ? .22 : .4, -len / 2 + i * bw, y, .7);
          if (k === 1) for (let i = 0; i <= bays; i += 2) on(i % bays ? .55 : 1, h - .9, .4, clamp(-len / 2 + i * bw, -len / 2 + .5, len / 2 - .5), y, .78);
          if (k === 1) for (let v = y + F; v < top - 3; v += F * 4) on(len + .3, .35, .5, 0, v - .1, .85);
          if (k === 2) { for (const u of [-1, 1]) on(.7, h - .9, .16, u * (len / 2 - .35), y, .7); on(len, .3, .3, 0, y + F - .1, .85); if (!ry && y < 1) for (let v = y + F; v < top - 3; v += F) { const u = -len / 2 + bw * 1.5; on(4.4, .08, 1.1, u + 1, v + .55, 0); for (const e of [0, .5, 1]) { const g = slab(4.4, .05, .05, x + u + 1, v + .6 + e, z + s * (W / 2 + 1.05), 0); L.push(g); } for (const e of [-2.2, 0, 2.2]) L.push(slab(.05, 1.05, .05, x + u + 1 + e, v + .6, z + s * (W / 2 + 1.05), 0)); L.push(slab(.5, 4.3, .06, 0, -2.15, 0, 0).rotateZ(-.72).translate(x + u + 1, v + 2.15, z + s * (W / 2 + .6))); } }
          if (k === 3 && !ry) for (let v = y + F; v < top - 1; v += F) for (let i = 0; i < bays - 1; i += 2) { const u = -len / 2 + (i + 1.05) * bw; on(bw * 1.7, .18, 1.35, u, v - .02, .9); L.push(slab(bw * 1.7, .06, .06, x + u, v + 1.05, z + s * (W / 2 + 1.3), 0)); for (let q = 0; q < 9; q++) L.push(slab(.03, .95, .03, x + u + (q / 8 - .5) * bw * 1.68, v + .14, z + s * (W / 2 + 1.3), 0)); for (const e of [-1, 1]) L.push(slab(.05, 1, 1.3, x + u + e * bw * .84, v + .12, z + s * (W / 2 + .66), .35)); } }
        y = top; }
      const [w, , d, x = 0, z = 0] = tiers.at(-1); for (let q = 0; q < junk; q++) { const a = 2 + R() * 3; L.push(slab(a, 1.4 + R() * 2.2, 2 + R() * 2, x + (R() - .5) * (w - 6), y + .5, z + (R() - .5) * (d - 6), .3 + R() * .3)); }
      if (k === 2) { const c = (g, tone) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, -9, tone); L.push(g); }; c(new THREE.CylinderGeometry(1.7, 1.7, 3.4, 14).translate(x + 3, y + 5, z), .35); c(new THREE.ConeGeometry(1.9, 1.3, 14).translate(x + 3, y + 7.3, z), .2); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) L.push(slab(.16, 3.4, .16, x + 3 + a, y, z + b, 0)); } // wooden water tank
      if (y > 60) L.push(slab(.35, 16, .35, x, y, z, 0)); const g = own(mergeGeometries(L)); g.userData.top = y; g.userData.at = [x, z]; g.userData.half = [tiers[0][0] / 2, tiers[0][2] / 2]; g.userData.k = k; return g; };
    const KIT = [[2, [[20.8, 19.2, 18.2]], 3], [1, [[26, 28.8, 20.8], [20.8, 9.6, 15.6]], 4], [3, [[26, 32, 15.6]], 3], [0, [[26, 12.8, 26], [20.8, 51.2, 20.8]], 3], [2, [[26, 25.6, 18.2]], 4], [1, [[20.8, 41.6, 20.8], [15.6, 12.8, 15.6]], 2], [0, [[31.2, 16, 26], [20.8, 70.4, 20.8], [15.6, 19.2, 15.6]], 2], [3, [[20.8, 54.4, 18.2]], 3], [1, [[31.2, 19.2, 26], [20.8, 57.6, 20.8], [13, 19.2, 13]], 3]];
    const bg = KIT.slice(0, 6).map(([k, t, j]) => tower(k, t, 1, j)), farG = KIT.slice(1).map(([k, t, j]) => tower(k, t, 0, j)), front = [];
    const redG = own(new THREE.SphereGeometry(.45, 6, 4)), redM = std({ color: 0, emissive: 0xff2010, emissiveIntensity: 5 }), shade = [0xffffff, 0xd4d6da, 0xe8dccc, 0xb8bec8, 0xdcd0c4];
    for (let i = 0; i < n; i += 5) for (const s of [-1, 1]) for (const [o, far] of [[34, 0], [78, 1], [140, 1], [230, 1]]) if (R() < (far ? .76 : .9)) { const set = far ? farG : bg, g = set[R() * set.length | 0], turn = R() * 4 | 0, off = o + R() * (far ? 14 : 4), k = .95 + R() * .12, face = off - g.userData.half[turn % 2] * k, base = ground(i, s, face).y - .35, v = ground(i, s, off).setY(base), a = turn * Math.PI / 2 - p.h[i]; put(g, walls[g.userData.k], i, v, a, k, k, new THREE.Color(shade[R() * 5 | 0])); if (!far) front.push([i, s, face, base]);
      if (g.userData.top > 60) { const [x, z] = g.userData.at; put(redG, redM, i, v.clone().add(new THREE.Vector3((x * Math.cos(a) + z * Math.sin(a)) * k, (g.userData.top + 16) * k, (z * Math.cos(a) - x * Math.sin(a)) * k)), 0); } }
    // neon signs facing the road, and red roof beacons
    const NEON = [['RAMEN 24H', '#ff3d7f'], ['CLUB VOLTA', '#35d6ff'], ['ARCADE', '#ffd23d'], ['MOTEL', '#ff5a36'], ['KARAOKE', '#b46bff'], ['NOODLE BAR', '#3dffa2'], ['PAWN & SONS', '#ffb02e'], ['LUX', '#ff4df0'], ['BLUE HERON', '#4d9bff'], ['24', '#ff4030']].map(([a, c], q) => { const tall = q % 2, W = tall ? 128 : 512, H = tall ? 640 : 128, t = own(canvas(W, H, x => { x.fillStyle = '#050507'; x.fillRect(0, 0, W, H); x.shadowColor = c; x.shadowBlur = 16; x.strokeStyle = c; x.lineWidth = 5; x.strokeRect(13, 13, W - 26, H - 26); x.fillStyle = c; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `900 ${tall ? 74 : 82}px "Avenir Next Condensed"`; if (tall) [...a.replace(' ', '')].forEach((l, i, z) => x.fillText(l, W / 2, 50 + (i + .5) * (H - 100) / z.length)); else x.fillText(a, W / 2, H / 2 + 5); }, { clamp: true })); return [own(new THREE.PlaneGeometry(tall ? 3.4 : 13, tall ? 17 : 3.3)), std({ color: 0, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: T.night ? 1.9 : .5 })]; });
    const caseM = own(new THREE.MeshLambertMaterial({ color: 0x15161a })), caseG = [own(new THREE.BoxGeometry(13.4, 3.7, .35)), own(mergeGeometries([new THREE.BoxGeometry(3.7, 17.3, .4), new THREE.BoxGeometry(2.4, .2, .2).translate(1.6, 6, 0), new THREE.BoxGeometry(2.4, .2, .2).translate(1.6, -6, 0)]))];
    for (const [i, s, d, base] of front) if (i > 12 && i < n - 8 && R() < .62) { const q = R() * 10 | 0, tall = q % 2, y = tall ? 14 + R() * 4 : 4.6, face = tall ? 0 : -s * Math.PI / 2, v = ground(i, s, d - (tall ? 2.6 : .35)).setY(base + y), ry = -p.h[i] + face; // blade signs stick out over the pavement, wide ones lie flat above the shops
      put(caseG[tall], caseM, i, v, ry + (tall && s < 0 ? Math.PI : 0)); for (const e of tall ? [0, 1] : [0]) { const a = ry + e * Math.PI; put(NEON[q][0], NEON[q][1], i, v.clone().add(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(.24)), a); } }
    // overpasses
    const deck = own(mergeGeometries([bx(64, 1.3, 9, 0, 8.2, 0, 0x3a3c44), bx(64, .9, .3, 0, 9.2, 4.4, 0x4a4c55), bx(64, .9, .3, 0, 9.2, -4.4, 0x4a4c55), ...[-13, 13].map(x => bx(1.6, 9, 2.4, x, 3.4, 0, 0x33353c))])); for (const f of [.17, .34, .49, .63, .82]) { const i = n * f | 0; put(deck, mats.prop, i, roadPos(i, 0), -p.h[i]); }
  }
  if (T.night) {
    // street lights with pools of light on the wet road
    const poleG = own(mergeGeometries([bx(.16, 9, .16, 0, 4.5, 0, 0x2a2c33), bx(3.4, .12, .16, -1.6, 9, 0, 0x2a2c33)])), headG = own(new THREE.BoxGeometry(1.1, .1, .4).translate(-2.9, 8.9, 0)), headM = std({ color: 0, emissive: 0xffc27a, emissiveIntensity: 7 });
    const poolT = own(canvas(128, 128, x => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,190,120,.62)'); g.addColorStop(.4, 'rgba(255,170,95,.22)'); g.addColorStop(1, 'rgba(255,160,80,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }, { clamp: true })), poolM = own(new THREE.MeshBasicMaterial({ map: poolT, color: new THREE.Color().setScalar(!city ? 1 : wet ? 9 : 30), transparent: true, ...(city ? { blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, premultipliedAlpha: true } : { blending: THREE.AdditiveBlending }), /* in town the lamps multiply the road, so its texture shows in the light */ depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40, opacity: wet ? .95 : .7 })), poolG = own(new THREE.PlaneGeometry(15, 24).rotateX(-Math.PI / 2));
    for (let i = 4; i < n - 1; i += city ? 8 : 14) { if (tun[i]) continue; const s = !city || i % 16 < 8 ? 1 : -1; put(poleG, mats.prop, i, roadPos(i, s * (WALL + .6)), -p.h[i] + (s < 0 ? Math.PI : 0)); put(headG, headM, i, roadPos(i, s * (WALL + .6)), -p.h[i] + (s < 0 ? Math.PI : 0)); const a = roadPos(i - 1, 0), b = roadPos(i + 1, 0), l = roadPos(i, -5), q = roadPos(i, 5); put(poolG, poolM, i, roadPos(i, s * 5.5, .025), -p.h[i], 1, 1, undefined, Math.atan((b.y - a.y) / Math.hypot(b.x - a.x, b.z - a.z)), Math.atan((q.y - l.y) / 10)); /* lie along the slope */ }
  }
  // ---- landmarks and the lived-in roadside ----
  const spin = [], solo = (g, m, row) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; chunks[clamp(row / CH | 0, 0, chunks.length - 1)].add(o); return o; }, open = i => { for (let q = -8; q <= 8; q++) if (tun[clamp(i + q, 0, n - 1)]) return false; return true; };
  if (!city) {
    const H = HOUSES[st.id].map(q => BUILT[q]);
    for (let v = 0; v < (coast ? 6 : 4); v++) { const i0 = n * (.07 + (v + R() * .5) / (coast ? 6.4 : 4.4)) | 0, s0 = coast ? -1 : R() < .5 ? -1 : 1; // hamlets
      for (let q = 0; q < 11; q++) { const i = i0 + (q % 6) * 3 + (R() * 2 | 0), o = 24 + (q / 6 | 0) * 26 + R() * 12; if (i > n - 80 || !open(i)) continue; const a = ground(i, s0, o - 5), b = ground(i, s0, o + 5), c = ground(i + 1.4, s0, o); if (Math.max(Math.abs(a.y - b.y), Math.abs(a.y - c.y)) > 5 || a.y < 6) continue; const g = H[R() * H.length | 0], P = ground(i, s0, o); P.y = Math.max(a.y, b.y, P.y); const ry = -p.h[i] + s0 * Math.PI / 2 * -1 + (R() - .5) * .5, q0 = .82 + R() * .3, k = new THREE.Color(q0 * (.95 + R() * .1), q0, q0 * (.86 + R() * .18)); put(g, mats.built, i, P, ry, 1, 1, k); } }
    if (coast || mesa) { // power line along the inland side
      const wire = own(new THREE.LineBasicMaterial({ color: 0x15151a })), top = i => { const v = ground(i, -1, hides(i, -1, 0) || hides(i + 1, -1, 0) ? 34 : 15.5); /* behind the billboards */ v.y = Math.max(v.y, p.y[i] - 3); return v; };
      for (let i = 6; i < n - 80; i += 8) { const a = top(i), b = top(i + 8), pts = []; put(BUILT.pole, mats.built, i, a, -p.h[i]); for (const x of [-1.1, 0, 1.1]) for (let q = 0; q < 7; q++) for (const e of [q, q + 1]) { const f = e / 7, h = lerp(p.h[i], p.h[i + 8], f), v = a.clone().lerp(b, f); pts.push(v.x + Math.cos(h) * x, v.y + 9.1 - 4 * f * (1 - f) * .9, v.z + Math.sin(h) * x); } const g = own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); const c = chunks[i / CH | 0].userData; (c.wire ||= []).push(g); }
      for (const g of chunks) if (g.userData.wire) { const m = own(mergeGeometries(g.userData.wire)); delete g.userData.wire; g.add(new THREE.LineSegments(m, wire)); }
    }
  }
  if (coast) {
    const i = n * (st.seed === 612 ? .16 : .3) | 0, A = roadPos(i, 46), y0 = p.y[i] - 1, lampG = own(new THREE.CylinderGeometry(.75, .75, 1.8, 10)), lampM = std({ color: 0x222222, emissive: 0xffe2a0, emissiveIntensity: T.night ? 14 : 2 });
    A.y = y0; put(BUILT.light, mats.built, i, A, -p.h[i]); const L = solo(lampG, lampM, i); L.castShadow = false; L.position.copy(A).y += 21.4; const crag = solo(own(skin(lump(1, 5, R, 0x6a5748, 0x9a8468))), landM, i); crag.position.copy(A).y = y0 * .42 - 4; crag.scale.set(17, y0 * .62 + 3.5, 15);
    if (T.night || T.wet) { const bg = own(new THREE.ConeGeometry(9, 260, 14, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 130)), bm = own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float a; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); float q=abs(dot(normalize(normalMatrix*normal),normalize(m.xyz))); a=(1.-position.z/260.)*q*q; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float a; void main(){ gl_FragColor=vec4(vec3(1.,.86,.6)*a*.2,1.); }' })); for (const q of [0, Math.PI]) { const o = solo(bg, bm, i); o.castShadow = o.receiveShadow = false; o.position.copy(L.position); o.rotation.y = q; spin.push([o, 'y', .7]); } }
  }
  if (coast || mesa) { // wind farm on the inland heights
    const tw = own(mergeGeometries([tint(new THREE.CylinderGeometry(.9, 1.7, 48, 12).translate(0, 22, 0), 0xe4e6e8), bx(2.2, 2.2, 6, 0, 46.6, -.6, 0xdcdee0)])), bl = own(mergeGeometries([0, 1, 2].map(q => tint(new THREE.ConeGeometry(1.1, 25, 4).scale(1, 1, .22).translate(0, 13, 0).rotateZ(q * 2.094), 0xe8eaec)))); let k = 0;
    for (let i = n * .44 | 0; i < n * .8 && k < 7; i += 11 + R() * 9 | 0, k++) { const v = ground(i, -1, 170 + R() * 130), ry = .9; put(tw, mats.prop, i, v, ry); const o = solo(bl, mats.prop, i); o.rotation.set(0, ry, R() * 6, 'YXZ'); o.position.copy(v).add(new THREE.Vector3(Math.sin(ry) * 3, 46.6, Math.cos(ry) * 3)); spin.push([o, 'z', 1 + R() * .3]); if (T.night) put(refG, refM[0], i, v.clone().setY(v.y + 48.6), 0, 7); }
  }
  if (pass) { // observatory on a shoulder above the road
    let b = null; for (let i = n * .3 | 0; i < n * .5; i++) for (const s of [-1, 1]) if (open(i)) { const v = ground(i, s, 100); if (v.y - p.y[i] > 22 && (!b || v.y - p.y[i] < b.v.y - b.y)) b = { v, i, s, y: p.y[i] }; }
    if (b) for (const [i, o] of [[-1.6, 100], [1.6, 100], [0, 92], [0, 108]]) b.v.y = Math.max(b.v.y, ground(b.i + i, b.s, o).y - 1);
    if (b) put(own(mergeGeometries([tint(new THREE.CylinderGeometry(8, 8.6, 14, 24).translate(0, 1, 0), 0xd8d8d4), tint(new THREE.CylinderGeometry(8.6, 13, 14, 24).translate(0, -13, 0), 0x6c6e70), tint(new THREE.SphereGeometry(8.2, 24, 10, 0, 6.3, 0, 1.6).translate(0, 8, 0), 0xe8ecf0), bx(2.4, 9, .6, 0, 12, 7, 0x20242a), bx(12, 16, 8, 13, -5, 0, 0xc8c4bc), bx(12.6, .6, 8.6, 13, 3.2, 0, 0x4a4c50)])), mats.prop, b.i, b.v, -p.h[b.i]);
  }
  if (mesa) { const g = own(arch(R)); for (const f of [.23, .61]) { const i = n * f | 0; put(g, landM, i, roadPos(i, 0), -p.h[i]); }
    for (const f of [.1, .43, .86]) { const i = n * f | 0; put(BUILT.tank, mats.built, i, ground(i, f === .43 ? 1 : -1, 27), 0); } }
  if (city) { // suspension bridge over the old docks, and a big wheel
    const a = n * .54 | 0, span = 44, lampM = std({ color: 0, emissive: 0xfff0d0, emissiveIntensity: 5 }), tow = own(mergeGeometries([...[-1, 1].map(s => bx(2, 46, 2.6, s * 12.2, 19, 0, 0x6a3a34, 0x8a4a40)), ...[12, 26, 40].map(y => bx(24, 2.2, 1.6, 0, y, 0, 0x7a4238))])), hang = own(bx(.09, 1, .09, 0, .5, 0, 0x4a4c54)); for (const i of [a, a + span]) { put(tow, mats.prop, i, roadPos(i, 0), -p.h[i]); }
    for (const s of [-1, 1]) { const P = []; for (let i = a - 20; i <= a + span + 20; i++) { const f = (i - a) / span, h = f < 0 ? 41 + f * span / 20 * 41 : f > 1 ? 41 - (f - 1) * span / 20 * 41 : 4 + 37 * (2 * f - 1) ** 2, v = roadPos(i, s * 12.2); if (h > 3) { put(hang, mats.prop, i, v, 0, 1, h); if (i % 2) put(refG, lampM, i, v.clone().setY(v.y + h + .3), 0, 3); } P.push(v.setY(v.y + h)); } const c = own(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), P.length, .28, 5)); c.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 3).fill(.12), 3)); solo(c, mats.prop, a + span / 2).frustumCulled = false; }
    const i = n * .3 | 0, v = ground(i, 1, 60).setY(9), wheel = [], rim = [], R0 = 27; for (let q = 0; q < 24; q++) { const w = q / 24 * 6.2832; wheel.push(bx(.22, R0, .22, 0, R0 / 2, 0, 0x8a8c94).rotateZ(w)); rim.push(new THREE.SphereGeometry(.55, 6, 4).translate(Math.cos(w) * R0, Math.sin(w) * R0, 0)); wheel.push(bx(2, 2, 2, Math.cos(w) * (R0 + 1.6), Math.sin(w) * (R0 + 1.6), 0, [0xc03a30, 0xd8c040, 0x3a70b0][q % 3])); } wheel.push(tint(new THREE.TorusGeometry(R0, .3, 5, 60), 0xa0a2aa));
    const wm = std({ color: 0, emissive: 0xff4fa0, emissiveIntensity: T.night ? 5 : 1 }), G1 = own(mergeGeometries(wheel)), G2 = own(mergeGeometries([...rim, new THREE.TorusGeometry(R0 - 1.4, .16, 4, 60)].map(g => g.index ? g.toNonIndexed() : g))); for (const [g, m] of [[G1, mats.prop], [G2, wm]]) { const o = solo(g, m, i); o.position.copy(v).y += R0 + 6; o.rotation.set(0, -p.h[i] + .5, 0, 'YXZ'); spin.push([o, 'z', .12]); } put(own(mergeGeometries([-1, 1].map(s => bx(1.2, 36, 1.2, 0, 16, 0, 0x7a7c84).rotateZ(s * .3)))), mats.prop, i, v.clone(), -p.h[i] + .5);
  }
  // billboards and gantries
  const ADS = [['TIDEWATER RADIO', '98.6 all night long', '#0f3b52', '#ffd9a0'], ['MOTH & LANTERN', 'late diner, exit 12', '#5a1533', '#ffe0ea'], ['OKTANE GUM', 'chew the redline', '#e8b310', '#1a1a1a'], ['PELICAN TYRES', 'stick around', '#e9e4d8', '#b3261e'], ['HOTEL MIRADA', 'sleep above it all', '#123524', '#f3e8c8']];
  const sign = (w, h, draw, pw, ph, em) => { const t = own(canvas(w, h, draw, { clamp: true })); return [own(new THREE.PlaneGeometry(pw, ph)), std({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: em, roughness: .6 })]; };
  const faces = ADS.map(([a, b, bg, fg]) => sign(1024, 384, (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(22, 22, w - 44, h - 44); x.fillStyle = fg; x.textAlign = 'center'; x.font = 'italic 900 104px "Avenir Next Condensed", Helvetica'; x.fillText(a, w / 2, 200); x.font = '500 50px "Avenir Next", Helvetica'; x.fillText(b, w / 2, 290);
    const Q = rng(a.length), g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(225,222,205,.26)'); g.addColorStop(1, 'rgba(225,222,205,.08)'); x.fillStyle = g; x.fillRect(0, 0, w, h); // bleached from the top
    for (let i = 0; i < 90; i++) { const X = Q() * w, l = 40 + Q() ** 2 * h, d = x.createLinearGradient(0, 0, 0, l); d.addColorStop(0, `rgba(30,24,16,${.05 + Q() * .2})`); d.addColorStop(1, 'rgba(30,24,16,0)'); x.fillStyle = d; x.fillRect(X, 0, 2 + Q() * 9, l); } // rain has washed dirt down it
    for (let i = 1; i < 8; i++) { x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(i * w / 8, 0, 2, h); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(i * w / 8 + 2, 0, 2, h); } x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(0, h / 2, w, 2);
    for (let i = 0; i < 5; i++) { const X = (1 + (Q() * 7 | 0)) * w / 8, Y = Q() < .5 ? 0 : h, z = Y ? -1 : 1, l = 14 + Q() * 46; x.fillStyle = '#b9b2a2'; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + l * .7, Y); x.lineTo(X + l * .3, Y + z * l * .5); x.lineTo(X, Y + z * l); x.fill(); } // torn corners
    speckle(x, w, h, 2600, Q, v => `rgba(${v > .6 ? '255,250,235' : '24,20,14'},.12)`); }, 12, 4.5, T.night ? (city ? 1.1 : .55) : .12));
  ads.forEach(([i, s, v], q) => { const [g, mt] = faces[q % 5], ry = -p.h[i] - s * .3; put(BUILT.ad, mats.built, i, v, ry); put(g, mt, i, v.clone().add(new THREE.Vector3(0, 7, 0)), ry); });
  for (const [txt, s] of [['COASTBREAKER', 110], ['FINISH', p.finish]]) { const i = s / STEP; const [g, mt] = sign(2048, 192, (x, w, h) => { x.fillStyle = '#ff5a1f'; x.fillRect(0, 0, w, h); for (let a = 0; a < w; a += 32) for (let b = 0; b < 2; b++) if ((a / 32 + b) % 2) { x.fillStyle = '#111'; x.fillRect(a, b * 16, 32, 16); x.fillRect(a, h - 32 + b * 16, 32, 16); } x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'italic 900 118px "Avenir Next Condensed", Helvetica'; x.fillText(txt, w / 2, 136); }, 22, 2.06, T.night ? .9 : .35); put(BUILT.gate, mats.built, i, roadPos(i, 0), -p.h[i | 0]); put(g, mt, i, roadPos(i, 0, 7.2).add(new THREE.Vector3(-Math.sin(p.h[i | 0]) * .4, 0, Math.cos(p.h[i | 0]) * .4)), -p.h[i | 0]); }
  for (const b of batch.values()) { b.kind = b.geo; const im = new THREE.InstancedMesh(b.geo, b.mat, b.m.length); b.m.forEach((q, i) => im.setMatrixAt(i, q)); if (b.col.length) b.col.forEach((q, i) => im.setColorAt(i, q)); if (b.root?.length) { b.geo = own(b.geo.clone()); im.geometry = b.geo; b.geo.setAttribute('root', new THREE.InstancedBufferAttribute(new Float32Array(b.root), 3)); b.geo.setAttribute('soil', new THREE.InstancedBufferAttribute(new Float32Array(b.soil), 3)); } if (b.kind === G.grass || b.kind === G.chip) (chunks[b.c].userData.near ||= []).push(im); im.castShadow = b.kind !== G.grass && !(T.wood && b.kind === G.bush) && b.kind !== G.chip && (b.mat === mats.prop || b.mat === mats.built || b.mat === mats.leaf || b.mat === landM); const k = Object.keys(lo).find(k => G[k] === b.kind); if (k) (chunks[b.c].userData.lod ||= []).push([im, G[k], lo[k]]); im.receiveShadow = !b.mat.transparent; if (b.shade) im.renderOrder = -1; if (b.mat === mats.leaf) { im.customDepthMaterial = mats.leafD; im.receiveShadow = false; } // a card facing you would be cut in half by its own shadow, which faces the sun
    im.computeBoundingSphere(); trash.push(im); chunks[b.c].add(im); }

  for (const q of solid) { q.at.sort((a, b) => a[0] - b[0]); let k = 1; for (let i = 0, j = 0; i < q.at.length; i++) { while (q.at[i][0] - q.at[j][0] > 100) j++; k = Math.max(k, i - j + 1); }
    q.im = new THREE.InstancedMesh(q.g, q.mat, k); q.im.setColorAt(0, new THREE.Color(1, 1, 1)); for (const a of ['root', 'soil']) q.g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(k * 3), 3)); q.im.frustumCulled = false; q.im.count = 0; trash.push(q.im); root.add(q.im); }
  let solidS = 1e9; const handOut = (s, cam) => { for (const { at, im, g } of solid) { let a = 0, b = at.length; while (a < b) { const m = a + b >> 1; at[m][0] < s - 50 ? a = m + 1 : b = m; } let k = 0; const { root, soil } = g.attributes;
      for (; a < at.length && at[a][0] < s + 50; a++) { const [, M, c, r, o] = at[a], e = M.elements; if ((e[12] - cam.x) ** 2 + (e[14] - cam.z) ** 2 > 2100) continue; im.setMatrixAt(k, M); im.setColorAt(k, c); root.array.set(r, k * 3); soil.array.set(o, k * 3); k++; }
      im.count = k; im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = root.needsUpdate = soil.needsUpdate = true; } };

  if (foot) { const f = own(new THREE.DataTexture(foot, FW, FH, THREE.RedFormat)); f.magFilter = f.minFilter = THREE.LinearFilter; f.unpackAlignment = 1; f.needsUpdate = true; FOOT.t.value = f; FOOT.k.value.set(x0, z0, .5 / FW, .5 / FH); }

  if (coast) { // how near the shore each 9 m of sea is, for the surf
    const near = new Uint8Array(gw * gh); for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { let b = 99; for (let v = -5; v <= 5; v++) for (let u = -5; u <= 5; u++) { const a = i + u, c = j + v; if (a >= 0 && c >= 0 && a < gw && c < gh && HG[c * gw + a] > 0) b = Math.min(b, u * u + v * v); } near[j * gw + i] = !i || !j || i === gw - 1 || j === gh - 1 ? 0 : /* the edge is stretched to the horizon: keep it open sea */ 255 * clamp(1.15 - Math.sqrt(b) / 5, 0, 1); }
    const f = own(new THREE.DataTexture(near, gw, gh, THREE.RedFormat)), u = sea.material.uniforms; f.magFilter = f.minFilter = THREE.LinearFilter; f.unpackAlignment = 1; f.needsUpdate = true; u.shT.value = f; u.shK.value.set(x0, z0, 1 / gw / CELLM, 1 / gh / CELLM);
  }
  const birds = T.night || T.snow || T.rain || T.fogD > .002 ? null : flocks(st, own, T, n, ground, tun, R); if (birds) root.add(birds);

  // rain streaks or snowflakes in a box that wraps round the camera
  const rain = T.rain || T.snow ? rainfall(T, R, own) : null; if (rain) root.add(rain);
  return {
    root, T, sun, dome, ground, mesa, tunnelAt: s => tun[clamp(Math.round(s / STEP), 0, n - 1)],
    update(t, cam, s, dt) { WIND.value = t; if (solid.length && Math.abs(s - solidS) > 2) handOut(solidS = s, cam); if (rain) rain.userData.follow(t, cam, dt); for (const [o, k, w] of spin) o.rotation[k] += w * dt; dome.position.copy(cam); dome.material.uniforms.t.value = t; if (sea) { sea.position.set(cam.x, 0, cam.z); sea.material.uniforms.t.value = t; } const far = T.mist ? 420 : city ? 1300 : 2300; for (const g of chunks) { const d = g.userData.s - s; g.visible = d > -420 && d < far; if (g.visible && g.userData.lod) for (const [im, a, b] of g.userData.lod) im.geometry = Math.abs(d) < 220 ? a : b; if (g.visible && g.userData.near) for (const im of g.userData.near) im.visible = Math.abs(d) < 330; } const k = CLOUD.k.value; k.x = t * .0022; k.y = t * .0011; },
    sunAt(s, x, z) { const f = clamp(s / STEP, 0, n - 1.001), i = f | 0; return (1 - lerp(roadDark[i][0], roadDark[i + 1][0], f - i)) * cloudAt(x, z); },
    dispose() { trash.forEach(o => o.dispose()); },
  };
}
