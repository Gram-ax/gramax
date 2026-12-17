import resolveBackendModule from "@app/resolveModule/backend";

export type DrawioImage = {
	cellId?: string;
	source: "style" | "svg-image";
	mime?: string;
	dataUri?: string;
	byteLength?: number;
	url?: string;
};

type Point = { x?: number; y?: number };
type Geometry = Point & {
	width?: number;
	height?: number;
	relative?: boolean;
	absolute?: Point;
	offset?: Point;
	sourcePoint?: Point;
	targetPoint?: Point;
	waypoints?: Point[];
};
type NormalizedCell = {
	type: "mxCell" | "UserObject";
	id: string;
	parent?: string;
	vertex?: boolean;
	edge?: boolean;
	source?: string;
	target?: string;
	label?: { raw: string; text: string; html?: string };
	geometry?: Geometry;
	style?: Record<string, string | true>;
	link?: string;
	attributes?: Record<string, string>;
};
type Page = {
	id: string;
	name: string;
	model: Element;
	settings: Record<string, string | number | boolean>;
	cells: NormalizedCell[];
	dimensions: { cellId: string; label: string; source: "explicit-label" }[];
};
export type DrawioDocument = {
	format: "drawio";
	mode: "structure" | "structure+image" | "visual-fallback";
	scale: {
		status: "explicit" | "page" | "unconfirmed";
		value?: number;
		unit: "canvas-unit";
		physicalCalibrationConfirmed: false;
	};
	pages: Omit<Page, "model">[];
	images: DrawioImage[];
	renderedText: string[];
	notes: string[];
};

type DiagramRoot = { root: Element; svg: Element | null };

const HTML_LABEL_RE = /(^|;)html=1(;|$)/;
const HTML_BREAK_RE = /<(br|\/div|\/p|\/li)\b[^>]*>/gi;
const HTML_TAG_RE = /<[^>]*>/g;
const DATA_IMAGE_RE = /^data:(image\/[a-z0-9.+-]+)(?:;[^,]*)?,/i;
const DRAWIO_PNG_KEYWORDS = new Set(["mxGraphModel", "mxfile"]);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PAGE_NUMBER_KEYS = new Set(["dx", "dy", "gridSize", "pageScale", "pageWidth", "pageHeight"]);
const PAGE_BOOLEAN_KEYS = new Set([
	"grid",
	"guides",
	"tooltips",
	"connect",
	"arrows",
	"fold",
	"page",
	"math",
	"shadow",
]);

const number = (value: string | null): number | undefined => {
	if (value === null || value.trim() === "") return undefined;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : undefined;
};

export class DrawioReader {
	private constructor() {}

	static async toAgentText(source: string): Promise<string | null> {
		const root = await DrawioReader._diagramRoot(source);
		if (!root) return null;
		try {
			return DrawioReader._serialize(await DrawioReader._normalize(root));
		} catch {
			return null;
		}
	}

	static async readFile(_fileName: string, bytes: Uint8Array): Promise<DrawioDocument | null> {
		const source = DrawioReader._isPng(bytes)
			? await DrawioReader._xmlFromPng(bytes)
			: new TextDecoder("utf-8").decode(bytes);
		if (!source) return null;
		const root = await DrawioReader._diagramRoot(source);
		if (!root) return null;
		try {
			return await DrawioReader._normalize(root);
		} catch {
			return null;
		}
	}

	static async readFileText(fileName: string, bytes: Uint8Array): Promise<string | null> {
		const document = await DrawioReader.readFile(fileName, bytes);
		return document ? DrawioReader._serialize(document) : null;
	}

	private static _serialize(document: DrawioDocument): string {
		const pages = document.pages.map((page) => ({
			...page,
			cells: page.cells.map((cell) => {
				const style = cell.style
					? Object.fromEntries(
							Object.entries(cell.style).filter(
								([key, value]) =>
									key !== "image" || typeof value !== "string" || !value.startsWith("data:"),
							),
						)
					: undefined;
				const label = cell.label
					? cell.label.html === cell.label.raw
						? { raw: cell.label.raw, text: cell.label.text }
						: cell.label
					: undefined;
				return {
					...cell,
					...(label ? { label } : {}),
					...(style && Object.keys(style).length ? { style } : { style: undefined }),
				};
			}),
		}));
		const images = document.images.map(({ dataUri: _dataUri, ...image }) => image);
		return `drawio ${JSON.stringify({ ...document, pages, images })}`;
	}

