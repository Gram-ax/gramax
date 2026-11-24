import DateUtils from "@core-ui/utils/dateUtils";
import { catalogPropertyId } from "@ext/git/core/GitConflict/logic/mergeProperties";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import PropertyServiceProvider from "@ext/properties/components/PropertyService";
import { type Property, PropertyTypes } from "@ext/properties/models";
import type { IconCode } from "@ui-kit/Icon";
import { useMemo } from "react";

/** The fields the article's own properties editor names; any other key is someone's own frontmatter. */
const ARTICLE_FIELDS = new Set(["title", "description", "url", "searchPhrases", "expanded", "aliases"]);

const plain = (value: unknown): string | null => {
	if (value === undefined || value === null || value === "") return null;
	if (typeof value === "boolean") return value ? t("yes") : t("no");
	if (Array.isArray(value)) return value.length ? value.map((entry) => plain(entry) ?? "").join(", ") : null;
	if (typeof value === "object")
		return Object.entries(value)
			.map(([key, entry]) => `${key}: ${plain(entry) ?? ""}`)
			.join(", ");
	return String(value);
};

/** As the properties column shows it. */
const propertyValue = (property: Property, value: unknown): string | null => {
	const values = Array.isArray(value) ? value : value === undefined ? [] : [value];
	if (property.type === PropertyTypes.date) return values[0] ? DateUtils.formatDate(String(values[0])) : null;
	return plain(values);
};

/** How a frontmatter key and its value read to the reader: by the catalog's own names and types. */
const useFrontmatterFields = () => {
	const { properties } = PropertyServiceProvider.value;
	return useMemo(
		() => ({
			iconOf: (key: string): IconCode | null => {
				const id = catalogPropertyId(key);
				if (id === null) return null;
				return (properties.get(id)?.icon as IconCode) || "tag";
			},
			labelOf: (key: string) => {
				const id = catalogPropertyId(key);
				if (id !== null) return properties.get(id)?.name ?? id;
				return ARTICLE_FIELDS.has(key)
					? t(`forms.article-edit-props.props.${key}.name` as TranslationKey)
					: key;
			},
			valueOf: (key: string, value: unknown) => {
				const id = catalogPropertyId(key);
				const property = id === null ? undefined : properties.get(id);
				return property ? propertyValue(property, value) : plain(value);
			},
		}),
		[properties],
	);
};

export type FrontmatterFields = ReturnType<typeof useFrontmatterFields>;

export default useFrontmatterFields;
