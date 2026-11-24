import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

export const CATALOG_PROPS_ERROR_CODE = "catalog-props-unreadable";

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A settings save refused because the catalog's own file does not read: writing it would replace what it holds. */
export default class CatalogPropsError extends DefaultError {
	constructor(catalogName: string, path: string) {
		super(
			t("catalog.error.props-unreadable.body")
				.replace("{{name}}", escapeHtml(catalogName))
				.replace("{{path}}", escapeHtml(path)),
			null,
			{ errorCode: CATALOG_PROPS_ERROR_CODE, html: true, path },
			false,
			t("catalog.error.props-unreadable.title"),
		);
	}
}
