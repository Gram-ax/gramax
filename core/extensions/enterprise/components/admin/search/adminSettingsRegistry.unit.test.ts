import { sidebarSections } from "@ext/enterprise/model/AdminPageModel";
import { searchSettings, translateSettings } from "@ext/settings/components/shared";
import { ADMIN_SETTINGS, SEARCHABLE_PAGES } from "./adminSettingsRegistry";

const sidebarPages = new Set(
	sidebarSections
		.flatMap((section) => (section.kind === "pages" ? section.items : []))
		.flatMap((descriptor) => [
			descriptor.page,
			...(descriptor.type === "group" ? descriptor.children.map((child) => child.page) : []),
		]),
);

describe("adminSettingsRegistry", () => {
	it("points every entry at a page reachable from the sidebar", () => {
		const unreachable = Object.entries(ADMIN_SETTINGS).filter(([, setting]) => !sidebarPages.has(setting.location));
		expect(unreachable.map(([id]) => id)).toEqual([]);
	});

	it("lists pages in the sidebar's order", () => {
		const sidebarOrder = sidebarSections
			.flatMap((section) => (section.kind === "pages" ? section.items : []))
			.map((descriptor) => descriptor.page);
		const registryOrder = SEARCHABLE_PAGES.filter((page) => sidebarOrder.includes(page));
		expect(registryOrder).toEqual(sidebarOrder);
	});

	it("finds a page entry by its title", () => {
		const settings = translateSettings(ADMIN_SETTINGS, (key) => key);
		const found = searchSettings(settings, "enterprise.admin.pages.accessTokens").map((setting) => setting.id);
		expect(found).toContain("page:accessTokens");
	});

	it.each([
		["viewMetrics", "page:viewMetrics"],
		["feedbackRatings", "page:feedbackRatings"],
		["feedbackComments", "page:feedbackComments"],
	])("finds the page %s of a group by its own title", (page, id) => {
		const settings = translateSettings(ADMIN_SETTINGS, (key) => key);
		const found = searchSettings(settings, `enterprise.admin.pages.${page}`).map((setting) => setting.id);
		expect(found).toContain(id);
	});
});
