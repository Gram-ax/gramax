import type { ReadonlyBaseCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import getAllCatalogProperties from "@ext/properties/logic/getAllCatalogProps";
import type { Property, PropertyID } from "@ext/properties/models";
import { normalizeCatalogProperties } from "@ext/serach/components/utils/normalizeProperties";

const getCatalogPropertyMap = (catalog: ReadonlyBaseCatalog): Map<PropertyID, Property> =>
	new Map(normalizeCatalogProperties(getAllCatalogProperties(catalog)).map((property) => [property.id, property]));

export default getCatalogPropertyMap;
