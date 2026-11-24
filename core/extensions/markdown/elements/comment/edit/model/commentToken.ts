import type { ParseSpec } from "../../../../core/edit/logic/Prosemirror/from_markdown";
import type PrivateParserContext from "../../../../core/Parser/ParserContext/PrivateParserContext";
import assignArticleComment from "../logic/assignArticleComment";

function commentToken(context?: PrivateParserContext): ParseSpec {
	return {
		mark: "comment",
		getAttrs: (tok) => {
			if (!tok.attrs.id || !context) return null;
			assignArticleComment(context, tok.attrs.id);
			return { ...tok.attrs };
		},
	};
}

export default commentToken;
