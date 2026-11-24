import Path from "@core/FileProvider/Path/Path";
import installationId from "@core/Resource/installationId";
import fs from "fs";
import os from "os";
import path from "path";

describe("The installation id", () => {
	test("is kept in the data folder and stays the same", async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), "installation-"));
		const id = await installationId(new Path(root));

		expect(id).toMatch(/^[\w-]{8,}$/);
		expect(fs.readFileSync(path.join(root, ".storage/installation-id"), "utf8")).toBe(id);
		expect(await installationId(new Path(root))).toBe(id);
		fs.rmSync(root, { recursive: true, force: true });
	});

	test("is one for two backends that start at once, as restored tabs do", async () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), "installation-"));
		let held = Promise.resolve();
		const locks = {
			request: <T>(_: string, run: () => Promise<T>) => {
				const result = held.then(run);
				held = result.then(
					() => undefined,
					() => undefined,
				);
				return result;
			},
		};
		Object.defineProperty(globalThis, "navigator", { value: { locks }, configurable: true });
		// The second one writes its id only after the first has written and read its own back.
		const backend = (writeDelay: number): typeof installationId => {
			let fresh: typeof installationId;
			jest.isolateModules(() => {
				const { prototype } = require("@core/FileProvider/DiskFileProvider/DiskFileProvider").default;
				const write = prototype.write;
				jest.spyOn(prototype, "write").mockImplementation(async function (this: unknown, ...args: unknown[]) {
					await new Promise((resolve) => setTimeout(resolve, writeDelay));
					return write.apply(this, args);
				});
				fresh = require("@core/Resource/installationId").default;
			});
			return fresh;
		};

		const [a, b] = await Promise.all([backend(0)(new Path(root)), backend(50)(new Path(root))]);

		expect(a).toBe(b);
		delete (globalThis as { navigator?: unknown }).navigator;
		fs.rmSync(root, { recursive: true, force: true });
	});

	test("differs between two data folders", async () => {
		const a = fs.mkdtempSync(path.join(os.tmpdir(), "installation-"));
		const b = fs.mkdtempSync(path.join(os.tmpdir(), "installation-"));

		expect(await installationId(new Path(a))).not.toBe(await installationId(new Path(b)));
		for (const dir of [a, b]) fs.rmSync(dir, { recursive: true, force: true });
	});
});
