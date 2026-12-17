import {
	attributeByLocalName,
	type OoxmlPackage,
	relationshipOfType,
} from "@ext/serach/modulith/resourceParse/worker/ooxmlPackage";
import type { ZipEntry } from "@ext/serach/modulith/resourceParse/worker/zipArchive";

export type ParagraphVisitor = {
	heading(text: string, level: number): void;
	paragraph(text: string): void;
};

/** The body, then the footnotes and endnotes, as Word shows them; `false` for a package that is no docx. */
export async function readDocumentParagraphs(pkg: OoxmlPackage, visit: ParagraphVisitor): Promise<boolean> {
	const main = await pkg.mainPart();
	if (!main || !/(^|\/)document\.xml$/i.test(main.path)) return false;

	const rels = await pkg.relationships(main.path);
	const partOfType = (type: string) => {
		const rel = relationshipOfType(rels, type);
		return rel && pkg.part(rel.path);
	};
	const headingLevels = await readHeadingLevels(pkg, partOfType("styles"));
	for (const part of [main.entry, partOfType("footnotes"), partOfType("endnotes")]) {
		if (part) await readParagraphs(pkg, part, headingLevels, visit);
	}
	return true;
}

async function readParagraphs(
	pkg: OoxmlPackage,
	part: ZipEntry,
	headingLevels: Map<string, number>,
	visit: ParagraphVisitor,
): Promise<void> {
	// A text box holds paragraphs of its own inside a paragraph, and is saved twice: for newer Word and as a fallback.
	// The separator lines of notes are notes of their own, with a type.
	const paragraphs: { text: string; level?: number }[] = [];
	let collecting = false;
	let tabStops = false;
	let skipped = 0;
	const skips = (name: string, attributes?: Record<string, string>) =>
		name === "Fallback" ||
		((name === "footnote" || name === "endnote") && !!attributes && !!attributeByLocalName(attributes, "type"));
	const skippedNotes: string[] = [];
	await pkg.read(part, {
		open: (name, attributes) => {
			const paragraph = paragraphs.at(-1);
			if (skips(name, attributes)) {
				skipped++;
				skippedNotes.push(name);
			} else if (skipped) return;
			else if (name === "p") paragraphs.push({ text: "" });
			else if (name === "tabs") tabStops = true;
			else if (!paragraph) return;
			else if (name === "t") collecting = true;
			else if ((name === "tab" && !tabStops) || name === "br" || name === "cr") paragraph.text += " ";
			else if (name === "pStyle")
				paragraph.level = headingLevels.get(attributeByLocalName(attributes, "val") ?? "");
		},
		text: (text) => {
			if (collecting) paragraphs[paragraphs.length - 1].text += text;
		},
		close: (name) => {
			if (skipped && name === skippedNotes.at(-1)) {
				skipped--;
				skippedNotes.pop();
			} else if (skipped) return;
			else if (name === "t") collecting = false;
			else if (name === "tabs") tabStops = false;
			else if (name === "p") {
				const { text, level } = paragraphs.pop();
				const trimmed = text.trim();
				if (!trimmed) return;
				if (level) visit.heading(trimmed, level);
				else visit.paragraph(trimmed);
			}
		},
	});
}

/** Heading levels of paragraph styles by id: Word names them "heading 1"–"heading 6" whatever the interface language. */
async function readHeadingLevels(pkg: OoxmlPackage, styles: ZipEntry | undefined): Promise<Map<string, number>> {
	const levels = new Map<string, number>();
	if (!styles) return levels;
	let styleId: string | undefined;
	await pkg.read(styles, {
		open: (name, attributes) => {
			if (name === "style") styleId = attributeByLocalName(attributes, "styleId");
			const level =
				name === "name" && /^heading ([1-6])$/i.exec(attributeByLocalName(attributes, "val") ?? "")?.[1];
			if (styleId && level) levels.set(styleId, Number(level));
		},
		close: (name) => {
			if (name === "style") styleId = undefined;
		},
	});
	return levels;
}
