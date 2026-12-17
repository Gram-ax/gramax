import {
	articleMd,
	createSandbox,
	docRoot,
	PortalContext,
	PortalUser,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import { ContentLanguage } from "@ext/localization/core/model/Language";

jest.mock("@ext/enterprise/notifications/logic/catalogResourceId", () => ({ catalogResourceId: () => "team/docs" }));

test.each(["", "ru/"])(
	"a notification resolves the translation under docs/%s and protects hidden parents",
	async (root) => {
		const sandbox = createSandbox({
			[`docs/${root}.doc-root.yaml`]: docRoot("docs", "language: ru\nsupportedLanguages: [ru, en]"),
			[`docs/${root}card.md`]: articleMd("Карта"),
			[`docs/${root}en/_index.md`]: articleMd("English"),
			[`docs/${root}en/card.md`]: articleMd("Card"),
			[`docs/${root}en/internal/_index.md`]: "---\ntitle: Internal\nhidden: true\n---\n",
			[`docs/${root}en/internal/private.md`]: articleMd("Private"),
		});
		try {
			const { commands } = await startServerApp(sandbox.root);
			const user = new PortalUser({ catalogs: { docs: ["ReadCatalogContent"] } });
			const open = (path: string, contentLanguage: ContentLanguage) =>
				commands.enterprise.notifications.resolve.do({
					ctx: new PortalContext({ user, contentLanguage }),
					resourceId: "team/docs",
					path: root + path,
				});
			await expect(open("en/card.md", ContentLanguage.ru)).resolves.toMatchObject({
				kind: "article",
				pathname: "/docs/en/card",
			});
			await expect(open("card.md", ContentLanguage.en)).resolves.toMatchObject({ kind: "article" });
			await expect(open("en/internal/private.md", ContentLanguage.ru)).resolves.toEqual({ kind: "noAccess" });
			expect(commands.enterprise.notifications.broadcast).not.toHaveProperty("article");
		} finally {
			resetServerApp();
			sandbox.dispose();
		}
	},
);
