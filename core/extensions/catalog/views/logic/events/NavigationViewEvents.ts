import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import groupNavigationTree from "@ext/catalog/views/logic/utils/groupNavigationTree";
import { resolveGroupBy } from "@ext/catalog/views/logic/utils/resolveGroupBy";
import type Navigation from "@ext/navigation/catalog/main/logic/Navigation";
import getCatalogPropertyMap from "@ext/properties/logic/grouping/getCatalogPropertyMap";

export default class NavigationViewEvents implements EventHandlerCollection {
	constructor(private _nav: Navigation) {}

	mount(): void {
		this._nav.events.on("built-nav-tree", ({ catalog, mutableTree, metadata }) => {
			const view = catalog.props.resolvedView;
			if (!view) return;

			mutableTree.tree = groupNavigationTree(
				mutableTree.tree,
				metadata,
				resolveGroupBy(view.groupBy),
				getCatalogPropertyMap(catalog),
			);
		});
	}
}
