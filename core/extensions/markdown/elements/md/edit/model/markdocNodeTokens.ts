import type { ParseSpec } from "@ext/markdown/core/edit/logic/Prosemirror/from_markdown";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import resolveDbDiagram from "@ext/markdown/elements/diagramdb/logic/resolveDbDiagram";
import resolveFormula from "@ext/markdown/elements/formula/logic/resolveFormula";
import resolveImages from "@ext/markdown/elements/imgs/logic/resolveImages";
import resolveInclude from "@ext/markdown/elements/include/logic/resolveInclude";
import resolveVariable from "@ext/markdown/elements/md/logic/resolveVariable";
import { MARKDOC_NODES } from "@ext/markdown/elements/md/model/markdocNodes";
import resolveDbTable from "@ext/markdown/elements/tabledb/logic/resolveDbTable";
import resolveTerm from "@ext/markdown/elements/term/logic/resolveTerm";

type Resolve = (
	markup: Record<string, string>,
	context: PrivateParserContext,
) => Record<string, unknown> | Promise<Record<string, unknown>>;

const RESOLVERS: Record<string, Resolve> = {
	term: resolveTerm,
	formula: resolveFormula,
	formulaBlock: resolveFormula,
	include: resolveInclude,
	"db-diagram": resolveDbDiagram,
	"db-table": resolveDbTable,
	"img-h": resolveImages("h"),
	"img-v": resolveImages("v"),
	variable: resolveVariable,
};

const markdocNodeTokens = (context?: PrivateParserContext): Record<string, ParseSpec> =>
	Object.fromEntries(
		Object.keys(MARKDOC_NODES).map((type) => [
			type,
			{
				node: type,
				getAttrs: async (tok) => {
					const { comment: _, ...markupAttrs } = tok.attrs ?? {};
					const resolve = RESOLVERS[type];
					if (!resolve) return { markupAttrs, ...markupAttrs };
					return { markupAttrs, ...(context ? await resolve(markupAttrs, context) : {}) };
				},
			},
		]),
	);

export default markdocNodeTokens;
