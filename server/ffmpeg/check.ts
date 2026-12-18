import { ffmpegStatus } from './ffmpeg';

const s = ffmpegStatus(true);
if (s.ok) {
  console.log(`FFmpeg OK (${s.source}): ${s.ffmpeg}`);
  console.log(`  ${s.version}`);
  console.log(`  ffprobe: ${s.ffprobe}`);
  console.log(`  H.264 (libx264): ${s.hasLibx264 ? 'yes' : 'no'}, AAC: ${s.hasAac ? 'yes' : 'no'}`);
} else {
  console.error(s.installHelp);
  process.exitCode = 1;
}
