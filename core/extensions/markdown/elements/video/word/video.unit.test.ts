import { WordImageExporter } from "@ext/markdown/elements/image/word/WordImageProcessor";
import { videoWordLayout } from "./video";

// docx keeps a component's children in `root`, mixed with its properties object;
// the class name is the only thing that distinguishes a hyperlink from a plain run.
type DocxComponent = { root: unknown[] };

const childNames = (paragraph: unknown) =>
	(paragraph as DocxComponent).root
		.map((child) => (child as object)?.constructor?.name)
		.filter((name) => name !== "ParagraphProperties");

const layout = async (attributes: Record<string, unknown>) =>
	videoWordLayout({ tag: { type: "Video", attrs: attributes } } as unknown as Parameters<typeof videoWordLayout>[0]);

describe("videoWordLayout", () => {
	it("does not emit a hyperlink when a video block has no url", async () => {
		const [paragraph] = await layout({ path: null, title: "clip" });

		expect(childNames(paragraph)).toEqual(["TextRun", "TextRun"]);
	});

	it("wraps the runs in a hyperlink when the video has a url", async () => {
		const [paragraph] = await layout({ path: "https://example.com/clip.mp4", title: "clip" });

		expect(childNames(paragraph)).toEqual(["ExternalHyperlink"]);
	});

	it("names a catalog video by its file, without a hyperlink", async () => {
		const [paragraph] = await layout({ path: "./clip.mp4", title: "Demo" });

		expect(childNames(paragraph)).toEqual(["TextRun"]);
		expect(JSON.stringify(paragraph)).toContain("clip.mp4 — Demo");
	});

	it("does not link a catalog video in a parent folder either", async () => {
		const [paragraph] = await layout({ path: "../media/clip.mp4" });

		expect(childNames(paragraph)).toEqual(["TextRun"]);
		expect(JSON.stringify(paragraph)).toContain(": clip.mp4");
		expect(JSON.stringify(paragraph)).not.toContain("../media");
	});

	it("puts a catalog video's cover before its caption, and only the caption when the cover is unreadable", async () => {
		const docx = await import("docx");
		const getImage = jest.spyOn(WordImageExporter, "getImageByPath");
		const params = (cover: string) =>
			({
				tag: { type: "Video", attrs: { path: "./clip.mp4", cover } },
				wordRenderContext: { resourceManager: {} },
			}) as unknown as Parameters<typeof videoWordLayout>[0];

		getImage.mockResolvedValueOnce(new docx.TextRun("cover") as never);
		const [cover, caption] = await videoWordLayout(params("./clip.png"));
		expect(getImage.mock.calls[0][0].value).toBe("./clip.png");
		expect(JSON.stringify(cover)).toContain("cover");
		expect(JSON.stringify(caption)).toContain("clip.mp4");

		getImage.mockRejectedValueOnce(new Error("missing"));
		expect(await videoWordLayout(params("./gone.png"))).toHaveLength(1);
		getImage.mockRestore();
	});
});
