import { pdfToArticleItems } from "@ics/article-search-pdf-parse";
import mammoth from "mammoth";
import * as officeParsers from "./officeToArticleItems";
import type { HandlerContext } from "./resourceParse.base.worker";

export const staticResourceParsers: Pick<HandlerContext, "loadDocx" | "loadPdf" | "loadOffice"> = {
	loadDocx: () => mammoth.convertToHtml,
	loadPdf: () => pdfToArticleItems,
	loadOffice: () => officeParsers,
};
