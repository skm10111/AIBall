import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { createSimulation } from '../../src/simulations/registry';
import { renderFrame } from '../../src/engine/renderer/renderFrame';
import { PHYSICS_HZ } from '../../src/engine/physics/world';
import { templateDef } from '../../src/templates/catalog';
import { CATEGORY_NAMES } from '../../src/templates/types';
import { worldSize } from '../../src/types/settings';
import type { GenerationRecord } from '../../src/types/generation';
import { nodeSurface } from '../rendering/frameSource';
import { Presenter, summarizePlan } from '../../src/engine/presentation/plan';
import type { PresentationPlan } from '../../src/types/presentation';
import { nextFileName } from '../rendering/filenames';

/** output/<planning date>/<template>_<date>_<NNN>.mp4 (+ .json metadata, .jpg thumbnail) */
export function outputPathsFor(root: string, r: GenerationRecord): { dir: string; video: string; metadata: string; thumbnail: string } {
  const dir = path.join(root, r.date);
  fs.mkdirSync(dir, { recursive: true });
  const [y, m, d] = r.date.split('-').map(Number);
  const name = nextFileName(dir, r.template, new Date(y, m - 1, d));
  const base = path.join(dir, name.replace(/\.mp4$/, ''));
  return { dir, video: `${base}.mp4`, metadata: `${base}.json`, thumbnail: `${base}.jpg` };
}

function hashtags(r: GenerationRecord): string[] {
  const def = templateDef(r.template);
  const words = [
    'physics',
    'satisfying',
    'simulation',
    'shorts',
    def.short.replace(/[^a-z0-9]/gi, '').toLowerCase(),
    CATEGORY_NAMES[def.category].replace(/[^a-z0-9]/gi, '').toLowerCase(),
  ];
  return [...new Set(words.filter(Boolean))].map((w) => `#${w}`);
}

/** Sidecar metadata written next to every generated video (never contains credentials). */
export function writeMetadata(file: string, r: GenerationRecord, plan?: PresentationPlan): void {
  const def = templateDef(r.template);
  const presentation = plan ? summarizePlan(plan, r.export.duration) : (r.preflight?.presentation ?? null);
  const ent = r.preflight?.entertainment ?? null;
  const meta = {
    id: r.id,
    number: r.number,
    title: r.conceptName,
    hook: r.hook,
    description: `${r.hook} ${def.description}.`,
    hashtags: hashtags(r),
    template: r.template,
    templateName: def.name,
    category: def.category,
    planningDate: r.date,
    slot: r.slot,
    theme: r.theme,
    seed: r.seed,
    engineVersion: r.engineVersion,
    exactHash: r.exactHash,
    structuralFingerprint: r.structuralFingerprint,
    novelty: r.novelty,
    structure: r.structure,
    result: r.result,
    preflight: r.preflight && { quality: r.preflight.quality, finishTime: r.preflight.finishTime, events: r.preflight.events, winner: r.preflight.winner },
    // what the viewer sees: profile, lengths, events, finish — and the entertainment score that let it through
    presentation: presentation && {
      ...presentation,
      hookSeconds: presentation.introSeconds,
      eventCount: presentation.stats.events,
      leadChanges: presentation.stats.leadChanges,
      obstacleTypes: r.structure?.obstacles ?? [],
    },
    entertainment: ent && { score: ent.score, breakdown: ent.breakdown, explain: ent.explain, skipped: ent.skipped, warnings: [...ent.hard, ...ent.concerns] },
    export: r.export,
    output: r.output && { file: path.basename(r.output.video), size: r.output.size, duration: r.output.duration, width: r.output.width, height: r.output.height },
    settings: r.settings,
    createdAt: r.createdAt,
    renderedAt: new Date().toISOString(),
  };
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(meta, null, 2));
  fs.renameSync(tmp, file);
}

/**
 * Thumbnail: one frame rendered at 540 px wide with the same renderer as the video. With a presentation
 * plan it is the director's thumbnail moment — the tightest moment of the race well before the result,
 * so it never gives the winner away; otherwise ~60% in, before the objective resolves.
 */
export async function writeThumbnail(file: string, r: GenerationRecord, plan?: PresentationPlan): Promise<void> {
  const ex = r.export;
  const sim = createSimulation(r.template, r.settings, ex.aspect, ex.duration);
  const finish = r.preflight && r.preflight.finishTime > 0 ? r.preflight.finishTime : ex.duration;
  const presenter = plan ? new Presenter(plan, ex.duration) : null;
  // video time of the thumbnail (the plan's moment is in video time) and the simulation step shown there
  const p = presenter && plan!.thumbnailTime > 0 ? plan!.thumbnailTime : Math.max(3, Math.min(ex.duration * 0.6, finish - 2));
  sim.advanceToStep(presenter ? presenter.stepAt(p) : Math.round(p * PHYSICS_HZ));
  sim.drainSoundEvents();
  const world = worldSize(ex.aspect);
  const width = 540;
  const height = Math.round((width * world.height) / world.width);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
  const view = presenter ? { presenter, p, leaderHighlight: false } : undefined;
  renderFrame(
    ctx,
    sim,
    { ...r.settings, overlay: { ...r.settings.overlay, introText: '' } },
    { width, height, worldWidth: world.width, worldHeight: world.height },
    { createSurface: nodeSurface, cache: new Map() },
    view,
  );
  const buf = await canvas.encode('jpeg', 86);
  fs.writeFileSync(file, buf);
}
