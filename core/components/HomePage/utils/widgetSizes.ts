import { MAX_WIDGET_H } from "@ext/workspace/layout/widgetSizes";

export type HomeItemSize = [w: number, h: number];

/** Stored heights count half rows; users see rows, so a card is 1 × 1 and the lowest widget is 1 × 0.5. */
export const formatSize = ([w, h]: HomeItemSize) => `${w} × ${h / 2}`;

export { isAllowedSize, MAX_WIDGET_H } from "@ext/workspace/layout/widgetSizes";

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const snapHeight = (wantH: number) => (wantH < 1.5 ? 1 : clamp(Math.round(wantH / 2) * 2, 2, MAX_WIDGET_H));

/** Any whole number of columns the grid has; half a row or whole rows. */
export const snapSize = (wantW: number, wantH: number, cols: number): HomeItemSize => [
	clamp(Math.round(wantW), 1, cols),
	snapHeight(wantH),
];
