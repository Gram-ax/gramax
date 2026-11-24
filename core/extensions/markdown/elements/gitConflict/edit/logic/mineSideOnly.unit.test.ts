import mineSideOnly from "@ext/markdown/elements/gitConflict/edit/logic/mineSideOnly";

const paragraph = (text: string) => ({ content: [{ text, type: "text" }], type: "paragraph" });

const side = (kind: "mine" | "incoming", text: string) => ({
	attrs: { kind },
	content: [paragraph(text)],
	type: kind === "mine" ? "gitConflictMineSide" : "gitConflictIncomingSide",
});

const conflict = {
	attrs: { resolution: null },
	content: [side("mine", "Mine"), side("incoming", "Incoming")],
	type: "gitConflict",
};

test("replaces a conflict with the reader's own version of it", () => {
	const doc = { content: [paragraph("Before"), conflict, paragraph("After")], type: "doc" };

	expect(mineSideOnly(doc)[0]).toEqual({
		content: [paragraph("Before"), paragraph("Mine"), paragraph("After")],
		type: "doc",
	});
});

test("reaches a conflict nested inside another block", () => {
	const doc = { content: [{ content: [conflict], type: "blockquote" }], type: "doc" };

	expect(mineSideOnly(doc)[0]).toEqual({
		content: [{ content: [paragraph("Mine")], type: "blockquote" }],
		type: "doc",
	});
});

test("drops a conflict whose own side is empty", () => {
	const empty = { ...conflict, content: [{ attrs: { kind: "mine" }, type: "gitConflictMineSide" }] };
	const doc = { content: [empty, paragraph("After")], type: "doc" };

	expect(mineSideOnly(doc)[0]).toEqual({ content: [paragraph("After")], type: "doc" });
});
