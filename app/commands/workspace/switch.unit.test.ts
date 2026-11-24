import applyWorkspaceServices from "@app/utils/applyWorkspaceServices";
import type { Workspace } from "@ext/workspace/Workspace";
import switchWorkspace from "./switch";

// biome-ignore lint/style/useNamingConvention: the marker jest needs to hand back an ES-module mock
jest.mock("@app/utils/applyWorkspaceServices", () => ({ __esModule: true, default: jest.fn() }));

const workspaceAt = (path: string) => ({ path: () => path }) as unknown as Workspace;

const switchFrom = async (current: Workspace | null, id: string) => {
	let active = current;
	const settings = {};
	const setWorkspace = jest.fn(async (path: string) => {
		active = workspaceAt(path);
	});
	Reflect.set(switchWorkspace, "_app", {
		settings,
		wm: { maybeCurrent: () => active, current: () => active, setWorkspace },
	});

	await switchWorkspace.do({ id });
	return { setWorkspace, settings, active };
};

describe("workspace/switch", () => {
	beforeEach(() => jest.clearAllMocks());

	test("to the current workspace keeps its instance and applies its services", async () => {
		const current = workspaceAt("/workspaces/ges");

		const { setWorkspace, settings, active } = await switchFrom(current, "/workspaces/ges");

		expect(setWorkspace).not.toHaveBeenCalled();
		expect(active).toBe(current);
		expect(applyWorkspaceServices).toHaveBeenCalledWith(settings, current);
	});

	test("to another workspace initialises it and applies its services", async () => {
		const { setWorkspace, settings, active } = await switchFrom(workspaceAt("/workspaces/own"), "/workspaces/ges");

		expect(setWorkspace).toHaveBeenCalledWith("/workspaces/ges");
		expect(applyWorkspaceServices).toHaveBeenCalledWith(settings, active);
		expect(active.path()).toBe("/workspaces/ges");
	});

	test("with no workspace open initialises the one asked for", async () => {
		const { setWorkspace } = await switchFrom(null, "/workspaces/ges");

		expect(setWorkspace).toHaveBeenCalledWith("/workspaces/ges");
	});
});
