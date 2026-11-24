import { Buffer as BufferPolyfill } from "buffer/";
import fs from "fs";
import Path from "../../Path/Path";
import DiskFileProvider from "../DiskFileProvider";

describe("DiskFileProvider читает текст", () => {
	const rootPath = `${__dirname}/rootPathRead`;
	const dfp = new DiskFileProvider(rootPath);
	const text = "﻿Привет, мир! 😀 𝄞 — ё";
	const writeBytes = (bytes: Uint8Array) => fs.writeFileSync(`${rootPath}/1.txt`, bytes);

	beforeEach(() => {
		fs.mkdirSync(rootPath);
	});
	afterEach(() => {
		fs.rmSync(rootPath, { recursive: true, force: true, maxRetries: 5 });
	});

	test("кириллицу, суррогатные пары и BOM без потерь", async () => {
		writeBytes(Buffer.from(text));

		const res = await dfp.read(new Path("/1.txt"));

		expect(res).toEqual(text);
		expect(res.charCodeAt(0)).toEqual(0xfeff);
	});

	test("так же, как полифилл buffer в браузере", async () => {
		const bytes = Buffer.from(text);
		writeBytes(bytes);

		expect(await dfp.read(new Path("/1.txt"))).toEqual(BufferPolyfill.from(bytes).toString());
	});

	test("битый UTF-8 так же, как нативный Buffer", async () => {
		const bytes = new Uint8Array([0x41, 0xe2, 0x82, 0x42, 0xff, 0xd0, 0x9f, 0xf0, 0x9f, 0x98]);
		writeBytes(bytes);

		expect(await dfp.read(new Path("/1.txt"))).toEqual(Buffer.from(bytes).toString());
	});
});
