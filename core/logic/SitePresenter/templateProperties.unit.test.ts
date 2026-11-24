/**
 * @jest-environment node
 */
import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import { type Property, PropertyTypes } from "@ext/properties/models";
import Permission from "@ext/security/logic/Permission/Permission";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import getTemplateProperties from "@ext/templates/logic/getTemplateProperties";
import SitePresenter from "./SitePresenter";

class PortalReader extends User {
	override get type() {
		return "enterprise" as const;
	}
}

it("includes embedded definitions without owner access and clears them without a template", async () => {
	const definition = { id: "status", name: "Shared status", type: PropertyTypes.text } as Property;
	const owner = {
		name: "tools",
		perms: new Permission([]),
		props: { properties: [definition] },
	} as unknown as ReadonlyCatalog;
	const template = {
		props: {},
		getContent: async () => "[inline-property:status]",
	} as unknown as Article;
	const scopes = new ArticleScopes();
	scopes.register("workspace", { title: { en: "Workspace" }, resolve: async () => ({ article: template, owner }) });
	const catalog = {
		name: "docs",
		articleScopes: scopes,
		customProviders: { templateProvider: { getArticle: () => undefined } },
		aliases: { listFor: () => [] },
	} as unknown as ReadonlyCatalog;
	const article = {
		props: { template: "shared" },
		ref: { path: { value: "article.md" }, storageId: "docs" },
		getFileName: () => "article.md",
		getTitle: () => "Article",
	} as unknown as Article;
	const presenter = Object.create(SitePresenter.prototype) as SitePresenter;
	const reader = new PortalReader(true);
	reader.addCatalogPermission("docs", readPermission);
	Reflect.set(presenter, "_context", { user: reader });
	const result = await presenter.serializeArticleProps(article, "/docs/article", catalog);
	expect(result.templateProperties).toEqual([definition]);
	delete article.props.template;
	expect((await presenter.serializeArticleProps(article, "/docs/article", catalog)).templateProperties).toEqual([]);
});

class PortalUser extends User {
	override get type() {
		return "enterprise" as const;
	}
}

it.each(["editor", "portal"])(
	"exposes only referenced legacy definitions in an embedded article for a %s reader",
	async (mode) => {
		const visible = { id: "visible", name: "Visible", type: PropertyTypes.enum, values: ["shown"] } as Property;
		const secret = {
			id: "unused-secret",
			name: "Internal account",
			type: PropertyTypes.enum,
			values: ["confidential"],
		} as Property;
		const owner = {
			name: "tools",
			perms: new Permission([]),
			props: { properties: [] },
		} as unknown as ReadonlyCatalog;
		const template = {
			props: { customProperties: [visible, secret] },
			getContent: async () => "[inline-property:visible]",
		} as unknown as Article;
		const scopes = new ArticleScopes();
		scopes.register("workspace", {
			title: { en: "Workspace" },
			resolve: async () => ({ article: template, owner }),
		});
		const catalog = {
			name: "docs",
			articleScopes: scopes,
			customProviders: { templateProvider: { getArticle: () => undefined } },
			aliases: { listFor: () => [] },
		} as unknown as ReadonlyCatalog;
		const article = {
			props: { template: "shared" },
			ref: { path: { value: "article.md" }, storageId: "docs" },
			getFileName: () => "article.md",
			getTitle: () => "Article",
		} as unknown as Article;
		const user = mode === "portal" ? new PortalUser(true) : new User(true);
		user.addCatalogPermission("docs", readPermission);
		const presenter = Object.create(SitePresenter.prototype) as SitePresenter;
		Reflect.set(presenter, "_context", { user });
		expect((await presenter.serializeArticleProps(article, "/docs/article", catalog)).templateProperties).toEqual([
			visible,
		]);
		expect(await getTemplateProperties(catalog, "shared", new PortalUser(true))).toEqual([]);
	},
);
