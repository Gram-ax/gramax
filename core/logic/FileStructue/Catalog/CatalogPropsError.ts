import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

export const CATALOG_PROPS_ERROR_CODE = "catalog-props-unreadable";

/** A settings save refused because the catalog's own file does not read: writing it would replace what it holds. */
export default class CatalogPropsError extends DefaultError {
	constructor(catalogName: string, path: string) {
		const values = { name: catalogName, path };
		super(
			t("catalog.error.props-unreadable.body", values),
			null,
			{
				errorCode: CATALOG_PROPS_ERROR_CODE,
				path,
				messageTemplate: { key: "catalog.error.props-unreadable.body", values },
				titleTemplate: { key: "catalog.error.props-unreadable.title", values: {} },
			},
			// Only the reader can fix the file, so this is a decision, not a breakage.
			true,
			t("catalog.error.props-unreadable.title"),
		);
	}
}
