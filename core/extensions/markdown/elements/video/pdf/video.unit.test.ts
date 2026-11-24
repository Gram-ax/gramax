import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import { PDFImageExporter } from "@ext/markdown/elements/image/pdf/PdfImageProcessor";
import { videoHandler } from "@ext/markdown/elements/video/pdf/video";
import type { pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { ContentImage, ContentText } from "pdfmake/interfaces";

const context = { resourceManager: {} } as unknown as pdfRenderContext;

const stack = async (attributes: Record<string, string>) =>
	(await videoHandler({ attributes } as unknown as Tag, context)).stack;

const label = async (attributes: Record<string, string>) => (await stack(attributes))[0] as ContentText;

describe("videoHandler", () => {
	test("names a catalog video by its file, without a link", async () => {
		const text = await label({ path: "./clip.mp4", title: "Demo" });

		expect(text.text).toMatch(/: clip\.mp4$/);
		expect(text).not.toHaveProperty("link");
		expect(text).not.toHaveProperty("decoration");
	});

	test("links a video on a hosting", async () => {
		const text = await label({ path: "https://youtu.be/abc" });

		expect(text.link).toBe("https://youtu.be/abc");
	});

	test("puts a catalog video's cover before its caption, and only the caption when the cover is unreadable", async () => {
		const getImage = jest.spyOn(PDFImageExporter, "getEmbeddableImageByPath");

		getImage.mockResolvedValueOnce({ base64: "data:image/png;base64,AA==", size: { width: 10, height: 10 } });
		const [cover, caption] = await stack({ path: "./clip.mp4", cover: "./clip.png" });
		expect((cover as ContentImage).image).toBe("data:image/png;base64,AA==");
		expect((caption as ContentText).text).toMatch(/: clip\.mp4$/);

		getImage.mockRejectedValueOnce(new Error("missing"));
		expect(await stack({ path: "./clip.mp4", cover: "./gone.png" })).toHaveLength(2);
		getImage.mockRestore();
	});
});
