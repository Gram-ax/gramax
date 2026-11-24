import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { readGramaxClipboard, writeLoneImage } from "@ext/markdown/elements/copyArticles/handlers/loneImage";
import { Fragment, Schema } from "@tiptap/pm/model";

const clipboard = (types: Record<string, string>) => ({ getData: (type: string) => types[type] ?? "" }) as DataTransfer;

describe("The Gramax fragment on the clipboard", () => {
	test("is read from its own type", () => {
		expect(readGramaxClipboard(clipboard({ "text/gramax": '{"data":[]}' }))).toBe('{"data":[]}');
	});

	test("is read from the HTML of a lone image", () => {
		const payload = encodeURIComponent('{"data":[{"type":"image"}],"note":"a \\"quoted\\" <b>"}');
		const html = `<meta charset="utf-8"><img src="data:image/png;base64,AA==" data-gramax-clipboard="${payload}">`;

		expect(JSON.parse(readGramaxClipboard(clipboard({ "text/html": html })))).toEqual({
			data: [{ type: "image" }],
			note: 'a "quoted" <b>',
		});
	});

	test("is read from the lone image as the browser wraps it on the clipboard", () => {
		const payload = encodeURIComponent('{"data":[]}');
		const html = `<html><body>\n<!--StartFragment--><span><img src="x.png" data-gramax-clipboard="${payload}"></span><!--EndFragment-->\n</body></html>`;

		expect(readGramaxClipboard(clipboard({ "text/html": html }))).toBe('{"data":[]}');
	});

	test("is absent from HTML that holds the image among other content", () => {
		const payload = encodeURIComponent('{"data":[{"type":"image"}]}');
		const html = `<p>copied text</p><img src="x.png" data-gramax-clipboard="${payload}"><p>more</p>`;

		expect(readGramaxClipboard(clipboard({ "text/html": html }))).toBe("");
		expect(readGramaxClipboard(clipboard({ "text/html": `text <img data-gramax-clipboard="${payload}">` }))).toBe(
			"",
		);
		expect(
			readGramaxClipboard(
				clipboard({ "text/html": `<img src="a.png"><img data-gramax-clipboard="${payload}">` }),
			),
		).toBe("");
		expect(readGramaxClipboard(clipboard({ "text/html": `<img data-gramax-clipboard="${payload}"><hr>` }))).toBe(
			"",
		);
	});

	test("is absent from HTML copied elsewhere", () => {
		expect(readGramaxClipboard(clipboard({ "text/html": "<p>text</p>" }))).toBe("");
	});
});

describe("The picture of a lone image on the clipboard", () => {
	const schema = new Schema({
		nodes: {
			doc: { content: "block+" },
			paragraph: { group: "block", content: "text*" },
			image: { group: "block", atom: true, attrs: { src: { default: "" } } },
			text: { group: "inline" },
		},
	});
	const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
	const resourceService = { getBuffer: () => png } as unknown as ResourceServiceType;
	const written: Record<string, Promise<Blob>>[] = [];

	beforeAll(() => {
		Object.assign(globalThis, {
			ClipboardItem: class {
				constructor(public items: Record<string, Promise<Blob>>) {}
			},
		});
		Object.assign(navigator, {
			clipboard: {
				write: async ([item]: { items: Record<string, Promise<Blob>> }[]) => {
					written.push(item.items);
					await Promise.all(Object.values(item.items));
				},
			},
		});
	});

	test("does not land over what was copied while it was being drawn", async () => {
		const image = Fragment.from(schema.nodes.image.create({ src: "./pic.png" }));
		const text = Fragment.from(schema.nodes.paragraph.create(null, schema.text("later")));

		writeLoneImage(image, resourceService, { gramax: "{}", plain: "" });
		writeLoneImage(text, resourceService, { gramax: "{}", plain: "later" });

		await expect(written[0]["image/png"]).rejects.toThrow();
	});

	test("does not land over what was copied while its HTML was being made", async () => {
		const image = Fragment.from(schema.nodes.image.create({ src: "./pic.png" }));
		const text = Fragment.from(schema.nodes.paragraph.create(null, schema.text("later")));
		const reader = globalThis.FileReader;
		let finishReading: () => void;
		globalThis.FileReader = class extends reader {
			readAsDataURL(blob: Blob) {
				finishReading = () => super.readAsDataURL(blob);
			}
		};

		try {
			writeLoneImage(image, resourceService, { gramax: "{}", plain: "" });
			const item = written.at(-1);
			await item["image/png"];
			writeLoneImage(text, resourceService, { gramax: "{}", plain: "later" });
			finishReading();

			await expect(item["text/html"]).rejects.toThrow();
		} finally {
			globalThis.FileReader = reader;
		}
	});

	test("lands when nothing was copied after it", async () => {
		const image = Fragment.from(schema.nodes.image.create({ src: "./pic.png" }));

		writeLoneImage(image, resourceService, { gramax: "{}", plain: "" });

		await expect(written.at(-1)["image/png"]).resolves.toBeInstanceOf(Blob);
	});
});
