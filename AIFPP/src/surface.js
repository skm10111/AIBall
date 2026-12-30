// Real scanned surfaces, laid over the painted pictures of the scene.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const load = async (url, color) => {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** All scans: colour and bumps, and for the asphalt also the roughness. */
let all = {};
export const loadScans = async (look) => {
  const one = async (name, ...more) => {
    const [color, normal, rough] = await Promise.all([load(`/textures/${name}/diff.jpg`, true), load(`/textures/${name}/nor_gl.jpg`), ...more.map((m) => load(`/textures/${name}/${m}.jpg`))]);
    return { color, normal, rough };
  };
  const names = ['soil', 'rock', 'concrete', 'leather', 'ribbed'];
  const [asphalt, sky, ...rest] = await Promise.all([one('asphalt', 'rough'), look.photo && new HDRLoader().loadAsync(`/textures/sky/${look.photo.name}.hdr`), ...names.map((n) => one(n))]);
  if (sky) {
    sky.wrapS = THREE.RepeatWrapping;
    sky.minFilter = sky.magFilter = THREE.LinearFilter;
    sky.generateMipmaps = false;
  }
  all = { asphalt, sky, ...Object.fromEntries(names.map((n, i) => [n, rest[i]])) };
  return all;
};

const VALUE = `float sh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float sn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(sh(i),sh(i+vec2(1,0)),f.x),mix(sh(i+vec2(0,1)),sh(i+1.),f.x),f.y);}
// two places of a picture, mixed; most points need only one of them
vec4 mixed(sampler2D t,vec2 a,vec2 b,vec2 dx,vec2 dy,float m){vec4 c=vec4(0.);if(m<1.)c=textureGrad(t,a,dx,dy)*(1.-m);if(m>0.)c+=textureGrad(t,b,dx,dy)*m;return c;}
`;

// The scan is only 3 m long, so patches of it are moved around at random and
// softly mixed. That way its cracks do not come back every 3 m.
const HEAD = `uniform sampler2D scanColor,scanRough;uniform float grain;
vec2 scanA,scanB,scanDx,scanDy;float scanMix,scanPaint;
${VALUE}vec4 scan(sampler2D t){return mixed(t,scanA,scanB,scanDx,scanDy,scanMix);}
`;
const COLOR = `#include <map_fragment>
{ vec2 m=vMapUv*vec2(8.4,18.);
  float k=sn(m*.38)*8.,i=floor(k);
  scanA=m/3.+sin(vec2(3.,7.)*i);scanB=m/3.+sin(vec2(3.,7.)*(i+1.));
  scanDx=dFdx(m)/3.;scanDy=dFdy(m)/3.;scanMix=smoothstep(.3,.7,k-i);
  // line paint and snow cover most of the stone
  vec3 c=diffuseColor.rgb;scanPaint=smoothstep(.2,.45,max(c.r,c.b));
  vec3 real=scan(scanColor).rgb/.1;
  diffuseColor.rgb*=mix(vec3(1.),clamp(real,0.,3.5),grain*mix(1.,.3,scanPaint)); }`;

/** Put the scan on a material that already has a painted `map` of 8.4 x 18 m. */
export const withAsphalt = (material, scan, { grain = 1, bumps = 1 } = {}) => {
  const lit = !material.isMeshBasicMaterial;
  if (lit) {
    material.normalMap = scan.normal;
    material.normalScale.set(bumps, bumps);
  }
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { scanColor: { value: scan.color }, scanRough: { value: scan.rough }, grain: { value: grain } });
    s.fragmentShader = s.fragmentShader.replace('void main() {', HEAD + 'void main() {').replace('#include <map_fragment>', COLOR);
    if (lit)
      s.fragmentShader = s.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(roughness*mix(scan(scanRough).g/.77,1.,scanPaint*.6),.05,1.);')
        .replace('#include <normal_fragment_maps>', 'vec3 mapN=scan(normalMap).xyz*2.-1.;mapN.xy*=normalScale*mix(1.,.45,scanPaint);normal=normalize(tbn*mapN);');
    before.call(material, s);
  };
  material.customProgramCacheKey = () => 'asphalt' + lit;
  return material;
};

