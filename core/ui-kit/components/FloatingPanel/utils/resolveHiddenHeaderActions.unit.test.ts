import { resolveHiddenHeaderActions } from "./resolveHiddenHeaderActions";

const ICONS = [30, 30, 30, 30, 30];

const resolve = (titleWidth: number, hiddenCount: number, actionWidths = ICONS) =>
	resolveHiddenHeaderActions({ titleWidth, titleMinWidth: 80, actionWidths, hiddenCount });

describe("resolveHiddenHeaderActions", () => {
	it("keeps every action while the room the title needs fits", () => {
		expect(resolve(80, 0)).toBe(0);
	});

	it("hides a single icon for the first step", () => {
		expect(resolve(79, 0)).toBe(1);
		expect(resolve(50, 0)).toBe(1);
	});

	it("hides one more icon for every 30px the title still lacks", () => {
		expect(resolve(49, 0)).toBe(2);
		expect(resolve(20, 0)).toBe(2);
		expect(resolve(19, 0)).toBe(3);
	});

	it("hides every action when even that leaves the title short", () => {
		expect(resolve(10, 0, [30, 30])).toBe(2);
	});

	it("measures from the current state: the title width already includes the freed room", () => {
		expect(resolve(110, 1)).toBe(1);
		expect(resolve(100, 3)).toBe(3);
	});

	it("shows an action back only past a small margin, so the row does not flicker at the edge", () => {
		expect(resolve(113, 1)).toBe(1);
		expect(resolve(114, 1)).toBe(0);
		expect(resolve(113, 2)).toBe(2);
		expect(resolve(114, 2)).toBe(1);
	});

	it("frees the measured width of a wide labelled action", () => {
		expect(resolve(0, 0, [30, 96])).toBe(1);
		expect(resolve(49, 0, [96, 30])).toBe(2);
	});

	it("hides nothing when there are no actions", () => {
		expect(resolve(10, 0, [])).toBe(0);
	});
});
