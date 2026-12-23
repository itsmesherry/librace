// Lean HDR post chain: MSAA scene -> small bloom pyramid -> ONE full-res pass (motion blur, bloom, sun rays, grade, tone map).
// The stock EffectComposer chain cost 3-4 full-res passes on 64-bit targets; this uses 32-bit HDR and one.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
const HDR = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: false };
const vert = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', L = 5;
const pass = (uniforms, frag, o = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: 'varying vec2 u; ' + frag, depthTest: false, depthWrite: false, toneMapped: false, ...o }));
export function makePost(R) {
  const N = 6, rt = new THREE.WebGLRenderTarget(4, 4, { ...HDR, depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType), samples: 4 }), mip = Array.from({ length: L }, () => new THREE.WebGLRenderTarget(4, 4, HDR));
  const down = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 0 } }, 'uniform sampler2D t; uniform vec2 px; uniform float th; vec3 s(vec2 o){ vec3 c=min(texture2D(t,u+o*px).rgb,vec3(14.)); return th>0.? c*smoothstep(th*.75,th*1.5,max(c.r,max(c.g,c.b))) : c; } void main(){ gl_FragColor=vec4((s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.25,1.); }');
  const up = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, 'uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture2D(t,u).rgb*4.; c+=(texture2D(t,u+px*vec2(1,0)).rgb+texture2D(t,u-px*vec2(1,0)).rgb+texture2D(t,u+px*vec2(0,1)).rgb+texture2D(t,u-px*vec2(0,1)).rgb)*2.; c+=texture2D(t,u+px).rgb+texture2D(t,u-px).rgb+texture2D(t,u+px*vec2(1,-1)).rgb+texture2D(t,u+px*vec2(-1,1)).rgb; gl_FragColor=vec4(c/16.,1.); }', { blending: THREE.AdditiveBlending, transparent: true });
  const U = { t: { value: rt.texture }, b: { value: mip[0].texture }, bloom: { value: .1 }, sp: { value: 0 }, sun: { value: new THREE.Vector3() }, rays: { value: 0 }, nos: { value: 0 }, seed: { value: 0 }, tint: { value: new THREE.Vector3(1, 1, 1) }, film: { value: new THREE.Vector4(.45, .45, 1.12, 0) }, px: { value: new THREE.Vector2() }, leaf: { value: 0 }, z: { value: rt.depthTexture }, inv: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, vp: { value: new THREE.Vector2(.5, .5) }, cars: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, size: { value: Array.from({ length: N }, () => new THREE.Vector3()) }, up: { value: Array.from({ length: N }, () => new THREE.Vector3(0, 1, 0)) } }; // size: half width, half length, how much of the blur it takes
  const out = pass(U, `uniform sampler2D t,b; uniform highp sampler2D z; uniform highp mat4 inv; uniform highp vec3 eye; uniform highp vec4 cars[6]; uniform vec3 size[6], up[6]; uniform vec2 vp; uniform float bloom,sp,rays,nos,seed,leaf; uniform vec4 film; uniform vec3 sun,tint; uniform vec2 px;
    void main(){ vec2 d=u-.5; float r=length(d*vec2(1.3,1.)), k=0., dep=1., j=fract(sin(dot(u,vec2(12.9,78.2))+seed)*43758.5); vec3 a;
      vec2 to=u-vp;
      if(sp>0.){ // speed blur by true distance: what the car passes in one shutter, over how far away it is. Sky and mountains stay still, cars moving with you stay sharp
        dep=texture2D(z,u).r; highp vec4 p=inv*vec4(vec3(u,dep)*2.-1.,1.); p.xyz/=p.w; k=min(sp/max(distance(p.xyz,eye),1.),.11);
        for(int i=0;i<6;i++){ highp vec3 c=p.xyz-cars[i].xyz; float s=sin(cars[i].w), o=cos(cars[i].w); float y=dot(c,up[i]); if(y>.07&&y<3.6&&abs(c.x*o+c.z*s)<size[i].x&&abs(c.z*o-c.x*s)<size[i].y) k*=size[i].z; } }
      if(k*length(to/px)<1.5){ // scene pixels are larger than screen pixels: rebuild edges with a Catmull-Rom filter, sharpen, and stay inside the neighbours' range so nothing rings
        vec2 q=u/px-.5, f=fract(q), c=floor(q)+.5, w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), wm=w1+w2, m=(c+w2/wm)*px, l=(c-1.)*px, h=(c+2.)*px;
        vec3 o=texture2D(t,m).rgb, n=texture2D(t,vec2(m.x,l.y)).rgb, s=texture2D(t,vec2(m.x,h.y)).rgb, e=texture2D(t,vec2(l.x,m.y)).rgb, w=texture2D(t,vec2(h.x,m.y)).rgb; vec4 g=vec4(wm.x*w0.y,wm.x*w3.y,w0.x*wm.y,w3.x*wm.y); float z=wm.x*wm.y;
        a=(o*z+n*g.x+s*g.y+e*g.z+w*g.w)/(z+g.x+g.y+g.z+g.w); a=clamp(a+(o*4.-n-s-e-w)*.11,min(o,min(min(n,s),min(e,w))),max(o,max(max(n,s),max(e,w))));
      } else { a=texture2D(t,u).rgb; float w=1.; for(int i=0;i<8;i++){ vec2 q=u-to*k*(float(i)+j)/8.; float g=step(dep-(1.-dep)*.03,texture2D(z,q).r); a+=min(texture2D(t,q).rgb,vec3(8.))*g; w+=g; } a/=w; /* a nearer thing in the way, such as your car, never smears onto the road behind it */ }
      a+=texture2D(b,u).rgb*bloom;
      if(sun.z>0.){ vec2 q=(sun.xy-u)/9.; vec3 g=vec3(0.); for(int i=0;i<8;i++) g+=texture2D(b,u+q*(float(i)+j)).rgb*(1.-float(i)*.1); a+=g*rays*sun.z*.006; }
      a*=1.22; a*=1.-.26*smoothstep(.45,1.05,r); a+=nos*vec3(.02,.09,.2)*smoothstep(.35,.9,r); gl_FragColor=vec4(a*tint,1.);
      gl_FragColor.rgb=mix(AgXToneMapping(gl_FragColor.rgb),NeutralToneMapping(gl_FragColor.rgb),film.x); // film-like highlights, but red paint stays red
      { vec3 q=gl_FragColor.rgb; q.r-=leaf*max(0.,q.g-q.b)*smoothstep(-.06,.05,q.g-q.r); float y=dot(q,vec3(.2126,.7152,.0722)), m=max(q.r,max(q.g,q.b)), s=(m-min(q.r,min(q.g,q.b)))/max(m,.001); q=mix(vec3(y),q,film.z+film.w*(1.-s)*(1.-s)*smoothstep(0.,.12,s)); // weak colours gain most, strong ones and true greys stay put
        q=clamp(q,0.,1.); gl_FragColor.rgb=mix(q,q*q*(3.-2.*q),film.y)+(j-.5)*.005; }
      #include <colorspace_fragment>
    }`, { toneMapped: true });
  return {
    U, rt, N,
    setSize(w, h) { rt.setSize(w, h); U.px.value.set(1 / w, 1 / h); mip.forEach((m, i) => m.setSize(Math.max(2, w >> i + 2), Math.max(2, h >> i + 2))); },
    render(scene, cam) {
      R.setRenderTarget(rt); R.render(scene, cam); const auto = R.autoClear; R.autoClear = false;
      let src = rt; for (let i = 0; i < L; i++) { const m = down.material.uniforms; m.t.value = src.texture; m.px.value.set(1 / src.width, 1 / src.height); m.th.value = i ? 0 : 1; R.setRenderTarget(mip[i]); down.render(R); src = mip[i]; }
      for (let i = L - 1; i > 0; i--) { up.material.uniforms.t.value = mip[i].texture; up.material.uniforms.px.value.set(1 / mip[i].width, 1 / mip[i].height); R.setRenderTarget(mip[i - 1]); up.render(R); }
      R.setRenderTarget(null); out.render(R); R.autoClear = auto;
    },
  };
}
