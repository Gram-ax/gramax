import type { AgentEvent } from "../../core/events";
import { AgentFileHandler, type FileHandle, type ResourceRef } from "./agentFileHandler";

const resource = (resourceName: string): ResourceRef => ({
	kind: "resource",
	catalogName: "docs",
	articleItemPath: "guides/setup",
	resourceName,
});
const REPORT = resource("Отчёт — итог (финал).txt");
const stored = (originalFilename: string) => ({
	originalFilename,
	storagePath: `sessions/s1/attachments/${originalFilename}`,
	size: 1,
	mime: "text/plain",
});

const toolResult = (files: FileHandle[]): AgentEvent => ({
	type: "tool_result",
	turnId: "t1",
	ts: 1,
	toolCallId: "c1",
	name: "read_catalog_item",
	content: "",
	contentPreview: "",
	fullLength: 0,
	isError: false,
	files,
});

describe("AgentFileHandler", () => {
	test("gives a file of an article the same number every time", () => {
		const handles = new AgentFileHandler();
		expect(handles.issue(REPORT)).toBe("@resources/r1");
		expect(handles.issue(resource("b.png"))).toBe("@resources/r2");
		expect(handles.issue(REPORT)).toBe("@resources/r1");
	});

	test("gives a file the same number whichever item of its folder it is reached through", () => {
		const handles = new AgentFileHandler();
		const throughSection = { ...REPORT, articleItemPath: "guides/" };
		const throughRelativePath = {
			...REPORT,
			articleItemPath: "other/page",
			resourceName: `../guides/${REPORT.resourceName}`,
		};
		expect(handles.issue(throughSection)).toBe("@resources/r1");
		expect(handles.issue(REPORT)).toBe("@resources/r1");
		expect(handles.issue(throughRelativePath)).toBe("@resources/r1");
		expect(handles.issue({ ...REPORT, articleItemPath: "other/page" })).toBe("@resources/r2");
	});

	test("never reuses the number of an attachment added while a tool was running", () => {
		const handles = new AgentFileHandler();
		handles.issue({
			kind: "attachment",
			storagePath: "sessions/s1/attachments/x/response.pdf",
			filename: "response.pdf",
		});
		expect(handles.attach(stored("upload.pdf")).handle).toBe("a2");
		handles.takeIssued("@attachments/a1");
		expect(handles.attach(stored("next.pdf")).handle).toBe("a3");
		expect(handles.find("@attachments/a2")).toEqual(expect.objectContaining({ filename: "upload.pdf" }));
	});

	test("numbers attachments and files of articles separately", () => {
		const handles = new AgentFileHandler();
		expect(handles.attach(stored("a.pdf")).handle).toBe("a1");
		expect(handles.issue(REPORT)).toBe("@resources/r1");
		expect(handles.attach(stored("b.pdf")).handle).toBe("a2");
	});

	test("resolves a number to its file and refuses an unknown one", () => {
		const handles = new AgentFileHandler();
		handles.issue(REPORT);
		expect(handles.resolve(" @resources/r1 ")).toEqual(REPORT);
		expect(() => handles.resolve("@resources/r2")).toThrow("@resources/r2");
		expect(handles.find("@resources/r1/extra")).toBeNull();
	});

	test("refuses a number under the other prefix and names the right address", () => {
		const handles = new AgentFileHandler();
		handles.attach(stored("a.pdf"));
		expect(() => handles.resolve("@resources/a1")).toThrow("@attachments/a1");
		expect(handles.find("@resources/a1")).toBeNull();
	});

	test("hands out newly issued numbers once", () => {
		const handles = new AgentFileHandler();
		handles.issue(REPORT);
		expect(handles.takeIssued("[a](@resources/r1)")).toEqual([{ handle: "r1", target: REPORT }]);
		expect(handles.takeIssued("[a](@resources/r1)")).toBeUndefined();
	});

	test("forgets numbers the agent was not shown and reuses them", () => {
		const handles = AgentFileHandler.fromEvents([toolResult([{ handle: "r1", target: REPORT }])]);
		handles.issue(resource("b.png"));
		handles.issue(resource("c.png"));
		handles.issue(resource("d.png"));
		expect(handles.takeIssued("![](@resources/r3)")).toEqual([{ handle: "r3", target: resource("c.png") }]);
		expect(handles.find("@resources/r1")).toEqual(REPORT);
		expect(handles.find("@resources/r2")).toBeNull();
		expect(handles.find("@resources/r4")).toBeNull();
		expect(handles.issue(resource("e.png"))).toBe("@resources/r4");
		expect(handles.takeIssued("nothing")).toBeUndefined();
		expect(handles.issue(resource("f.png"))).toBe("@resources/r4");
	});

	test("rebuilds attachments and files of articles from session events", () => {
		const attachment = { ...stored("Отчёт (1).pdf"), handle: "a2" };
		const handles = AgentFileHandler.fromEvents([
			{ type: "user_message", turnId: "t0", ts: 0, content: "", attachments: [attachment] },
			toolResult([{ handle: "r4", target: REPORT }]),
		]);
		expect(handles.find("@attachments/a2")).toEqual({
			kind: "attachment",
			storagePath: attachment.storagePath,
			filename: "Отчёт (1).pdf",
		});
		expect(handles.issue(REPORT)).toBe("@resources/r4");
		expect(handles.issue(resource("b.png"))).toBe("@resources/r5");
		expect(handles.attach(stored("c.pdf")).handle).toBe("a3");
	});

	test("lists the real names of the numbers found in a text", () => {
		const handles = new AgentFileHandler();
		handles.issue(REPORT);
		handles.attach(stored("Скан (2).pdf"));
		expect(handles.listIn("[a](@resources/r1) ![](@resources/r1) [b](@resources/r7) [c](@attachments/a1)")).toEqual(
			[
				{ itemPath: "@resources/r1", originalFilename: "Отчёт — итог (финал).txt" },
				{ itemPath: "@attachments/a1", originalFilename: "Скан (2).pdf" },
			],
		);
	});
});

