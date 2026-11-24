import sessionAttachment from "./attachment";

const runAttachment = (storagePath: string, sessionId = "s1") => {
	const files: Record<string, string> = { "s1/abc/photo.png": "png-bytes" };
	Reflect.set(sessionAttachment, "_app", {
		agentManager: {
			sessions: { get: (id: string) => (id === "s1" ? {} : undefined) },
			attachments: {
				read: async (id: string, path: string) => {
					const content = files[`${id}/${path}`];
					return content == null ? null : { filename: "photo.png", bytes: Buffer.from(content) };
				},
			},
		},
	});
	return sessionAttachment.do({ sessionId, storagePath });
};

describe("agent/session/attachment command", () => {
	it("returns the raw bytes of a stored attachment", async () => {
		const result = await runAttachment("abc/photo.png");

		expect(Buffer.isBuffer(result)).toBe(true);
		expect(result.toString()).toBe("png-bytes");
	});

	it("throws for an unknown session", async () => {
		await expect(runAttachment("abc/photo.png", "missing")).rejects.toThrow("session_not_found");
	});

	it("throws for an unknown attachment", async () => {
		await expect(runAttachment("abc/other.png")).rejects.toThrow("attachment_not_found");
	});
});
