// Water and dust on things close to the eye: beads of rain on paint and glass, and the visor of the helmet.
import { NOISE } from './kit.js';

// beads that lie in cells; every cell gets its own at another moment. Gives the height in metres, 0 without a bead
const BEADS = `${NOISE.replaceAll('float h(', 'float bh(').replaceAll('mix(h(', 'mix(bh(').replaceAll(',h(', ',bh(').replace('float n(', 'float bn(').replaceAll('*n(', '*bn(').replace('float fbm(', 'float bfbm(')}
uniform float wet,creep;
float bead(vec2 p,float size,float seed,float move){
  float lane=floor(p.x/size),k=bh(vec2(lane,seed));
  // the wind pushes them back, each row for itself: they stick, then they jump
  float w=creep*move*(.3+k)+k*7.;p.y-=size*(floor(w)+smoothstep(.55,1.,fract(w)));
  vec2 g=p/size,id=floor(g),r2=vec2(bh(id+seed),bh(id+seed+41.7));
  float born=bh(id+seed+9.3),big=smoothstep(born*.9,born*.9+.3,wet)*mix(.16,.4,r2.x*r2.x);
  if(big<.03)return 0.;
  vec2 d=(fract(g)-.5-(r2-.5)*(1.-2.*big)*.9)/big;d+=.22*(vec2(bn(g*5.+seed),bn(g*5.+31.))-.5);
  float l=dot(d,d);return l>1.?0.:size*big*.55*sqrt(1.-l)*smoothstep(0.,.25,1.-l);}
float beads(vec2 p){return max(max(bead(p,.021,3.,1.),bead(p+.007,.0125,17.,.5)),bead(p+.003,.0065,29.,0.));}
`;

/** Beads of rain on a material. where: a GLSL expression (from uv and position) that gives metres on the surface, across and along the wind. lens: how strongly they shift the picture under them, in parts of it. */
export const withBeads = (material, water, where, lens = 0) => {
  const before = material.onBeforeCompile;
  const lit = !material.isMeshBasicMaterial;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, water);
    s.vertexShader = 'varying vec2 bP;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nbP=${where};`);
    s.fragmentShader = `varying vec2 bP;${BEADS}\n` + s.fragmentShader
      .replace('void main() {', `void main() {
        float bH=beads(bP);float bM=smoothstep(0.,.0004,bH);
        vec2 bG=vec2(beads(bP+vec2(.0003,0.))-bH,beads(bP+vec2(0.,.0003))-bH)/.0003;`)
      .replace('#include <map_fragment>', lens ? `vec4 bC=texture2D(map,vMapUv+clamp(bG,-2.,2.)*vec2(${lens.toFixed(4)},-${lens.toFixed(4)})*bM);diffuseColor*=bC;diffuseColor.rgb*=1.-bM*.45*smoothstep(.5,2.2,length(bG));` : '#include <map_fragment>\ndiffuseColor.rgb*=1.+bM*(.5-.75*smoothstep(.2,1.6,length(bG)));');
    if (lit) s.fragmentShader = s.fragmentShader
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 a=dFdx(-vViewPosition),b=dFdy(-vViewPosition),A=cross(b,normal),B=cross(normal,a);float D=dot(a,A);
          vec2 hx=vec2(dot(bG,dFdx(bP)),dot(bG,dFdy(bP)));vec3 bN=normalize(abs(D)*normal-sign(D)*(hx.x*A+hx.y*B)*.9);
          normal=normalize(mix(normal,bN,bM));
          #ifdef USE_CLEARCOAT
          clearcoatNormal=normalize(mix(clearcoatNormal,bN,bM));
          #endif
        }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.roughness=mix(material.roughness,.06,bM);
        #ifdef USE_CLEARCOAT
        material.clearcoatRoughness=mix(material.clearcoatRoughness,.03,bM);
        #endif`);
    before.call(material, s);
  };
  const key = `beads ${where} ${lens} ${before}`;
  material.customProgramCacheKey = () => key;
  return material;
};

