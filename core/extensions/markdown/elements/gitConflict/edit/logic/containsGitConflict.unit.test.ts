import containsGitConflict, { applyGitConflictMetadata, containsGitConflictNode } from "./containsGitConflict";

describe("git conflict document metadata", () => {
	test("only reports unresolved conflict nodes", () => {
		expect(
			containsGitConflict({ type: "doc", content: [{ type: "gitConflict", attrs: { resolution: null } }] }),
		).toBe(true);
		expect(
			containsGitConflict({ type: "doc", content: [{ type: "gitConflict", attrs: { resolution: "mine" } }] }),
		).toBe(false);
	});

	test("distinguishes an explicit resolution from removing the conflict node", () => {
		expect(
			containsGitConflictNode({
				type: "doc",
				content: [{ type: "gitConflict", attrs: { resolution: "incoming" } }],
			}),
		).toBe(true);
		expect(containsGitConflictNode({ type: "doc", content: [{ type: "paragraph" }] })).toBe(false);
	});

	test("adds the incoming commit author and date to the incoming side", () => {
		const document = {
			type: "doc",
			content: [
				{
					type: "gitConflict",
					content: [
						{ type: "gitConflictMineSide", attrs: { kind: "mine" } },
						{ type: "gitConflictIncomingSide", attrs: { kind: "incoming" } },
					],
				},
			],
		};

		applyGitConflictMetadata(document, {
			authorName: "Ekaterina Pavlova",
			authorEmail: "e@example.com",
			oid: "commit",
			timestamp: 1_789_344_000,
		});

		expect(document.content[0].content[1].attrs).toMatchObject({
			author: "Ekaterina Pavlova",
			date: new Date(1_789_344_000 * 1000).toISOString(),
		});
	});
});
