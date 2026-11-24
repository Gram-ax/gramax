import { formatPlaybackRate } from "@ext/markdown/elements/video/render/logic/player/playbackRates";
import {
	nextVolume,
	playerShortcut,
	type ShortcutKey,
	sliderStep,
} from "@ext/markdown/elements/video/render/logic/player/playerShortcuts";

const press = (code: string, key: string, modifiers: Partial<ShortcutKey> = {}): ShortcutKey => ({
	code,
	key,
	ctrlKey: false,
	metaKey: false,
	altKey: false,
	shiftKey: false,
	...modifiers,
});

describe("playerShortcut", () => {
	test.each([
		[press("Space", " "), { type: "toggle-play" }],
		[press("ArrowLeft", "ArrowLeft"), { type: "seek", by: -5 }],
		[press("ArrowRight", "ArrowRight"), { type: "seek", by: 5 }],
		[press("ArrowUp", "ArrowUp"), { type: "volume", by: 0.1 }],
		[press("ArrowDown", "ArrowDown"), { type: "volume", by: -0.1 }],
		[press("KeyM", "m"), { type: "toggle-mute" }],
		[press("KeyF", "f"), { type: "toggle-fullscreen" }],
	])("%o runs %o", (event, expected) => {
		expect(playerShortcut(event)).toEqual(expected);
	});

	test("M and F work in the Russian layout", () => {
		expect(playerShortcut(press("KeyM", "ь"))).toEqual({ type: "toggle-mute" });
		expect(playerShortcut(press("KeyF", "а"))).toEqual({ type: "toggle-fullscreen" });
	});

	test("a virtual keyboard without codes is read by its keys", () => {
		expect(playerShortcut(press("", "M"))).toEqual({ type: "toggle-mute" });
		expect(playerShortcut(press("", "ArrowLeft"))).toEqual({ type: "seek", by: -5 });
	});

	test("a key with a modifier belongs to the browser or the app", () => {
		expect(playerShortcut(press("KeyF", "f", { metaKey: true }))).toBeNull();
		expect(playerShortcut(press("KeyM", "m", { ctrlKey: true }))).toBeNull();
		expect(playerShortcut(press("ArrowLeft", "ArrowLeft", { altKey: true }))).toBeNull();
		expect(playerShortcut(press("ArrowRight", "ArrowRight", { shiftKey: true }))).toBeNull();
	});

	test("other keys are not the player's", () => {
		expect(playerShortcut(press("Tab", "Tab"))).toBeNull();
		expect(playerShortcut(press("KeyK", "k"))).toBeNull();
	});
});

describe("sliderStep", () => {
	test("arrows move a slider by the given step, right and up forward", () => {
		expect(sliderStep("ArrowRight", 5)).toBe(5);
		expect(sliderStep("ArrowUp", 5)).toBe(5);
		expect(sliderStep("ArrowLeft", 0.1)).toBe(-0.1);
		expect(sliderStep("ArrowDown", 0.1)).toBe(-0.1);
	});

	test("Home, End and the rest stay with the slider", () => {
		expect(sliderStep("Home", 5)).toBeNull();
		expect(sliderStep("PageUp", 5)).toBeNull();
	});
});

describe("nextVolume", () => {
	test("steps without float drift and stays within 0…1", () => {
		expect(nextVolume(0.7, 0.1)).toBe(0.8);
		expect(nextVolume(0.95, 0.1)).toBe(1);
		expect(nextVolume(0.05, -0.1)).toBe(0);
	});
});

describe("formatPlaybackRate", () => {
	test("follows the interface language", () => {
		expect(formatPlaybackRate(0.5, "ru")).toBe("0,5×");
		expect(formatPlaybackRate(1.25, "en")).toBe("1.25×");
		expect(formatPlaybackRate(2, "ru")).toBe("2×");
	});
});
