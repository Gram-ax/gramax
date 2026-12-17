import type { Page } from "@playwright/test";
import { readToolsCloneState } from "./toolsCloneState";

jest.mock("./toolsApp", () => ({ TOOLS_FOLDER: ".workspace/tools" }));

const counts = { clone: 0 };
const getChanges = jest.fn(async () => [{ path: { value: "article.md" } }]);
const upgrade = jest.fn(() => ({ repo: { gvc: { getChanges } } }));
const getAllCatalogs = jest.fn(() => new Map([["tools", { upgrade }]]));
const workspace = { path: () => "/mnt/test", getAllCatalogs };
const getDirectoryHandle = jest.fn();
const getDirectory = jest.fn();
const directory = {
	getDirectoryHandle,
	async *entries() {
		yield ["index.lock", { kind: "file" }];
	},
};
type SnapshotReader = (args: { folder: string; catalogName: string }) => Promise<unknown>;
const page = {
	evaluate: (read: SnapshotReader, args: { folder: string; catalogName: string }) => read(args),
} as unknown as Page;

beforeEach(() => {
	jest.useFakeTimers();
	counts.clone = 0;
	jest.clearAllMocks();
	getChanges.mockResolvedValue([{ path: { value: "article.md" } }]);
	upgrade.mockReturnValue({ repo: { gvc: { getChanges } } });
	getAllCatalogs.mockReturnValue(new Map([["tools", { upgrade }]]));
	getDirectoryHandle.mockResolvedValue(directory);
	getDirectory.mockResolvedValue(directory);
	Object.defineProperty(navigator, "storage", { configurable: true, value: { getDirectory } });
	Object.defineProperty(window, "app", { configurable: true, value: { wm: { current: () => workspace } } });
	Object.defineProperty(window, "appBusy", { configurable: true, value: () => ({ counts }) });
});

afterEach(() => {
	jest.clearAllTimers();
	jest.useRealTimers();
	Reflect.deleteProperty(window, "app");
	Reflect.deleteProperty(window, "appBusy");
	Reflect.deleteProperty(navigator, "storage");
});

test("a running clone is reported without opening the folder or the catalog", async () => {
	counts.clone = 1;

	expect(await readToolsCloneState(page, "tools")).toContain("Git state skipped during cloning");
	expect(getDirectory).not.toHaveBeenCalled();
	expect(getAllCatalogs).not.toHaveBeenCalled();
	expect(getChanges).not.toHaveBeenCalled();
});

test("a clone that starts during the filesystem snapshot prevents the Git read", async () => {
	getDirectory.mockImplementationOnce(async () => {
		counts.clone = 1;
		return directory;
	});

	expect(await readToolsCloneState(page, "tools")).toMatchObject({ changes: "skipped: clone in progress" });
	expect(getChanges).not.toHaveBeenCalled();
});

test("a loaded catalog still reports its locks and changed files", async () => {
	expect(await readToolsCloneState(page, "tools")).toEqual({
		locks: ["index.lock"],
		stashed: false,
		changes: ["article.md"],
		busy: '{"clone":0}',
	});
	expect(upgrade).toHaveBeenCalledWith("catalog");
	expect(getChanges).toHaveBeenCalledTimes(1);
});

test("an unloaded catalog is reported without forcing it to load", async () => {
	upgrade.mockReturnValue(null);

	expect(await readToolsCloneState(page, "tools")).toMatchObject({ changes: "unreadable: catalog is not loaded" });
	expect(upgrade).toHaveBeenCalledWith("catalog");
	expect(getChanges).not.toHaveBeenCalled();
});
