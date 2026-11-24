import docx from "@dynamicImports/docx";
import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import getGalleryItemRatio, { type GalleryItemAttrs } from "@ext/markdown/elements/gallery/logic/getGalleryItemRatio";
import getMosaicRegions, { type MosaicRegion } from "@ext/markdown/elements/gallery/logic/getMosaicRegions";
import layoutMosaic from "@ext/markdown/elements/gallery/logic/layoutMosaic";
import AnnotationText from "@ext/markdown/elements/image/word/imageEditor/AnnotationText";
import { TWIPS_PER_PIXEL } from "@ext/markdown/elements/table/word/transformer/WordTableWidthCalculator";
import type { WordBlockChild } from "@ext/wordExport/options/WordTypes";
import { getWordBordersType, MAX_WIDTH, WordBlockType } from "@ext/wordExport/options/wordExportSettings";
import type { FileChild } from "@ext/wordExport/types";
import type { JSONContent } from "@tiptap/core";

type GalleryChild = Tag | JSONContent;

const CELL_GAP_PX = 4;
const CELL_MARGIN_TWIPS = CELL_GAP_PX * TWIPS_PER_PIXEL;

const childrenOf = (tag: GalleryChild) => (("children" in tag ? tag.children : tag.content) ?? []) as GalleryChild[];
const attrsOf = (tag: GalleryChild) => ("attributes" in tag ? tag.attributes : tag.attrs) ?? {};

export const galleryWordLayout: WordBlockChild = async ({ state, tag, addOptions }) => {
	const { Paragraph, Table, TableCell, TableRow, WidthType } = await docx();
	const borders = (await getWordBordersType())[WordBlockType.tabs];

	const items = childrenOf(tag).filter((child) => typeof child === "object" && child);
	if (!items.length) return [];

	const ratios = items.map((item) => getGalleryItemRatio(attrsOf(item) as GalleryItemAttrs));
	const region = getMosaicRegions(layoutMosaic(ratios, { width: MAX_WIDTH, spacing: CELL_GAP_PX }).items);

	const renderRegion = async (current: MosaicRegion, width: number): Promise<FileChild[]> => {
		if (current.kind === "item")
			return state.renderBlock(items[current.index], { ...addOptions, maxPictureWidth: width });

		if (current.kind === "rows")
			return (await Promise.all(current.children.map((child) => renderRegion(child, width)))).flat();

		const widths = current.shares.map((share) => Math.floor(share * width));
		const cells = await Promise.all(
			current.children.map(async (child, index) => {
				const content = await renderRegion(child, widths[index] - CELL_GAP_PX);
				return new TableCell({
					children: content.length ? content : [new Paragraph({})],
					width: { size: widths[index] * TWIPS_PER_PIXEL, type: WidthType.DXA },
					margins: { left: CELL_MARGIN_TWIPS, right: CELL_MARGIN_TWIPS },
				});
			}),
		);

		return [
			new Table({
				rows: [new TableRow({ children: cells, cantSplit: true })],
				width: { size: width * TWIPS_PER_PIXEL, type: WidthType.DXA },
				columnWidths: widths.map((cellWidth) => cellWidth * TWIPS_PER_PIXEL),
				borders,
			}),
		];
	};

	const width = addOptions?.maxPictureWidth ?? MAX_WIDTH;
	const content = await renderRegion(region, width);
	const caption = await AnnotationText.getText(attrsOf(tag).title as string, [], addOptions);
	return [...content, ...caption];
};
