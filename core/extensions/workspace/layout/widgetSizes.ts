export const MAX_WIDGET_W = 4;

/** Six rows, about a screen. */
export const MAX_WIDGET_H = 12;

const isWholeIn = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

/** Half a row, or whole rows. */
const isAllowedHeight = (h: number) => h === 1 || (isWholeIn(h, 2, MAX_WIDGET_H) && h % 2 === 0);

export const isAllowedSize = (w: number, h: number) => isWholeIn(w, 1, MAX_WIDGET_W) && isAllowedHeight(h);
