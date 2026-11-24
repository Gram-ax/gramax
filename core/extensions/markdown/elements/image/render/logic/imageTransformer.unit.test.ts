import {
	type AnnotationObject,
	ImageObjectTypes,
	type SquareObject,
} from "@ext/markdown/elements/image/edit/model/imageEditorTypes";
import ObjectRenderer from "@ext/markdown/elements/image/render/components/ObjectRenderer";
import { format, parse } from "@ext/markdown/elements/image/render/logic/imageTransformer";
import { render } from "@testing-library/react";
import { createElement, createRef } from "react";

const crop = { x: 0, y: 0, w: 100, h: 100 };

// The text is written into the `objects` attribute as is, and "&" separates the objects there:
// read back, the part after it is a piece of an object, not an object of a known type.
const annotation: AnnotationObject = {
	type: ImageObjectTypes.Annotation,
	x: 10,
	y: 20,
	text: "Вход & выход",
	direction: "top-left",
};

const square: SquareObject = {
	type: ImageObjectTypes.Square,
	x: 30,
	y: 30,
	w: 20,
	h: 10,
	text: "Кнопка",
	direction: "bottom-right",
};

const readBack = (objects: string) => parse("0,0,100,100", null, objects, undefined, undefined, undefined).objects;

describe("imageTransformer objects", () => {
	it("reads only objects of a known type", () => {
		const { objects } = format(undefined, undefined, crop, [annotation, square]);

		const parsed = readBack(objects);

		expect(parsed.every((object) => object?.type)).toBe(true);
		expect(parsed.at(-1)).toEqual(square);
	});

	it("renders the objects of an article read back on the doc portal", () => {
		const { objects } = format(undefined, undefined, crop, [annotation, square]);
		// The doc portal passes the rendered article to the page as JSON, and `undefined` becomes `null` there.
		const pageObjects = JSON.parse(JSON.stringify(readBack(objects)));

		const parent = document.createElement("div");
		document.body.appendChild(parent);
		const parentRef = createRef<HTMLDivElement>() as { current: HTMLDivElement };
		const imageRef = createRef<HTMLImageElement>() as { current: HTMLImageElement };
		parentRef.current = parent;
		imageRef.current = document.createElement("img");

		const { container } = render(
			createElement(ObjectRenderer, { editable: false, imageRef, objects: pageObjects, parentRef }),
			{ container: parent },
		);

		expect(container.querySelectorAll('[id^="object/"]').length).toBeGreaterThan(0);
	});
});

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
