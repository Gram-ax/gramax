import BottomInfo from "@components/HomePage/BottomInfo";
import { HomePageCatalogListContent } from "@components/HomePage/Components/HomePageCatalogListContent";
import { HomePageWrapper } from "@components/HomePage/Components/HomePageWrapper";
import { useRouter } from "@core/Api/useRouter";
import type { HomePageData } from "@core/SitePresenter/SitePresenter";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { GlobalAudioToolbar } from "@ext/ai/components/Audio/Toolbar";
import { GitMaintenanceAlert } from "@ext/enterprise-cloud/components/GitMaintenanceAlert/GitMaintenanceAlert";
import { GesCloudTopMenu } from "@ext/enterprise-cloud/components/HomePage/GesCloudTopMenu";
import {
	parseSignInErrorCode,
	SIGN_IN_ERROR_PARAM_NAME,
} from "@ext/enterpriseCommon/components/signIn/GesCloudSignInError";
import { useEffect, useState } from "react";
import { SignInGesCloudForm } from "../GesCloudSignInFormModal";

export const GesCloudEditorHomePage = ({ data }: { data: HomePageData }) => {
	const { conf, isLogged } = PageDataContextService.value;
	const { enabled, url: gesCloudUrl } = conf.enterpriseCloud;
	const router = useRouter();
	const { inviteId, returnTo } = router.query;
	const [signInError] = useState(() => parseSignInErrorCode(router.query[SIGN_IN_ERROR_PARAM_NAME]));
	const isSignInRequired = Boolean(inviteId || returnTo);
	const showCatalogs = !isSignInRequired && (isLogged || !enabled);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the error is read once on mount
	useEffect(() => {
		if (!(SIGN_IN_ERROR_PARAM_NAME in router.query)) return;
		const { [SIGN_IN_ERROR_PARAM_NAME]: _, ...query } = router.query;
		router.pushQuery(query);
	}, []);

	return (
		<HomePageWrapper>
			<GesCloudTopMenu section={data.views.global.section} />
			{enabled && gesCloudUrl && <GitMaintenanceAlert className="home-alert mt-4" gesCloudUrl={gesCloudUrl} />}
			{showCatalogs ? (
				<HomePageCatalogListContent data={data} />
			) : (
				<div className="flex justify-center items-center h-screen px-4">
					<SignInGesCloudForm
						allowContinueWithoutAccount={!isSignInRequired}
						className="w-full max-w-[24rem]"
						signInError={signInError}
					/>
				</div>
			)}
			<BottomInfo />
			<GlobalAudioToolbar />
		</HomePageWrapper>
	);
};
