import SwipeGesture, { type SwipeDirection, type SwipeUpdate } from "./SwipeGesture";

const allow = () => true;

const repeat = (delta: number, times: number) => Array.from({ length: times }, () => delta);

const swipe = (gesture: SwipeGesture, deltas: number[], canStart: (direction: SwipeDirection) => boolean = allow) =>
	deltas.map((deltaX): SwipeUpdate | null => gesture.wheel({ deltaX, deltaY: 0 }, canStart));

const touchTrackpad = () => {
	const gesture = new SwipeGesture();
	gesture.begin();
	return gesture;
};

describe("SwipeGesture", () => {
	it("commits back navigation when the fingers lift past the threshold", () => {
		const gesture = touchTrackpad();
		swipe(gesture, repeat(-10, 12));

		expect(gesture.end()).toEqual({ type: "commit", direction: "back" });
	});

	it("cancels when the fingers lift one pixel before the threshold", () => {
		const gesture = touchTrackpad();
		swipe(gesture, [...repeat(-10, 11), -9]);

		expect(gesture.end()).toEqual({ type: "cancel", direction: "back" });
	});

	it("commits forward navigation for a swipe with positive deltaX", () => {
		const gesture = touchTrackpad();
		swipe(gesture, repeat(10, 12));

		expect(gesture.end()).toEqual({ type: "commit", direction: "forward" });
	});

	it("reports progress proportional to the swipe distance", () => {
		const gesture = touchTrackpad();
		const updates = swipe(gesture, repeat(-10, 6));

		expect(updates.at(-1)).toEqual({ type: "progress", direction: "back", progress: 0.5 });
	});

	it("caps progress at 1 past the threshold", () => {
		const gesture = touchTrackpad();
		const updates = swipe(gesture, repeat(-10, 20));

		expect(updates.at(-1)).toEqual({ type: "progress", direction: "back", progress: 1 });
	});

	it("does not decide the axis until the swipe travels the lock distance", () => {
		const gesture = touchTrackpad();
		const canStart = jest.fn(allow);
		const updates = swipe(gesture, [-3, -3, -3], canStart);

		expect(updates).toEqual([null, null, { type: "progress", direction: "back", progress: 0.075 }]);
		expect(canStart).toHaveBeenCalledTimes(1);
		expect(canStart).toHaveBeenCalledWith("back");
	});

	it("cancels when the fingers move back below the threshold before lifting", () => {
		const gesture = touchTrackpad();
		swipe(gesture, [...repeat(-10, 12), ...repeat(10, 3)]);

		expect(gesture.end()).toEqual({ type: "cancel", direction: "back" });
	});

	it("ignores wheel input outside a trackpad gesture", () => {
		const gesture = new SwipeGesture();
		const updates = swipe(gesture, repeat(-10, 12));

		expect(updates.every((update) => update === null)).toBe(true);
		expect(gesture.end()).toBeNull();
	});

	it("ignores the momentum tail after the fingers lift", () => {
		const gesture = touchTrackpad();
		swipe(gesture, repeat(-10, 12));
		gesture.end();
		const tail = swipe(gesture, [-9.5, -9, -8.5, -8, -7.5]);

		expect(tail.every((update) => update === null)).toBe(true);
		expect(gesture.end()).toBeNull();
	});

	it("cancels a gesture whose lift was missed once the next one begins", () => {
		const gesture = touchTrackpad();
		swipe(gesture, repeat(-10, 12));

		expect(gesture.begin()).toEqual({ type: "cancel", direction: "back" });

		swipe(gesture, repeat(10, 12));
		expect(gesture.end()).toEqual({ type: "commit", direction: "forward" });
	});

	it("reports nothing when a gesture begins after an idle trackpad", () => {
		expect(new SwipeGesture().begin()).toBeNull();
	});

	it("ignores the whole gesture when vertical movement dominates", () => {
		const gesture = touchTrackpad();
		const first = gesture.wheel({ deltaX: -3, deltaY: -10 }, allow);
		const rest = swipe(gesture, repeat(-10, 12));

		expect([first, ...rest].every((update) => update === null)).toBe(true);
		expect(gesture.end()).toBeNull();
	});

	it("ignores the whole gesture when the start is rejected", () => {
		const gesture = touchTrackpad();
		const updates = swipe(gesture, repeat(-10, 12), () => false);

		expect(updates.every((update) => update === null)).toBe(true);
		expect(gesture.end()).toBeNull();
	});
});
