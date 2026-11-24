import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleScopes, { type ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import Permission from "@ext/security/logic/Permission/Permission";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import getTemplateProperties from "./getTemplateProperties";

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
const owner = { name: "tools", perms: new Permission([]) };
const articleScopes = new ArticleScopes();
articleScopes.register("scope", {
	title: { en: "the scope" },
	resolve: async (_, id) => (id === "shared" ? ({ article: shared, owner } as unknown as ResolvedArticle) : null),
});
const catalog = {
	name: "docs",
	perms: new Permission([]),
	articleScopes,
	customProviders: { templateProvider: { getArticle: (id: string) => (id === "own" ? own : undefined) } },
} as unknown as ReadonlyCatalog;

describe("getTemplateProperties", () => {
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
