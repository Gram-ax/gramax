import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleScopes, { type ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import { type Property, PropertyTypes } from "@ext/properties/models";
import Permission from "@ext/security/logic/Permission/Permission";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import getTemplateProperties, { getEmbeddedTemplateProperties } from "./getTemplateProperties";

/** A signed-in user of a portal: the security rules let a base user read everything. */
class PortalUser extends User {
	override get type() {
		return "enterprise" as const;
	}
}

const reading = (...catalogNames: string[]) => {
	const user = new PortalUser(true);
	for (const name of catalogNames) user.addCatalogPermission(name, readPermission);
	return user;
};

const template = (status: string) => ({ props: { customProperties: [{ name: "status", values: [status] }] } });

const own = template("own");
const shared = template("shared");
const ownerProperties: Property[] = [];
const owner = { name: "tools", perms: new Permission([]), props: { properties: ownerProperties } };
const articleScopes = new ArticleScopes();
articleScopes.register("scope", {
	title: { en: "the scope" },
	resolve: async (_, id) => (id === "shared" ? ({ article: shared, owner } as unknown as ResolvedArticle) : null),
});
const catalog = {
	name: "docs",
	props: { properties: [] },
	perms: new Permission([]),
	articleScopes,
	customProviders: { templateProvider: { getArticle: (id: string) => (id === "own" ? own : undefined) } },
} as unknown as ReadonlyCatalog;

describe("getTemplateProperties", () => {
	afterEach(() => ownerProperties.splice(0));

	it("resolves only the owning catalog definitions used by the template, in both tag syntaxes", async () => {
		const inline = { id: "inline", name: "Shared text", type: PropertyTypes.text } as Property;
		const block = { id: "block", name: "Shared block", type: PropertyTypes.blockMd } as Property;
		const unrelated = { id: "unrelated", name: "Unrelated", type: PropertyTypes.text } as Property;
		ownerProperties.push(inline, block, unrelated);
		const content =
			'[inline-property:inline]\n\n<block-property bind="block">\n\n</block-property>\n\n`[inline-property:unrelated]`';
		Object.assign(shared, { getContent: async () => content });
		expect(await getEmbeddedTemplateProperties(catalog, "shared")).toEqual([inline, block]);
		expect(await getTemplateProperties(catalog, "shared")).toEqual(shared.props.customProperties);
	});

	it("tells a user who cannot read the catalog that owns a template nothing of its properties", async () => {
		expect(await getTemplateProperties(catalog, "shared", reading("docs"))).toEqual([]);
	});

	it("gives a reader of the catalog that owns a template its properties", async () => {
		expect(await getTemplateProperties(catalog, "shared", reading("docs", "tools"))).toEqual(
			shared.props.customProperties,
		);
	});

	it("gives an export, which names no user, the properties of a template from another catalog", async () => {
		expect(await getTemplateProperties(catalog, "shared")).toEqual(shared.props.customProperties);
	});

	it("gives the properties of the catalog's own template without asking about another catalog", async () => {
		expect(await getTemplateProperties(catalog, "own", reading("docs"))).toEqual(own.props.customProperties);
	});
});
