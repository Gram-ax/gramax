import type { FormatterType } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import alertFormatter from "@ext/markdown/elements/alert/edit/logic/xml/alertFormatter";
import noteFormatter from "@ext/markdown/elements/note/edit/logic/xml/noteFormatter";
import tableCellFormatter from "@ext/markdown/elements/table/edit/logic/formatters/xml/tableCellFormatter";
import tableFormatter from "@ext/markdown/elements/table/edit/logic/formatters/xml/tableFormatter";
import tableRowFormatter from "@ext/markdown/elements/table/edit/logic/formatters/xml/tableRowFormatter";
import screenSymbols from "@ext/markdown/logic/screenSymbols";

type expextedValueType = string | string[] | boolean | number;
const angleTag = { OPEN: "<", CLOSE: ">", SELF_CLOSE: " />" };

const processValue = (value: expextedValueType) => {
	if (Array.isArray(value)) return screenSymbols(JSON.stringify(value));
	// `screenSymbols` walks the value as a string, and a boolean has no characters to walk: written
	// straight through, `true` came out as an empty attribute.
	return screenSymbols(typeof value === "string" ? value : String(value));
};

export function createDataValue(attrs: Record<string, expextedValueType>) {
	if (!attrs) return "";
	return Object.entries(attrs)
		.filter(([, value]) => value)
		.map(([key, value]) => ` ${key}="${processValue(value)}"`)
		.join("");
}

const XmlFormatter: FormatterType = {
	nodeFormatters: {
		alert: alertFormatter,
		note: noteFormatter,
		table: tableFormatter,
		tableRow: tableRowFormatter,
		tableCell: tableCellFormatter,
	},
	openTag: (tagName: string, attributes?: Record<string, expextedValueType>, selfClosing?: boolean) => {
		const attrsStr = createDataValue(attributes);
		return `${angleTag.OPEN}${tagName}${attrsStr}${selfClosing ? angleTag.SELF_CLOSE : angleTag.CLOSE}`;
	},

	closeTag: (tagName: string) => {
		return `${angleTag.OPEN}/${tagName}${angleTag.CLOSE}`;
	},
	indentsContainers: true,
	supportedElements: [
		"fragment",
		"tabs",
		"scenario",
		"gallery",
		"HTML",
		"view",
		"drawio",
		"mermaid",
		"plant-uml",
		"bpmn",
		"salt",
		"openApi",
		"video",
		"icon",
		"comment",
	],
};

export default XmlFormatter;
