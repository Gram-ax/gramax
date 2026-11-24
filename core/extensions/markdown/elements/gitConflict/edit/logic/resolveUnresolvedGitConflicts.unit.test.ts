import resolveUnresolvedGitConflicts from "./resolveUnresolvedGitConflicts";

test("resolves every unresolved conflict without changing prior decisions", () => {
	const doc = {
		type: "doc",
		content: [
			{ type: "gitConflict", attrs: { resolution: null, raw: "first" } },
			{
				type: "blockquote",
				content: [
					{ type: "gitConflict", attrs: { resolution: "mine", raw: "resolved" } },
					{ type: "gitConflict", attrs: { resolution: null, raw: "second" } },
				],
			},
		],
	};

	expect(resolveUnresolvedGitConflicts(doc, "incoming")).toBe(2);
	expect(doc.content[0].attrs.resolution).toBe("incoming");
	expect(doc.content[1].content[0].attrs.resolution).toBe("mine");
	expect(doc.content[1].content[1].attrs.resolution).toBe("incoming");
});
