import getApplication from "@app/node/app";
import { PortalUser } from "@app/test/serverAccess";
import SecurityRules from "@ext/security/logic/SecurityRules";
import getItemRef from "../../workspace/test/getItemRef";

// `private: true` in the fixtures means the reader needs the default "ics-it" permission on the catalog.
const PRIVATE_PERMISSION = "ics-it";

describe("Security Rules фильтрует приватные", () => {
	describe("item", () => {
		test.each([
			["article", "RulseArticleTestCatalog", "category/testRules.md"],
			["category", "RulesCategoryTestCatalog", "category/_index.md"],
		])("%s is hidden from a reader without its permission and shown to one who has it", async (_, name, path) => {
			const app = await getApplication();
			const catalog = await app.wm.current().getContextlessCatalog(name);
			const item = catalog.findItemByItemRef(getItemRef(catalog, path));
			const canRead = (user: PortalUser) => new SecurityRules(user).getItemFilter()(item, catalog);

			expect(item).toBeTruthy();
			expect(canRead(new PortalUser({}))).toBe(false);
			expect(canRead(new PortalUser({ catalogs: { [name]: [PRIVATE_PERMISSION] } }))).toBe(true);
		});
	});
});
