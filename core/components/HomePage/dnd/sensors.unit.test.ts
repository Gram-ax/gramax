import type { KeyboardCoordinateGetter } from "@dnd-kit/core";
import { homeKeyboardCoordinates } from "./sensors";

jest.mock("@dnd-kit/sortable", () => ({
	sortableKeyboardCoordinates: () => ({ x: -1, y: -1 }),
}));

type Args = Parameters<KeyboardCoordinateGetter>[1];

const press = (code: string, active: string) =>
	homeKeyboardCoordinates(
		{ code } as KeyboardEvent,
		{
			active,
			currentCoordinates: { x: 100, y: 200 },
			context: {},
		} as unknown as Args,
	);

describe("homeKeyboardCoordinates", () => {
	test("a section hops between section slots", () => {
		expect(press("ArrowDown", "group:docs")).toEqual({ x: -1, y: -1 });
	});

	test("an item moves by steps, and the drop planner places it as under a pointer", () => {
		expect(press("ArrowRight", "card:alpha")).toEqual({ x: 125, y: 200 });
		expect(press("ArrowDown", "widget:w")).toEqual({ x: 100, y: 225 });
	});
});
