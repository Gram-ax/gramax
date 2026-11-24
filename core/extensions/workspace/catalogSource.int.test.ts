/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import { readCatalogSource } from "./catalogSource";

describe("readCatalogSource", () => {
	let root: string;

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "gx-catalog-source-"));
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	const initRepo = (name: string, remote?: string) => {
		const dir = join(root, name);
		mkdirSync(dir);
		execSync("git init -q", { cwd: dir });
		if (remote) execSync(`git remote add origin ${remote}`, { cwd: dir });
	};

	it("читает домен, группу и имя из git remote, не открывая workspace", async () => {
		initRepo("accountv2", "https://gitlab.example/ics/int/accountv2.git");

		await expect(readCatalogSource(new DiskFileProvider(root), "accountv2")).resolves.toEqual({
			sourceName: "gitlab.example",
			group: "ics/int",
			name: "accountv2",
		});
	});

	it("возвращает null для репозитория без remote и для папки без git", async () => {
		initRepo("local");
		mkdirSync(join(root, "plain"));
		const fp = new DiskFileProvider(root);

		await expect(readCatalogSource(fp, "local")).resolves.toBeNull();
		await expect(readCatalogSource(fp, "plain")).resolves.toBeNull();
	});
});
