import { logError } from "@ext/loggers/opentelemetry";
import { WordImageExporter } from "@ext/markdown/elements/image/word/WordImageProcessor";
import type { WordInlineChild } from "@ext/wordExport/options/WordTypes";
import { ICON_SIZE } from "@ext/wordExport/options/wordExportSettings";
import React from "react";
import ReactDOMServer from "react-dom/server";
import { type IconCode, LucideIcon } from "../../../../../../components/Atoms/Icon/LucideIcon";

export const iconWordLayout: WordInlineChild = async ({ tag }) => {
	const attrs = tag.attrs;
	try {
		return [attrs.svg ? await getHtmlIcon(attrs.svg) : await getIconFromString(attrs.code)];
	} catch (error) {
		logError("word-icon-render-failed", error, { code: attrs.code });
		return [];
	}
};

export const getIconFromString = async (icon: string) => {
	let svgIcon = await LucideIcon(icon as IconCode);
	if (!svgIcon) svgIcon = await LucideIcon("circle-help");
	return await getHtmlIcon(ReactDOMServer.renderToString(React.createElement(svgIcon)));
};

const getHtmlIcon = async (svgCode: string) => {
	return await WordImageExporter.getImageFromSvgString(svgCode, ICON_SIZE);
};
