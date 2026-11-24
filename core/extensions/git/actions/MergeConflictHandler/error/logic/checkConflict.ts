import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import t from "@ext/localization/locale/translate";

type CheckConflictProps = {
	apiUrlCreator: ApiUrlCreator;
	isDocportal: boolean;
	isReadOnly: boolean;
};

const checkConflict = async ({ apiUrlCreator, isDocportal, isReadOnly }: CheckConflictProps) => {
	if (isDocportal || isReadOnly) return;

	const res = await FetchService.fetch<MergeData>(apiUrlCreator.getMergeData());
	if (!res.ok) return;
	const mergeData = await res.json();
	// A deferred conflict is reported so branch switches and reloads still refuse; the article itself
	// is where it is answered, and a modal over it only hides the markers the user came to resolve.
	if (mergeData.deferred) return;
	tryOpenMergeConflict({
		mergeData,
		errorText: t("git.merge.confirm.catalog-conflict-state"),
		title: t("git.merge.error.catalog-conflict-state"),
	});
};

export default checkConflict;
