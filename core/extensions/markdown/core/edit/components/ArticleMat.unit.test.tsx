import { render, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import ArticleMat from "./ArticleMat";

describe("ArticleMat", () => {
	test("keeps half the room under a read-only article and does not stretch it, where there is nothing to click into", () => {
		render(<ArticleMat />);

		const mat = screen.getByTestId("article-bottom").style;
		expect(mat.minHeight).toBe("15vh");
		expect(mat.flexGrow).toBe("0");
	});

	test("keeps its room under an edited article, to click and go on typing", () => {
		render(<ArticleMat editor={{ isEditable: true } as Editor} />);

		const mat = screen.getByTestId("article-bottom").style;
		expect(mat.minHeight).toBe("");
		expect(mat.flexGrow).toBe("");
	});
});
