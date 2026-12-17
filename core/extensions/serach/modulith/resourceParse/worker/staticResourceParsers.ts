import { pdfToArticleItems } from "@ics/article-search-pdf-parse";
import * as officeParsers from "./officeToArticleItems";
import type { HandlerContext } from "./resourceParse.base.worker";

export const staticResourceParsers: Pick<HandlerContext, "loadPdf" | "loadOffice"> = {
	loadPdf: () => pdfToArticleItems,
	loadOffice: () => officeParsers,
};
