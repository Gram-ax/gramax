import type { QuizAttemptState } from "@ext/quiz/models/types";
import { createStore } from "zustand/vanilla";

export interface AttemptClockState {
	remainingSeconds: number;
	totalSeconds: number;
	lastMinute: boolean;
	expired: boolean;
	progress: number;
}
const emptyClock: AttemptClockState = {
	remainingSeconds: 0,
	totalSeconds: 0,
	lastMinute: false,
	expired: false,
	progress: 0,
};

export const createAttemptClock = () => {
	const store = createStore<AttemptClockState>(() => emptyClock);
	let deadline: number | null = null;
	const tick = () => {
		if (deadline === null) return;
		const remainingSeconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
		const { totalSeconds, remainingSeconds: previous } = store.getState();
		if (remainingSeconds === previous) return;
		store.setState({
			remainingSeconds,
			lastMinute: remainingSeconds > 0 && remainingSeconds <= 60,
			expired: remainingSeconds === 0,
			progress: Math.min(1, Math.max(0, remainingSeconds / totalSeconds)),
		});
	};
	const anchor = (attempt: Pick<QuizAttemptState, "remainingSeconds" | "timeLimitSeconds">, receivedAt: number) => {
		deadline = receivedAt + attempt.remainingSeconds * 1000;
		const remainingSeconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
		store.setState({
			remainingSeconds,
			totalSeconds: attempt.timeLimitSeconds,
			lastMinute: remainingSeconds > 0 && remainingSeconds <= 60,
			expired: remainingSeconds === 0,
			progress: Math.min(1, Math.max(0, remainingSeconds / attempt.timeLimitSeconds)),
		});
	};
	const clear = () => {
		deadline = null;
		store.setState(emptyClock);
	};
	return { store, anchor, tick, clear };
};
