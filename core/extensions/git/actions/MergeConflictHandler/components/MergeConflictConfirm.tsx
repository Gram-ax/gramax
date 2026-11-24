import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import { useRouter } from "@core/Api/useRouter";
import FetchService from "@core-ui/ApiServices/FetchService";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { useApiUrlCreator, useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import { PUBLISH_PANEL_ID } from "@ext/git/core/GitPublish/PublishPanel/constants";
import t from "@ext/localization/locale/translate";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogIcon,
	AlertDialogTitle,
} from "@ui-kit/AlertDialog";
import { usePanelToggle } from "@ui-kit/FloatingPanel";
import { useEffect, useRef, useState } from "react";
import BranchUpdaterService from "../../Branch/BranchUpdaterService/logic/BranchUpdaterService";
import MergeConflictCaller from "../model/MergeConflictCaller";
import type MergeData from "../model/MergeData";

export interface MergeConflictConfirmProps {
	mergeData: MergeData;
	title?: string;
	errorText?: string;
	onResolve?: () => void;
	onAbort?: () => void;
}

const MergeConflictConfirm = ({ mergeData, title, errorText, onResolve, onAbort }: MergeConflictConfirmProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const getApiUrlCreator = useGetApiUrlCreator();
	const router = useRouter();
	const { open: openPublishPanel } = usePanelToggle(PUBLISH_PANEL_ID);
	const caller = mergeData.caller;

	const [isOpen, setIsOpen] = useState(true);
	const shouldAbort = useRef(true);

	const getTitle = () => {
		if (title) return title;
		if (caller === MergeConflictCaller.Branch) return t("git.merge.error.branches");
		if (caller === MergeConflictCaller.Sync) return t("git.merge.error.sync");
	};

	const getErrorText = () => {
		if (errorText) return errorText;
		if (caller === MergeConflictCaller.Branch) return t("git.merge.confirm.branch");
		if (caller === MergeConflictCaller.Sync) return t("git.merge.confirm.sync");
	};

	useEffect(() => {
		const apiUrlCreator = getApiUrlCreator();
		void (async () => {
			await BranchUpdaterService.updateBranch(apiUrlCreator);
			window.onbeforeunload = () => true;
		})();
	}, [getApiUrlCreator]);

	const onClose = async () => {
		setIsOpen(false);
		let freshMergeData: MergeData = null;
		if (shouldAbort.current) {
			const res = await FetchService.fetch<MergeData>(apiUrlCreator.abortMerge());
			freshMergeData = res.ok ? await res.json() : null;
		}
		window.onbeforeunload = undefined;

		if (freshMergeData && !freshMergeData.ok && !freshMergeData.deferred) {
			tryOpenMergeConflict({
				mergeData: freshMergeData,
				title,
				errorText: t("git.merge.conflict.resolver.description-after-failed-abort"),
				onResolve,
				onAbort,
			});
			return;
		}

		await BranchUpdaterService.updateBranch(apiUrlCreator);
		await ArticleUpdaterService.update(apiUrlCreator);
		ModalToOpenService.resetValue();
		onAbort?.();
	};

	const onOpenChange = (open: boolean) => {
		setIsOpen(open);
		if (!open) void onClose();
	};

	const openConflict = () => {
		shouldAbort.current = false;
		window.onbeforeunload = undefined;
		ModalToOpenService.resetValue();
		ArticleViewService.setDefaultView();
		// Source mode for a file the article renderer cannot parse, and the panel either way: it is the
		// list of what is left to decide, whatever holds it, and `mode=markdown` on its own only
		// switches the article already on screen — rarely one of the conflicted ones.
		router.pushQuery({ ...(router.query || {}), mode: mergeData.mergeFiles?.length ? "markdown" : undefined });
		openPublishPanel();
		void ArticleUpdaterService.update(apiUrlCreator);
	};

	return (
		<AlertDialog onOpenChange={onOpenChange} open={isOpen}>
			<AlertDialogContent status="warning">
				<AlertDialogHeader>
					<AlertDialogIcon icon="alert-circle" />
					<AlertDialogTitle>{getTitle()}</AlertDialogTitle>
					<AlertDialogDescription>
						{/** biome-ignore lint/style/useNamingConvention: expected */}
						<span dangerouslySetInnerHTML={{ __html: getErrorText() }} />
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel variant="outline">{t("cancel")}</AlertDialogCancel>
					<AlertDialogAction onClick={openConflict} variant="primary">
						{t("resolve-conflict")}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
};

export default MergeConflictConfirm;
