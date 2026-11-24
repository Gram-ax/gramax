// A brace inside an attribute value stops the parser from recognising the tag, so regex quantifiers are stored as entities.
export const encodePatternAttr = (pattern: string) => pattern.replace(/\{/g, "&#123;").replace(/\}/g, "&#125;");

export const decodePatternAttr = (value: string) => value.replace(/&#123;/g, "{").replace(/&#125;/g, "}");
