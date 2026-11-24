import articleBody from "@core/FileStructue/articleBody";
import markDifferences from "@ext/git/actions/MergeConflictHandler/logic/markDifferences";
import matter from "gray-matter";

const PROPS = "---\norder: 13\ntitle: AI\naliases:\n  - path: space/ai-open-source\n---\n";

const mark = (top: string, bottom: string) => markDifferences(top, bottom, "Updated upstream", "Stashed changes");

describe("markDifferences", () => {
	test("wraps sides that share nothing whole", () => {
		expect(markDifferences("ours", "theirs", "ours", "theirs")).toBe(
			"<<<<<<< ours\nours\n=======\ntheirs\n>>>>>>> theirs\n",
		);
	});

	test("keeps the properties both sides share outside the markers", () => {
		const top = `${PROPS}\nIntro\n\n-  **Write** from scratch.\n\nOutro\n`;
		const bottom = `${PROPS}\nIntro\n\n- **Write** from scratch.\n\nOutro\n`;

		const merged = mark(top, bottom);

		expect(merged).toBe(
			`${PROPS}\nIntro\n\n<<<<<<< Updated upstream\n-  **Write** from scratch.\n=======\n- **Write** from scratch.\n>>>>>>> Stashed changes\n\nOutro\n`,
		);
		expect(matter(merged).data).toEqual({ order: 13, title: "AI", aliases: [{ path: "space/ai-open-source" }] });
		expect(articleBody(merged).startsWith("Intro")).toBe(true);
	});

	test("takes blank lines between two changes into one conflict", () => {
		const merged = mark("a\nx\n\ny\nb\n", "a\nX\n\nY\nb\n");

		expect(merged).toBe("a\n<<<<<<< Updated upstream\nx\n\ny\n=======\nX\n\nY\n>>>>>>> Stashed changes\nb\n");
	});

	test("marks a line only one side has against an empty other side", () => {
		expect(mark("a\nb\n", "a\nnew\nb\n")).toBe(
			"a\n<<<<<<< Updated upstream\n=======\nnew\n>>>>>>> Stashed changes\nb\n",
		);
	});

	test("ends with a newline when neither side does", () => {
		expect(mark("same\nleft", "same\nright")).toBe(
			"same\n<<<<<<< Updated upstream\nleft\n=======\nright\n>>>>>>> Stashed changes\n",
		);
	});
});