	private static async _normalize(diagram: DiagramRoot): Promise<DrawioDocument> {
		const pages = await DrawioReader._pages(diagram.root);
		const normalizedPages = pages.map((page) => {
			const cells = DrawioReader._cells(page.model);
			const labelFor = (cell: NormalizedCell) =>
				[
					cell.label?.text,
					...cells
						.filter((candidate) => candidate.parent === cell.id)
						.map((candidate) => candidate.label?.text),
				]
					.filter((label): label is string => !!label)
					.join(" ");
			return {
				...page,
				cells,
				dimensions: cells
					.filter(
						(cell) => cell.edge && /\d+(?:[.,]\d+)?\s*(?:mm|cm|m|мм|см|м)(?:\s|$)/i.test(labelFor(cell)),
					)
					.map((cell) => ({
						cellId: cell.id,
						label: labelFor(cell),
						source: "explicit-label" as const,
					})),
			};
		});
		const images = DrawioReader._images(normalizedPages, diagram.svg);
		const renderedText = DrawioReader._renderedText(diagram.svg);
		const hasCurvesWithoutLabels =
			!!diagram.svg?.getElementsByTagName("path").length &&
			!normalizedPages.some((page) => page.cells.some((cell) => cell.label?.text)) &&
			!renderedText.length;
		const explicitScale = number(diagram.root.getAttribute("scale"));
		const pageScale = normalizedPages
			.map((page) => page.settings.pageScale)
			.find((value) => typeof value === "number");
		const notes = [
			"Coordinates are canvas units, not millimetres.",
			"For dimensions prefer an explicit dimension label, then user scale/calibration, then an approximate coordinate calculation.",
			"Every numeric answer must state its source and whether the scale is confirmed.",
		];
		if (hasCurvesWithoutLabels)
			notes.push(
				"Text may be converted to SVG curves; use visual-fallback only when the user explicitly needs it.",
			);
		return {
			format: "drawio",
			mode: images.length ? "structure+image" : hasCurvesWithoutLabels ? "visual-fallback" : "structure",
			scale:
				explicitScale !== undefined
					? {
							status: "explicit",
							value: explicitScale,
							unit: "canvas-unit",
							physicalCalibrationConfirmed: false,
						}
					: typeof pageScale === "number"
						? { status: "page", value: pageScale, unit: "canvas-unit", physicalCalibrationConfirmed: false }
						: { status: "unconfirmed", unit: "canvas-unit", physicalCalibrationConfirmed: false },
			pages: normalizedPages.map(({ model: _model, ...page }) => page),
			images,
			renderedText,
			notes,
		};
	}

	private static _parse(xml: string | null): Element | null {
		if (!xml?.trim()) return null;
		try {
			const document = resolveBackendModule("getDOMParser")().parseFromString(xml, "text/xml");
			return document.getElementsByTagName("parsererror").length ? null : document.documentElement;
		} catch {
			return null;
		}
	}

	private static _isDiagramRoot(root: Element): boolean {
		return root.nodeName === "mxfile" || root.nodeName === "mxGraphModel";
	}

	private static async _diagramRoot(source: string): Promise<DiagramRoot | null> {
		const root = DrawioReader._parse(source);
		if (!root) return null;
		if (DrawioReader._isDiagramRoot(root)) return { root, svg: null };
		if (root.nodeName !== "svg") return null;
		const content = root.getAttribute("content")?.trim() ?? "";
		const embedded = DrawioReader._parse(
			content.startsWith("<") ? content : await DrawioReader._inflate(content, "deflate-raw"),
		);
		return embedded && DrawioReader._isDiagramRoot(embedded) ? { root: embedded, svg: root } : null;
	}

