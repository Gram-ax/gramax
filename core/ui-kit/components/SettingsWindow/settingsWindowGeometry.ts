import type { Position, Size, Viewport } from "@ui-kit/FloatingPanel/types/FloatingPanelTypes";

export interface SettingsWindowGeometry {
	size: Size;
	position: Position;
}

export const SETTINGS_WINDOW_SIZES = {
	regular: { width: 1200, height: 800 },
	/** A window of many sections with tables and reports. */
	large: { width: 1200, height: 800 },
} satisfies Record<string, Size>;

export type SettingsWindowSize = keyof typeof SETTINGS_WINDOW_SIZES;

export const SETTINGS_WINDOW_MIN_SIZE: Size = { width: 560, height: 400 };
const VIEWPORT_MARGIN = 32;
// The dialog of the kit sits at 35% of the free height, not in the middle.
const TOP_SHARE = 0.35;

export const getSettingsWindowMaxSize = (viewport: Viewport): Size => ({
	width: Math.max(viewport.width - VIEWPORT_MARGIN, SETTINGS_WINDOW_MIN_SIZE.width),
	height: Math.max(viewport.height - VIEWPORT_MARGIN, SETTINGS_WINDOW_MIN_SIZE.height),
});

export const fitSettingsWindowSize = (size: Size, viewport: Viewport): Size => {
	const max = getSettingsWindowMaxSize(viewport);
	return {
		width: Math.min(Math.max(size.width, SETTINGS_WINDOW_MIN_SIZE.width), max.width),
		height: Math.min(Math.max(size.height, SETTINGS_WINDOW_MIN_SIZE.height), max.height),
	};
};

export const getSettingsWindowHomePosition = (size: Size, viewport: Viewport): Position => ({
	x: Math.round((viewport.width - size.width) / 2),
	y: Math.round((viewport.height - size.height) * TOP_SHARE),
});

/** Where the window opens: where it was left, whole on the screen even if the screen got smaller since. */
export const getSettingsWindowOpeningGeometry = (
	stored: Partial<SettingsWindowGeometry>,
	viewport: Viewport,
	defaultSize: Size = SETTINGS_WINDOW_SIZES.regular,
): SettingsWindowGeometry => {
	const size = fitSettingsWindowSize(stored.size ?? defaultSize, viewport);
	if (!stored.position) return { size, position: getSettingsWindowHomePosition(size, viewport) };
	return {
		size,
		position: {
			x: Math.min(Math.max(stored.position.x, 0), Math.max(viewport.width - size.width, 0)),
			y: Math.min(Math.max(stored.position.y, 0), Math.max(viewport.height - size.height, 0)),
		},
	};
};
