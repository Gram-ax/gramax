import { PendingSelfWrites } from "@ext/Watchers/PendingSelfWrites";
import fs from "fs";
import Path from "../../Path/Path";
import DiskFileProvider from "../DiskFileProvider";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "tauri",
}));

jest.mock("@core/FileProvider/DiskFileProvider/DFPIntermediateCommands", () => ({
	...jest.requireActual("@core/FileProvider/DiskFileProvider/DFPIntermediateCommands"),
	moveToTrash: jest.fn(async (absolutePath: string) =>
		jest.requireActual("fs").rmSync(absolutePath, { recursive: true, force: true }),
	),
}));

describe("DiskFileProvider on desktop", () => {
	const rootPath = `${__dirname}/trashRootPath`;
	const dfp = new DiskFileProvider(rootPath);

	beforeEach(() => {
		PendingSelfWrites.clearAll();
		fs.mkdirSync(`${rootPath}/folder`, { recursive: true });
		fs.writeFileSync(`${rootPath}/folder/1.md`, "content");
	});

	afterEach(() => {
		fs.rmSync(rootPath, { recursive: true, force: true, maxRetries: 5 });
	});

	test("a file moved to the trash is the app's own change for the watcher", async () => {
		await dfp.delete(new Path("folder/1.md"), true);

		expect(fs.existsSync(`${rootPath}/folder/1.md`)).toBe(false);
		expect(PendingSelfWrites.covers(`${rootPath}/folder/1.md`)).toBe(true);
	});

	test("a file moved to the trash is reported to the delete listeners", async () => {
		const deleted: string[] = [];
		const token = DiskFileProvider.events.on("delete", ({ path }) => void deleted.push(path.value));

		await dfp.delete(new Path("folder/1.md"), true);
		DiskFileProvider.events.off(token);

		expect(deleted).toEqual(["folder/1.md"]);
	});
});