describe("AgentFileHandler.adoptLegacyAttachments", () => {
	const legacyMessage = (turnId: string, names: string[]): AgentEvent => ({
		type: "user_message",
		turnId,
		ts: 0,
		content: "",
		attachments: names.map(stored),
	});

	test("numbers attachments stored by name before numbers, in chat order", () => {
		const events = AgentFileHandler.adoptLegacyAttachments([
			legacyMessage("t1", ["Отчёт (1).pdf", "b.txt"]),
			legacyMessage("t2", ["c.txt"]),
		]);
		const handles = events.flatMap((event) =>
			event.type === "user_message" ? (event.attachments ?? []).map((a) => "handle" in a && a.handle) : [],
		);
		expect(handles).toEqual(["a1", "a2", "a3"]);
		expect(AgentFileHandler.fromEvents(events).find("@attachments/a1")).toMatchObject({
			filename: "Отчёт (1).pdf",
		});
	});

	test("gives the same numbers on every load", () => {
		const events = [legacyMessage("t1", ["a.txt", "b.txt"])];
		expect(AgentFileHandler.adoptLegacyAttachments(events)).toEqual(
			AgentFileHandler.adoptLegacyAttachments(events),
		);
	});

	test("keeps numbers already given and continues after them", () => {
		const numbered: AgentEvent = {
			type: "user_message",
			turnId: "t1",
			ts: 0,
			content: "",
			attachments: [{ ...stored("a.txt"), handle: "a1" }],
		};
		const [, adopted] = AgentFileHandler.adoptLegacyAttachments([numbered, legacyMessage("t2", ["b.txt"])]);
		expect(adopted).toMatchObject({ attachments: [{ handle: "a2" }] });
	});

	test("gives a compacted copy of a message the number of its original", () => {
		const original = legacyMessage("t1", ["a.txt"]);
		const [, compacted] = AgentFileHandler.adoptLegacyAttachments([
			original,
			{
				type: "context_compacted",
				turnId: "t2",
				ts: 1,
				summary: "",
				tailUserMessages: [original as Extract<AgentEvent, { type: "user_message" }>],
			},
		]);
		expect(compacted).toMatchObject({ tailUserMessages: [{ attachments: [{ handle: "a1" }] }] });
	});
});
