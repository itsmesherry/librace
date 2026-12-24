// Grass with blades you can count, for the strip beside the road that lies nearest the camera. It weighs next to nothing: the graphics card plants every tuft
// itself, always on the same spot, from a small table of the ground's own corners. Two layers: a dense one round your feet, a thinner one out to 50 m.
import * as THREE from 'three';

const J = 6; // how many columns of the ground's net the table holds, on each side of the road
const LAYERS = [[.11, 150, .2, 22, 9.5, 4, 1, 12], [.36, 150, .45, 12, 44, 22, 2, 5]]; // metres between tufts along the road, how many; across, how many; seen up to, moved ahead by; one side of the road (yours) or both; blades in a tuft

export const PASS = { value: new THREE.Vector4() }; // a car going by: x, z, -, how hard its wind blows
// p: the road, n rows of it, step metres apart. cols: where the ground's net has its columns, in metres from the middle. at(row, side, column): [x, y, z, 0 or 1: may it grow here, r, g, b of the soil, how dark the baked shade is].
// from(row, side): how far out it begins, 99 for nowhere; till: where it ends. look: cover -.5..1, length and width of a blade in metres, [dry, green] tones, how green 0..1, flowers [r, g, b, share]. light: more shader, for places with baked light of their own.
export function sward({ p, n, step, cols, at, from, till = cols[J - 1], look, lap, uni, light = '' }) {
  const table = new Float32Array(n * 16 * J); for (let i = 0; i < n; i++) for (const q of [0, 1]) for (let j = 0; j < J; j++) { const v = at(i, q * 2 - 1, j), e = ((i * 4 + q) * J + j) * 4; if (!j) v[3] = from(i, q * 2 - 1); table.set(v.slice(0, 4), e); table.set(v.slice(4), e + 8 * J); }
  const where = (x, z) => { let best = 1e18, b = 0; for (let i = 0; i < n; i++) { const d = (p.x[i] - x) ** 2 + (p.z[i] - z) ** 2; if (d < best) { best = d; b = i; } } const u = Math.sin(p.h[b]), w = Math.cos(p.h[b]); return [b * step, u, -w, (x - p.x[b]) * w + (z - p.z[b]) * u]; }; // metres along the road, its direction x, z, metres right of its middle
  const tuft = BLADES => { const g = new THREE.InstancedBufferGeometry(), pos = [], blade = [], ix = []; for (let b = 0; b < BLADES; b++) {
    const q = k => { const v = Math.sin(b * 91.7 + k * 47.3) * 43758.5; return v - Math.floor(v); }, own = [b / BLADES * 6.283 + q(1), .25 + .85 * q(2), .5 + .6 * q(3), .15 + .85 * q(4)], k = pos.length / 3;
    for (const [x, t] of [[-1, 0], [1, 0], [-1, .5], [1, .5], [0, 1]]) { pos.push(x, t, b); blade.push(...own); }
    ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => +(i % 3 === 1)), 3)); g.setAttribute('blade', new THREE.Float32BufferAttribute(blade, 4)); g.setIndex(ix); return g; };
  const tex = new THREE.DataTexture(table, 4 * J, n, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const root = new THREE.Group(), trash = [tex]; root.name = 'grass'; LAYERS.forEach(([dx, nx, dy, ny, far, ahead, sides, blades]) => {
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), geo = tuft(blades), S = { value: 0 }, px = { value: .001 }, side = { value: 0 }; geo.instanceCount = nx * ny * sides; trash.push(geo, m); m.customProgramCacheKey = () => 'sward' + blades + light;
    const U = { gT: { value: tex }, gS: S, gPx: px, gSide: side, gGrid: { value: new THREE.Vector4(dx, nx, dy, far) }, gCol: { value: cols.slice(0, J) }, gRow: { value: new THREE.Vector4(n, step, lap ? 1 : 0, till) }, gLook: { value: new THREE.Vector4(look.cover, look.long, look.wide, look.green) }, gDry: { value: new THREE.Vector3(...look.tones[0]) }, gGreen: { value: new THREE.Vector3(...look.tones[1]) }, gBud: { value: new THREE.Vector4(...(look.bud || [0, 0, 0, 0])) }, gPass: PASS, ...uni };
    m.onBeforeCompile = s => { Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 blade; uniform highp sampler2D gT; uniform sampler2D uCl; uniform float gS, gPx, gSide, uT, gCol[${J}]; uniform vec4 gGrid, gLook, gBud, gPass; uniform vec4 gRow; uniform vec3 gDry, gGreen; varying vec3 gN, gC; varying vec4 gW; vec3 gRoot;`)
      .replace('#include <begin_vertex>', `
        int nx=int(gGrid.y), sd=gSide>1.5?gl_InstanceID&1:int(gSide), r=gSide>1.5?gl_InstanceID>>1:gl_InstanceID, b=r/nx; float cell=floor(gS/gGrid.x)+float(r-b*nx-nx/2), total=floor(gRow.x*gRow.y/gGrid.x); if(gRow.z>.5) cell=mod(cell+total,total);
        vec2 key=vec2(mod(cell,1024.),float(b*2+sd)); vec4 h=fract(sin(vec4(dot(key,vec2(127.1,311.7)),dot(key,vec2(269.5,183.3)),dot(key,vec2(419.2,371.9)),dot(key,vec2(73.7,157.1))))*43758.5453);
        float s=(cell+h.x)*gGrid.x, f=s/gRow.y; int i=int(floor(f)); f-=float(i); int n=int(gRow.x), i1=gRow.z>.5?(i+1)%n:i+1, j=0; bool out_=s<0.||i1>=n; i=clamp(i,0,n-1); i1=clamp(i1,0,n-1);
        float from=mix(texelFetch(gT,ivec2(sd*${J},i),0).w,texelFetch(gT,ivec2(sd*${J},i1),0).w,f), off=from+.05+(float(b)+h.y)*gGrid.z; for(int q=1;q<${J - 1};q++) if(off>gCol[q]) j=q; if(off>gRow.w) out_=true; float u=(off-gCol[j])/(gCol[j+1]-gCol[j]); int k=j+sd*${J}; bool lower=u+f<1.; // which half of the net's square
        vec4 A=texelFetch(gT,ivec2(k+1,i),0), B=texelFetch(gT,ivec2(k,i1),0), C=lower?texelFetch(gT,ivec2(k,i),0):texelFetch(gT,ivec2(k+1,i1),0), P=lower?C+(A-C)*u+(B-C)*f:C+(A-C)*(1.-f)+(B-C)*(1.-u), soil=mix(texelFetch(gT,ivec2(k+${2 * J},i),0),texelFetch(gT,ivec2(k+${2 * J + 1},i),0),u);
        float big=texture2D(uCl,P.xz*.013).r, small=texture2D(uCl,P.xz*.19+.3).r, edge=smoothstep(from,from+1.5,off), cover=clamp(gLook.x+(big-.5)*1.5+(small-.5)*1.7+.35*edge,0.,1.), d=distance(P.xyz,cameraPosition);
        float len=gLook.y*(.45+.75*h.w)*(.4+.6*edge)*(.55+.75*cover)*smoothstep(gGrid.w,gGrid.w*.72,d), px=d*gPx/projectionMatrix[1][1]; bool bloom=h.z<gBud.w*cover, bud=bloom&&position.z<.5, stem=bloom&&!bud&&position.z<1.5;
        gRoot=P.xyz; vec3 transformed=P.xyz; float t=position.y;
        if(!out_&&P.w>.5&&h.z<cover&&len>.012&&position.z/${blades}.<=max(.2,1.5*gLook.z/px)) {
          bool own_=!bud&&!stem; float az=blade.x*float(own_)+h.x*6.283, L=len*(own_?blade.z:1.25), le=own_?blade.y:.15, wv=uT*1.9+P.x*.21+P.z*.13; vec2 e=vec2(cos(az),sin(az)); vec3 dir=vec3(e.x,0.,e.y), to=normalize(cross(vec3(0.,1.,0.),P.xyz-cameraPosition)), wide=vec3(-e.y,0.,e.x); to*=dot(to,wide)<0.?-1.:1.;
          vec3 q=P.xyz-vec3(gPass.x,P.y,gPass.y); float rush=gPass.w*exp(-dot(q,q)*.05), sway=(sin(wv)+.5*sin(wv*2.3+h.w*6.))*.10; if(bud) t=.86+.2*t; // wind, and the rush of a car going by
          vec3 bend=dir*le+vec3(.8,0.,.35)*sway+(normalize(q+vec3(.001))*.8+vec3(sin(uT*31.+h.y*6.),0.,cos(uT*27.+h.x*6.))*.35)*rush;
          transformed=P.xyz+dir*blade.w*(.035+.4*gGrid.x)*float(own_)+vec3(0.,-.012,0.)+L*(vec3(0.,1.,0.)*(t-.3*min(1.6,dot(bend,bend))*t*t)+bend*t*t);
          transformed+=normalize(mix(wide,to,.6))*position.x*(bud?max(.0065,px*.8)*(.55+.9*position.y):max(gLook.z*(stem?.4:1.-.45*position.y),px*.75)*.5);
        }
        vec3 fa=normalize(cross(vec3(-sin(blade.x+h.x*6.283),0.,cos(blade.x+h.x*6.283)),vec3(cos(blade.x+h.x*6.283)*blade.y,1.,sin(blade.x+h.x*6.283)*blade.y))); fa*=fa.y<0.?-1.:1.; gN=normalize(fa*.55+vec3(0.,.8,0.));
        float gr=clamp(gLook.w+(big-.5)*1.4+(h.w-.5)*.7+(blade.z-.8)*.5,0.,1.); gC=mix(gDry,gGreen,gr)*(.75+.5*h.y); gC=mix(soil.rgb*.7,gC*(1.+.3*position.y),smoothstep(-.25,.5,position.y)); if(bud) gC=gBud.rgb*(.7+.5*h.y);
        gW=vec4(P.xz,soil.a,bud?1.:mix(.45,1.,smoothstep(0.,.5,position.y)));`)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n#if defined( USE_SHADOWMAP )\n worldPosition=vec4(gRoot+vec3(0.,.05,0.),1.); /* a whole blade stands in the shade its foot stands in */\n#endif');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 gN, gC; varying vec4 gW; uniform sampler2D uCl; uniform vec3 uCk;' + (uni.lmT ? 'uniform sampler2D lmT;' : '')).replace('#include <map_fragment>', 'diffuseColor.rgb=gC;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize((viewMatrix*vec4(gN,0.)).xyz), nonPerturbedNormal=normal;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float sv=max(0.,1.-gW.z)*(1.-uCk.z*smoothstep(.4,.62,texture2D(uCl,gW.xy*.00085+uCk.xy).r));
        #if NUM_DIR_LIGHTS > 0
          float back=max(0.,dot(-normalize(vViewPosition),directionalLights[0].direction)); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.1,1.1,.6)*directLight.color*(.08+.2*back*back*back); // light coming through the blades
        #endif
        reflectedLight.directDiffuse*=sv*gW.w; reflectedLight.indirectDiffuse*=gW.w; ${light} }`); };
    const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.receiveShadow = true; o.onBeforeRender = (R, _, cam) => { px.value = 2 / (R.getRenderTarget()?.height || R.domElement.height); const e = cam.matrixWorld.elements, [s, x, z, d] = where(e[12], e[14]); side.value = sides > 1 ? 2 : +(d > 0); S.value = s - Math.max(-1, Math.min(1, (e[8] * x + e[10] * z) * 1.3)) * ahead; }; root.add(o); // planted ahead of you, whichever way you look
  });
  return { root, trash };
}
