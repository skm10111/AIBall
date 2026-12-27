// The colour grade: what a film lab would do with the finished picture.
// Every place, time and weather has its own mood, and every ride gets one of four film styles by its seed.

/** warm: + orange, - blue. dark / bright: colour added to the shadows and to the light parts. */
const MOOD = {
  desert: { warm: 0, dark: [-0.015, 0.012, 0.03], bright: [0.018, 0.008, -0.012], colour: 1, contrast: 0.3 },
  cliff: { warm: 0, dark: [-0.012, 0.004, 0.022], bright: [0.014, 0.008, -0.008], colour: 1.1, contrast: 0.28 },
  coast: { warm: 0.02, dark: [-0.02, 0.012, 0.028], bright: [0.028, 0.01, -0.018], colour: 1.12, contrast: 0.26 },
  plain: { warm: 0.01, dark: [-0.01, 0.01, 0.014], bright: [0.02, 0.012, -0.018], colour: 1.06, contrast: 0.26 },
};
const STYLES = {
  natural: { colour: 1, contrast: 0, split: 0.7, lift: 0 },
  cinema: { colour: 1.02, contrast: 0.08, split: 1.6, lift: 0 },
  vivid: { colour: 1.16, contrast: 0.1, split: 0.9, lift: 0 },
  faded: { colour: 0.86, contrast: -0.12, split: 1.2, lift: 0.028 },
};

export function makeGrade(ride) {
  const { plan, place } = ride;
  const names = Object.keys(STYLES);
  // the seed is mixed first: other things already use its last digits
  const style = STYLES[names[(Math.imul(plan.seed ^ 0x5bd1e995, 0x9e3779b1) >>> 0) % names.length]];
  const m = { ...MOOD[place.land] };
  if (place.snow || plan.weather === 'snow') Object.assign(m, { warm: -0.045, dark: [-0.015, 0.004, 0.035], bright: [0.004, 0.006, 0.012], colour: 0.94 });
  if (plan.weather === 'rain' || plan.weather === 'storm') Object.assign(m, { warm: -0.03, dark: [-0.014, 0.008, 0.024], colour: 0.9, contrast: 0.34 });
  // a sunset is warm enough by itself: cooler shadows make it look richer
  if (plan.time === 'sunset') Object.assign(m, { warm: m.warm - 0.02, dark: [-0.018, 0.012, 0.036], colour: m.colour * 0.96 });
  if (plan.time === 'night') Object.assign(m, { dark: [-0.008, 0.008, 0.024], bright: [0.03, 0.01, -0.02], contrast: 0.16 });
  return {
    warm: m.warm,
    dark: m.dark.map((v) => v * style.split),
    bright: m.bright.map((v) => v * style.split),
    colour: m.colour * style.colour,
    contrast: Math.max(0, m.contrast + style.contrast),
    lift: style.lift,
  };
}

/** Works on the finished picture, values 0 to 1. danger drains the colour in the last moment before the hit. */
export const GRADE = `uniform vec3 dark,bright;uniform float warm,colour,contrast,lift,danger;
vec3 graded(vec3 c){c=clamp(c,0.,1.);c*=vec3(1.+warm,1.,1.-warm);
  c=mix(c,c*c*(3.-2.*c),contrast+.25*danger);
  float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,colour*(1.-.45*danger));
  c+=dark*(1.-l)*(1.-l)*smoothstep(0.,.12,l)+bright*l*l;
  return clamp(lift+c*(1.-lift),0.,1.);}`;
