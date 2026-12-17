import useCloneLanding from "@components/HomePage/hooks/useCloneLanding";
import { useRouter } from "@core/Api/useRouter";
import RouterPathProvider, { type UnresolvedPathMutable } from "@core/RouterPath/RouterPathProvider";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import type GesCloudLinkOrganizationSwitch from "@ext/enterprise-cloud/components/GesCloudLinkOrganizationSwitch";
import { useCloneRepo } from "@ext/git/actions/Clone/logic/useCloneRepo";
import type CloneHandler from "@ext/git/core/GitPathnameHandler/clone/components/CloneHandler";
import getUrlFromShareData from "@ext/git/core/GitPathnameHandler/clone/logic/getUrlFromShareData";
import type GitShareData from "@ext/git/core/model/GitShareData";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type { PublicGitStorageData } from "@ext/git/core/model/GitStorageData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { type ComponentProps, useCallback, useEffect } from "react";

const useClonePublic = () => {
	const router = useRouter();
	const pageDataContext = PageDataContextService.value;
	const { isReadOnly } = pageDataContext.conf;
	const landOnClone = useCloneLanding();

	const { startClone } = useCloneRepo({ skipCheck: true });

	return useCallback(
		async (shareData: GitShareData) => {
			if (!shareData || isReadOnly || !shareData.domain || !shareData.group || !shareData.name) return;

			const url = getUrlFromShareData(shareData);

			const redirect = RouterPathProvider.getPathname({
				catalogName: shareData.name,
				filePath: shareData.filePath,
			}).toString();

			const storageData: PublicGitStorageData = {
				name: shareData.name,
				url,
				source: {
					sourceType: SourceType.git,
					userName: "git",
					userEmail: "",
				},
			};

			return await startClone({
				storageData,
				branch: shareData.branch,
				redirectOnClone: redirect,
				onStart: () => landOnClone(shareData.name, () => void router.pushPath("/")),
			});
		},
		[startClone, isReadOnly, landOnClone, router],
	);
};

const usePathnameCloneHandler = () => {
	const router = useRouter();
	const pageDataContext = PageDataContextService.value;
	const startClonePublic = useClonePublic();
	const { isReadOnly, enterpriseCloud } = pageDataContext.conf;
	const { shareData, gesCloudLinkOrganizationId } = pageDataContext;
	const sourceDatas = SourceDataService.value;

	// biome-ignore lint/correctness/useExhaustiveDependencies: sourceDatas are got from context
	useEffect(() => {
		if (!router) return;

		if (gesCloudLinkOrganizationId) {
			ModalToOpenService.setValue<ComponentProps<typeof GesCloudLinkOrganizationSwitch>>(
				ModalToOpen.GesCloudLinkOrganizationSwitch,
				{ organizationId: gesCloudLinkOrganizationId },
			);
			pageDataContext.gesCloudLinkOrganizationId = null;
			return;
		}

		if (!shareData) return;

		const mutable: UnresolvedPathMutable = {};
		if (!isReadOnly) RouterPathProvider.events.emitSync("unresolved-path", { path: router.path, mutable });
		if (mutable.handled) {
			pageDataContext.shareData = null;
			if (!mutable.skipRedirect) void router.pushPath("/");
			return;
		}

		const isPublic = shareData.isPublic;

		if (isPublic) {
			if (isReadOnly) return;
			if (typeof window !== "undefined" && !window.desktopOpened) {
				void startClonePublic(shareData as GitShareData);
			}
		} else {
			const isGesCloud = Boolean(enterpriseCloud?.url && enterpriseCloud?.enabled);
			const gesCloudSource = isGesCloud ? (sourceDatas[0] as GitSourceData) : undefined;
			const isOtherStorage = Boolean(
				gesCloudSource && (shareData as GitShareData).domain !== gesCloudSource.domain,
			);

			if (isOtherStorage) {
				ModalToOpenService.setValue(ModalToOpen.OtherStorageHandler);
			} else {
				ModalToOpenService.setValue<ComponentProps<typeof CloneHandler>>(ModalToOpen.CloneHandler, {
					shareData,
				});
			}
			pageDataContext.shareData = null;
		}
	}, [shareData, gesCloudLinkOrganizationId, router, isReadOnly, startClonePublic, enterpriseCloud, sourceDatas]);
};

export default usePathnameCloneHandler;
