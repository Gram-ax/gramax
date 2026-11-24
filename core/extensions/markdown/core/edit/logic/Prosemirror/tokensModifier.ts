/** biome-ignore-all lint/suspicious/noExplicitAny: expected */

import { SCALABLE_NODES } from "@ext/article/extensions/scale/models/Scale";
import type { ParseSpec } from "@ext/markdown/core/edit/logic/Prosemirror/from_markdown";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import assignArticleComment from "@ext/markdown/elements/comment/edit/logic/assignArticleComment";
import { COMMENT_TOKEN_TYPES } from "@ext/markdown/elements/comment/edit/model/consts";
import { FLOAT_ALIGN_VALUES, FLOAT_NODES } from "@ext/markdown/elements/float/edit/model/consts";
import { PROPERTY_NODES } from "@ext/properties/models/consts";

const readAttr = (tok: any, name: string) => {
	if (Array.isArray(tok?.attrs)) return tok.attrs.find(([key]: [string]) => key === name)?.[1] ?? null;
	return tok?.attrs?.[name] ?? null;
};

const readFloat = (tok: any) => {
	const float = readAttr(tok, "float");
	return FLOAT_ALIGN_VALUES.includes(float) ? float : null;
};

const tokensModifier = (
	tokens: Record<string, ParseSpec>,
	context?: PrivateParserContext,
): Record<string, ParseSpec> => {
	const modifiedTokens = { ...tokens };

	for (const [key, tk] of Object.entries(tokens)) {
		const needsComment = COMMENT_TOKEN_TYPES.includes(key);
		const needsFloat = FLOAT_NODES.includes(key);
		const needsProperty = PROPERTY_NODES.includes(key);
		const needsScale = SCALABLE_NODES.includes(key);

		if (!needsComment && !needsFloat && !needsProperty && !needsScale) continue;
		const token = tk instanceof Function ? tk(context) : tk;

		if (token.getAttrs) {
			const originalGetAttrs = token.getAttrs;
			modifiedTokens[key] = {
				...token,
				getAttrs: async (tok, tokens, i) => {
					const newAttrs = await originalGetAttrs(tok, tokens, i);

					if (needsComment) {
						const comment = readAttr(tok, "comment");
						if (comment) {
							newAttrs.comment = comment;
							assignArticleComment(context, comment.id);
						}
					}

					if (needsFloat) {
						const float = readFloat(tok);
						if (float) newAttrs.float = float;
					}

					if (needsProperty) {
						const property = readAttr(tok, "property");
						if (property) newAttrs.property = property;
					}

					if (needsScale) {
						const scale = readAttr(tok, "scale");
						if (scale) newAttrs.scale = scale;
					}

					return newAttrs;
				},
			};
		} else if (token.attrs instanceof Function) {
			const originalAttrs = token.attrs;

			modifiedTokens[key] = {
				...token,
				attrs: (tok) => {
					const attrs = originalAttrs(tok);

					if (needsComment) {
						const comment = readAttr(tok, "comment");
						if (comment) {
							attrs.comment = comment;
							assignArticleComment(context, comment.id);
						}
					}

					if (needsFloat) {
						const float = readFloat(tok);
						if (float) attrs.float = float;
					}

					if (needsProperty) {
						const property = readAttr(tok, "property");
						if (property) attrs.property = property;
					}

					if (needsScale) {
						const scale = readAttr(tok, "scale");
						if (scale) attrs.scale = scale;
					}

					return attrs;
				},
			};
		} else {
			modifiedTokens[key] = {
				...token,
				getAttrs: (tok) => {
					const result: any = {};

					if (needsComment) {
						const comment = readAttr(tok, "comment");
						if (comment) {
							result.comment = comment;
							assignArticleComment(context, comment.id);
						}
					}

					if (needsFloat) {
						const float = readFloat(tok);
						if (float) result.float = float;
					}

					if (needsProperty) {
						const property = readAttr(tok, "property");
						if (property) result.property = property;
					}

					if (needsScale) {
						const scale = readAttr(tok, "scale");
						if (scale) result.scale = scale;
					}

					return result;
				},
			};
		}
	}

	return modifiedTokens;
};

export default tokensModifier;
