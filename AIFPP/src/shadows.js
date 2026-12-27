// Soft shadows: sharp where a thing touches the ground, softer the farther away it is.
// light.shadow.radius is the width of the light: how much the edge grows per metre, in thousandths.
import * as THREE from 'three';

/** Size of the area with shadows, and its depth (metres). */
export const AREA = 116;
export const DEPTH = 299;

const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
const hard = /float depth = textureLod\( shadowMap, shadowCoord\.xy, 0\.0 \)\.r;[\s\S]*?shadow = step\( shadowCoord\.z, depth \);\s*#endif/;
const soft = `
  const int LOOKS = 7;
  int taps = gl_FragCoord.w > .04 ? 16 : 6; // fewer beyond 25 m
  float turn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853;
  vec2 grow = vec2( shadowRadius * .001 * ${DEPTH}. / ${AREA}. );
  // how far away is the thing that hides the sun?
  float sum = 0., found = 0.;
  vec2 look = min( grow * shadowCoord.z, vec2( 1.6 / ${AREA}. ) );
  for ( int i = 0; i < LOOKS; i ++ ) {
    float a = float( i ) * 2.39996323 + turn, r = sqrt( ( float( i ) + .5 ) / float( LOOKS ) );
    float d = textureLod( shadowMap, shadowCoord.xy + vec2( cos( a ), sin( a ) ) * r * look, 0. ).r;
    if ( d < shadowCoord.z ) { sum += d; found ++; }
  }
  if ( found == float( LOOKS ) && ( shadowCoord.z - sum / found ) * grow.x < 2. / shadowMapSize.x ) shadow = 0.;
  else if ( found > 0. ) {
    vec2 wide = clamp( grow * ( shadowCoord.z - sum / found ), vec2( 1.1 ) / shadowMapSize, look );
    shadow = 0.;
    for ( int i = 0; i < taps; i ++ ) {
      float a = float( i ) * 2.39996323 + turn * 1.7, r = sqrt( ( float( i ) + .5 ) / float( taps ) );
      shadow += step( shadowCoord.z, textureLod( shadowMap, shadowCoord.xy + vec2( cos( a ), sin( a ) ) * r * wide, 0. ).r );
    }
    shadow /= float( taps );
  }`;
if (!hard.test(chunk)) throw new Error('soft shadows do not fit this version of three.js');
THREE.ShaderChunk.shadowmap_pars_fragment = chunk.replace(hard, () => soft);
