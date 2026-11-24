/** @jest-environment node */
import saveSections from "@app/commands/enterpriseCloud/saveSections";
import { UNCATEGORIZED_ID } from "@components/HomePage/utils/homeLayoutTypes";

const mockSaveWorkspaceLayout = jest.fn();

jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => ({ saveWorkspaceLayout: mockSaveWorkspaceLayout })),
}));

const sections = [{ id: UNCATEGORIZED_ID, items: [{ type: "catalog" as const, name: "visible" }] }];

const setup = (workspaceConfig: object) => {
	const saveLocalSections = jest.fn();
	// biome-ignore lint/style/useNamingConvention: Command keeps its app and commands in private _app/_commands fields
	const command = saveSections as unknown as { _app: unknown; _commands: unknown };
	command._app = {
		wm: {
			current: () => ({ path: () => "/mnt/cloud" }),
			getWorkspaceConfig: () => ({ config: { inner: () => workspaceConfig } }),
		},
		conf: { isReadOnly: false },
	};
	command._commands = { workspace: { saveSections: { do: saveLocalSections } } };
	return { saveLocalSections };
};

const cloudConfig = {
	name: "Cloud",
	enterpriseCloud: { url: "https://org01.cloud.test" },
	layout: {
		items: [
			{ type: "catalog", name: "visible" },
			{ type: "catalog", name: "hidden" },
		],
	},
};

describe("enterpriseCloud/saveSections", () => {
	beforeEach(() => mockSaveWorkspaceLayout.mockReset());

	it("sends the merged layout to GES Cloud before saving it locally", async () => {
		const { saveLocalSections } = setup(cloudConfig);

		await saveSections.do({ sections, scope: "global" });

		expect(mockSaveWorkspaceLayout).toHaveBeenCalledWith("global", [
			{ type: "catalog", name: "visible" },
			{ type: "catalog", name: "hidden" },
		]);
		expect(saveLocalSections).toHaveBeenCalledWith({ sections, scope: "global" });
		expect(mockSaveWorkspaceLayout.mock.invocationCallOrder[0]).toBeLessThan(
			saveLocalSections.mock.invocationCallOrder[0],
		);
	});

	it("keeps the local layout untouched when GES Cloud rejects the save", async () => {
		const { saveLocalSections } = setup(cloudConfig);
		mockSaveWorkspaceLayout.mockRejectedValue(new Error("forbidden"));

		await expect(saveSections.do({ sections, scope: "personal" })).rejects.toThrow("forbidden");

		expect(saveLocalSections).not.toHaveBeenCalled();
	});

	it("refuses to save for a workspace that is not a GES Cloud one", async () => {
		const { saveLocalSections } = setup({ name: "Local" });

		await expect(saveSections.do({ sections, scope: "global" })).rejects.toThrow();

		expect(mockSaveWorkspaceLayout).not.toHaveBeenCalled();
		expect(saveLocalSections).not.toHaveBeenCalled();
	});
});
