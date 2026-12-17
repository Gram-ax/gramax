/** @jest-environment node */
import { initBackendModules } from "@app/resolveModule/backend";
import { deflateRawSync } from "zlib";
import { type DrawioDocument, DrawioReader } from "./drawioReader";

const escapeXml = (text: string) =>
	text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const graphModel = (cells: string, attrs = "") =>
	`<mxGraphModel ${attrs}><root><mxCell id="0" /><mxCell id="1" parent="0" />${cells}</root></mxGraphModel>`;
const svgWith = (mxfile: string, rendered = "<g />") =>
	`<svg xmlns="http://www.w3.org/2000/svg" content="${escapeXml(mxfile)}">${rendered}</svg>`;
const compress = (xml: string) => deflateRawSync(Buffer.from(encodeURIComponent(xml))).toString("base64");
const parse = async (source: string): Promise<DrawioDocument> => {
	const text = await DrawioReader.toAgentText(source);
	expect(text).not.toBeNull();
	return JSON.parse(text?.slice("drawio ".length) ?? "") as DrawioDocument;
};
const pngWithTextChunk = (keyword: string, value: string): Uint8Array => {
	const data = Buffer.concat([Buffer.from(keyword), Buffer.from([0]), Buffer.from(value)]);
	const chunk = Buffer.alloc(12 + data.length);
	chunk.writeUInt32BE(data.length, 0);
	chunk.write("tEXt", 4);
	data.copy(chunk, 8);
	return Uint8Array.from(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk]));
};

const PAYMENTS = graphModel(
	'<mxCell id="gw" value="Шлюз" style="rounded=1;" parent="1" vertex="1"><mxGeometry x="10" y="20" width="120" height="60" /></mxCell>' +
		'<mxCell id="zone" value="Контур &lt;b&gt;оплаты&lt;/b&gt;" style="swimlane;html=1;" parent="1" vertex="1"><mxGeometry x="100" y="200" width="400" height="300" /></mxCell>' +
		'<mxCell id="bill" value="Биллинг&lt;br&gt;сервис" style="html=1;rotation=90;direction=east;" parent="zone" vertex="1"><mxGeometry x="5" y="7" width="80" height="40" /></mxCell>' +
		'<mxCell id="e1" style="startArrow=none;endArrow=block;" parent="1" source="gw" target="bill" edge="1"><mxGeometry relative="1"><mxPoint x="1" y="2" as="sourcePoint"/><Array as="points"><mxPoint x="3" y="4"/></Array></mxGeometry></mxCell>' +
		'<mxCell id="e1-label" value="17 мм" parent="e1" vertex="1"><mxGeometry x="-0.2" relative="1"><mxPoint x="4" y="-8" as="offset"/></mxGeometry></mxCell>',
);

beforeAll(async () => {
	await initBackendModules();
});

