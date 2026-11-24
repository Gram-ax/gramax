/** @jest-environment node */
import type { Article } from "@core/FileStructue/Article/Article";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import { getTestId } from "./getIds";

const articleAt = (path: string) => ({ ref: { path: { value: path } } }) as unknown as Article;
const gvcAt = (commit: string) =>
	({ getHeadCommit: async () => ({ toString: () => commit }) }) as unknown as GitVersionControl;

describe("The id of a quiz test", () => {
	const commit = "0123456789abcdef0123456789abcdef01234567";

	test("is the same for the same commit, catalog and article", async () => {
		expect(await getTestId(articleAt("a/b.md"), "docs", gvcAt(commit))).toBe(
			await getTestId(articleAt("a/b.md"), "docs", gvcAt(commit)),
		);
	});

	test("differs when only the part of the commit past its first 8 characters differs", async () => {
		const other = `${commit.slice(0, 8)}ffffffffffffffffffffffffffffffff`;

		expect(await getTestId(articleAt("a/b.md"), "docs", gvcAt(commit))).not.toBe(
			await getTestId(articleAt("a/b.md"), "docs", gvcAt(other)),
		);
	});

	test("differs for articles whose paths share a prefix, and for catalogs", async () => {
		const id = await getTestId(articleAt("a/b.md"), "docs", gvcAt(commit));

		expect(await getTestId(articleAt("a/c.md"), "docs", gvcAt(commit))).not.toBe(id);
		expect(await getTestId(articleAt("a/b.md"), "other", gvcAt(commit))).not.toBe(id);
	});

	test("stays an integer a number holds exactly", async () => {
		const id = await getTestId(articleAt("a/b.md"), "docs", gvcAt(commit));

		expect(Number.isSafeInteger(id)).toBe(true);
	});
});
