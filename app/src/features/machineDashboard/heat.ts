import type { ProgressHeat } from '@modig/shared';

/** The colours of a progress bar and of the percent beside it (index.css: --color-heat-*). */
export const HEAT_BAR: Record<ProgressHeat, string> = {
  low: 'bg-heat-low',
  mid: 'bg-heat-mid',
  high: 'bg-heat-high',
};

export const HEAT_TEXT: Record<ProgressHeat, string> = {
  low: 'text-heat-low-fg',
  mid: 'text-heat-mid-fg',
  high: 'text-heat-high-fg',
};

/** In words, for the legend and for screen readers (the colour is never the only sign). */
export const HEAT_WORDS: Record<ProgressHeat, string> = {
  low: 'under a third',
  mid: 'up to two thirds',
  high: 'beyond two thirds',
};
