export type SwipeDirection = "back" | "forward";

export interface WheelDelta {
	deltaX: number;
	deltaY: number;
}

export type SwipeUpdate =
	| { type: "progress"; direction: SwipeDirection; progress: number }
	| { type: "commit" | "cancel"; direction: SwipeDirection };

type GestureState =
	| { phase: "idle" | "ignored" }
	| { phase: "pending"; sumX: number; sumY: number }
	| { phase: "tracking"; direction: SwipeDirection; distance: number };

const AXIS_LOCK_DISTANCE = 8;
const NAVIGATION_THRESHOLD = 120;

export default class SwipeGesture {
	private _state: GestureState = { phase: "idle" };

	begin(): SwipeUpdate | null {
		const state = this._state;
		this._state = { phase: "pending", sumX: 0, sumY: 0 };
		return state.phase === "tracking" ? { type: "cancel", direction: state.direction } : null;
	}

	wheel(delta: WheelDelta, canStart: (direction: SwipeDirection) => boolean): SwipeUpdate | null {
		const state = this._state;
		if (state.phase === "pending") return this._lockAxis(state, delta, canStart);
		if (state.phase === "tracking") return this._track(state, delta.deltaX);
		return null;
	}

	end(): SwipeUpdate | null {
		const state = this._state;
		this._state = { phase: "idle" };
		if (state.phase !== "tracking") return null;

		const type = state.distance >= NAVIGATION_THRESHOLD ? "commit" : "cancel";
		return { type, direction: state.direction };
	}

	private _lockAxis(
		state: Extract<GestureState, { phase: "pending" }>,
		delta: WheelDelta,
		canStart: (direction: SwipeDirection) => boolean,
	): SwipeUpdate | null {
		const sumX = state.sumX + delta.deltaX;
		const sumY = state.sumY + delta.deltaY;

		if (Math.abs(sumX) + Math.abs(sumY) < AXIS_LOCK_DISTANCE) {
			this._state = { phase: "pending", sumX, sumY };
			return null;
		}

		const direction: SwipeDirection = sumX < 0 ? "back" : "forward";
		if (Math.abs(sumX) <= Math.abs(sumY) || !canStart(direction)) {
			this._state = { phase: "ignored" };
			return null;
		}

		return this._setDistance(direction, Math.abs(sumX));
	}

	private _track(state: Extract<GestureState, { phase: "tracking" }>, deltaX: number): SwipeUpdate {
		const step = state.direction === "back" ? -deltaX : deltaX;
		return this._setDistance(state.direction, state.distance + step);
	}

	private _setDistance(direction: SwipeDirection, distance: number): SwipeUpdate {
		this._state = { phase: "tracking", direction, distance };
		const progress = Math.min(Math.max(distance / NAVIGATION_THRESHOLD, 0), 1);
		return { type: "progress", direction, progress };
	}
}
