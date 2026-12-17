import type { ApplyWorkspaceLfsMigrationResult } from "@app/commands/versionControl/lfs/applyWorkspaceLfsMigration";
import type { CheckWorkspaceLfsDivergenceResult } from "@app/commands/versionControl/lfs/checkWorkspaceLfsDivergence";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import type { WorkspaceLfsDivergence } from "@ext/enterprise/lfs/workspaceLfsMigration";
import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import { PublishEmitter } from "@ext/git/actions/Publish/logic/PublishEmitter";
import type { LfsMigrationDialogProps } from "@ext/git/actions/Sync/components/LfsMigrationDialog";

// Not awaited by the sync: the dialog publishes through the ordinary publish, which starts with a sync
// of its own, and conflicts of that sync open the regular resolver there.
const openLfsMigrationDialog = (apiUrlCreator: ApiUrlCreator, divergence: WorkspaceLfsDivergence) => {
	if (ModalToOpenService.hasValue()) return;

	ModalToOpenService.setValue<LfsMigrationDialogProps>(ModalToOpen.LfsMigration, {
		apiUrlCreator,
		fileDiff: divergence.fileDiff,
		added: divergence.added,
		removed: divergence.removed,
		onSettled: (mergeData) => {
			ModalToOpenService.resetValue();
			tryOpenMergeConflict({ mergeData });
		},
	});
};

const runLfsMigrationFlow = async (apiUrlCreator: ApiUrlCreator): Promise<void> => {
	// A publish going for the catalog carries the files a migration staged for it; checked now, they
	// would read as a legacy staged `.gitattributes` and be pushed on their own.
	if (PublishEmitter.isPublishing(extractCatalogName(apiUrlCreator.catalogName))) return;

	const res = await FetchService.fetch<CheckWorkspaceLfsDivergenceResult>(
		apiUrlCreator.checkWorkspaceLfsDivergence(),
		undefined,
		MimeTypes.text,
		Method.POST,
		false,
	);
	if (!res.ok) return;

	const divergence = await res.json();
	if (!divergence) return;

	const diverged = divergence.added.length > 0 || divergence.removed.length > 0;
	if (!diverged && !divergence.legacyStaged) return;

	if (diverged && !divergence.autoMigrate) {
		openLfsMigrationDialog(apiUrlCreator, divergence);
		return;
	}

	// Cloud applies the same migration as the dialog, including error notifications. A legacy
	// staged file without divergence is still absorbed silently on every platform.
	const applyRes = await FetchService.fetch<ApplyWorkspaceLfsMigrationResult>(
		apiUrlCreator.applyWorkspaceLfsMigration(),
		undefined,
		MimeTypes.text,
		Method.POST,
		diverged,
	);
	if (applyRes.ok) tryOpenMergeConflict({ mergeData: (await applyRes.json()).mergeData });
};

export default runLfsMigrationFlow;
