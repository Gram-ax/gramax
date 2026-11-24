import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import usePublishProgress from "@ext/git/core/GitPublish/usePublishProgress";
import { PublishSubmit } from "./PublishSubmit";

/**
 * The going publish for a panel that has no changes left to list: after a window reload the commit is
 * already made, and the push is all that is left of the publish.
 */
export const RunningPublishStatus = () => {
	const catalogName = useCatalogPropsStore((state) => extractCatalogName(state.data?.name));
	const publish = usePublishProgress(catalogName);

	if (!publish.isRunning) return null;

	return (
		<div className="flex shrink-0 flex-col px-3 pb-3">
			<PublishSubmit fileCount={0} isDisabled isPublishing onPublish={() => undefined} totalBytes={0} />
		</div>
	);
};