	private static async _pages(root: Element): Promise<Page[]> {
		if (root.nodeName === "mxGraphModel") return [DrawioReader._page("", "", root)];
		const pages = await Promise.all(
			DrawioReader._children(root, "diagram").map(async (diagram) => {
				const model =
					DrawioReader._children(diagram, "mxGraphModel")[0] ??
					DrawioReader._parse(await DrawioReader._inflate(diagram.textContent ?? "", "deflate-raw"));
				return model
					? DrawioReader._page(diagram.getAttribute("id") ?? "", diagram.getAttribute("name") ?? "", model)
					: null;
			}),
		);
		if (pages.some((page) => page === null)) throw new Error("Invalid draw.io page");
		return pages as Page[];
	}

	private static _page(id: string, name: string, model: Element): Page {
		const settings: Record<string, string | number | boolean> = {};
		for (const attribute of Array.from(model.attributes)) {
			if (PAGE_NUMBER_KEYS.has(attribute.name))
				settings[attribute.name] = number(attribute.value) ?? attribute.value;
			else if (PAGE_BOOLEAN_KEYS.has(attribute.name)) settings[attribute.name] = attribute.value === "1";
			else settings[attribute.name] = attribute.value;
		}
		return { id, name, model, settings, cells: [], dimensions: [] };
	}

	private static _cells(model: Element): NormalizedCell[] {
		const root = DrawioReader._children(model, "root")[0];
		if (!root) return [];
		const cells = DrawioReader._children(root).flatMap((element): NormalizedCell[] => {
			const wrapper = element.nodeName === "UserObject" ? element : null;
			const cell = wrapper
				? DrawioReader._children(wrapper, "mxCell")[0]
				: element.nodeName === "mxCell"
					? element
					: null;
			if (!cell) return [];
			const raw = wrapper?.getAttribute("label") ?? cell.getAttribute("value") ?? "";
			const styleText = cell.getAttribute("style") ?? "";
			const style = DrawioReader._style(styleText);
			const geometry = DrawioReader._geometry(DrawioReader._children(cell, "mxGeometry")[0]);
			const standardAttributes = new Set([
				"id",
				"label",
				"value",
				"style",
				"parent",
				"vertex",
				"edge",
				"source",
				"target",
				"link",
			]);
			const attributes = {
				...DrawioReader._attributes(cell, standardAttributes),
				...(wrapper ? DrawioReader._attributes(wrapper, standardAttributes) : {}),
			};
			const isHtml = HTML_LABEL_RE.test(styleText);
			return [
				{
					type: wrapper ? "UserObject" : "mxCell",
					id: (wrapper ?? cell).getAttribute("id") ?? "",
					...(cell.hasAttribute("parent") ? { parent: cell.getAttribute("parent") ?? "" } : {}),
					...(cell.getAttribute("vertex") === "1" ? { vertex: true } : {}),
					...(cell.getAttribute("edge") === "1" ? { edge: true } : {}),
					...(cell.hasAttribute("source") ? { source: cell.getAttribute("source") ?? "" } : {}),
					...(cell.hasAttribute("target") ? { target: cell.getAttribute("target") ?? "" } : {}),
					...(raw
						? {
								label: {
									raw,
									text: DrawioReader._plainText(raw, isHtml),
									...(isHtml ? { html: raw } : {}),
								},
							}
						: {}),
					...(geometry ? { geometry } : {}),
					...(Object.keys(style).length ? { style } : {}),
					...(wrapper?.hasAttribute("link") || cell.hasAttribute("link")
						? { link: wrapper?.getAttribute("link") ?? cell.getAttribute("link") ?? "" }
						: {}),
					...(Object.keys(attributes).length ? { attributes } : {}),
				},
			];
		});
		const byId = new Map(cells.map((cell) => [cell.id, cell]));
		const absolute = (cell: NormalizedCell, seen = new Set<string>()): Point | undefined => {
			if (seen.has(cell.id) || cell.geometry?.relative) return undefined;
			seen.add(cell.id);
			const own = cell.geometry ?? {};
			const parent = cell.parent ? byId.get(cell.parent) : undefined;
			const base = parent ? absolute(parent, seen) : {};
			if (!base) return undefined;
			return { x: (base.x ?? 0) + (own.x ?? 0), y: (base.y ?? 0) + (own.y ?? 0) };
		};
		for (const cell of cells) {
			if (!cell.geometry || cell.edge) continue;
			const point = absolute(cell);
			if (point) cell.geometry.absolute = point;
		}
		return cells;
	}