/** The visor. Works on the finished picture; the glass is so near that everything on it is a little soft. */
export const VISOR = `uniform vec3 water,dust,dustColor;uniform float front,smear,snowy,near,time,fog,fogLight,swept;uniform sampler2D scribble;
const vec2 PX=vec2(1080.,1920.);
/** The part that the hand can reach: a wide band, bent like the way of an arm. */
float band(vec2 p){float e=.03*(n(p*vec2(9.,14.))-.5);float y=p.y-.565+.22*(p.x-.55)*(p.x-.55);return smoothstep(.235,.185,abs(y)+e)*smoothstep(.0,.08,p.x+e)*smoothstep(1.,.9,p.x+e);}
float passed(vec2 p){return smoothstep(.02,-.03,p.x-front-(p.y-.565)*1.1);}
float level(vec3 v,vec2 p){return clamp(mix(v.x,mix(v.y,v.z,passed(p)),band(p)),0.,1.);}
/** Fewer in the middle, so that the road stays free. */
float thick(vec2 p){return mix(.5,1.,smoothstep(.12,.5,length((p-vec2(.5,.55))*vec2(.8,1.))));}
/** One layer of drops: xy is where the light is bent to, z how much of it is a drop. */
vec3 drops(vec2 p,float size,float seed){
  vec2 g=p*PX/size+seed,id=floor(g),r2=vec2(h(id+seed),h(id+seed+57.3));float born=h(id+seed+11.9);
  vec2 c=(id+.5-seed)*size/PX;float a=level(water,c)*thick(c);
  float big=smoothstep(born,born+.22,a)*mix(.12,.38,r2.x*r2.x);if(big<.02)return vec3(0.);
  vec2 d=(fract(g)-.5-(r2-.5)*(1.-2.*big)*.9)/big;d+=.35*(vec2(n(g*3.+seed),n(g*3.+71.))-.5);d.y*=.86;
  float l=length(d);return vec3(d,smoothstep(1.,.72,l));}
/** Drops that the wind drives up the visor, with a thin wet line behind them. */
vec3 runner(vec2 p){
  float w=.085,lane=floor(p.x/w),k=h(vec2(lane,5.)),q=time*(.035+.05*k)+k*9.,y=mix(.05,1.1,fract(q));float turn=floor(q);
  float x=(lane+.5)*w+.022*sin(p.y*17.+k*30.)*n(vec2(p.y*6.,lane));vec2 at=vec2(x,y);
  float a=level(water,vec2(x,p.y))*thick(at);if(h(vec2(lane,turn+2.))>a*.75)return vec3(0.);
  vec2 d=(p-at)*PX/vec2(13.,18.);float head=smoothstep(1.,.7,length(d));
  float t=(y-p.y)/.22;float line=t>0.&&t<1.?smoothstep(1.,.3,abs(p.x-x)*1080./mix(7.,2.,t))*(1.-t)*.65:0.;
  return head>line?vec3(d,head):vec3((p.x-x)*1080./6.,0.,line);}
vec3 visor(sampler2D t,vec2 p){
  vec3 c=texture2D(t,p).rgb;
  float most=max(max(max(water.x,water.y),max(dust.x,dust.y)),smear);if(max(most,fog)*near<.01)return c;
  if(max(water.x,water.y)>.01){
    vec3 a=drops(p,104.,3.),b=drops(p,58.,19.),e=drops(p,27.,41.),r=runner(p);
    if(b.z>a.z)a=b;if(e.z>a.z)a=e;if(r.z>a.z)a=r;
    // a drop shows the world small and upside down
    float o=dot(a.xy,a.xy);vec2 q=clamp(p-a.xy*(.35+.65*o)*vec2(.2,.27),.002,.998);vec3 s=(texture2D(t,q).rgb+texture2D(t,q+.004).rgb+texture2D(t,q-vec2(.004,-.004)).rgb)/3.;
    s=s*(1.-.22*smoothstep(.6,1.,length(a.xy)))+.05*smoothstep(.5,.0,length(a.xy-vec2(-.3,.4)));
    s=mix(s,vec3(dot(s,vec3(.33)))*.5+.42*dustColor.b,snowy);
    c=mix(c,s,a.z*.9*near);}
  if(max(dust.x,dust.y)>.01){
    float a=level(dust,p)*mix(.55,1.,thick(p));vec2 q=p*vec2(1.,1.78);
    float f=a*(.25+1.1*smoothstep(.25,.75,fbm(q*3.5)))+a*.5*n(q*90.)*n(q*31.);
    // single grains, of very different size
    vec2 g=q*48.,id=floor(g);float k=h(id+3.),big=mix(.045,.17,k*k*k*k);vec2 at=vec2(h(id+7.),h(id+19.))*.6+.2;
    float speck=step(1.-.55*a,h(id))*smoothstep(1.,.35,length((fract(g)-at)*vec2(1.,.7+.6*k))/big);
    c=mix(c,dustColor*(.45+.55*dot(c,vec3(.33))),clamp(f*.5,0.,.6)*near);c=mix(c,dustColor*vec3(.42,.36,.3),speck*.6*near);}
  if(smear>.01){ // what the glove leaves behind
    float s=band(p)*passed(p)*smear*near;float l=n(vec2(p.x*3.,(p.y+.22*(p.x-.55)*(p.x-.55))*110.));
    vec3 w=(texture2D(t,p+vec2(.012,.002)).rgb+texture2D(t,p-vec2(.014,.001)).rgb+texture2D(t,p+vec2(.004,-.004)).rgb)/3.;
    c=mix(c,w*1.04+.015,s*smoothstep(.35,.8,l)*.8);}
  if(fog>.01){ // breath on the glass, and what a finger wrote in it
    float ink=texture2D(scribble,p).r,a=fog*near*(1.-swept*band(p)*passed(p));
    vec3 s=vec3(0.);for(int i=0;i<16;i++){float r=float(i)*2.4;s+=texture2D(t,clamp(p+vec2(cos(r),sin(r)*.5625)*.03*sqrt(float(i)/16.),.002,.998)).rgb;}s/=16.;
    vec3 milk=s*.34+fogLight*vec3(.6,.64,.67)*(.86+.2*fbm(p*vec2(5.,9.)))+.03*(n(p*PX*.35)-.5);
    c=mix(mix(c,milk,.9*a),c*.62,a*smoothstep(.15,.7,ink)*.93);}
  return c;}
`;
