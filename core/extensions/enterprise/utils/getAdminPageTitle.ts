import { Page } from "@ext/enterprise/types/Page";
import t from "@ext/localization/locale/translate";

export function getAdminPageTitle(page: Page): string {
	switch (page) {
		case Page.STYLEGUIDE:
			return t("enterprise.admin.pages.check");
		default:
			return t(`enterprise.admin.pages.${page}`);
	}
}

export function getAdminPageDescription(page: Page): string {
	return t(`enterprise.admin.page-descriptions.${page}`);
}
