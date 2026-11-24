import { act, renderHook } from "@testing-library/react";
import SharedAppBusy, { type BusyKind, snapshot as sharedSnapshot, useBusy } from "./AppBusy";

type AppBusyModule = typeof import("./AppBusy");

// Hook cases share one module instance (see loadAppBusy below), so each needs a kind no other
// case touches. These names are test-local by design and must not widen the production BusyKind.
const kind = (name: string) => name as BusyKind;

// The module keeps its counters in module scope, so every counter case needs its own instance —
// otherwise a leaked hold from one test decides the outcome of the next. Hook cases can't use this:
// an isolated registry hands the module its own copy of React, whose dispatcher the renderer never
// installs. They share the static import and stay independent by holding a kind of their own.
const loadAppBusy = (): AppBusyModule => {
	let module!: AppBusyModule;
	jest.isolateModules(() => {
		module = require("./AppBusy");
	});
	return module;
};

describe("AppBusy tracks unfinished work", () => {
	let AppBusy: AppBusyModule["default"];
	let snapshot: AppBusyModule["snapshot"];

	beforeEach(() => {
		const module = loadAppBusy();
		AppBusy = module.default;
		snapshot = module.snapshot;
	});

	test("a hold keeps the app busy until it is released", () => {
		const hold = AppBusy.hold("save");
		expect(snapshot().busy).toBe(true);

		hold.release();
		expect(snapshot().busy).toBe(false);
	});

	test("parallel holds of one kind keep the app busy until the last release", () => {
		const first = AppBusy.hold("clone");
		const second = AppBusy.hold("clone");

		first.release();
		expect(snapshot().busy).toBe(true);
		expect(snapshot().counts.clone).toBe(1);

		second.release();
		expect(snapshot().busy).toBe(false);
		expect(snapshot().counts.clone).toBe(0);
	});

	test("holds of different kinds are counted separately", () => {
		const save = AppBusy.hold("save");
		AppBusy.hold("sync");

		save.release();

		expect(snapshot().counts).toMatchObject({ save: 0, sync: 1 });
		expect(snapshot().busy).toBe(true);
	});

	test("a second release of the same hold throws", () => {
		const hold = AppBusy.hold("save");
		hold.release();

		expect(() => hold.release()).toThrow('AppBusy: hold("save") released more than once');
		expect(snapshot().counts.save).toBe(0);
	});

	test("run releases the hold after the work resolves", async () => {
		const promise = AppBusy.run("clone", async () => {
			expect(snapshot().counts.clone).toBe(1);
			return "done";
		});

		await expect(promise).resolves.toBe("done");
		expect(snapshot().counts.clone).toBe(0);
	});

	test("run releases the hold after the work rejects and rethrows the original error", async () => {
		const failure = new Error("network down");

		await expect(AppBusy.run("clone", () => Promise.reject(failure))).rejects.toBe(failure);
		expect(snapshot().counts.clone).toBe(0);
		expect(snapshot().busy).toBe(false);
	});
});

describe("AppBusy snapshot", () => {
	let AppBusy: AppBusyModule["default"];
	let snapshot: AppBusyModule["snapshot"];

	beforeEach(() => {
		const module = loadAppBusy();
		AppBusy = module.default;
		snapshot = module.snapshot;
	});

	test("counts follow live holds while created counts every hold ever taken", () => {
		AppBusy.hold("save").release();
		AppBusy.hold("save").release();
		AppBusy.hold("save");

		expect(snapshot()).toMatchObject({
			busy: true,
			counts: { save: 1 },
			created: { save: 3 },
			totalCreated: 3,
		});
	});

	test("totalCreated sums holds across kinds", () => {
		AppBusy.hold("save").release();
		AppBusy.hold("sync").release();

		expect(snapshot().totalCreated).toBe(2);
	});
});

describe("AppBusy subscription", () => {
	let AppBusy: AppBusyModule["default"];
	let subscribe: AppBusyModule["subscribe"];

	beforeEach(() => {
		const module = loadAppBusy();
		AppBusy = module.default;
		subscribe = module.subscribe;
	});

	test("a listener fires on every take and every release", () => {
		const listener = jest.fn();
		subscribe(listener);

		AppBusy.hold("save").release();

		expect(listener).toHaveBeenCalledTimes(2);
	});

	test("unsubscribing stops the listener", () => {
		const listener = jest.fn();
		const unsubscribe = subscribe(listener);

		unsubscribe();
		AppBusy.hold("save").release();

		expect(listener).not.toHaveBeenCalled();
	});
});

describe("useBusy", () => {
	test("reading a kind nobody ever held does not create it", () => {
		const { result } = renderHook(() => useBusy(kind("never-held")));

		expect(result.current).toBe(false);
		// getSnapshot runs on every render: if reading created an entry, the kind would leak into the
		// diagnostics the leak invariant prints.
		expect(sharedSnapshot().counts).not.toHaveProperty(kind("never-held"));
	});

	test("follows its kind from idle through busy and back", () => {
		const { result } = renderHook(() => useBusy(kind("hook-lifecycle")));
		let hold!: { release(): void };

		expect(result.current).toBe(false);

		act(() => {
			hold = SharedAppBusy.hold(kind("hook-lifecycle"));
		});
		expect(result.current).toBe(true);

		act(() => {
			hold.release();
		});
		expect(result.current).toBe(false);
	});

	test("ignores holds of other kinds", () => {
		const { result } = renderHook(() => useBusy(kind("hook-own")));

		act(() => {
			SharedAppBusy.hold(kind("hook-other")).release();
		});

		expect(result.current).toBe(false);
	});

	test("picks up a hold that was already open when the component mounted", () => {
		const hold = SharedAppBusy.hold(kind("hook-mounted"));

		const { result } = renderHook(() => useBusy(kind("hook-mounted")));

		expect(result.current).toBe(true);
		hold.release();
	});
});

describe("AppBusy tells when a kind of work is done", () => {
	let AppBusy: AppBusyModule["default"];

	beforeEach(() => {
		AppBusy = loadAppBusy().default;
	});

	const isSettled = async (settled: Promise<void>) => {
		let done = false;
		void settled.then(() => (done = true));
		await Promise.resolve();
		return done;
	};

	test("answers at once when nothing of that kind is held", async () => {
		expect(await isSettled(AppBusy.settled("save"))).toBe(true);
	});

	test("waits for the last hold of that kind", async () => {
		const first = AppBusy.hold("save");
		const second = AppBusy.hold("save");
		const settled = AppBusy.settled("save");

		first.release();
		expect(await isSettled(settled)).toBe(false);

		second.release();
		expect(await isSettled(settled)).toBe(true);
	});

	test("does not wait for work of another kind", async () => {
		const sync = AppBusy.hold("sync");

		expect(await isSettled(AppBusy.settled("save"))).toBe(true);
		sync.release();
	});
});
