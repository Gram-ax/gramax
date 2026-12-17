import resolveFrontendModule from "@app/resolveModule/frontend";
import { DESKTOP_CALLBACK_URL } from "@core/Api/desktopCallbackUrl";
import { useRouter } from "@core/Api/useRouter";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { type GesCloudAdditionalSsoProviderCode, GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { useCallback, useEffect, useState } from "react";
import FetchService from "../../../../ui-logic/ApiServices/FetchService";
import { usePlatform } from "../../../../ui-logic/hooks/usePlatform";
import { cn } from "../../../../ui-logic/utils/cn";
import { relocateToUrl } from "../../../enterprise/components/SingInOut/hooks/useSignIn";
import type { SignInErrorCode } from "./GesCloudSignInError";

type GesCloudDefaultSsoProviderCode = "yandex";
type GesCloudSsoProviderCode = GesCloudDefaultSsoProviderCode | GesCloudAdditionalSsoProviderCode;

interface GesCloudSocialSignInProps {
	className?: string;
	gesCloudUrl?: string;
	onSignInError: (code: SignInErrorCode) => void;
}

function getGesCloudSignInUrl(gesUrl: string, provider: "google" | "yandex", isTauri: boolean) {
	const url = new URL(gesUrl);
	url.pathname = `/sso/login/${provider}`;

	const from = isTauri ? DESKTOP_CALLBACK_URL : window.location.href;
	url.searchParams.set("from", from);
	if (isTauri) url.searchParams.set("useOneTimeCode", "true");

	return url.toString();
}

const useGesCloudSocialSignInLogic = (gesCloudUrlOverride, onSignInError: (code: SignInErrorCode) => void) => {
	const apiUrlCreator = useApiUrlCreator();

	const { url: contextGesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const gesCloudUrl = gesCloudUrlOverride ?? contextGesCloudUrl;
	const router = useRouter();

	const hasGesCloudUrl = Boolean(gesCloudUrl && URL.canParse(gesCloudUrl));
	const [additionalProviders, setAdditionalProviders] = useState<GesCloudAdditionalSsoProviderCode[]>([]);

	const { environment } = usePlatform();
	const isTauri = environment === "tauri";

	useEffect(() => {
		if (!hasGesCloudUrl) {
			setAdditionalProviders([]);
			return;
		}

		let isMounted = true;
		const gesCloudApi = new GesCloudApi(gesCloudUrl);

		void gesCloudApi
			.getSsoProviders()
			.then((providers) => {
				if (isMounted) setAdditionalProviders(providers);
			})
			.catch(() => {
				if (isMounted) setAdditionalProviders([]);
			});

		return () => {
			isMounted = false;
		};
	}, [gesCloudUrl, hasGesCloudUrl]);

	const executeLogin = useCallback(
		async (url: string) => {
			await FetchService.fetch(apiUrlCreator.getEnableCloudUrl());
			if (isTauri)
				await resolveFrontendModule("gesCloudLogin")(url, apiUrlCreator, router, gesCloudUrl, onSignInError);
			else relocateToUrl(url);
		},
		[router, isTauri, apiUrlCreator, gesCloudUrl, onSignInError],
	);

	const yandexAuthUrl = hasGesCloudUrl ? getGesCloudSignInUrl(gesCloudUrl, "yandex", isTauri) : null;
	const relocateToYandexAuthUrl = useCallback(() => {
		if (!yandexAuthUrl) return;
		void executeLogin(yandexAuthUrl);
	}, [executeLogin, yandexAuthUrl]);

	const googleAuthUrl = hasGesCloudUrl ? getGesCloudSignInUrl(gesCloudUrl, "google", isTauri) : null;
	const relocateToGoogleAuthUrl = useCallback(() => {
		if (!googleAuthUrl) return;
		void executeLogin(googleAuthUrl);
	}, [executeLogin, googleAuthUrl]);
	const isGoogleAvailable = additionalProviders.includes("google");

	return {
		googleDisabled: !hasGesCloudUrl,
		isGoogleAvailable,
		onGoogleClick: relocateToGoogleAuthUrl,
		yandexDisabled: !hasGesCloudUrl,
		onYandexClick: relocateToYandexAuthUrl,
	};
};

export const GesCloudSocialSignIn = ({
	className,
	gesCloudUrl: gesCloudUrlOverride,
	onSignInError,
}: GesCloudSocialSignInProps) => {
	const gesCloudSignInProviderButtons: Record<GesCloudSsoProviderCode, { icon: string; label: string }> = {
		google: {
			icon: "google-icon",
			label: t("enterprise-cloud-guest.buttons.continueWithGoogle"),
		},
		yandex: {
			icon: "yandex",
			label: t("enterprise-cloud-guest.buttons.continueWithYandex"),
		},
	};

	const { googleDisabled, isGoogleAvailable, onGoogleClick, yandexDisabled, onYandexClick } =
		useGesCloudSocialSignInLogic(gesCloudUrlOverride, onSignInError);
	const googleButtonConfig = gesCloudSignInProviderButtons.google;
	const yandexButtonConfig = gesCloudSignInProviderButtons.yandex;

	return (
		<div className={cn("flex flex-col gap-2", className)}>
			<Button disabled={yandexDisabled} onClick={onYandexClick} type="button" variant="outline">
				<Icon icon={yandexButtonConfig.icon} />
				{yandexButtonConfig.label}
			</Button>
			{isGoogleAvailable && (
				<Button disabled={googleDisabled} onClick={onGoogleClick} type="button" variant="outline">
					<Icon icon={googleButtonConfig.icon} />
					{googleButtonConfig.label}
				</Button>
			)}
		</div>
	);
};