describe("DrawioReader", () => {
	test("returns normalized pages, cells, labels, geometry, styles and dimensions", async () => {
		const document = await parse(
			svgWith(`<mxfile scale="2"><diagram id="p1" name="Платежи">${PAYMENTS}</diagram></mxfile>`),
		);

		expect(document.mode).toBe("structure");
		expect(document.scale).toEqual({
			status: "explicit",
			value: 2,
			unit: "canvas-unit",
			physicalCalibrationConfirmed: false,
		});
		expect(document.pages[0]).toMatchObject({
			id: "p1",
			name: "Платежи",
			dimensions: [{ cellId: "e1", label: "17 мм", source: "explicit-label" }],
		});
		const bill = document.pages[0].cells.find((cell) => cell.id === "bill");
		expect(bill).toMatchObject({
			type: "mxCell",
			label: { raw: "Биллинг<br>сервис", text: "Биллинг сервис" },
			geometry: { x: 5, y: 7, width: 80, height: 40, absolute: { x: 105, y: 207 } },
			style: { html: "1", rotation: "90", direction: "east" },
		});
		const edge = document.pages[0].cells.find((cell) => cell.id === "e1");
		expect(edge).toMatchObject({
			source: "gw",
			target: "bill",
			geometry: { sourcePoint: { x: 1, y: 2 }, waypoints: [{ x: 3, y: 4 }] },
			style: { startArrow: "none", endArrow: "block" },
		});
		expect(document.pages[0].cells.find((cell) => cell.id === "e1-label")?.geometry).toEqual({
			x: -0.2,
			relative: true,
			offset: { x: 4, y: -8 },
		});
	});

	test("reads compressed and uncompressed pages", async () => {
		const second = graphModel('<mxCell id="a" value="Заявка" parent="1" vertex="1" />');
		const document = await parse(
			`<mxfile><diagram id="a" name="Схема">${PAYMENTS}</diagram><diagram id="b" name="Согласование">${compress(second)}</diagram></mxfile>`,
		);

		expect(document.pages.map(({ id, name }) => ({ id, name }))).toEqual([
			{ id: "a", name: "Схема" },
			{ id: "b", name: "Согласование" },
		]);
		expect(document.pages[1].cells.find((cell) => cell.id === "a")?.label?.text).toBe("Заявка");
	});

	test("keeps UserObject links and custom attributes", async () => {
		const document = await parse(
			graphModel(
				'<UserObject id="u" label="Склад" link="https://example.com" owner="ops"><mxCell parent="1" vertex="1" role="warehouse" /></UserObject>',
			),
		);
		expect(document.pages[0].cells.find((cell) => cell.id === "u")).toMatchObject({
			type: "UserObject",
			link: "https://example.com",
			attributes: { owner: "ops", role: "warehouse" },
		});
	});

	test("detects data URI, external and real SVG images", async () => {
		const data = "data:image/png,iVBORw0KGgo=";
		const model = graphModel(
			`<mxCell id="a" style="shape=image;image=${data};" parent="1" vertex="1" />` +
				'<mxCell id="b" style="shape=image;image=https%3A%2F%2Fexample.com%2Fa.png;" parent="1" vertex="1" />',
		);
		const document = await parse(
			svgWith(
				`<mxfile><diagram id="p">${model}</diagram></mxfile>`,
				'<image href="data:image/png;base64,iVBORw0KGgo=" />',
			),
		);

		expect(document.mode).toBe("structure+image");
		expect(document.images).toEqual([
			{ cellId: "a", source: "style", mime: "image/png", byteLength: 8 },
			{ cellId: "b", source: "style", url: "https://example.com/a.png" },
		]);
		const text = await DrawioReader.toAgentText(svgWith(`<mxfile><diagram id="p">${model}</diagram></mxfile>`));
		expect(text).not.toContain("iVBORw0KGgo=");
		expect(text).not.toContain('"image":"data:');
		const internal = await DrawioReader.readFile("diagram.drawio", Buffer.from(model));
		expect(internal?.images[0]?.dataUri).toBe(data);
	});

	test("uses visual-fallback only for an SVG with paths and no labels", async () => {
		const model = graphModel('<mxCell id="a" parent="1" vertex="1" />');
		const document = await parse(svgWith(`<mxfile><diagram>${model}</diagram></mxfile>`, '<path d="M0 0h10" />'));
		expect(document.mode).toBe("visual-fallback");
		expect(document.images).toEqual([]);
	});

	test("extracts rendered foreignObject text structurally without visual fallback", async () => {
		const model = graphModel('<mxCell id="a" parent="1" vertex="1" />');
		const document = await parse(
			svgWith(
				`<mxfile><diagram>${model}</diagram></mxfile>`,
				'<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">Visible <b>text</b></div></foreignObject>',
			),
		);
		expect(document.mode).toBe("structure");
		expect(document.renderedText).toEqual(["Visible text"]);
	});

	test("does not treat a plain SVG as draw.io", async () => {
		expect(await DrawioReader.toAgentText('<svg><image href="a.png" /></svg>')).toBeNull();
	});

	test("reads draw.io XML embedded into a PNG text chunk", async () => {
		const xml = `<mxfile><diagram id="png" name="PNG">${graphModel('<mxCell id="a" value="Inside PNG" vertex="1"/>')}</diagram></mxfile>`;
		const document = await DrawioReader.readFile(
			"download.bin",
			pngWithTextChunk("mxGraphModel", encodeURIComponent(xml)),
		);
		expect(document?.pages[0]).toMatchObject({ id: "png", name: "PNG" });
		expect(document?.pages[0].cells.find((cell) => cell.id === "a")?.label?.text).toBe("Inside PNG");
	});

	test.each([
		["malformed xml", "<mxGraphModel><root>"],
		["svg with a broken compressed diagram", '<svg content="not base64!" />'],
		["page that does not inflate", '<mxfile><diagram name="Схема">AAAA</diagram></mxfile>'],
		["xml that is not a diagram", "<note>текст</note>"],
		["empty file", ""],
	])("reads nothing from %s", async (_, source) => {
		expect(await DrawioReader.toAgentText(source)).toBeNull();
	});
});