	private static _geometry(element?: Element): Geometry | undefined {
		if (!element) return undefined;
		const geometry: Geometry = {};
		for (const key of ["x", "y", "width", "height"] as const) {
			const value = number(element.getAttribute(key));
			if (value !== undefined) geometry[key] = value;
		}
		if (element.getAttribute("relative") === "1") geometry.relative = true;
		for (const point of DrawioReader._children(element, "mxPoint")) {
			const value = DrawioReader._point(point);
			if (point.getAttribute("as") === "offset") geometry.offset = value;
			if (point.getAttribute("as") === "sourcePoint") geometry.sourcePoint = value;
			if (point.getAttribute("as") === "targetPoint") geometry.targetPoint = value;
		}
		const array = DrawioReader._children(element, "Array").find((item) => item.getAttribute("as") === "points");
		if (array) geometry.waypoints = DrawioReader._children(array, "mxPoint").map(DrawioReader._point);
		return geometry;
	}

	private static _point(element: Element): Point {
		const x = number(element.getAttribute("x"));
		const y = number(element.getAttribute("y"));
		return { ...(x !== undefined ? { x } : {}), ...(y !== undefined ? { y } : {}) };
	}

	private static _style(text: string): Record<string, string | true> {
		const style: Record<string, string | true> = {};
		const parts = text.split(";").filter(Boolean);
		for (let index = 0; index < parts.length; index++) {
			let part = parts[index];
			if (/^image=data:image\//i.test(part) && !part.includes(",")) {
				while (index + 1 < parts.length && !part.includes(",")) part += `;${parts[++index]}`;
			}
			const equalsIndex = part.indexOf("=");
			if (equalsIndex === -1) style[part] = true;
			else style[part.slice(0, equalsIndex)] = part.slice(equalsIndex + 1);
		}
		return style;
	}

	private static _images(pages: Page[], svg: Element | null): DrawioImage[] {
		const images: DrawioImage[] = [];
		for (const page of pages)
			for (const cell of page.cells) {
				const image = typeof cell.style?.image === "string" ? cell.style.image : undefined;
				if (cell.style?.shape === "image" || image) images.push(DrawioReader._image(image, "style", cell.id));
			}
		if (svg)
			for (const element of Array.from(svg.getElementsByTagName("image"))) {
				const href = element.getAttribute("href") ?? element.getAttribute("xlink:href") ?? "";
				images.push(DrawioReader._image(href, "svg-image"));
			}
		const seen = new Set<string>();
		return images.filter((image) => {
			const key = image.dataUri
				? `${image.mime ?? "image"}:${image.dataUri.slice(image.dataUri.indexOf(",") + 1)}`
				: (image.url ?? `${image.source}:${image.cellId ?? ""}`);
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		});
	}

	private static _image(value: string | undefined, source: DrawioImage["source"], cellId?: string): DrawioImage {
		let decoded = value ?? "";
		try {
			decoded = decodeURIComponent(decoded);
		} catch {
			// Keep the original URL when it is not percent-encoded.
		}
		const match = DATA_IMAGE_RE.exec(decoded);
		const byteLength = match ? DrawioReader._dataUriByteLength(decoded, source) : undefined;
		return {
			...(cellId ? { cellId } : {}),
			source,
			...(match
				? {
						mime: match[1].toLowerCase(),
						dataUri: decoded,
						...(byteLength !== undefined ? { byteLength } : {}),
					}
				: decoded
					? { url: decoded }
					: {}),
		};
	}

	private static _dataUriByteLength(dataUri: string, source: DrawioImage["source"]): number | undefined {
		const comma = dataUri.indexOf(",");
		if (comma < 0) return undefined;
		const metadata = dataUri.slice(0, comma);
		const payload = dataUri.slice(comma + 1);
		const isBase64 =
			metadata.toLowerCase().includes(";base64") || (source === "style" && /^[a-z0-9+/]+={0,2}$/i.test(payload));
		if (isBase64) return Buffer.from(payload, "base64").byteLength;
		try {
			return new TextEncoder().encode(decodeURIComponent(payload)).byteLength;
		} catch {
			return new TextEncoder().encode(payload).byteLength;
		}
	}

