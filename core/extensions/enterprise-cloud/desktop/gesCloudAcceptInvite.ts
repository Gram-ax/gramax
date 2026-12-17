import { DESKTOP_CALLBACK_URL } from "@core/Api/desktopCallbackUrl";
import { once } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { httpListenOnce } from "../../../../apps/tauri/src/window/commands";

const CALLBACK_TIMEOUT = 1000 * 60 * 7;

const focusAppWindow = async () => {
	const appWindow = getCurrentWindow();
	await appWindow.show().catch(() => {});
	await appWindow.unminimize().catch(() => {});
	await appWindow.setFocus().catch(() => {});
};

const gesCloudAcceptInvite = async (inviteUrl: string): Promise<boolean> => {
	const callbackName = `accept_invite_done_${Date.now()}`;

	let resolveDone!: (isAccepted: boolean) => void;
	const done = new Promise<boolean>((resolve) => {
		resolveDone = resolve;
	});

	let unlisten: (() => void) | undefined;
	let timeout: ReturnType<typeof setTimeout> | undefined;

	try {
		unlisten = await once<string>(callbackName, () => resolveDone(true));
		timeout = setTimeout(() => resolveDone(false), CALLBACK_TIMEOUT);

		const url = new URL(inviteUrl);
		url.searchParams.set("redirectUrl", DESKTOP_CALLBACK_URL);

		await httpListenOnce({ url: url.toString(), action: { type: "tryClose" }, callbackName });

		const isAccepted = await done;
		if (isAccepted) await focusAppWindow();
		return isAccepted;
	} finally {
		clearTimeout(timeout);
		unlisten?.();
	}
};

export default gesCloudAcceptInvite;
