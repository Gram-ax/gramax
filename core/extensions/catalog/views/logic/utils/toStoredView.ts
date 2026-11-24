import { isHierarchyGrouping, resolveGroupBy } from "@ext/catalog/views/logic/utils/resolveGroupBy";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";

const toStoredView = (view: CatalogView): CatalogView => {
	const groupBy = resolveGroupBy(view.groupBy);
	const { groupBy: _omitted, ...rest } = view;

	return isHierarchyGrouping(groupBy) ? rest : { ...rest, groupBy };
};

export default toStoredView;
