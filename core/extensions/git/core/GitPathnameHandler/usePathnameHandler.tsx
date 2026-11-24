import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import { useRouter } from "@core/Api/useRouter";
import Path from "@core/FileProvider/Path/Path";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import FetchService from "@core-ui/ApiServices/FetchService";
import AppBusy, { type BusyHold } from "@core-ui/AppBusy";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import useWatch from "@core-ui/hooks/useWatch";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import { useIsRevision } from "@ext/git/actions/Revisions/logic/hooks/useIsRevision";
import type CheckoutHandler from "@ext/git/core/GitPathnameHandler/checkout/components/CheckoutHandler";
import getPathnameCheckoutData from "@ext/git/core/GitPathnameHandler/checkout/logic/getPathnameCheckoutData";
import useOnPathnameUpdateBranch from "@ext/git/core/GitPathnameHandler/checkout/logic/useOnPathnameUpdateBranch";
import {
	pullForPage,
	setPathnamePullStatus,
	useFollowSyncs,
} from "@ext/git/core/GitPathnameHandler/pull/logic/pathnamePull";
import t from "@ext/localization/locale/translate";
import { traced } from "@ext/loggers/opentelemetry";
import useIsSourceDataValid from "@ext/storage/components/useIsSourceDataValid";
import { useIsRepoOk } from "@ext/storage/logic/utils/useStorage";
import { type ComponentProps, useLayoutEffect, useRef } from "react";

const usePathnameHandler = (isFirstLoad: boolean) => {
	useFollowSyncs();
	const router = useRouter();
	const apiUrlCreator = useApiUrlCreator();
	const isRepoOk = useIsRepoOk();
	const isRevision = useIsRevision();
	const isSourceValid = useIsSourceDataValid();
	const pageDataContext = PageDataContextService.value;
	const { isArticle } = pageDataContext;
	const pageBranch = useCatalogPropsStore((state) => state.data?.currentBranch);
	const haveBeenFirstLoad = useRef(false);

	useOnPathnameUpdateBranch();

	useWatch(() => {
		if (isFirstLoad) haveBeenFirstLoad.current = true;
	}, [isFirstLoad]);

	// A layout effect: a missing article must show the pull before its first paint, not a 404 for a frame.
	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	useLayoutEffect(() => {
		if (!isArticle || !isRepoOk || !haveBeenFirstLoad.current) return;

		const isEditorPathname = RouterPathProvider.isEditorPathname(router.path);
		if (!isEditorPathname) return;

		const routerPath = new Path(router.path + router.hash).removeExtraSymbols;

		haveBeenFirstLoad.current = false;

		const pagePath = router.path;
		let isPullStarted = false;
		if (!isRevision && isSourceValid) setPathnamePullStatus(pagePath, "pulling");

		// Hoisted out of handler() so the finally below can release it on every exit path.
		let syncHold: BusyHold | null = null;

		const handler = async () => {
			if (isRevision) return;
			const res = await FetchService.fetch<MergeData>(apiUrlCreator.getMergeData());
			if (!res.ok) return;
			const mergeData = await res.json();

			const pathnameData = RouterPathProvider.parsePath(routerPath);
			// Against the branch the page was built from, not a fresh read: by now the user may have moved the
			// repository to another branch in the app, and the address follows it only a read later.
			const checkoutData = getPathnameCheckoutData(pathnameData.refname, pageBranch);

			// restore branch to current branch in router
			if (checkoutData.haveToCheckout) {
				const newPath = RouterPathProvider.updatePathnameData(pathnameData, {
					refname: checkoutData.currentBranch,
				}).value;

				await router.pushPath(newPath);
			}

			if (mergeData?.stashRestored) {
				await ArticleUpdaterService.update(apiUrlCreator);
				await refreshPage();
				return;
			}

			// A deferred conflict stops the handler here all the same -- nothing below may pull over it --
			// but the merge editor has nothing to show, and a modal would cover the article holding it.
			if (mergeData?.deferred) return;

			if (!mergeData?.ok) {
				tryOpenMergeConflict({
					mergeData,
					errorText: checkoutData.haveToCheckout
						? t("git.merge.confirm.catalog-conflict-state-with-checkout").replace(
								"{{branchToCheckout}}",
								checkoutData.branchToCheckout,
							)
						: t("git.merge.confirm.catalog-conflict-state"),
					title: t("git.merge.error.catalog-conflict-state"),
				});
				return;
			}

			if (checkoutData.haveToCheckout) {
				ModalToOpenService.setValue<ComponentProps<typeof CheckoutHandler>>(ModalToOpen.CheckoutHandler, {
					currentBranchName: checkoutData.currentBranch,
					branchToCheckout: checkoutData.branchToCheckout,
				});

				return;
			}

			if (!isSourceValid) return;

			syncHold = AppBusy.hold("sync");
			isPullStarted = true;
			await pullForPage(apiUrlCreator, pagePath);
		};

		// Cleanup belongs in finally: sync, conflict and error paths finish through different returns,
		// and thrown errors do not emit a page update event.
		void traced("git-pathname-handler", async () => {
			try {
				await handler();
			} finally {
				syncHold?.release();
				syncHold = null;
				if (!isPullStarted) setPathnamePullStatus(pagePath, "idle");
				ArticleViewService.setDefaultView();
			}
		});
	}, [router.path, router.hash, isFirstLoad, isArticle, isRepoOk, isSourceValid, apiUrlCreator, isRevision]);
};

export default usePathnameHandler;
