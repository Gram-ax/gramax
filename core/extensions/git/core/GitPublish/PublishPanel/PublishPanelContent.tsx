import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import useSetArticleDiffView from "@core-ui/hooks/diff/useSetArticleDiffView";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useEditorStore } from "@core-ui/stores/EditorStore";
import { useItemLinks } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import { useScrollPositionStore } from "@core-ui/stores/ScrollPositionStore";
import { useDiffExtendedMode } from "@ext/git/core/Diff/components/store/DiffExtendedModeStore";
import {
	getPreferredDiffEnabled,
	setPreferredDiffEnabled,
} from "@ext/git/core/Diff/components/store/DiffPreferenceStore";
import { setDiffEnabled } from "@ext/git/core/Diff/components/store/DiffViewModeStore";
import { useDiffSwitch } from "@ext/git/core/Diff/logic/hooks/useDiffToggle";
import { useLeaveDiffView } from "@ext/git/core/Diff/logic/hooks/useLeaveDiffView";
import {
	countSelectedBytes,
	countSelectedVisibleEntries,
	countVisibleOverview,
	isDiffEntryVisible,
} from "@ext/git/core/Diff/logic/utils/visibleDiffEntries";
import ArticleConflictFileView from "@ext/git/core/GitConflict/components/ArticleConflictFileView";
import { conflictsWithPath } from "@ext/git/core/GitConflict/logic/conflictSiblingPath";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { getCheckedFilePaths, summarizeArticleCheck } from "@ext/git/core/GitPublish/articleCheck/articleCheck";
import usePublishArticleCheck from "@ext/git/core/GitPublish/articleCheck/usePublishArticleCheck";
import { getDiscardPaths } from "@ext/git/core/GitPublish/logic/getDiscardPaths";
import { openPublishEntry } from "@ext/git/core/GitPublish/logic/publishEntryOpeners";
import { useDiscard } from "@ext/git/core/GitPublish/useDiscard";
import usePublish from "@ext/git/core/GitPublish/usePublish";
import usePublishDiffEntries from "@ext/git/core/GitPublish/usePublishDiffEntries";
import usePublishHealth from "@ext/git/core/GitPublish/usePublishHealth";
import usePublishSelection from "@ext/git/core/GitPublish/usePublishSelectedFiles";
import { openHealthcheckModal } from "@ext/healthcheck/components/HealthcheckTrigger";
import t from "@ext/localization/locale/translate";
import useIsSourceDataValid from "@ext/storage/components/useIsSourceDataValid";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import {
	PanelEmptyState,
	PanelEmptyStateDescription,
	PanelEmptyStateIcon,
	PanelEmptyStateTitle,
	useFloatingPanelStore,
} from "@ui-kit/FloatingPanel";
import { Loader } from "@ui-kit/Loader";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { articlesLabel, PublishCheckStatus } from "./components/PublishCheckStatus";
import { PublishConflictStatus } from "./components/PublishConflictStatus";
import { PublishFooter } from "./components/PublishFooter";
import { PublishSelectAllRow } from "./components/PublishSelectAllRow";
import { PublishTree } from "./components/PublishTree";
import { RunningPublishStatus } from "./components/RunningPublishStatus";
import { CANCELLED_HOLD_MS, PUBLISH_COMPLETED_HOLD_MS } from "./components/usePublishActionState";
import { PUBLISH_PANEL_ID } from "./constants";
import usePublishHealthOnConflictChange from "./hooks/usePublishHealthOnConflictChange";
import { useLeaveDeletedArticle } from "./useLeaveDeletedArticle";

/** A conflicted file is answered where it is read, never published or discarded from here. */
const conflictedPaths = (entries: DiffFlattenTreeAnyItem[] | undefined) =>
	new Set(
		(entries ?? []).flatMap((entry) =>
			entry.type !== "node" && entry.overview.status === FileStatus.conflict ? [entry.filepath.new] : [],
		),
	);

