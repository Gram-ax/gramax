import MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import getMergeData from "./getMergeData";

const mount = (files: Record<string, unknown>, operations: Record<string, unknown> = {}) => {
	const repo = {
		conflictManifest: { read: jest.fn(async () => ({ files, operations })), unreadable: false },
		getState: jest.fn(async () => ({ inner: { value: "default" }, stashRestored: false })),
		storage: {},
	};
	const workspace = {
		getContextlessCatalog: jest.fn(async () => ({ repo })),
		getFileStructure: jest.fn(() => ({})),
	};
	Reflect.set(getMergeData, "_app", { wm: { current: () => workspace } });
	return repo;
};

// Every conflict shown inside an article leaves the repository state at `default`: the operation is
// deferred into the manifest. A reload that asks only the state is told the catalog is fine, so the
// warning never comes back and the handler goes on to pull.
test("reports the conflict a reload would otherwise never hear about", async () => {
	mount({ "article.md": { path: "article.md", properties: [], unresolvedCount: 2 } });

	await expect(getMergeData.do({ catalogName: "catalog" })).resolves.toEqual({
		caller: MergeConflictCaller.Sync,
		deferred: true,
		mergeFiles: [],
		ok: false,
		reverseMerge: undefined,
	});
});

test("reports an operation whose conflicts are all answered but which still holds its stash", async () => {
	mount({}, { "operation-1": { kind: "stash" } });

	await expect(getMergeData.do({ catalogName: "catalog" })).resolves.toMatchObject({ ok: false });
});

test("says the catalog is fine when the manifest holds nothing", async () => {
	mount({});

	await expect(getMergeData.do({ catalogName: "catalog" })).resolves.toEqual({ ok: true, stashRestored: false });
});
