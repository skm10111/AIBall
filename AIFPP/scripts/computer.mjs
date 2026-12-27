// Looks at the computer, and keeps it cool while a video is drawn.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ffmpegs = ['../AIBall/node_modules', '../node_modules'].map((d) => path.resolve(root, d, 'ffmpeg-static/ffmpeg.exe'));
export const ffmpeg = process.env.FFMPEG_PATH ?? ffmpegs.find((f) => fs.existsSync(f)) ?? ffmpegs[0];
export const chrome = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

/**
 * load: how busy the processor may be (%), warm: the temperature that we aim to stay under,
 * hot: everything stops at this temperature until it is down to `again`. All in °C.
 */
export const POWER = {
  cool: { name: 'Cool and slow', load: 45, warm: 76, hot: 84, again: 72 },
  normal: { name: 'Normal', load: 70, warm: 83, hot: 89, again: 79 },
  full: { name: 'Fast and hot', load: 100, warm: 90, hot: 94, again: 85 },
};

/** Can the graphics chip make the video file? That takes a lot of work off the processor. */
export function encoderOf() {
  const works = (...args) => spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=1080x1920:r=30:d=0.2', '-vf', 'format=nv12', '-c:v', ...args, '-f', 'null', '-'], { timeout: 15000 }).status === 0;
  if (works('h264_qsv')) return { name: 'Intel graphics', format: 'nv12', args: ['-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', '19'] };
  if (works('h264_nvenc')) return { name: 'NVIDIA graphics', format: 'nv12', args: ['-c:v', 'h264_nvenc', '-preset', 'p5', '-cq', '19', '-b:v', '0'] };
  return { name: 'processor', format: 'yuv420p', args: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-threads', '2'] };
}

export function checkComputer() {
  const cores = os.cpus().length;
  const memory = os.totalmem() / 1e9;
  const disk = fs.statfsSync(root);
  const free = (disk.bavail * disk.bsize) / 1e9;
  const problems = [];
  if (!fs.existsSync(chrome)) problems.push('Google Chrome was not found.');
  if (!fs.existsSync(ffmpeg)) problems.push('ffmpeg was not found. Run "npm install" in the AIBall folder.');
  if (free < 1) problems.push(`Only ${free.toFixed(1)} GB is free on the disk. A video needs about 1 GB while it is made.`);
  if (os.freemem() < 0.7e9) problems.push('There is too little free memory. Close some programs.');
  return {
    cores, memory: Math.round(memory), free: Math.round(free), problems, cpu: os.cpus()[0]?.model.trim(),
    // small computers start in the cool mode
    advice: cores <= 6 || memory < 12 ? 'cool' : 'normal',
  };
}

// Core Temp (a free program) shares what it measures with other programs. We only read it.
const READ_TEMPERATURE = `
$ErrorActionPreference='Stop'
while($true){
  try{
    $m=[IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting('CoreTempMappingObjectEx',[IO.MemoryMappedFiles.MemoryMappedFileRights]::Read)
    $v=$m.CreateViewAccessor(0,2686,[IO.MemoryMappedFiles.MemoryMappedFileAccess]::Read)
    $n=[Math]::Min(128,$v.ReadUInt32(1536)*[Math]::Max(1,$v.ReadUInt32(1540)));$top=0
    for($i=0;$i -lt $n;$i++){$t=$v.ReadSingle(1544+4*$i);if($v.ReadByte(2685)){$t=$v.ReadUInt32(1024)-$t};if($v.ReadByte(2684)){$t=($t-32)/1.8};if($t -gt $top){$top=$t}}
    $v.Dispose();$m.Dispose();[Console]::Out.WriteLine([int]$top)
  }catch{[Console]::Out.WriteLine('none')}
  Start-Sleep -Milliseconds 1000
}`;

/** Watches load and temperature, and says how long to rest after each picture. */
export function keepCool(mode) {
  const p = POWER[mode];
  let before = os.cpus();
  let rest = mode === 'full' ? 0 : 300;
  let resting = false;
  const now = { load: 0, temperature: null, resting: false };
  let seen = 0;
  let reader = null;
  if (process.platform === 'win32') {
    reader = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(READ_TEMPERATURE, 'utf16le').toString('base64')], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    reader.on('error', () => (reader = null));
    reader.stdout.on('data', (d) => {
      const t = Number(String(d).trim().split(/\s+/).at(-1));
      if (!(t > 0 && t < 130)) return; // one missed reading: keep the last one for a moment
      now.temperature = t;
      seen = Date.now();
    });
  }
  const timer = setInterval(() => {
    const cpus = os.cpus();
    let idle = 0;
    let all = 0;
    cpus.forEach((c, i) => Object.entries(c.times).forEach(([k, v]) => {
      const d = v - before[i].times[k];
      all += d;
      if (k === 'idle') idle += d;
    }));
    before = cpus;
    if (all > 0) now.load = Math.round(100 - (100 * idle) / all);
    if (Date.now() - seen > 6000) now.temperature = null; // Core Temp was closed
    const t = now.temperature;
    if (t !== null && t >= p.hot) resting = true;
    else if (t === null || t <= p.again) resting = false;
    now.resting = resting;
    // more rest when it is too busy or too warm, less when there is room. A known temperature counts more than the load.
    const over = t === null ? (now.load - p.load) / 10 : Math.max((t - p.warm) / 4, (now.load - Math.min(100, p.load + 20)) / 12);
    if (!resting) rest = Math.max(0, Math.min(4000, rest + Math.max(-1, Math.min(2, over)) * 60));
  }, 1000);
  return {
    now,
    get rest() {
      return rest;
    },
    /** Waits after a picture; while it is too hot it waits until it has cooled down. */
    async pause(stopped) {
      if (rest > 5) await new Promise((r) => setTimeout(r, rest));
      while (resting && !stopped()) await new Promise((r) => setTimeout(r, 500));
    },
    end() {
      clearInterval(timer);
      reader?.kill();
    },
  };
}

/** Length of a video file in seconds. */
export function lengthOf(file) {
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(spawnSync(ffmpeg, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr);
  if (!m) throw new Error(`${file} is not a video.`);
  return m[1] * 3600 + m[2] * 60 + Number(m[3]);
}
