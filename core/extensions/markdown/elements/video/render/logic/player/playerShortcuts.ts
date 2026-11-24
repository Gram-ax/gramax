export const SEEK_STEP_S = 5;
export const VOLUME_STEP = 0.1;

export type PlayerShortcut =
	| { type: "toggle-play" }
	| { type: "seek"; by: number }
	| { type: "volume"; by: number }
	| { type: "toggle-mute" }
	| { type: "toggle-fullscreen" };

export type ShortcutKey = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

// By `code`, so M and F work in any keyboard layout; `key` is the fallback for virtual keyboards that send no code.
const SHORTCUTS = new Map<string, PlayerShortcut>([
	["Space", { type: "toggle-play" }],
	[" ", { type: "toggle-play" }],
	["ArrowLeft", { type: "seek", by: -SEEK_STEP_S }],
	["ArrowRight", { type: "seek", by: SEEK_STEP_S }],
	["ArrowUp", { type: "volume", by: VOLUME_STEP }],
	["ArrowDown", { type: "volume", by: -VOLUME_STEP }],
	["KeyM", { type: "toggle-mute" }],
	["m", { type: "toggle-mute" }],
	["KeyF", { type: "toggle-fullscreen" }],
	["f", { type: "toggle-fullscreen" }],
]);

export const playerShortcut = (event: ShortcutKey): PlayerShortcut | null => {
	if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null;
	const id = event.code || (event.key.length === 1 ? event.key.toLowerCase() : event.key);
	return SHORTCUTS.get(id) ?? null;
};

export const nextVolume = (volume: number, by: number): number =>
	Math.min(Math.max(Math.round((volume + by) * 100) / 100, 0), 1);

const SLIDER_DIRECTIONS = new Map([
	["ArrowLeft", -1],
	["ArrowDown", -1],
	["ArrowRight", 1],
	["ArrowUp", 1],
]);

export const sliderStep = (key: string, step: number): number | null => {
	const direction = SLIDER_DIRECTIONS.get(key);
	return direction === undefined ? null : direction * step;
};
