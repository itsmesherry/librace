// Lean HDR post chain: MSAA scene -> small bloom pyramid and sun rays -> motion blur at the scene's size -> ONE pass at screen size (sharpen, grade, tone map).
// The stock EffectComposer chain cost 3-4 full-res passes on 64-bit targets; this uses 32-bit HDR and one.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { MIRROR } from './world.js';
const HDR = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: false };
const vert = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', L = 5;
const pass = (uniforms, frag, o = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: 'varying vec2 u; ' + frag, depthTest: false, depthWrite: false, toneMapped: false, ...o }));
export function makePost(R) {
  const N = 6, rt = new THREE.WebGLRenderTarget(4, 4, { ...HDR, depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType), samples: 4 }), mip = Array.from({ length: L }, () => new THREE.WebGLRenderTarget(4, 4, HDR));
  const down = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 0 } }, 'uniform sampler2D t; uniform vec2 px; uniform float th; vec3 s(vec2 o){ vec3 c=min(texture2D(t,u+o*px).rgb,vec3(14.)); return th>0.? c*smoothstep(th*.75,th*1.5,max(c.r,max(c.g,c.b))) : c; } void main(){ gl_FragColor=vec4((s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.25,1.); }');
  const up = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, 'uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture2D(t,u).rgb*4.; c+=(texture2D(t,u+px*vec2(1,0)).rgb+texture2D(t,u-px*vec2(1,0)).rgb+texture2D(t,u+px*vec2(0,1)).rgb+texture2D(t,u-px*vec2(0,1)).rgb)*2.; c+=texture2D(t,u+px).rgb+texture2D(t,u-px).rgb+texture2D(t,u+px*vec2(1,-1)).rgb+texture2D(t,u+px*vec2(-1,1)).rgb; gl_FragColor=vec4(c/16.,1.); }', { blending: THREE.AdditiveBlending, transparent: true });
  // A lens in front of it all. lens = distance in focus, how strong, how deep the sharp zone is; blurred at half size, each neighbour counting only if its own blur reaches this far.
  const half = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), COC = 'uniform highp sampler2D z; uniform vec3 lens; uniform vec2 clip; float far(vec2 q){ float d=texture2D(z,q).r*2.-1.; return 2.*clip.x*clip.y/(clip.y+clip.x-d*(clip.y-clip.x)); } float coc(float D){ float c=1.-lens.x/D; return sign(c)*min(max(abs(c)-lens.z,0.)*lens.y,c<0.?.5:1.); }';
  const lensU = { z: { value: rt.depthTexture }, lens: { value: new THREE.Vector3(8, 0, .3) }, clip: { value: new THREE.Vector2(.1, 5000) } };
  const bokeh = pass({ ...lensU, t: { value: rt.texture }, rad: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 rad; ${COC}
    void main(){ float D=far(u), C=abs(coc(D)), w=1., n=0.; vec3 a=min(texture2D(t,u).rgb,vec3(16.)); for(int i=0;i<32;i++){ float r=sqrt((float(i)+.5)/32.), h=float(i)*2.39996; vec2 q=u+vec2(cos(h),sin(h))*r*rad; float d=far(q), c=coc(d), s=d>D+.3?min(abs(c),C):abs(c), m=smoothstep(r-.12,r+.12,s); a+=min(texture2D(t,q).rgb,vec3(16.))*m; w+=m; n+=m*step(c,0.)*step(d,D-.3); } gl_FragColor=vec4(a/w,max(C,min(1.,n/14.))); }`);
  const U = { ...lensU, dof: { value: half.texture }, t: { value: rt.texture }, b: { value: mip[0].texture }, bloom: { value: .1 }, sp: { value: 0 }, sun: { value: new THREE.Vector3() }, rays: { value: 0 }, nos: { value: 0 }, seed: { value: 0 }, tint: { value: new THREE.Vector3(1, 1, 1) }, film: { value: new THREE.Vector4(.45, .45, 1.12, 0) }, px: { value: new THREE.Vector2() }, leaf: { value: 0 }, inv: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, vp: { value: new THREE.Vector2(.5, .5) }, cars: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, size: { value: Array.from({ length: N }, () => new THREE.Vector3()) }, turn: { value: Array.from({ length: N }, () => new THREE.Vector2()) }, up: { value: Array.from({ length: N }, () => new THREE.Vector3(0, 1, 0)) }, shut: { value: 0 }, was: { value: new THREE.Matrix4() }, vel: { value: Array.from({ length: N }, () => new THREE.Vector3()) } }; // shut: how much of the last frame's movement the shutter catches; was: the view a frame ago; vel: how far each car moved since // size: half width, half length, how much of the blur it takes
  const SOFT = 'vec3 soft(vec3 a, vec2 u){ vec4 q=texture2D(dof,u); return mix(a,q.rgb,smoothstep(.04,.30,max(abs(coc(far(u))),q.a*step(.35,q.a)))); }';
  // The last picture and how far everything in it was, small: what a wet road mirrors.
  const last = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), keep = pass({ ...lensU, t: { value: rt.texture }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 px; ${COC} void main(){ gl_FragColor=vec4(min((texture2D(t,u+px).rgb+texture2D(t,u-px).rgb+texture2D(t,u+px*vec2(1.,-1.)).rgb+texture2D(t,u-px*vec2(1.,-1.)).rgb)*.25,vec3(40.)),far(u)); }`); MIRROR.last.value = last.texture;
  // Movement, at the scene's own size: what each point crosses while the shutter is open.
  const moved = new THREE.WebGLRenderTarget(4, 4, HDR), move = pass({ ...U, t: { value: rt.texture } }, `uniform sampler2D t,dof; ${COC} uniform highp mat4 inv,was; uniform highp vec3 eye; uniform highp vec4 cars[6]; uniform vec3 size[6], up[6], vel[6]; uniform vec2 turn[6], vp, px; uniform float shut,sp,seed; ${SOFT}
    vec3 shot(vec2 q){ vec3 a=texture2D(t,q).rgb; return lens.y>0.?soft(a,q):a; } // out of focus and moving at once
    void main(){ float dep=texture2D(z,u).r, k; vec2 to=u-vp; highp vec4 p=inv*vec4(vec3(u,dep)*2.-1.,1.); p.xyz/=p.w;
      int who=-1; for(int i=0;i<6;i++){ highp vec3 c=p.xyz-cars[i].xyz; float y=dot(c,up[i]); if(y>.015&&y<3.6&&abs(dot(c.xz,turn[i].yx))<size[i].x&&abs(c.z*turn[i].y-c.x*turn[i].x)<size[i].y){ who=i; break; } }
      if(sp>0.) k=min(sp/max(distance(p.xyz,eye),1.),.11)*(who<0?1.:size[who].z); // speed blur by true distance: what the car passes in one shutter, over how far away it is. Sky and mountains stay still, cars moving with you stay sharp
      else { k=shut; if(who>=0){ p.xyz-=vel[who]; k*=size[who].z; } // the replay's cameras: where was this very point a frame ago? Whatever the camera follows stays sharp, everything else streaks
        highp vec4 q=was*vec4(p.xyz,1.); to=q.w>.01?u-(q.xy/q.w*.5+.5):(u-.5)*4.; /* road that was still behind the camera then */ k*=min(1.,.07/max(length(to)*k,.0001)); }
      vec3 a=shot(u); if(k*length(to/px)>1.){ float w=1., j=fract(sin(dot(u,vec2(12.9,78.2))+seed)*43758.5);
        for(int i=0;i<8;i++){ vec2 q=u-to*k*((float(i)+j)/8.-(shut>0.?.5:0.)); float g=step(dep-(1.-dep)*.03,texture2D(z,q).r); a+=min(shot(q),vec3(8.))*g; w+=g; } a/=w; } // a nearer thing in the way, such as your car, never smears onto the road behind it
      gl_FragColor=vec4(a,1.); }`);
  const glow = new THREE.WebGLRenderTarget(4, 4, HDR), halo = pass(U, 'uniform sampler2D b; uniform float bloom,rays; uniform vec3 sun; void main(){ vec3 a=texture2D(b,u).rgb*bloom; if(sun.z>0.){ vec2 q=(sun.xy-u)/18.; for(int i=0;i<16;i++) a+=texture2D(b,u+q*(float(i)+.5)).rgb*(1.-float(i)*.05)*.5*rays*sun.z*.006; } gl_FragColor=vec4(a,1.); }'); // bloom and sun rays, small
  const out = pass({ ...U, t: { value: null }, g: { value: glow.texture }, focus: { value: 0 } }, `uniform sampler2D t,g,dof; ${COC} uniform float nos,seed,leaf,focus; uniform vec4 film; uniform vec3 tint; uniform vec2 px; ${SOFT}
    void main(){ vec2 d=u-.5; float r=length(d*vec2(1.3,1.)), j=fract(sin(dot(u,vec2(12.9,78.2))+seed)*43758.5); vec3 a;
      { // scene pixels are larger than screen pixels: rebuild edges with a Catmull-Rom filter, sharpen, and stay inside the neighbours' range so nothing rings
        vec2 q=u/px-.5, f=fract(q), c=floor(q)+.5, w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), wm=w1+w2, m=(c+w2/wm)*px, l=(c-1.)*px, h=(c+2.)*px;
        vec3 o=texture2D(t,m).rgb, n=texture2D(t,vec2(m.x,l.y)).rgb, s=texture2D(t,vec2(m.x,h.y)).rgb, e=texture2D(t,vec2(l.x,m.y)).rgb, w=texture2D(t,vec2(h.x,m.y)).rgb; vec4 v=vec4(wm.x*w0.y,wm.x*w3.y,w0.x*wm.y,w3.x*wm.y); float y=wm.x*wm.y;
        a=(o*y+n*v.x+s*v.y+e*v.z+w*v.w)/(y+v.x+v.y+v.z+v.w); a=clamp(a+(o*4.-n-s-e-w)*.11,min(o,min(min(n,s),min(e,w))),max(o,max(max(n,s),max(e,w)))); }
      if(focus>0.) a=soft(a,u);
      a+=texture2D(g,u).rgb;
      a*=1.22; a*=1.-.26*smoothstep(.45,1.05,r); a*=1.+nos*vec3(.0,.05,.14)*smoothstep(.35,.9,r); gl_FragColor=vec4(a*tint,1.);
      gl_FragColor.rgb=mix(AgXToneMapping(gl_FragColor.rgb),NeutralToneMapping(gl_FragColor.rgb),film.x); // film-like highlights, but red paint stays red
      { vec3 q=gl_FragColor.rgb; q.r-=leaf*max(0.,q.g-q.b)*smoothstep(-.06,.05,q.g-q.r); float y=dot(q,vec3(.2126,.7152,.0722)), m=max(q.r,max(q.g,q.b)), s=(m-min(q.r,min(q.g,q.b)))/max(m,.001); q=mix(vec3(y),q,film.z+film.w*(1.-s)*(1.-s)*smoothstep(0.,.12,s)); // weak colours gain most, strong ones and true greys stay put
        q=clamp(q,0.,1.); gl_FragColor.rgb=mix(q,q*q*(3.-2.*q),film.y)+(j-.5)*.005; }
      #include <colorspace_fragment>
    }`, { toneMapped: true });
  return {
    U, rt, N, recall: false,
    setSize(w, h) { rt.setSize(w, h); moved.setSize(w, h); glow.setSize(w >> 2, h >> 2); half.setSize(w >> 1, h >> 1); last.setSize(w * .4 | 0, h * .4 | 0); keep.material.uniforms.px.value.set(.6 / w, .6 / h); bokeh.material.uniforms.rad.value.set(.0125 * h / w, .0125); U.px.value.set(1 / w, 1 / h); mip.forEach((m, i) => m.setSize(Math.max(2, w >> i + 2), Math.max(2, h >> i + 2))); },
    render(scene, cam) {
      MIRROR.seen.value = +this.recall; R.setRenderTarget(rt); R.render(scene, cam); MIRROR.seen.value = 0; const auto = R.autoClear; R.autoClear = false; if (this.recall) { U.clip.value.set(cam.near, cam.far); R.setRenderTarget(last); keep.render(R); } if (this.tv?.seen) { this.tv.seen = 0; const m = down.material.uniforms; m.t.value = rt.texture; m.px.value.set(1 / rt.width, 1 / rt.height); m.th.value = 0; R.setRenderTarget(this.tv); down.render(R); } /* for the circuit's big screens */ if (U.lens.value.y) { U.clip.value.set(cam.near, cam.far); R.setRenderTarget(half); bokeh.render(R); }
      let src = rt; for (let i = 0; i < L; i++) { const m = down.material.uniforms; m.t.value = src.texture; m.px.value.set(1 / src.width, 1 / src.height); m.th.value = i ? 0 : 1; R.setRenderTarget(mip[i]); down.render(R); src = mip[i]; }
      for (let i = L - 1; i > 0; i--) { up.material.uniforms.t.value = mip[i].texture; up.material.uniforms.px.value.set(1 / mip[i].width, 1 / mip[i].height); R.setRenderTarget(mip[i - 1]); up.render(R); }
      R.setRenderTarget(glow); halo.render(R); const u = out.material.uniforms, on = U.sp.value > 0 || U.shut.value > 0; u.t.value = (on ? moved : rt).texture; u.focus.value = +(U.lens.value.y > 0 && !on);
      if (on) { U.turn.value.forEach((q, i) => q.set(Math.sin(U.cars.value[i].w), Math.cos(U.cars.value[i].w))); R.setRenderTarget(moved); move.render(R); }
      R.setRenderTarget(null); out.render(R); R.autoClear = auto;
    },
  };
}