	private static _attributes(element: Element, excluded: Set<string>): Record<string, string> {
		return Object.fromEntries(
			Array.from(element.attributes)
				.filter((attribute) => !excluded.has(attribute.name))
				.map((attribute) => [attribute.name, attribute.value]),
		);
	}

	private static _renderedText(svg: Element | null): string[] {
		if (!svg) return [];
		const values = [
			...Array.from(svg.getElementsByTagName("foreignObject")),
			...Array.from(svg.getElementsByTagName("text")),
		]
			.map((element) => (element.textContent ?? "").replace(/\s+/g, " ").trim())
			.filter(Boolean);
		return [...new Set(values)];
	}

	private static _plainText(label: string, isHtml: boolean): string {
		const text = isHtml ? label.replace(HTML_BREAK_RE, " ").replace(HTML_TAG_RE, "") : label;
		const decoded = text
			.replace(/&nbsp;/gi, " ")
			.replace(/&quot;/gi, '"')
			.replace(/&#39;|&apos;/gi, "'")
			.replace(/&lt;/gi, "<")
			.replace(/&gt;/gi, ">")
			.replace(/&amp;/gi, "&")
			.replace(/&#(\d+);/g, (_entity, code) => String.fromCodePoint(Number(code)))
			.replace(/&#x([0-9a-f]+);/gi, (_entity, code) => String.fromCodePoint(Number.parseInt(code, 16)));
		const wrapper = DrawioReader._parse(`<x>${decoded}</x>`);
		return (wrapper?.textContent ?? decoded).replace(/\s+/g, " ").trim();
	}

	private static async _inflate(input: string, format: "deflate" | "deflate-raw"): Promise<string | null> {
		try {
			const bytes = Uint8Array.from(atob(input.trim()), (char) => char.charCodeAt(0));
			const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
			const text = await new Response(stream).text();
			try {
				return decodeURIComponent(text);
			} catch {
				return text;
			}
		} catch {
			return null;
		}
	}

	private static async _xmlFromPng(bytes: Uint8Array): Promise<string | null> {
		if (!DrawioReader._isPng(bytes)) return null;
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		for (let offset = 8; offset + 12 <= bytes.length; ) {
			const length = view.getUint32(offset);
			const type = new TextDecoder().decode(bytes.subarray(offset + 4, offset + 8));
			const data = bytes.subarray(offset + 8, offset + 8 + length);
			offset += 12 + length;
			if (offset > bytes.length) return null;
			if (type !== "tEXt" && type !== "zTXt" && type !== "iTXt") continue;
			const zero = data.indexOf(0);
			if (zero < 0) continue;
			const keyword = new TextDecoder().decode(data.subarray(0, zero));
			if (!DRAWIO_PNG_KEYWORDS.has(keyword)) continue;
			let text: string | null;
			if (type === "zTXt") {
				const compressed = data.subarray(zero + 2);
				text = await DrawioReader._inflate(Buffer.from(compressed).toString("base64"), "deflate");
			} else if (type === "iTXt") {
				const compressionFlag = data[zero + 1];
				let cursor = zero + 3;
				for (let field = 0; field < 2; field++) {
					const end = data.indexOf(0, cursor);
					if (end < 0) return null;
					cursor = end + 1;
				}
				const payload = data.subarray(cursor);
				text = compressionFlag
					? await DrawioReader._inflate(Buffer.from(payload).toString("base64"), "deflate")
					: new TextDecoder().decode(payload);
			} else text = new TextDecoder().decode(data.subarray(zero + 1));
			if (!text) continue;
			try {
				return decodeURIComponent(text);
			} catch {
				return text;
			}
		}
		return null;
	}

	private static _isPng(bytes: Uint8Array): boolean {
		return bytes.length >= PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
	}

	private static _children(element: Element, name?: string): Element[] {
		return Array.from(element.childNodes).filter(
			(node): node is Element => node.nodeType === 1 && (!name || node.nodeName === name),
		);
	}
}
