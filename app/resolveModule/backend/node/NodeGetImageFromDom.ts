import { ImageDimensionsFinder } from "@ext/markdown/elements/image/word/ImageDimensionsFinder";
import { MAX_WIDTH, SCALE } from "@ext/wordExport/options/wordExportSettings";
import NodeSvgToPng from "./NodeSvgToPng";

const NodeGetImageFromDom = async (tag: string) => {
	return NodeSvgToPng(tag, ImageDimensionsFinder.getSvgDimensions(tag, MAX_WIDTH), SCALE);
};

export default NodeGetImageFromDom;
