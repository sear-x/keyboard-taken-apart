import type { ViewName } from '../scene/view';
import { REVIEW } from '../app/review';
import type { RecolourStyle } from '../colour/recolour';
import { DEFAULT_COLOURWAY, COLOURWAY_NAMES, type Colourway } from '../keyboard/colourways';
import { DEFAULT_SWITCH_LOOK, SWITCH_LOOK_NAMES, type SwitchLookName } from '../keyboard/switch-looks';
import type { CaseFinish } from '../keyboard/materials';

/**
 * Switches read from the address bar. They exist so the review capture can photograph the same
 * keyboard under each option being compared (DECISIONS.md D-023, D-024, D-026, D-027). They work
 * only in the dev server and the review build; the real site ignores them and always shows
 * `DEFAULT_LOOK`.
 */
export interface Look {
  /** `hybrid`: the studio photo for reflections plus the code-built strip lights. */
  environment: 'studio' | 'hdri' | 'hybrid';
  finish: CaseFinish;
  /** The colourway the board starts in (`?caps=botanic`). */
  caps: Colourway;
  /** How a change of colourway is shown (`?recolour=rows`): the two candidates of D-121. */
  recolour: RecolourStyle;
  brass: 'satin' | 'mirror';
  /** Which real switch's colours the switches wear (`?switch=clear-red`): the shortlist of D-131. */
  switch: SwitchLookName;
  page: 'warm' | 'cool' | 'dark';
  /** Screen-space occlusion on top of the baked darkening. */
  occlusion: boolean;
  view: ViewName;
  /** Play the opening. `?opening=off` starts on the settled board, for pictures of the board at rest. */
  opening: boolean;
  /**
   * Seconds to hold back the solid board on purpose (`?handover=1.5`), to photograph what a slow
   * connection sees: the finished drawing waiting, then the fill.
   */
  handover: number;
}

export const DEFAULT_LOOK: Look = {
  environment: 'studio',
  finish: 'pebble',
  caps: DEFAULT_COLOURWAY,
  recolour: 'wave',
  brass: 'satin',
  switch: DEFAULT_SWITCH_LOOK,
  page: 'cool',
  occlusion: false,
  view: 'hero',
  opening: true,
  handover: 0,
};

function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function readLook(search: string = location.search): Look {
  if (!REVIEW) return DEFAULT_LOOK;
  const q = new URLSearchParams(search);
  const view = pick(q.get('view'), ['hero', 'corner', 'caps', 'gap', 'underside', 'top', 'row1', 'row2', 'row3', 'row4', 'row5'] as const, DEFAULT_LOOK.view);
  return {
    environment: pick(q.get('env'), ['studio', 'hdri', 'hybrid'] as const, DEFAULT_LOOK.environment),
    finish: pick(q.get('case'), ['graphite', 'pebble', 'silver'] as const, DEFAULT_LOOK.finish),
    caps: pick(q.get('caps'), COLOURWAY_NAMES, DEFAULT_LOOK.caps),
    recolour: pick(q.get('recolour'), ['wave', 'rows'] as const, DEFAULT_LOOK.recolour),
    switch: pick(q.get('switch'), SWITCH_LOOK_NAMES, DEFAULT_LOOK.switch),
    brass: pick(q.get('brass'), ['satin', 'mirror'] as const, DEFAULT_LOOK.brass),
    page: pick(q.get('page'), ['warm', 'cool', 'dark'] as const, DEFAULT_LOOK.page),
    occlusion: q.has('ao') ? q.get('ao') !== 'off' : DEFAULT_LOOK.occlusion,
    view,
    // The opening belongs to the plain front view; close-ups and comparisons start settled.
    opening: view === 'hero' && !q.has('ao') && q.get('opening') !== 'off',
    handover: Math.min(Math.max(Number(q.get('handover')) || 0, 0), 10),
  };
}
