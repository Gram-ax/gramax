import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import Path from "@core/FileProvider/Path/Path";
import { isLogoIcon } from "@ext/catalog/logo/catalogLogoIcon";
import Theme from "@ext/Theme/Theme";

const deleteLogo: Command<{ catalogName: string; themes: Theme[] }, void> = Command.create({
	path: "catalog/logo/delete",
	kind: ResponseKind.none,
	middlewares: [new DesktopModeMiddleware()],

	async do({ catalogName, themes }) {
		const workspace = this._app.wm.current();
		const catalog = await workspace.getBaseCatalog(catalogName);
		if (!catalog) return;

		const logoPathOf = (theme: Theme): string =>
			theme === Theme.light ? catalog.props.logo : catalog.props[`logo_${theme}`];

		// Catalogs saved before logos got per-theme file names keep both props on one file.
		// It goes only when every theme that uses it is being replaced.
		const keptPaths = new Set(
			Object.values(Theme)
				.filter((theme) => !themes.includes(theme))
				.map(logoPathOf),
		);
		const paths = new Set(
			themes.map(logoPathOf).filter((path) => path && !isLogoIcon(path) && !keptPaths.has(path)),
		);

		for (const path of paths) {
			await workspace.getFileProvider().delete(catalog.getRootCategoryDirectoryPath().join(new Path(path)));
		}
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		const themes = q.themes.split(",").filter((theme): theme is Theme => Object.hasOwn(Theme, theme));
		return { ctx, catalogName, themes };
	},
});

export default deleteLogo;
