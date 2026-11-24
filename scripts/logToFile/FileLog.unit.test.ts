import fs from "fs";
import os from "os";
import path from "path";
import { gunzipSync } from "zlib";
import FileLog, { readFileLogOptions } from "./FileLog.mjs";

const line = (i: number) => `line ${String(i).padStart(4, "0")} ${"x".repeat(90)}\n`;

describe("FileLog", () => {
	let dir: string;
	let filePath: string;

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), "filelog-"));
		filePath = path.join(dir, "docportal.log");
	});

	afterEach(() => {
		fs.rmSync(dir, { recursive: true, force: true });
	});

	const readArchive = (index: number) =>
		gunzipSync(fs.readFileSync(path.join(dir, `docportal${index}.log.gz`))).toString();

	test("keeps maxFiles - 1 gzip archives, newest first, without losing lines", async () => {
		const log = new FileLog({ filePath, maxSizeBytes: 1000, maxFiles: 4 });
		for (let i = 0; i < 50; i++) log.write(line(i));
		await log.flush();
		log.close();

		expect(fs.readdirSync(dir).sort()).toEqual(
			["docportal.log", "docportal1.log.gz", "docportal2.log.gz", "docportal3.log.gz"].sort(),
		);

		const kept = [readArchive(3), readArchive(2), readArchive(1), fs.readFileSync(filePath, "utf8")].join("");
		const lines = kept.trimEnd().split("\n");
		expect(lines.at(-1)).toBe(line(49).trimEnd());
		expect(lines).toEqual(lines.map((_, idx) => line(50 - lines.length + idx).trimEnd()));
	});

	test("appends to the existing live file after restart", () => {
		const first = new FileLog({ filePath, maxSizeBytes: 10_000, maxFiles: 4 });
		first.write(line(0));
		first.close();

		const second = new FileLog({ filePath, maxSizeBytes: 10_000, maxFiles: 4 });
		second.write(line(1));
		second.close();

		expect(fs.readFileSync(filePath, "utf8")).toBe(line(0) + line(1));
	});

	test("archives a file left mid-rotation by a crash", async () => {
		fs.writeFileSync(`${filePath}.rotating-1`, line(0));

		const log = new FileLog({ filePath, maxSizeBytes: 10_000, maxFiles: 4 });
		await log.flush();
		log.close();

		expect(readArchive(1)).toBe(line(0));
		expect(fs.existsSync(`${filePath}.rotating-1`)).toBe(false);
	});

	test("readFileLogOptions applies defaults and rejects invalid limits", () => {
		expect(readFileLogOptions({ LOG_FILE_PATH: filePath })).toEqual({
			filePath,
			maxSizeBytes: 50 * 1024 * 1024,
			maxFiles: 100,
		});
		expect(() => readFileLogOptions({})).toThrow();
		expect(() => readFileLogOptions({ LOG_FILE_PATH: filePath, LOG_FILE_MAX_FILES: "1" })).toThrow();
		expect(() => readFileLogOptions({ LOG_FILE_PATH: filePath, LOG_FILE_MAX_SIZE_MB: "0" })).toThrow();
	});
});
