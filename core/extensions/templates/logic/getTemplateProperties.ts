import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import type { ItemID } from "@ext/articleProvider/models/types";
import type { Property } from "@ext/properties/models";
import SecurityRules from "@ext/security/logic/SecurityRules";
import type User from "@ext/security/logic/User/User";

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

export default getTemplateProperties;
