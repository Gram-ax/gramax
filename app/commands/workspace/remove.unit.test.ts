import NoActiveWorkspace from "@ext/workspace/error/NoActiveWorkspaceError";
import remove from "./remove";

// As WorkspaceManager on desktop, where no default workspace is created: removing the last one leaves none current.
const withWorkspaces = (paths: string[]) => {
	const workspaces = new Set(paths);
	let current: string | null = paths[0] ?? null;
	const wm = {
		removeWorkspace: jest.fn(async (path: string) => {
			workspaces.delete(path);
			current = workspaces.values().next().value ?? null;
		}),
		maybeCurrent: () => (current ? { path: () => current } : null),
		current: () => {
			if (!current) throw new NoActiveWorkspace();
			return { path: () => current };
		},
	};
	Reflect.set(remove, "_app", { wm, settings: { resolveServices: () => ({}) } });
	return wm;
};

describe("workspace/remove", () => {
	test("removes the last workspace", async () => {
		const wm = withWorkspaces(["/only"]);

		await expect(remove.do({ ctx: null, id: "/only" })).resolves.toBeUndefined();

		expect(wm.removeWorkspace).toHaveBeenCalledWith("/only");
	});

	test("removes one of several workspaces", async () => {
		const wm = withWorkspaces(["/first", "/second"]);

		await expect(remove.do({ ctx: null, id: "/first" })).resolves.toBeUndefined();

		expect(wm.removeWorkspace).toHaveBeenCalledWith("/first");
	});
});
