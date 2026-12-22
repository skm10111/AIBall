import type { ExportSettings, TemplateId, TemplateSettings } from '../types/settings';
import { worldSize } from '../types/settings';
import { PHYSICS_HZ } from '../engine/physics/world';
import type { SimConfig, Simulation } from '../types/simulation';
import { COUNTDOWN_MIN_DURATION, CountdownIntro, COUNTDOWN_SECONDS } from '../engine/core/countdownIntro';
import { resolveCinema } from '../engine/presentation/profiles';
import { BallMultiplierSimulation } from './ball-multiplier/simulation';
import { BallEscapeSimulation } from './ball-escape/simulation';
import { CrushDoubleSimulation } from './crush-double/simulation';
import { ColourTakeoverSimulation } from './colour-takeover/simulation';
import { MagnetArenaSimulation } from './magnet-arena/simulation';
import { PinballSimulation } from './pinball/simulation';
import { TowerCollapseSimulation } from './tower-collapse/simulation';
import { ChainReactionSimulation } from './chain-reaction/simulation';
import { BreakWallsSimulation } from './break-walls/simulation';
import { ShapeEvolutionSimulation } from './shape-evolution/simulation';
import { DropMergeSimulation } from './drop-merge/simulation';
import { CutMultiplySimulation } from './cut-multiply/simulation';
import { TournamentSimulation } from './tournament/simulation';
import { PortalMazeSimulation } from './portal-maze/simulation';
import { PlinkoSimulation } from './plinko/simulation';
import { EscapeRaceSimulation } from './escape-race/simulation';
import { BallRaceSimulation } from './ball-race/simulation';
import { BallSurvivalSimulation } from './ball-survival/simulation';
import { BlackHoleSimulation } from './black-hole/simulation';
import { GravitySwitchSimulation } from './gravity-switch/simulation';
import { PowerQuestSimulation } from './power-quest/simulation';
import { SmartPowerGridSimulation } from './smart-power-grid/simulation';

export function simConfig(settings: TemplateSettings, aspect: ExportSettings['aspect'], duration?: number): SimConfig {
  return { params: settings.params, appearance: settings.appearance, world: worldSize(aspect), duration, cinema: resolveCinema(settings) };
}

type Factory = (cfg: SimConfig) => Simulation;

/** One line per template. */
const FACTORIES: Record<TemplateId, Factory> = {
  'ball-multiplier': (c) => new BallMultiplierSimulation(c as SimConfig<'ball-multiplier'>),
  'ball-escape': (c) => new BallEscapeSimulation(c as SimConfig<'ball-escape'>),
  'crush-double': (c) => new CrushDoubleSimulation(c as SimConfig<'crush-double'>),
  'colour-takeover': (c) => new ColourTakeoverSimulation(c as SimConfig<'colour-takeover'>),
  'magnet-arena': (c) => new MagnetArenaSimulation(c as SimConfig<'magnet-arena'>),
  pinball: (c) => new PinballSimulation(c as SimConfig<'pinball'>),
  'tower-collapse': (c) => new TowerCollapseSimulation(c as SimConfig<'tower-collapse'>),
  'chain-reaction': (c) => new ChainReactionSimulation(c as SimConfig<'chain-reaction'>),
  'break-walls': (c) => new BreakWallsSimulation(c as SimConfig<'break-walls'>),
  'shape-evolution': (c) => new ShapeEvolutionSimulation(c as SimConfig<'shape-evolution'>),
  'drop-merge': (c) => new DropMergeSimulation(c as SimConfig<'drop-merge'>),
  'cut-multiply': (c) => new CutMultiplySimulation(c as SimConfig<'cut-multiply'>),
  tournament: (c) => new TournamentSimulation(c as SimConfig<'tournament'>),
  'portal-maze': (c) => new PortalMazeSimulation(c as SimConfig<'portal-maze'>),
  plinko: (c) => new PlinkoSimulation(c as SimConfig<'plinko'>),
  'escape-race': (c) => new EscapeRaceSimulation(c as SimConfig<'escape-race'>),
  'ball-race': (c) => new BallRaceSimulation(c as SimConfig<'ball-race'>),
  'ball-survival': (c) => new BallSurvivalSimulation(c as SimConfig<'ball-survival'>),
  'black-hole': (c) => new BlackHoleSimulation(c as SimConfig<'black-hole'>),
  'gravity-switch': (c) => new GravitySwitchSimulation(c as SimConfig<'gravity-switch'>),
  // a Smart Power Grid episode is a Power Quest race with the episode presentation (same physics and result)
  'power-quest': (c) =>
    (c as SimConfig<'power-quest'>).params.smart ? new SmartPowerGridSimulation(c as SimConfig<'power-quest'>) : new PowerQuestSimulation(c as SimConfig<'power-quest'>),
};

/** Factory used by the preview worker, the server renderer and the preflight, so all run identical code. */
export function createSimulation(template: TemplateId, settings: TemplateSettings, aspect: ExportSettings['aspect'], duration?: number): Simulation {
  const f = FACTORIES[template];
  if (!f) throw new Error(`Unknown template: ${template}`);
  const sim = f(simConfig(settings, aspect, duration));
  // competitions (two or more competitors) open with the "pick one" countdown; the competition gets the rest of the video
  if (settings.overlay?.countdown === true && duration && duration >= COUNTDOWN_MIN_DURATION) {
    const rows = sim.hud?.()?.rows;
    if (rows && rows.length >= 2) {
      const intro = Math.round(resolveCinema(settings).introSeconds * PHYSICS_HZ) / PHYSICS_HZ;
      // the competition is paced for (duration − the classic 3 s intro) whatever the intro length: the
      // intro is presentation, so making it shorter or longer only shifts the timeline, never the outcome
      const inner = f(simConfig(settings, aspect, duration - COUNTDOWN_SECONDS));
      const opts = (inner.hud?.()?.rows ?? rows).map((r) => ({ label: r.label, color: r.color }));
      return new CountdownIntro(inner, settings.overlay.introText?.trim() || 'Pick your winner!', opts, intro);
    }
  }
  return sim;
}
