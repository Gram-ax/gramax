import rustCall from "@app/resolveModule/rustcall";
import { getCurrentWatcherId, watchWorkspace } from "@ext/workspace/workspaceWatcher";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "tauri",
}));
jest.mock("@app/resolveModule/rustcall");

type WatchArgs = { id?: number; scope?: { root: string } };
const mockRust = (impl: (command: string, args: WatchArgs) => Promise<unknown>) =>
	(rustCall as jest.Mock).mockImplementation(impl);

const deferred = <T>() => {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});
	return { promise, resolve };
};

describe("watchWorkspace", () => {
	beforeEach(() => (rustCall as jest.Mock).mockReset());

	test("the workspace requested last keeps its watcher even when an earlier watch starts slower", async () => {
		const slowStart = deferred<number>();
		const calls: string[] = [];
		mockRust(async (command, args) => {
			calls.push(`${command} ${args.scope?.root ?? args.id}`);
			if (command === "fs.watch_workspace") return args.scope?.root === "/slow" ? slowStart.promise : 2;
		});

		const first = watchWorkspace("/slow");
		const second = watchWorkspace("/fast");
		await Promise.resolve();
		slowStart.resolve(1);
		await Promise.all([first, second]);

		expect(calls).toEqual(["fs.watch_workspace /slow", "fs.unwatch_workspace 1", "fs.watch_workspace /fast"]);
		expect(getCurrentWatcherId()).toBe(2);
	});

	test("a failed start leaves no watcher id and does not block the next switch", async () => {
		mockRust(async (command, args) => {
			if (command !== "fs.watch_workspace") return;
			if (args.scope?.root === "/broken") throw new Error("watch failed");
			return 7;
		});

		await watchWorkspace("/broken");
		expect(getCurrentWatcherId()).toBeUndefined();

		await watchWorkspace("/ok");
		expect(getCurrentWatcherId()).toBe(7);
	});
});
