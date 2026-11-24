/** @jest-environment node */
import { SharedCloneProgress } from "@ext/storage/logic/SharedCloneProgress";

describe("SharedCloneProgress.onDone", () => {
	it("notifies every registered listener, not just the last one", () => {
		const progress = new SharedCloneProgress("id");
		const calls: string[] = [];

		progress.onDone(() => calls.push("first"));
		progress.onDone(() => calls.push("second"));

		progress.setFinish(false, false);

		expect(calls).toEqual(["first", "second"]);
	});

	it("fires listeners once — the terminal event cannot repeat", () => {
		const progress = new SharedCloneProgress("id");
		const calls: string[] = [];

		progress.onDone(() => calls.push("done"));

		progress.setFinish(false, false);
		progress.setError(new Error("late") as never, false);

		expect(calls).toEqual(["done"]);
	});
});

describe("SharedCloneProgress when a listener or the broadcast throws", () => {
	// the broadcast is private; spying on it is the only way to see it run or make it fail
	type Internals = { [method: string]: () => void };

	it("still notifies the other listeners and broadcasts, without throwing to the reporter", () => {
		const progress = new SharedCloneProgress("id");
		const emit = jest.spyOn(progress as never as Internals, "_emit");
		const calls: string[] = [];

		progress.onDone(() => {
			throw new Error("listener failed");
		});
		progress.onDone(() => calls.push("second"));

		expect(() => progress.setFinish(false)).not.toThrow();
		expect(calls).toEqual(["second"]);
		expect(emit).toHaveBeenCalledTimes(1);
		expect(progress.progress.type).toBe("finish");
	});

	it("does not throw to the reporter when the broadcast fails", () => {
		const progress = new SharedCloneProgress("id");
		jest.spyOn(progress as never as Internals, "_emit").mockImplementation(() => {
			throw new Error("broadcast failed");
		});

		expect(() => progress.setError(new Error("clone failed") as never)).not.toThrow();
		expect(progress.progress.type).toBe("error");
	});
});
