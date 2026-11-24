import type { TranslationKey } from "@ext/localization/locale/translate";

export interface TemplateLink {
	href: string;
	text: string;
}

export type TemplateValue = string | TemplateLink;

export const isTemplateLink = (value: TemplateValue): value is TemplateLink =>
	typeof value === "object" && value !== null && "href" in value;

/** Key and values rather than a built string: errors cross the api as plain data, and the dialog renders values as elements. */
export interface MessageTemplate {
	key: TranslationKey;
	values: Record<string, TemplateValue>;
}

export default MessageTemplate;
