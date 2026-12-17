import { type InflateRaw, packedZipEntry, type ZipEntry } from "@ext/serach/modulith/resourceParse/worker/zipArchive";
import { SaxesParser, type SaxesTagPlain } from "saxes";

export type XmlHandlers = {
	open?(name: string, attributes: Record<string, string>): void;
	close?(name: string): void;
	text?(text: string): void;
};

export type Relationship = { type: string; path: string };

const RELATIONSHIP_TYPES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
const CHUNK_BYTES = 64 * 1024;

/**
 * An Office Open XML file (xlsx, docx) read part by part, each part a piece at a time: memory does not grow with the
 * size of a part, only with what the reader keeps of it.
 */
export class OoxmlPackage {
	private readonly _parts: Map<string, ZipEntry>;

	constructor(
		private readonly _data: Uint8Array,
		entries: ZipEntry[],
		private readonly _inflateRaw: InflateRaw,
	) {
		this._parts = new Map(entries.map((entry) => [entry.name.replace(/^\/+/, "").toLowerCase(), entry]));
	}

	/** Part names are case-insensitive in a package. */
	part(path: string): ZipEntry | undefined {
		return this._parts.get(path.toLowerCase());
	}

	/** The main part, a workbook or a document; `undefined` where it is not XML, as in an xlsb. */
	async mainPart(): Promise<{ path: string; entry: ZipEntry } | undefined> {
		const main = relationshipOfType(await this.relationships(""), "officeDocument");
		const entry = main && /\.xml$/i.test(main.path) ? this.part(main.path) : undefined;
		return entry && { path: main.path, entry };
	}

	/** The relationships of a part by their id; `""` names the package's own. */
	async relationships(path: string): Promise<Map<string, Relationship>> {
		const relationships = new Map<string, Relationship>();
		const rels = this.part(path.replace(/([^/]*)$/, "_rels/$1.rels"));
		if (!rels) return relationships;
		await this.read(rels, {
			open: (name, attributes) => {
				if (name !== "Relationship") return;
				relationships.set(attributes.Id, {
					type: attributes.Type ?? "",
					path: resolvePartPath(path, attributes.Target ?? ""),
				});
			},
		});
		return relationships;
	}

	/** Feeds a part's XML to the handlers as it unpacks; element names come without their namespace prefix. */
	async read(entry: ZipEntry, handlers: XmlHandlers, stopped: () => boolean = () => false): Promise<void> {
		const packed = packedZipEntry(this._data, entry);
		if (!packed) return;
		const parser = new SaxesParser();
		parser.on("opentag", (tag: SaxesTagPlain) => handlers.open?.(localName(tag.name), tag.attributes));
		parser.on("closetag", (tag: SaxesTagPlain) => handlers.close?.(localName(tag.name)));
		if (handlers.text) parser.on("text", handlers.text);

		const decoder = new TextDecoder();
		for await (const chunk of this._unpacked(packed, entry.size)) {
			parser.write(decoder.decode(chunk, { stream: true }));
			if (stopped()) return;
		}
		parser.write(decoder.decode()).close();
	}

	private async *_unpacked(
		{ bytes, deflated }: { bytes: Uint8Array; deflated: boolean },
		size: number,
	): AsyncGenerator<Uint8Array> {
		if (!deflated) {
			for (let i = 0; i < bytes.length; i += CHUNK_BYTES) yield bytes.subarray(i, i + CHUNK_BYTES);
			return;
		}
		// A webview without DecompressionStream unpacks the part whole: the XML text, still not what is built from it.
		if (typeof DecompressionStream === "undefined") {
			yield this._inflateRaw(bytes, size);
			return;
		}
		const reader = new Blob([bytes as BlobPart])
			.stream()
			.pipeThrough(new DecompressionStream("deflate-raw"))
			.getReader();
		try {
			for (;;) {
				const { done, value } = await reader.read();
				if (done) return;
				yield value;
			}
		} finally {
			await reader.cancel();
		}
	}
}

export const relationshipOfType = (relationships: Map<string, Relationship>, type: string) =>
	[...relationships.values()].find((relationship) => relationship.type === `${RELATIONSHIP_TYPES}${type}`);

export const attributeByLocalName = (attributes: Record<string, string>, name: string) =>
	Object.entries(attributes).find(([key]) => localName(key) === name)?.[1];

const localName = (name: string) => name.slice(name.indexOf(":") + 1);

/** A relationship target resolved against the part that names it, as a path inside the package. */
function resolvePartPath(from: string, target: string): string {
	const path = new URL(target, `file:///${from}`).pathname.replace(/^\/+/, "");
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}