const viewOnScreen = (panelView: typeof ArticleViewService.currentView) => {
	if (ArticleViewService.isDefaultView()) return "article";
	return ArticleViewService.currentView === panelView ? "panel" : "foreign";
};

export const PublishPanelContent = () => {
	const apiUrlCreator = useApiUrlCreator();
	const apiUrlCreatorRef = useRef(apiUrlCreator);
	apiUrlCreatorRef.current = apiUrlCreator;

	const [isDiscarding, setIsDiscarding] = useState(false);
	const [isWaitingHealth, setIsWaitingHealth] = useState(false);
	const [isShowingCompletion, setIsShowingCompletion] = useState(false);
	const [isShowingUnpublished, setIsShowingUnpublished] = useState(false);
	const [activePath, setActivePath] = useState<string>(null);

	const isOpen = useFloatingPanelStore((state) => !!state.panels[PUBLISH_PANEL_ID]?.isOpen);
	const setIsOpen = useFloatingPanelStore((state) => state.setIsOpen);
	const clearAllPositions = useScrollPositionStore((state) => state.clearAll);
	const extendedMode = useDiffExtendedMode();
	const { enable: enableDiff, disable: disableDiff, isOn: diffOn, isCurrentArticle } = useDiffSwitch();
	const diffSwitchRef = useRef({ enableDiff, disableDiff });
	diffSwitchRef.current = { enableDiff, disableDiff };
	const diffOnRef = useRef(diffOn);
	diffOnRef.current = diffOn;
	const setArticleDiffView = useSetArticleDiffView(null, "HEAD");
	const panelView = useRef<typeof ArticleViewService.currentView>(null);
	const canPush = useIsSourceDataValid();

	const {
		waitForCurrentCheck,
		isProtectedBranch,
		hasGitConflicts,
		hasArticleConflicts,
		canPublishAround,
		conflicts,
		recheck,
	} = usePublishHealth(canPush);

	const conflictPaths = useMemo(() => new Set(conflicts.map((conflict) => conflict.path)), [conflicts]);
	const fileConflictPaths = useMemo(
		() => new Set(conflicts.filter((conflict) => conflict.kind === "file").map((conflict) => conflict.path)),
		[conflicts],
	);

	const { diffTree, isEntriesLoading, isEntriesReady, resetDiffTree } = usePublishDiffEntries({ autoUpdate: isOpen });
	const { selectedFiles, isSelectedAll, selectFile, selectAll, isSelected, resetSelection } = usePublishSelection({
		diffTree,
		conflictPaths,
	});
	const allConflicted = useMemo(
		() => new Set([...conflictedPaths(diffTree?.data), ...conflictPaths]),
		[diffTree, conflictPaths],
	);
	const hasSelectedConflicts = [...selectedFiles].some((path) => conflictsWithPath(path, allConflicted));

	const checkedFilePaths = useMemo(() => getCheckedFilePaths(diffTree?.data), [diffTree]);
	const articleCheck = usePublishArticleCheck({
		isOpen,
		isReady: isEntriesReady && !isEntriesLoading,
		filePaths: checkedFilePaths,
	});
	const articleCheckSummary = useMemo(
		() => summarizeArticleCheck(articleCheck.problems, (filePath) => isSelected(filePath)),
		[articleCheck.problems, isSelected],
	);
	const isArticleCheckBlocking = articleCheck.state === "checking" || articleCheckSummary.blockingArticles > 0;
	const itemLinks = useItemLinks();
	const checkWholeCatalog = useCallback(() => openHealthcheckModal(itemLinks), [itemLinks]);

	const onChangesClear = useCallback(() => {
		resetSelection();
		clearAllPositions();
		setIsOpen(PUBLISH_PANEL_ID, false);
	}, [resetSelection, clearAllPositions, setIsOpen]);

	const leaveDiffView = useLeaveDiffView();
	const onPublished = useCallback(() => {
		setIsShowingCompletion(true);
	}, []);

	useEffect(() => {
		if (!isShowingCompletion) return;

		const timer = setTimeout(() => {
			onChangesClear();
			leaveDiffView();
			setIsShowingCompletion(false);
		}, PUBLISH_COMPLETED_HOLD_MS);

		return () => clearTimeout(timer);
	}, [isShowingCompletion, leaveDiffView, onChangesClear]);

	// The list reloads after the rolled back commit: shown at once, its empty or loading state would unmount
	// the button while it tells that the publish was cancelled.
	useEffect(() => {
		if (!isShowingUnpublished) return;

		const timer = setTimeout(() => setIsShowingUnpublished(false), CANCELLED_HOLD_MS);
		return () => clearTimeout(timer);
	}, [isShowingUnpublished]);

	const { isPublishing, message, publish, setMessage } = usePublish({
		diffTree,
		selectedFiles,
		pastConflicts: canPublishAround,
		onPublished,
	});

	const { discard } = useDiscard();
	const hasCatalogConflict = Array.from(GitIndexService.getStatus().values()).some(
		(status) => status === FileStatus.conflict,
	);
	const hasCatalogConflictRef = useRef(hasCatalogConflict);
	hasCatalogConflictRef.current = hasCatalogConflict;

	const { leave: leaveDeletedArticle, noteDiscard } = useLeaveDeletedArticle(isOpen);

	// Not for a panel that opened on a conflict: the stripes are the article's own marks, and a
	// comparison over them would mark text nobody has accepted as added and deleted. Read once, at the
	// opening — deciding the last dispute must not pull the article into a comparison under the reader.
	useEffect(() => {
		if (!isOpen || hasCatalogConflictRef.current) return;
		const enabledHere = !diffOnRef.current;
		if (enabledHere) {
			setPreferredDiffEnabled(true);
			diffSwitchRef.current.enableDiff();
		}

		return () => {
			// A view the panel did not open (a skill, a template) stays: its owner closes it.
			const shown = viewOnScreen(panelView.current);
			if (leaveDeletedArticle(!enabledHere)) {
				if (!enabledHere) return;
				if (shown !== "foreign") ArticleViewService.setDefaultView();
				setDiffEnabled(false);
				return;
			}
			if (!enabledHere) return;
			if (shown !== "foreign") ArticleViewService.setDefaultView();
			const reloaded = diffSwitchRef.current.disableDiff();
			if (reloaded || shown !== "panel") return;

			void ArticleUpdaterService.update(apiUrlCreatorRef.current).then(() => refreshPage());
		};
	}, [isOpen, leaveDeletedArticle]);

	const discardPaths = useCallback(
		async (paths?: string[]) => {
			setIsDiscarding(true);
			const discarded = paths || Array.from(selectedFiles);
			noteDiscard(discarded);
			await discard(discarded, !paths);
			setIsDiscarding(false);

			if (!paths && isSelectedAll) return onChangesClear();
			void recheck();
		},
		[discard, selectedFiles, isSelectedAll, onChangesClear, noteDiscard, recheck],
	);

	const onDiscardItem = useCallback(
		async (item: DiffFlattenTreeAnyItem) => {
			if (item.type === "node") return;
			await discardPaths(getDiscardPaths(item));
		},
		[discardPaths],
	);

	const onSelectItem = useCallback(
		(item: DiffFlattenTreeAnyItem, checked: boolean) => {
			if (item.type === "node") return;
			selectFile(item.filepath.new, checked, item.filepath.old);
		},
		[selectFile],
	);

	const isItemSelected = useCallback(
		(item: DiffFlattenTreeAnyItem) => {
			if (item.type === "node") return false;
			return isSelected(item.filepath.new, item.filepath.old);
		},
		[isSelected],
	);

	const items = useMemo(
		() => (diffTree?.data ?? []).filter((item) => isDiffEntryVisible(item, extendedMode)),
		[diffTree, extendedMode],
	);
	const overview = useMemo(() => countVisibleOverview(diffTree?.data, extendedMode), [diffTree, extendedMode]);
	const totalBytes = useMemo(() => countSelectedBytes(diffTree?.data, isItemSelected), [diffTree, isItemSelected]);
	const currentContent = { items, overview, message, totalBytes };
	const [publishingContent, setPublishingContent] = useState<typeof currentContent>(null);
	const lastOpenContentRef = useRef(currentContent);

	if (isOpen && !publishingContent && !isPublishing) lastOpenContentRef.current = currentContent;
	const visibleContent = publishingContent ?? (isOpen && !isPublishing ? currentContent : lastOpenContentRef.current);

	useLayoutEffect(() => {
		if (isOpen && !isPublishing && !isShowingCompletion && !isShowingUnpublished) setPublishingContent(null);
	}, [isOpen, isPublishing, isShowingCompletion, isShowingUnpublished]);

	// the selection may change while the click waits for the healthcheck: publish the one current after the wait
	const latestContentRef = useRef({ items, overview, message, totalBytes, publish });
	latestContentRef.current = { items, overview, message, totalBytes, publish };
	const articleCheckRef = useRef({ checkNow: articleCheck.checkNow, isSelected });
	articleCheckRef.current = { checkNow: articleCheck.checkNow, isSelected };

	const publishCurrentContent = useCallback(async () => {
		// the healthcheck fetch must not overlap with the publish sync fetch (ref lock error)
		setIsWaitingHealth(true);
		if (!(await waitForCurrentCheck())) return;
		// a save just before the click is checked first: an error it brings keeps the button blocked
		const problems = await articleCheckRef.current.checkNow();
		// Flushing the article can change the Git index and start another fetch.
		if (!(await waitForCurrentCheck())) return;
		setIsWaitingHealth(false);
		if (problems && summarizeArticleCheck(problems, articleCheckRef.current.isSelected).blockingArticles) return;

		const { publish, ...content } = latestContentRef.current;
		setPublishingContent(content);
		if (!(await publish())) setIsShowingUnpublished(true);
	}, [waitForCurrentCheck]);

	const isFileSelected = useCallback(
		(file: DiffFlattenTreeAnyItem) => {
			if (file.type === "node") return false;
			return isSelected(file.filepath.new, file.filepath.old);
		},
		[isSelected],
	);

	const fileCount = useMemo(
		() => countSelectedVisibleEntries(visibleContent.items, extendedMode, isFileSelected),
		[visibleContent.items, extendedMode, isFileSelected],
	);

	const onOpenItem = useCallback(
		(item: DiffFlattenTreeAnyItem) => {
			if (item.type === "node") return;
			setActivePath(item.filepath.new);
			// A row of an article a provider owns is opened by that provider or not at all: it has no
			// route, and the diff view would ask the router for one.
			if (openPublishEntry(item) || (item.type === "item" && item.provider)) return;
			const isConflict = item.overview.status === FileStatus.conflict;
			if (isConflict && (item.type === "resource" || fileConflictPaths.has(item.filepath.new))) {
				ArticleViewService.setView(() => <ArticleConflictFileView path={item.filepath.new} />, false);
				panelView.current = ArticleViewService.currentView;
				return;
			}
			if (item.type === "item" && isCurrentArticle(item.filepath.new)) {
				if (getPreferredDiffEnabled()) enableDiff();
				return;
			}

			setArticleDiffView(item);
			panelView.current = ArticleViewService.currentView;
		},
		[setArticleDiffView, isCurrentArticle, enableDiff, fileConflictPaths],
	);
	const activeEditor = useEditorStore((state) => state.editor);
	usePublishHealthOnConflictChange({ editor: activeEditor, isOpen, recheck });

	const refreshAfterConflictResolution = useCallback(
		async () => void (await Promise.all([recheck(), resetDiffTree()])),
		[recheck, resetDiffTree],
	);

	// waiting for the healthcheck on click is already part of publishing for the user
	const isPublishBusy = isPublishing || isWaitingHealth || isShowingCompletion;

	const hasChanges = visibleContent.items.length > 0;
	const isTreeLoading = !publishingContent && !diffTree?.data && isEntriesLoading;
	const canDiscard = selectedFiles.size > 0 && !isPublishBusy && !isEntriesLoading && isEntriesReady;
	const selectedFilesReady = selectedFiles.size > 0 && isEntriesReady && !isEntriesLoading;
	const conflictBlockReason =
		hasSelectedConflicts || (hasArticleConflicts && !canPublishAround)
			? t("disabled-reason.publish-unresolved-conflicts")
			: undefined;
	const publishDisabledReason =
		!isDiscarding && !isPublishBusy
			? conflictBlockReason
				? conflictBlockReason
				: selectedFiles.size === 0
					? t("disabled-reason.publish-no-selection")
					: articleCheck.state === "checking"
						? t("disabled-reason.publish-checking")
						: articleCheckSummary.blockingArticles
							? t("disabled-reason.publish-article-errors", {
									articles: articlesLabel(articleCheckSummary.blockingArticles),
								})
							: undefined
			: undefined;

	if (isTreeLoading) return <Loader className="py-6" size="3xl" />;

	// Not when a conflict is open: publication is blocked, and the empty state would be the only thing
	// on screen — a green check over a catalog that cannot publish.
	if (!hasChanges && !hasArticleConflicts && !hasGitConflicts)
		return (
			<>
				<PanelEmptyState className="min-h-0 flex-1">
					<PanelEmptyStateIcon icon="circle-check" />
					<PanelEmptyStateTitle>{t("git.publish.empty-state.title")}</PanelEmptyStateTitle>
					<PanelEmptyStateDescription className="max-w-64">
						{t("git.publish.empty-state.description")}
					</PanelEmptyStateDescription>
				</PanelEmptyState>
				<RunningPublishStatus />
			</>
		);

	return (
		<div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
			<div className="mb-2 flex flex-col gap-1">
				<PublishSelectAllRow
					canDiscard={canDiscard}
					discardCount={selectedFiles.size}
					isSelectedAll={isSelectedAll}
					onDiscardAll={() => discardPaths()}
					onSelectAll={selectAll}
					overview={visibleContent.overview}
				/>
			</div>
			<ScrollShadowContainer className="flex min-h-0 flex-1 flex-col" style={{ scrollbarWidth: "none" }}>
				<PublishTree
					activePath={activePath}
					canDiscard={canDiscard}
					conflictPaths={conflictPaths}
					entries={visibleContent.items}
					isSelected={isItemSelected}
					onDiscard={onDiscardItem}
					onOpen={onOpenItem}
					onSelect={onSelectItem}
					problems={articleCheck.problems}
				/>
			</ScrollShadowContainer>
			<PublishFooter
				check={
					<PublishCheckStatus
						checkedCount={checkedFilePaths.length}
						onCheckWholeCatalog={checkWholeCatalog}
						state={articleCheck.state}
						summary={articleCheckSummary}
					/>
				}
				conflicts={
					hasArticleConflicts && (
						<PublishConflictStatus
							conflicts={conflicts}
							entries={diffTree?.data}
							onResolved={refreshAfterConflictResolution}
						/>
					)
				}
				fileCount={fileCount}
				hasGitConflicts={hasGitConflicts && !canPublishAround}
				isInputDisabled={
					isProtectedBranch ||
					isDiscarding ||
					isPublishBusy ||
					!isEntriesReady ||
					(hasGitConflicts && !canPublishAround)
				}
				isProtectedBranch={isProtectedBranch}
				isPublishDisabled={
					isDiscarding ||
					isPublishBusy ||
					!selectedFilesReady ||
					!!conflictBlockReason ||
					isArticleCheckBlocking
				}
				isPublishing={isPublishBusy}
				message={visibleContent.message}
				onMessageChange={setMessage}
				onPublish={() => void publishCurrentContent()}
				publishDisabledReason={publishDisabledReason}
				totalBytes={visibleContent.totalBytes}
			/>
		</div>
	);
};
