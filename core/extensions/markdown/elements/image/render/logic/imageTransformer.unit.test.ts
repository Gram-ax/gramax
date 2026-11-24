import { ImageObjectTypes } from "@ext/markdown/elements/image/edit/model/imageEditorTypes";
import { parse } from "@ext/markdown/elements/image/render/logic/imageTransformer";

const parseImage = ({ scale = null, objects = "[]" }: { scale?: string; objects?: string }) =>
	parse("0,0,100,100", scale, objects, undefined, undefined, undefined);

describe("imageTransformer.parse", () => {
	it.each(["18.2", "21.7", "100.5"])("reads a fractional scale %s as a scale, not as drawings", (scale) => {
		const { scale: parsedScale, objects } = parseImage({ scale });

		expect(parsedScale).toBe(+scale);
		expect(objects).toStrictEqual([]);
	});

	it.each([
		["50", 50],
		["640px", "640px"],
	])("keeps a scale of %s", (scale, expected) => {
		expect(parseImage({ scale }).scale).toBe(expected);
	});

	it("reads drawings from the scale slot of a legacy tag", () => {
		const { scale, objects } = parseImage({ scale: "annotation,10,20,Search,top-left" });

		expect(scale).toBeNull();
		expect(objects).toStrictEqual([
			{ type: ImageObjectTypes.Annotation, x: 10, y: 20, text: "Search", direction: "top-left" },
		]);
	});

	it("drops a drawing of unknown type instead of leaving a hole", () => {
		const { objects } = parseImage({
			objects: "square,1,2,30,40,Field,top-right&& more,5,6,Search,top-left",
		});

		expect(objects).toStrictEqual([
			{ type: ImageObjectTypes.Square, x: 1, y: 2, w: 30, h: 40, text: "Field", direction: "top-right" },
		]);
	});
});
