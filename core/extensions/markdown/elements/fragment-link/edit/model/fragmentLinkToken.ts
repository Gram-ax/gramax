import type { ParseSpec } from "@ext/markdown/core/edit/logic/Prosemirror/from_markdown";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import type { FragmentReference } from "@ext/markdown/elements/fragment/edit/model/types";
import { resolveFragmentLink } from "@ext/markdown/elements/fragment-link/render/model/fragmentLink";

const toMarkupValue = (value: unknown) =>
	typeof value === "number" || typeof value === "boolean" ? `${value}` : value;

const fragmentLinkToken = (context?: PrivateParserContext): ParseSpec => ({
	mark: "fragment-link",
	getAttrs: async (tok) => {
		const reference: FragmentReference = {
			id: tok.attrs.id,
			type: tok.attrs.type ?? null,
			branch: tok.attrs.branch ?? null,
		};
		const markupAttrs = Object.fromEntries(
			Object.entries(tok.attrs).map(([name, value]) => [name, toMarkupValue(value)]),
		);
		return { ...reference, markupAttrs, ...(await resolveFragmentLink(context, reference.id, reference.type)) };
	},
});

export default fragmentLinkToken;
