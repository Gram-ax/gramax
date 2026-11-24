import { isCatalogCoverPath } from "@ext/markdown/elements/video/logic/isCatalogVideoPath";

describe("A video cover", () => {
	it("is an image file of the catalog", () => {
		expect(isCatalogCoverPath("./shot.PNG")).toBe(true);
		expect(isCatalogCoverPath("../img/shot #1.webp")).toBe(true);
	});

	it("is not a link, a path from the root, a video or a file of another kind", () => {
		for (const cover of ["https://cdn.test/shot.png", "/shot.png", "./clip.mp4", "./notes.txt", "./shot", null])
			expect(isCatalogCoverPath(cover)).toBe(false);
	});
});
