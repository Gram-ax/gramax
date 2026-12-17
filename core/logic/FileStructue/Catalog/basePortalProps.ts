import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { PortalProps } from "@core/FileStructue/Catalog/portalProps";

/** A version page takes the portal switches of its base catalog: the `.doc-root.yaml` of an old tag may predate them. */
export const basePortalProps = (
	catalogs: Map<string, { props: { portal?: PortalProps } }>,
	catalogName: string,
): PortalProps | undefined => catalogs.get(BaseCatalog.parseName(catalogName).name)?.props.portal;
