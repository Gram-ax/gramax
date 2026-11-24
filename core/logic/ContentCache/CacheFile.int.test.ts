import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { type CacheEntry, CacheFile } from "./CacheFile";

const entry = (value: unknown): CacheEntry<unknown> => ({
	value,
	dependencies: [{ kind: "article", key: "docs/main.md", fingerprint: "m1" }],
});

describe("CacheFile", () => {
	let root: string;
	let file: CacheFile;
	const onDisk = () => join(root, "cache", "docs.json");

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "gx-cache-file-"));
		file = new CacheFile(MountFileProvider.fromDefault(new Path(root)), new Path("cache/docs.json"));
	});

	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});

	test("reads back what it wrote over an older file", async () => {
		const value = { rootId: "r", ids: ["a", "b"], entries: [{ text: "Главная", order: 0, isTitle: true }] };
		await file.write("v1", new Map([["main", entry("old")]]));
		await file.write("v1", new Map([["main", entry(value)]]));

		expect(await file.read("v1")).toEqual(new Map([["main", entry(value)]]));
	});

	test("lands the last of two writes that came together, and leaves no draft behind", async () => {
		await Promise.all([
			file.write("v1", new Map([["main", entry("first")]])),
			file.write("v1", new Map([["main", entry("second")]])),
		]);

		expect(await file.read("v1")).toEqual(new Map([["main", entry("second")]]));
		expect(readdirSync(join(root, "cache"))).toEqual(["docs.json"]);
	});

	test("takes its draft away when it could not put it in place", async () => {
		const disk = MountFileProvider.fromDefault(new Path(root));
		const failingMove = new Proxy(disk, {
			get: (target, key) => {
				if (key === "move") return async () => Promise.reject(new Error("rename failed"));
				const member = Reflect.get(target, key);
				return typeof member === "function" ? member.bind(target) : member;
			},
		});
		const failing = new CacheFile(failingMove, new Path("cache/docs.json"));

		await expect(failing.write("v1", new Map([["main", entry("parsed")]]))).rejects.toThrow("rename failed");
		expect(readdirSync(join(root, "cache"))).toEqual([]);
	});

	test("reads a file that is not there as an empty cache", async () => {
		expect(await file.read("v1")).toEqual(new Map());
	});

	test("reads a file of another recipe as an empty cache", async () => {
		await file.write("v1", new Map([["main", entry("parsed")]]));

		expect(await file.read("v2")).toEqual(new Map());
	});

	test("reads a damaged file as an empty cache", async () => {
		await file.write("v1", new Map([["main", entry("parsed")]]));
		writeFileSync(onDisk(), readFileSync(onDisk(), "utf8").replace("parsed", "parsee"));

		expect(await file.read("v1")).toEqual(new Map());
	});

	test("reads a file cut short as an empty cache", async () => {
		await file.write("v1", new Map([["main", entry("parsed")]]));
		const text = readFileSync(onDisk(), "utf8");
		writeFileSync(onDisk(), text.slice(0, text.length - 10));

		expect(await file.read("v1")).toEqual(new Map());
	});

	test("reads a file of another format as an empty cache", async () => {
		await file.write("v1", new Map());
		const text = readFileSync(onDisk(), "utf8");
		const body = text.slice(text.indexOf("\n") + 1).replace('"format":1', '"format":0');
		const { XxHash } = jest.requireActual("@core/Hash/Hasher");
		writeFileSync(onDisk(), `${XxHash.xxhash.h64ToString(body)}\n${body}`);

		expect(await file.read("v1")).toEqual(new Map());
	});
});
