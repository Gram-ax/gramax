import type { Router } from "@core/Api/Router";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import {
	parseSignInErrorCode,
	SIGN_IN_ERROR_PARAM_NAME,
	type SignInErrorCode,
} from "@ext/enterpriseCommon/components/signIn/GesCloudSignInError";
import { once } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { httpListenOnce } from "../../../../apps/tauri/src/window/commands";
import completeGesCloudDesktopLogin from "./completeGesCloudDesktopLogin";

const gesCloudLogin = async (
	url: string,
	apiUrlCreator: ApiUrlCreator,
	router: Router,
	gesCloudUrl: string,
	onSignInError: (code: SignInErrorCode) => void,
) => {
	const callbackName = `done_${Date.now()}`;
	const unlisten = { once: null };

	const timeout = setTimeout(
		() => {
			unlisten.once?.();
		},
		1000 * 60 * 7,
	);

	unlisten.once = await once<string | null>(callbackName, async (ev) => {
		const appWindow = getCurrentWindow();
		await appWindow.show().catch(() => {});
		await appWindow.unminimize().catch(() => {});
		await appWindow.setFocus().catch(() => {});

		const params = new URLSearchParams(ev.payload ?? "");
		const signInError = params.get(SIGN_IN_ERROR_PARAM_NAME);

		if (signInError) onSignInError(parseSignInErrorCode(signInError) ?? "failed");
		else
			await completeGesCloudDesktopLogin(
				params.get("oneTimeCode") ?? undefined,
				apiUrlCreator,
				router,
				gesCloudUrl,
			);
		clearTimeout(timeout);
	});
	await httpListenOnce({ url, action: { type: "tryClose" }, callbackName });
};

export default gesCloudLogin;
