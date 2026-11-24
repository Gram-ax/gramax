import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { canAddToGallery } from "@ext/markdown/elements/gallery/edit/logic/addToGallery";
import { addImagesToGallery } from "@ext/markdown/elements/gallery/edit/logic/createGallery";
import createImages from "@ext/markdown/elements/image/edit/logic/createArticleImages";
import imageHandlePaste, { getFigureCaption } from "@ext/markdown/elements/image/edit/logic/imageHandlePaste";
import { NodeSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

jest.mock("@ext/markdown/elements/image/edit/logic/createArticleImages");
jest.mock("@ext/markdown/elements/gallery/edit/logic/addToGallery");
jest.mock("@ext/markdown/elements/gallery/edit/logic/createGallery");

const mockCreateImages = createImages as jest.Mock;
const mockCanAddToGallery = canAddToGallery as jest.Mock;
const mockAddImagesToGallery = addImagesToGallery as jest.Mock;

type ClipboardShape = { files: File[]; plain?: string; html?: string };

const pasteEvent = ({ files, plain = "", html = "" }: ClipboardShape) =>
	({
		clipboardData: {
			files,
			items: files.map((file) => ({ type: file.type, getAsFile: () => file })),
			getData: (type: string) => (type === "text/plain" ? plain : type === "text/html" ? html : ""),
		},
	}) as unknown as ClipboardEvent;

describe("imageHandlePaste", () => {
	const doc = {};
	const view = { state: { selection: {}, doc } } as unknown as EditorView;
	const resourceService = {} as ResourceServiceType;
	const gif = () => new File([new Uint8Array([71, 73, 70])], "cat.gif", { type: "image/gif" });

	beforeEach(() => {
		mockCreateImages.mockClear();
		mockCanAddToGallery.mockReset();
		mockAddImagesToGallery.mockClear();
	});

	test("inserts an image copied from a web page, where the clipboard also carries the img tag and its url", () => {
		const file = gif();
		const result = imageHandlePaste(
			view,
			pasteEvent({
				files: [file],
				plain: "https://example.com/cat.gif",
				html: '<img src="https://example.com/cat.gif" alt="cat">',
			}),
			"article",
			resourceService,
		);

		expect(mockCreateImages).toHaveBeenCalledWith([file], view, "article", resourceService, undefined);
		expect(result).toBe(true);
	});

	test("inserts an image copied from the system clipboard, where nothing else is on it", () => {
		const file = gif();
		const result = imageHandlePaste(view, pasteEvent({ files: [file] }), "article", resourceService);

		expect(mockCreateImages).toHaveBeenCalledWith([file], view, "article", resourceService, undefined);
		expect(result).toBe(true);
	});

	test("adds the image to the selected gallery instead of creating a standalone one", () => {
		const file = gif();
		const node = {};
		const selection = Object.defineProperties(Object.create(NodeSelection.prototype), {
			from: { value: 3 },
			node: { value: node },
		});
		const galleryView = { state: { selection, doc } } as unknown as EditorView;
		mockCanAddToGallery.mockReturnValue(true);

		const result = imageHandlePaste(galleryView, pasteEvent({ files: [file] }), "article", resourceService);

		expect(mockCanAddToGallery).toHaveBeenCalledWith(doc, 3);
		expect(mockAddImagesToGallery).toHaveBeenCalledWith([file], galleryView, node, "article", resourceService);
		expect(mockCreateImages).not.toHaveBeenCalled();
		expect(result).toBe(true);
	});

	test("leaves a rich fragment to the html paste path, even though a picture rides along with it", () => {
		const result = imageHandlePaste(
			view,
			pasteEvent({
				files: [gif()],
				plain: "A paragraph about cats",
				html: '<p>A paragraph about cats <img src="https://example.com/cat.gif"></p>',
			}),
			"article",
			resourceService,
		);

		expect(mockCreateImages).not.toHaveBeenCalled();
		expect(result).toBe(false);
	});

	test("inserts a captioned image copied from Gramax with its caption", () => {
		const file = gif();
		const result = imageHandlePaste(
			view,
			pasteEvent({
				files: [file],
				plain: "A cat",
				html: '<figure><img src="data:image/png;base64,AA=="><figcaption>A cat</figcaption></figure>',
			}),
			"article",
			resourceService,
		);

		expect(mockCreateImages).toHaveBeenCalledWith([file], view, "article", resourceService, "A cat");
		expect(result).toBe(true);
	});

	test("does nothing when the clipboard carries no files at all", () => {
		const result = imageHandlePaste(
			view,
			pasteEvent({ files: [], plain: "just text" }),
			"article",
			resourceService,
		);

		expect(mockCreateImages).not.toHaveBeenCalled();
		expect(result).toBe(false);
	});
});

describe("getFigureCaption", () => {
	test("reads the caption of a lone figure with an image", () => {
		expect(getFigureCaption('<figure><img src="a.png"><figcaption> A cat </figcaption></figure>')).toBe("A cat");
	});

	test("ignores a figure surrounded by other text", () => {
		expect(
			getFigureCaption('<p>Intro</p><figure><img src="a.png"><figcaption>A cat</figcaption></figure>'),
		).toBeUndefined();
	});

	test("ignores a figure without an image", () => {
		expect(getFigureCaption("<figure><figcaption>A quote</figcaption></figure>")).toBeUndefined();
	});
});

test("passes rejected clipboard uploads to the supplied error handler", async () => {
	const error = new Error("upload failed");
	mockCreateImages.mockRejectedValueOnce(error);
	mockCanAddToGallery.mockReturnValue(false);
	const onError = jest.fn();
	imageHandlePaste(
		{ state: { selection: {}, doc: {} } } as unknown as EditorView,
		pasteEvent({ files: [new File(["x"], "x.png", { type: "image/png" })] }),
		"widget",
		{} as ResourceServiceType,
		onError,
	);
	await Promise.resolve();
	expect(onError).toHaveBeenCalledWith(error);
});

test("uses the explicitly supplied insertion function for an embedded editor", async () => {
	const insertImages = jest.fn().mockResolvedValue(undefined);
	const view = { state: { selection: {}, doc: {} } } as unknown as EditorView;
	const file = new File(["x"], "x.png", { type: "image/png" });
	const service = {} as ResourceServiceType;
	const onError = jest.fn();
	mockCreateImages.mockClear();
	expect(imageHandlePaste(view, pasteEvent({ files: [file] }), "widget", service, onError, insertImages)).toBe(true);
	expect(insertImages).toHaveBeenCalledWith([file], view, "widget", service, undefined);
	expect(mockCreateImages).not.toHaveBeenCalled();
	await Promise.resolve();
	expect(onError).not.toHaveBeenCalled();
});
