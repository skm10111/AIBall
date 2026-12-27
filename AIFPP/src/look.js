// Colours and light for the time of day, the weather and the place.
import { V } from './kit.js';

const SKY = {
  day: { low: [0.72, 0.83, 0.93], mid: [0.4, 0.62, 0.9], high: [0.11, 0.29, 0.64], cloudDark: [0.62, 0.68, 0.76], cloudLight: [1.15, 1.13, 1.1], glow: 0.18, sun: [0.52, 0.62, -0.6], light: 0xfff0d8, power: 3.9, ambient: 0.85, exposure: 0.82 },
  sunset: { low: [1.05, 0.56, 0.27], mid: [0.52, 0.42, 0.47], high: [0.13, 0.21, 0.38], cloudDark: [0.27, 0.23, 0.31], cloudLight: [1.35, 0.72, 0.42], glow: 1, sun: [0.42, 0.13, -0.9], light: 0xffb070, power: 3.4, ambient: 0.75, exposure: 0.95 },
  night: { low: [0.05, 0.065, 0.11], mid: [0.022, 0.032, 0.065], high: [0.007, 0.012, 0.03], cloudDark: [0.012, 0.016, 0.028], cloudLight: [0.07, 0.085, 0.13], glow: 0, sun: [-0.45, 0.6, -0.6], light: 0x9db4ff, power: 0.42, ambient: 1.15, exposure: 1.15 },
};
const GREY = {
  day: { low: [0.6, 0.65, 0.69], mid: [0.46, 0.51, 0.56], high: [0.3, 0.34, 0.39], cloudDark: [0.27, 0.3, 0.34], cloudLight: [0.6, 0.64, 0.68], glow: 0, light: 0xdfe8f2, power: 0.8, ambient: 1, exposure: 0.88 },
  sunset: { low: [0.66, 0.44, 0.36], mid: [0.34, 0.29, 0.33], high: [0.14, 0.15, 0.21], cloudDark: [0.13, 0.12, 0.16], cloudLight: [0.62, 0.4, 0.33], glow: 0.25, light: 0xffc8a0, power: 0.9, ambient: 0.95, exposure: 1 },
  night: { low: [0.045, 0.055, 0.08], mid: [0.026, 0.032, 0.05], high: [0.012, 0.016, 0.028], cloudDark: [0.012, 0.015, 0.024], cloudLight: [0.05, 0.06, 0.085], glow: 0, light: 0x9db4ff, power: 0.2, ambient: 1.1, exposure: 1.15 },
};
// Photo skies for dry days and sunsets. sun: where it stands in the photo (part of the width, degrees up).
export const PHOTO = {
  day: { sun: [0.5952, 47.9], gain: 1.25, tint: [0.94, 1, 1.06], low: [0.62, 0.7, 0.84] },
  sunset: { sun: [0.6373, 4.4], gain: 0.4, tint: [1.2, 0.86, 0.66], low: [0.92, 0.57, 0.33] },
};
const GROUND = {
  plain: [0x47521f, 0x7a7434, 0x6b5a48],
  desert: [0xb07a45, 0xc99a5e, 0x8a5636],
  cliff: [0x5d6b2c, 0x7f7a3e, 0x6d665c],
  coast: [0x5a6b2e, 0x96834a, 0x83725c],
};

export function makeLook(ride) {
  const { place, plan } = ride;
  const { time, weather } = plan;
  const night = time === 'night';
  const grey = ['rain', 'storm', 'snow'].includes(weather);
  const look = { ...SKY[time], ...(grey ? GREY[time] : {}), night, grey, cover: grey ? 1 : weather === 'wind' ? 0.55 : 0.4 };
  if (weather === 'storm' && !night) {
    for (const key of ['low', 'mid', 'high', 'cloudLight']) look[key] = look[key].map((v) => v * 0.62);
    look.power *= 0.6;
  }
  if (place.skyline) look.low = [0.2, 0.125, 0.075];
  if (time === 'sunset' && plan.seed % 2 && !['cliff', 'coast'].includes(place.land)) look.sun = [-look.sun[0], ...look.sun.slice(1)];
  if (!grey && PHOTO[time]) {
    const { sun, low } = PHOTO[time];
    look.photo = { name: time, ...PHOTO[time] };
    look.low = [...low];
    // the light comes from where the sun is in the photo; a sunset sun stands a little higher, for longer light
    const [flat, up] = [Math.hypot(look.sun[0], look.sun[2]), ((time === 'sunset' ? 6.5 : sun[1]) * Math.PI) / 180];
    look.sun = [(look.sun[0] / flat) * Math.cos(up), Math.sin(up), (look.sun[2] / flat) * Math.cos(up)];
  }
  look.soft = grey ? 60 : { day: 14, sunset: 20, night: 26 }[time];
  look.sun = V(...look.sun).normalize();
  look.fog = { rain: 0.0055, storm: 0.0062, snow: 0.0085, wind: 0.0026, clear: 0.0017 }[weather] * (place.land === 'desert' && weather === 'wind' ? 2 : 1);
  look.fogColor = look.low.map((v) => v * 0.92);
  if (place.land === 'desert' && weather === 'wind' && !night) look.fogColor = [0.78, 0.56, 0.36].map((v) => v * (time === 'day' ? 1 : 0.85));
  look.ground = [...GROUND[place.land]];
  if (place.flags) look.ground = [0x7c6e58, 0x94866c, 0x6f675f];
  look.snow = place.snow ? 1 : weather === 'snow' ? 0.45 : 0;
  look.wetRoad = ['rain', 'storm'].includes(weather);
  return look;
}
