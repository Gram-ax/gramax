import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import yaml from "js-yaml";
import { pinWorkspaceGesUrl } from "./pinWorkspaceGesUrl";

const OLD_GES_URL = "https://old-ges.example.test";
const GES_URL = "https://ges.example.test";

describe("pinWorkspaceGesUrl", () => {
	let root: string;
	const workspaceYaml = () => join(root, "workspace.yaml");

	const readWorkspace = (text: string) => {
		writeFileSync(workspaceYaml(), text);
		return YamlFileConfig.readFromFile<WorkspaceConfig>(
			new DiskFileProvider(new Path(root)),
			new Path("workspace.yaml"),
		);
	};

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "gx-pin-ges-url-"));
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	test("moves the workspace to the new GES address on disk and keeps the rest of its enterprise settings", async () => {
		const config = await readWorkspace(
			yaml.dump({ name: "Demo", enterprise: { gesUrl: OLD_GES_URL, lastUpdateDate: 42 } }),
		);

		await pinWorkspaceGesUrl(config, GES_URL);

		const onDisk = yaml.load(readFileSync(workspaceYaml(), "utf-8")) as WorkspaceConfig;
		expect(onDisk.name).toBe("Demo");
		expect(onDisk.enterprise).toEqual({ gesUrl: GES_URL, lastUpdateDate: 42 });
		expect(config.get("enterprise")).toEqual({ gesUrl: GES_URL, lastUpdateDate: 42 });
	});

	test("leaves the file untouched when the workspace already points at the GES address", async () => {
		const text = `# written by hand\nname: Demo\nenterprise:\n  gesUrl: ${GES_URL}\n  lastUpdateDate: 42\n`;
		const config = await readWorkspace(text);

		await pinWorkspaceGesUrl(config, GES_URL);

		expect(readFileSync(workspaceYaml(), "utf-8")).toBe(text);
	});
});
