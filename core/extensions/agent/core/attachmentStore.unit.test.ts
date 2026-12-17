import "@core/utils/asyncUtils";
import { AgentAttachmentStore } from "./attachmentStore";

const createFileStore = () => {
	const files = new Map<string, string | Buffer>();
	return {
		files,
		writeFile: jest.fn(async (path: string, content: string | Buffer) => {
			files.set(path, content);
		}),
		readFile: jest.fn(async (path: string) => {
			const content = files.get(path);
			return typeof content === "string" ? content : null;
		}),
		readBinary: jest.fn(async (path: string) => {
			const content = files.get(path);
			return Buffer.isBuffer(content) ? content : null;
		}),
		exists: jest.fn(async (path: string) => files.has(path)),
		deletePath: jest.fn(async (path: string) => {
			for (const key of [...files.keys()]) if (key === path || key.startsWith(`${path}/`)) files.delete(key);
		}),
		movePath: jest.fn(async (from: string, to: string) => {
			for (const [key, value] of [...files.entries()]) {
				if (key === from) {
					files.delete(key);
					files.set(to, value);
				} else if (key.startsWith(`${from}/`)) {
					files.delete(key);
					files.set(`${to}${key.slice(from.length)}`, value);
				}
			}
		}),
		copyPath: jest.fn(async (from: string, to: string) => {
			const value = files.get(from);
			if (value !== undefined) files.set(to, value);
		}),
	};
};

const ID_DIR = /^sessions\/sess-1\/files\/[A-Za-z0-9]{12}\//;
const text = (name: string) => ({
	name,
	mime: "text/plain",
	size: 5,
	content: Buffer.from("hello").toString("base64"),
});

