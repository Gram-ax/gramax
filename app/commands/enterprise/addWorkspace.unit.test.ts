import Path from "@core/FileProvider/Path/Path";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import type UserSettings from "@ext/enterprise/types/UserSettings";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import addWorkspace from "./addWorkspace";

const userSettings = (toolsRepository?: string) =>
	({
		workspace: { id: "test", name: "test" },
		toolsRepository,
		source: { userEmail: "editor@test.com", userName: "Editor", token: "token" },
	}) as unknown as UserSettings;

const run = async (settings: UserSettings, existing: boolean) => {
	jest.spyOn(EnterpriseApi.prototype, "getToken").mockResolvedValue({ data: "token" });
	jest.spyOn(EnterpriseApi.prototype, "getUserSettings").mockResolvedValue({ data: settings });
	const create = jest.fn();
	const edit = jest.fn();
	const setAiData = jest.fn();
	const removeAiData = jest.fn();
	const path = "/workspaces/test";
	const config = YamlFileConfig.dummy<WorkspaceConfig>();

	Reflect.set(addWorkspace, "_app", {
		wm: {
			defaultPath: () => new Path("/workspaces/default"),
			workspaces: () => (existing ? [{ path, enterprise: { gesUrl: "https://ges.example" } }] : []),
			getWorkspaceConfig: () => ({ config }),
			setWorkspace: jest.fn(),
		},
		em: { getConfig: () => ({ gesUrl: "https://ges.example" }) },
		amp: { current: () => ({ setUser: jest.fn() }) },
	});
	Reflect.set(addWorkspace, "_commands", {
		workspace: { create: { do: create }, edit: { do: edit } },
		storage: { sourceData: { setSourceData: { do: jest.fn() } } },
		ai: { server: { setAiData: { do: setAiData }, removeAiData: { do: removeAiData } } },
	});

	await addWorkspace.do({ ctx: { cookie: null } as never, oneTimeCode: "code" });
	return {
		created: create.mock.calls[0]?.[0].config,
		edited: edit.mock.calls[0]?.[0].data,
		setAiData,
		removeAiData,
	};
};

describe("enterprise/addWorkspace", () => {
	afterEach(() => jest.restoreAllMocks());

	test("a new workspace keeps the tools repository GES assigned", async () => {
		const { created } = await run(userSettings("gramax-test/workspace-tools"), false);

		expect(created).toMatchObject({ path: "/workspaces/test", toolsRepository: "gramax-test/workspace-tools" });
	});

	test("signing in again overwrites the saved path, and clears it when GES no longer sets one", async () => {
		expect((await run(userSettings("gramax-test/other"), true)).edited.toolsRepository).toBe("gramax-test/other");

		const { edited } = await run(userSettings(undefined), true);
		expect(edited).toHaveProperty("toolsRepository", undefined);
	});

	test("the path comes from the top level of the user settings, never from the workspace", async () => {
		const settings = {
			...userSettings(undefined),
			workspace: { id: "test", name: "test", toolsRepository: "old/tools" },
		};

		const { created } = await run(settings as unknown as UserSettings, false);

		expect(created).toHaveProperty("toolsRepository", undefined);
	});

	test("an editor signing in gets the workspace AI server saved", async () => {
		const ai = { apiUrl: "https://ai.example", token: "ai-token", instanceName: "ai" };
		const settings = { ...userSettings(undefined), ai } as unknown as UserSettings;

		const { setAiData, removeAiData } = await run(settings, true);

		expect(setAiData).toHaveBeenCalledWith(expect.objectContaining({ workspacePath: "/workspaces/test", ...ai }));
		expect(removeAiData).not.toHaveBeenCalled();
	});

	test("a user GES sends no AI server to loses the one saved on an earlier sign-in", async () => {
		const { setAiData, removeAiData } = await run(userSettings(undefined), true);

		expect(removeAiData).toHaveBeenCalledWith(expect.objectContaining({ workspacePath: "/workspaces/test" }));
		expect(setAiData).not.toHaveBeenCalled();
	});

	test("a new workspace keeps the error check levels GES sent at sign-in", async () => {
		const settings = { ...userSettings(undefined), errorCheck: { title: "error" } } as UserSettings;

		expect((await run(settings, false)).created.errorCheck).toEqual({ title: "error" });
	});
});
