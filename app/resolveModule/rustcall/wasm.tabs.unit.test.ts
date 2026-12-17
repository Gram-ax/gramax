/** biome-ignore-all lint/suspicious/noExplicitAny: a stand-in for the wasm worker */
import type * as Wasm from "./wasm";

type Tab = typeof Wasm;
type WorkerCall = { callbackId: number; command: string; args: { repoPath: string } };

const posted: { tab: Tab; call: WorkerCall }[] = [];

// One browser: every tab asks the same Web Locks for a lock of the same name.
const browserLocks = () => {
	const tails = new Map<string, Promise<unknown>>();
	return {
		request: (name: string, held: () => Promise<unknown>) => {
			const run = (tails.get(name) ?? Promise.resolve()).then(held);
			tails.set(
				name,
				run.catch(() => undefined),
			);
			return run;
		},
	};
};

const openTab = async (): Promise<Tab> => {
	let tab: Tab;
	await jest.isolateModulesAsync(async () => {
		tab = await import("./wasm");
	});
	return tab;
};

const call = (tab: Tab, command: string, repoPath: string) => {
	(window as any).wasm = { postMessage: (call: WorkerCall) => posted.push({ tab, call }) };
	return tab.callWasm(command, { repoPath });
};

const answer = (index: number) => {
	const { tab, call } = posted[index];
	tab.onRustWasmCallback({
		data: { type: "call", callbackId: call.callbackId, ok: true, res: null },
	} as MessageEvent);
};

const postedCommands = () => posted.map(({ call }) => call.command);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
	posted.length = 0;
	Object.defineProperty(navigator, "locks", { value: browserLocks(), configurable: true });
});

afterEach(() => {
	Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
});

// Two tabs switching branches at once failed with «failed to read descriptor: I/O error» in both.
test("a tab waits until the other tab's git calls on the repository are done", async () => {
	const [first, second] = [await openTab(), await openTab()];

	const checkout = call(first, "git.checkout", "/mnt/test/catalog");
	await settle();
	const read = call(second, "git.branch_info", "/mnt/test/catalog");
	await settle();
	expect(postedCommands()).toEqual(["checkout"]);

	answer(0);
	await checkout;
	await settle();
	expect(postedCommands()).toEqual(["checkout", "branch_info"]);

	answer(1);
	await read;
});

test("calls of one tab run together", async () => {
	const tab = await openTab();

	const status = call(tab, "git.status", "/mnt/test/catalog");
	const fetch = call(tab, "git.fetch", "/mnt/test/catalog");
	await settle();
	expect(postedCommands()).toEqual(["status", "fetch"]);

	answer(0);
	answer(1);
	await Promise.all([status, fetch]);
});

test("another repository does not wait", async () => {
	const [first, second] = [await openTab(), await openTab()];

	const checkout = call(first, "git.checkout", "/mnt/test/catalog");
	await settle();
	const other = call(second, "git.status", "/mnt/test/other");
	await settle();
	expect(postedCommands()).toEqual(["checkout", "status"]);

	[0, 1].forEach(answer);
	await Promise.all([checkout, other]);
});
