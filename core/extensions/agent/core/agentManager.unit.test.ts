import { getConfig } from "@app/config/AppConfig";
import { initBackendModules } from "@app/resolveModule/backend";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import AgentManager from "./agentManager";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(),
}));

beforeAll(initBackendModules);
afterEach(() => jest.restoreAllMocks());

test.each(["static", "cli", "docportal"] as const)(
	"initializes on %s with an agent content directory",
	async (environment) => {
		jest.mocked(getExecutingEnvironment).mockReturnValue(environment);
		jest.spyOn(DiskFileProvider.prototype, "exists").mockImplementation(async (path) => path.value === "agent");
		jest.spyOn(DiskFileProvider.prototype, "move").mockRejectedValue(
			new Error("Cannot move documentation content"),
		);

		const config = getConfig();
		await expect(
			AgentManager.create({ ...config, paths: { ...config.paths, data: new Path("catalog") } }),
		).resolves.toBeInstanceOf(AgentManager);
	},
);

test.each(["web", "tauri"] as const)("migrates the legacy agent directory in the %s editor", async (environment) => {
	jest.mocked(getExecutingEnvironment).mockReturnValue(environment);
	jest.spyOn(DiskFileProvider.prototype, "exists").mockImplementation(async (path) => path.value === "agent");
	const move = jest.spyOn(DiskFileProvider.prototype, "move").mockResolvedValue(undefined);

	await AgentManager.create(getConfig());

	expect(move).toHaveBeenCalledWith(new Path("agent"), new Path(".storage/.agent"));
});
