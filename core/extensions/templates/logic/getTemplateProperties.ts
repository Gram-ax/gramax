import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import type { ItemID } from "@ext/articleProvider/models/types";
import type { Property } from "@ext/properties/models";
import SecurityRules from "@ext/security/logic/SecurityRules";
import type User from "@ext/security/logic/User/User";
import { templatePropertyIds } from "./templatePropertyIds";

/**
 * A direct request names its `user`, to whom a template of a catalog they cannot read has no properties. An export
 * of an article built from the template names none: its reader sees what the article shows.
 */
const getTemplateProperties = async (
	catalog: ReadonlyCatalog,
	templateId: ItemID,
	user?: User,
): Promise<Property[]> => {
	const template = await ArticleProvider.resolve(catalog, "template", templateId);
	if (!template) return [];
	const { article, owner } = template;
	if (user && owner !== catalog && !SecurityRules.canReadCatalog(user, owner.perms, owner.name)) return [];
	return article.props.customProperties ?? [];
};

export const getEmbeddedTemplateProperties = async (
	catalog: ReadonlyCatalog,
	templateId: ItemID,
): Promise<Property[]> => {
	const template = await ArticleProvider.resolve(catalog, "template", templateId);
	if (!template) return [];
	const { article, owner } = template;
	const used = templatePropertyIds(await article.getContent());
	const definitions = [...(owner.props.properties ?? []), ...(article.props.customProperties ?? [])];
	const properties = new Map<string, Property>();
	for (const property of definitions) {
		const id = property.id ?? property.name;
		if (used.has(id)) properties.set(id, property);
	}
	return [...properties.values()];
};

export default getTemplateProperties;
