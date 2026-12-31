// The pause menu after the hit: the arrow wants to resume, thinks again, and clicks Restart. Then the video begins again by itself.
// Its own plain design, on black. draw(u) shows second u after the hit.
import { smooth } from './kit.js';
import { MENU } from './story.js';

const WORDS = ['Resume', 'Restart', 'Settings', 'Quit'];
const [W, H] = [1080, 1920];
// not in the middle of the height: there and further down lie the buttons and texts of the apps
const [TOP, STEP] = [640, 168];
const line = (i) => TOP + i * STEP;
/** Where the point of the arrow is: from the side to Resume, a short stop, and in a bow to Restart. */
const WAY = [[0.5, 965, 500], [0.62, 955, 512], [0.98, 668, line(0) + 26], [1.1, 662, line(0) + 22], [1.4, 646, line(1) + 24], [2, 645, line(1) + 25]];

export function makeMenu() {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [W, H];
  const c = canvas.getContext('2d');
  const arrow = (x, y, k) => {
    c.save();
    c.translate(x, y);
    c.scale(3.6 * k, 3.6 * k);
    c.beginPath();
    for (const [a, b] of [[0, 0], [0, 24], [5.6, 18.8], [9.4, 27.4], [13.4, 25.6], [9.7, 17.3], [17.2, 16.6]]) c.lineTo(a, b);
    c.closePath();
    c.fillStyle = '#fff';
    c.strokeStyle = '#000';
    c.lineWidth = 1.8;
    c.lineJoin = 'round';
    c.shadowColor = 'rgba(0,0,0,.6)';
    c.shadowBlur = 14;
    c.shadowOffsetY = 6;
    c.fill();
    c.shadowColor = 'transparent';
    c.stroke();
    c.restore();
  };
  const draw = (u) => {
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    const seen = smooth(MENU.open - 0.02, MENU.open + 0.1, u) * (1 - smooth(MENU.close - 0.1, MENU.close, u));
    if (seen <= 0) return canvas;
    const i = Math.max(0, WAY.findLastIndex(([t]) => t <= u));
    const [a, b] = [WAY[i], WAY[Math.min(WAY.length - 1, i + 1)]];
    const k = b === a ? 0 : smooth(a[0], b[0], u);
    const bow = i === 3 ? 34 * Math.sin(Math.PI * k) : i === 1 ? -22 * Math.sin(Math.PI * k) : 0; // a hand never goes straight
    const [x, y] = [a[1] + (b[1] - a[1]) * k + bow, a[2] + (b[2] - a[2]) * k];
    const clicked = u >= MENU.click;
    const over = WORDS.findIndex((_, n) => Math.abs(y - 22 - line(n)) < STEP * 0.45 && x < W / 2 + 290);
    c.globalAlpha = seen;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    WORDS.forEach((word, n) => {
      const on = n === over && n > 0; // there is nothing to resume: it stays grey
      if (on) {
        c.fillStyle = clicked ? '#ffd27a' : '#e0a83a';
        c.beginPath();
        c.roundRect(W / 2 - 290, line(n) - 70, 580, 140, 18);
        c.fill();
      }
      c.fillStyle = on ? '#17120a' : n === 0 ? '#6d675c' : '#efe9dc';
      c.font = `${on ? 700 : 600} ${clicked && on ? 92 : 96}px "Segoe UI", system-ui, sans-serif`;
      c.fillText(word, W / 2, line(n) - 4);
    });
    arrow(x, y, clicked ? 0.88 + 0.12 * smooth(MENU.click + 0.05, MENU.click + 0.2, u) : 1);
    c.globalAlpha = 1;
    return canvas;
  };
  return draw;
}
