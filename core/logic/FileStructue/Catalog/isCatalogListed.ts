import type { CatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";

const isCatalogListed = (catalog: { props: CatalogProps; behavior: CatalogBehavior }): boolean =>
	!catalog.props.hidden && !catalog.behavior.unlisted;

export default isCatalogListed;