// Ground is laid on by its place in the world: soil from above, rock from the
// side on steep parts. The colour of the material stays, the scan only adds the
// light and dark of real earth and stone around its mean colour.
const GROUND_HEAD = `varying vec3 gW,gN;uniform sampler2D soilColor,soilBumps,rockColor,rockBumps;uniform float grain,bumps,steepness;
vec3 gBump;
${VALUE}
void soilAt(vec2 p,out vec3 c,out vec2 b){
  float k=sn(p*.23)*8.,i=floor(k),m=smoothstep(.3,.7,k-i);vec2 q=p/4.,dx=dFdx(q),dy=dFdy(q),A=q+sin(vec2(3.,7.)*i),B=q+sin(vec2(3.,7.)*(i+1.));
  c=mixed(soilColor,A,B,dx,dy,m).rgb/vec3(.306,.178,.08);
  b=mixed(soilBumps,A,B,dx,dy,m).xy*2.-1.;}
// every rock face is drawn twice, 5 m and 19 m wide, so that it has both cracks and ledges
void rockAt(vec2 p,vec2 dx,vec2 dy,out vec3 c,out vec2 b){
  vec2 turn=vec2(1.,-1.)/19.,q=p/5.,r=p.yx*turn+.37,qx=dx/5.,qy=dy/5.,rx=dx.yx*turn,ry=dy.yx*turn;
  c=textureGrad(rockColor,q,qx,qy).rgb/vec3(.231,.146,.083)*mix(vec3(1.),textureGrad(rockColor,r,rx,ry).rgb/vec3(.231,.146,.083),.75);
  vec2 l=textureGrad(rockBumps,r,rx,ry).xy*2.-1.;b=textureGrad(rockBumps,q,qx,qy).xy*2.-1.+vec2(-l.y,l.x)*.8;}
`;
const GROUND = `#include <color_fragment>
{ vec3 N=normalize(gN);if(N.y<0.)N=-N;
  vec3 c,gX=dFdx(gW),gY=dFdy(gW);vec2 b;soilAt(vec2(gW.x,-gW.z),c,b);vec3 bump=vec3(b.x,0.,-b.y);
  float stone=steepness*smoothstep(.12,.34,1.-N.y+(sn(gW.xz*.35)-.5)*.16);
  if(stone>0.){ // most of the land is flat and needs no rock
    vec3 cx=vec3(0.),cz=vec3(0.);vec2 bx=vec2(0.),bz=vec2(0.);
    float side=smoothstep(.35,.65,abs(N.x)/(abs(N.x)+abs(N.z)+1e-4));
    if(side>0.)rockAt(gW.zy,gX.zy,gY.zy,cx,bx);
    if(side<1.)rockAt(gW.xy,gX.xy,gY.xy,cz,bz);
    c=mix(c,mix(cz,cx,side),stone);bump=mix(bump,mix(vec3(bz.x,bz.y,0.),vec3(0.,bx.y,bx.x),side)*1.3,stone);
  }
  // snow covers most of it
  float snow=smoothstep(.3,.6,min(diffuseColor.r,diffuseColor.b));
  c=mix(vec3(dot(c,vec3(.33))),c,.5);
  diffuseColor.rgb*=mix(vec3(1.),clamp(c,0.,2.6),grain*mix(1.,.25,snow));
  gBump=N+bump*bumps*mix(1.,.4,snow); }`;

/** Put the soil and rock scans on a material. The mesh must stand at 0,0,0. steepness 0: soil only. */
export const withGround = (material, scan, { grain = 0.9, bumps = 1, steepness = 1 } = {}) => {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { soilColor: { value: scan.soil.color }, soilBumps: { value: scan.soil.normal }, rockColor: { value: scan.rock.color }, rockBumps: { value: scan.rock.normal }, grain: { value: grain }, bumps: { value: bumps }, steepness: { value: steepness } });
    s.vertexShader = 'varying vec3 gW,gN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ngW=position;gN=normal;');
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', GROUND_HEAD + 'void main() {')
      .replace('#include <color_fragment>', GROUND)
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gBump,0.)).xyz);');
    before.call(material, s);
  };
  const key = 'ground' + before.toString();
  material.customProgramCacheKey = () => key;
  return material;
};

// The same for things that move or stand in many copies: the scan sticks to the thing itself
// and comes from three sides, so no UV map is needed.
const MEAN = { rock: [0.231, 0.146, 0.083], concrete: [0.207, 0.198, 0.177], leather: [0.22, 0.077, 0.011], ribbed: [0.1, 0.099, 0.084] };
export const withScan = (material, name, { size = 2, grain = 0.8, bumps = 1 } = {}) => {
  const lit = !material.isMeshBasicMaterial;
  const before = material.onBeforeCompile;
  const { color, normal } = all[name];
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { oColor: { value: color }, oBumps: { value: normal }, oSet: { value: new THREE.Vector3(1 / size, grain, bumps) }, oMean: { value: new THREE.Vector3(...MEAN[name]) } });
    s.vertexShader = `varying vec3 oP,oN;${lit ? 'varying mat3 oV;' : ''}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      mat3 oM=mat3(modelMatrix);
      #ifdef USE_INSTANCING
      oM=oM*mat3(instanceMatrix);
      #endif
      vec3 oS=vec3(length(oM[0]),length(oM[1]),length(oM[2]));oP=position*oS;${lit ? 'oN=normal;oV=mat3(viewMatrix)*mat3(oM[0]/oS.x,oM[1]/oS.y,oM[2]/oS.z);' : 'oN=vec3(0.);'}`);
    s.fragmentShader = `varying vec3 oP,oN;${lit ? 'varying mat3 oV;' : ''}uniform sampler2D oColor,oBumps;uniform vec3 oSet,oMean;vec3 oB;\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 N=${lit ? 'normalize(oN)' : 'normalize(cross(dFdx(oP),dFdy(oP))+1e-9)'};vec3 w=pow(abs(N),vec3(5.));w/=w.x+w.y+w.z;vec3 q=oP*oSet.x;
        vec3 c=texture2D(oColor,q.zy).rgb*w.x+texture2D(oColor,q.xz).rgb*w.y+texture2D(oColor,q.xy).rgb*w.z;c/=oMean;
        c=mix(vec3(dot(c,vec3(.333))),c,.35);diffuseColor.rgb*=mix(vec3(1.),clamp(c,0.,2.6),oSet.y);
        vec2 a=texture2D(oBumps,q.zy).xy*2.-1.,b=texture2D(oBumps,q.xz).xy*2.-1.,d=texture2D(oBumps,q.xy).xy*2.-1.;
        oB=N+oSet.z*(vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(d.x,d.y,0.)*w.z); }`);
    if (lit) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `normal=normalize(oV*oB);
      #ifdef DOUBLE_SIDED
      normal*=faceDirection;
      #endif`);
    before.call(material, s);
  };
  const key = 'scan' + before.toString();
  material.customProgramCacheKey = () => key;
  return material;
};