describe("AgentAttachmentStore", () => {
	test("stores original bytes raw under its own directory", async () => {
		const fileStore = createFileStore();
		const store = new AgentAttachmentStore(fileStore as never);
		const bytes = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3]);
		const [saved] = await store.put("sess-1", [
			{ name: "doc.pdf", mime: "application/pdf", size: bytes.byteLength, content: bytes },
		]);

		expect(saved.originalFilename).toBe("doc.pdf");
		expect(saved.storagePath).toMatch(ID_DIR);
		expect(saved.storagePath.endsWith("/doc.pdf")).toBe(true);
		expect(fileStore.files.get(saved.storagePath)).toEqual(Buffer.from(bytes));
		expect(await store.read("sess-1", saved.storagePath)).toEqual({ filename: "doc.pdf", bytes });
	});

	test("decodes base64 input once and stores the bytes", async () => {
		const fileStore = createFileStore();
		const store = new AgentAttachmentStore(fileStore as never);
		const bytes = Uint8Array.from([0, 1, 2, 255]);
		const [saved] = await store.put("sess-1", [
			{
				name: "download.bin",
				mime: "application/octet-stream",
				size: bytes.byteLength,
				content: Buffer.from(bytes).toString("base64"),
			},
		]);

		expect(fileStore.files.get(saved.storagePath)).toEqual(Buffer.from(bytes));
		expect(await store.read("sess-1", saved.storagePath)).toEqual({ filename: "download.bin", bytes });
	});

	test("keeps colliding names apart and keeps the name", async () => {
		const store = new AgentAttachmentStore(createFileStore() as never);
		const [[first], [second]] = await Promise.all([
			store.put("sess-1", [text("notes.txt")]),
			store.put("sess-1", [text("notes.txt")]),
		]);
		expect(first.storagePath).not.toBe(second.storagePath);
		expect(second.originalFilename).toBe("notes.txt");
	});

	test("accepts a webm recording", async () => {
		const store = new AgentAttachmentStore(createFileStore() as never);
		const [saved] = await store.put("sess-1", [{ ...text("recording.webm"), mime: "audio/webm" }]);
		expect(saved.originalFilename).toBe("recording.webm");
	});

	test("keeps a name the model cannot retype exactly", async () => {
		const store = new AgentAttachmentStore(createFileStore() as never);
		const name = "Снимок экрана 2026-10-02 в 2.50.20 PM.png";
		const [saved] = await store.put("sess-1", [{ ...text(name), mime: "image/png" }]);
		expect((await store.read("sess-1", saved.storagePath))?.filename).toBe(name);
	});

	test("reads back a name with consecutive dots", async () => {
		const store = new AgentAttachmentStore(createFileStore() as never);
		const [saved] = await store.put("sess-1", [{ ...text("report...final.pdf"), mime: "application/pdf" }]);
		expect((await store.read("sess-1", saved.storagePath))?.filename).toBe("report...final.pdf");
	});

	test("reads attachments stored as base64 before the raw format", async () => {
		const fileStore = createFileStore();
		const store = new AgentAttachmentStore(fileStore as never);
		const bytes = Uint8Array.from([1, 2, 3]);
		fileStore.files.set("sessions/sess-1/attachments/Отчёт (1).pdf", Buffer.from(bytes).toString("base64"));
		fileStore.files.set("sessions/sess-1/attachments/abc/a.pdf", Buffer.from(bytes).toString("base64"));

		expect(await store.read("sess-1", "sessions/sess-1/attachments/Отчёт (1).pdf")).toEqual({
			filename: "Отчёт (1).pdf",
			bytes,
		});
		expect(await store.read("sess-1", "sessions/sess-1/attachments/abc/a.pdf")).toEqual({
			filename: "a.pdf",
			bytes,
		});
	});

	test("refuses a storage path outside the session", async () => {
		const fileStore = createFileStore();
		const store = new AgentAttachmentStore(fileStore as never);
		fileStore.files.set("sessions/other/files/x/secret.txt", Buffer.from("secret"));
		await expect(store.read("sess-1", "sessions/other/files/x/secret.txt")).rejects.toThrow();
		await expect(store.read("sess-1", "sessions/sess-1/files/../../other/files/x/secret.txt")).rejects.toThrow();
		await expect(
			store.read("sess-1", "sessions\\sess-1\\files\\..\\..\\other\\files\\x\\secret.txt"),
		).rejects.toThrow();
	});

	test("removes directories written before a failed attachment", async () => {
		const fileStore = createFileStore();
		const store = new AgentAttachmentStore(fileStore as never);
		await expect(
			store.put("sess-1", [text("a.txt"), { ...text("b.exe"), mime: "application/octet-stream" }]),
		).rejects.toThrow();
		expect(fileStore.deletePath).toHaveBeenCalledWith(
			expect.stringMatching(/^sessions\/sess-1\/files\/[A-Za-z0-9]{12}$/),
		);
		expect(fileStore.files.size).toBe(0);
	});

	test("removes the directory of an attachment whose own write failed", async () => {
		const fileStore = createFileStore();
		let writes = 0;
		fileStore.writeFile.mockImplementation(async (path: string, content: string | Buffer) => {
			fileStore.files.set(path, content.slice(0, 2));
			if (++writes === 2) throw new Error("disk full");
		});
		const store = new AgentAttachmentStore(fileStore as never);
		await expect(store.put("sess-1", [text("a.txt"), text("b.txt")])).rejects.toThrow("disk full");
		expect(fileStore.deletePath).toHaveBeenCalledTimes(2);
		expect(fileStore.files.size).toBe(0);
	});

	test("returns null for a missing file", async () => {
		const store = new AgentAttachmentStore(createFileStore() as never);
		expect(await store.read("sess-1", "sessions/sess-1/files/7/a.txt")).toBeNull();
		expect(await store.read("sess-1", "sessions/sess-1/attachments/7/a.txt")).toBeNull();
	});

	test("accepts an attachment uploaded to this session only", async () => {
		const store = new AgentAttachmentStore(createFileStore() as never);
		const [saved] = await store.put("sess-1", [
			{ name: "a.png", mime: "image/png", size: 1, content: Uint8Array.from([1]) },
		]);

		await expect(store.resolveUploaded("sess-1", saved)).resolves.toEqual(saved);
		await expect(store.resolveUploaded("sess-2", saved)).rejects.toThrow("Attachment not found");
		await expect(
			store.resolveUploaded("sess-1", { ...saved, storagePath: "sessions/sess-1/files/missing/a.png" }),
		).rejects.toThrow("Attachment not found");
	});

	test("deletes an uploaded attachment with its directory", async () => {
		const fileStore = createFileStore();
		const store = new AgentAttachmentStore(fileStore as never);
		const [saved] = await store.put("sess-1", [
			{ name: "a.png", mime: "image/png", size: 1, content: Uint8Array.from([1]) },
		]);

		await store.delete("sess-1", saved.storagePath);

		expect(fileStore.deletePath).toHaveBeenCalledWith(saved.storagePath.replace(/\/a\.png$/, ""));
		expect(fileStore.files.has(saved.storagePath)).toBe(false);
		await expect(store.delete("sess-2", saved.storagePath)).rejects.toThrow("Attachment not found");
	});

	test("moves an unsent draft attachment to another session without reading bytes into memory", async () => {
		const fileStore = createFileStore();
		const store = new AgentAttachmentStore(fileStore as never);
		const [saved] = await store.put("sess-1", [{ ...text("voice.webm"), mime: "audio/webm" }]);
		const voice = { transcript: "hello", transcriptInMessage: false, peaks: [0.5], duration: 3 };

		const moved = await store.transfer("sess-1", "sess-2", { ...saved, voice });

		expect(moved).toEqual({
			...saved,
			voice,
			storagePath: expect.stringMatching(/^sessions\/sess-2\/files\/[A-Za-z0-9]{12}\/voice\.webm$/),
		});
		expect(fileStore.movePath).toHaveBeenCalledTimes(1);
		expect(fileStore.readBinary).not.toHaveBeenCalled();
		expect(fileStore.files.has(saved.storagePath)).toBe(false);
		expect(fileStore.files.has(moved.storagePath)).toBe(true);
	});

	test("copies an attachment when keepSource is true and ignores paths outside the source session", async () => {
		const fileStore = createFileStore();
		const store = new AgentAttachmentStore(fileStore as never);
		const [saved] = await store.put("sess-1", [text("doc.txt")]);

		const copied = await store.transfer("sess-1", "sess-2", saved, true);

		expect(copied?.storagePath).toMatch(/^sessions\/sess-2\/files\/[A-Za-z0-9]{12}\/doc\.txt$/);
		expect(fileStore.copyPath).toHaveBeenCalledTimes(1);
		expect(fileStore.files.has(saved.storagePath)).toBe(true);
		expect(fileStore.files.has(copied.storagePath)).toBe(true);
		expect(await store.transfer("sess-other", "sess-2", saved)).toBeNull();
	});

	test("refuses to move an attachment stored directly under the session files root", async () => {
		const fileStore = createFileStore();
		const store = new AgentAttachmentStore(fileStore as never);
		fileStore.files.set("sessions/sess-1/files/doc.txt", Buffer.from("hello"));

		const moved = await store.transfer("sess-1", "sess-2", {
			originalFilename: "doc.txt",
			storagePath: "sessions/sess-1/files/doc.txt",
			size: 5,
			mime: "text/plain",
		});

		expect(moved).toBeNull();
		expect(fileStore.movePath).not.toHaveBeenCalled();
	});
});
