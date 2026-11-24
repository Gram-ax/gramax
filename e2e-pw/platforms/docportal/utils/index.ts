import type GitSourceData from "@gramax/core/extensions/git/core/model/GitSourceData.schema";
import type UserInfo from "@gramax/core/extensions/security/logic/User/UserInfo";
import type { Page } from "@playwright/test";
import { APP_READY } from "@utils/budgets";

export type SourceData = GitSourceData;
export type { UserInfo };

export interface UserData {
	type?: "base" | "enterprise" | "ticket";
	info?: UserInfo;
	isLogged: boolean;
	globalPermission?: { permissions: string[] };
	catalogPermission?: Record<string, { permissions: string[] }>;
	workspacePermission?: Record<string, { permissions: string[] }>;
}

export interface AuthCredentials {
	login: string;
	password: string;
}

export const setStorageViaApi = async (page: Page, data: SourceData, baseURL: string): Promise<string> => {
	const response = await page.request.post(`${baseURL}/api/storage/sourceData/setSourceData`, {
		data,
	});

	if (!response.ok()) {
		throw new Error(`Failed to set source data: ${response.status()} ${await response.text()}`);
	}

	return response.text();
};

export const loginViaApi = async (page: Page, credentials: AuthCredentials, baseURL: string): Promise<void> => {
	const response = await page.request.post(`${baseURL}/api/auth/assert`, {
		data: credentials,
	});

	if (!response.ok()) {
		throw new Error(`Failed to login: ${response.status()} ${await response.text()}`);
	}
};

export const createDefaultCredentials = (): AuthCredentials => ({
	login: process.env.ADMIN_LOGIN || "1",
	password: process.env.ADMIN_PASSWORD || "1",
});

type ReactRoot = { stateNode: { current: { memoizedState?: { isDehydrated: boolean } } } };

// Neither app announces the end of hydration, so the check reads React's own root: it stays dehydrated
// until hydration, or the client render that replaced it, has been committed. Wait for it instead of the
// network: an article's embeds (a YouTube video) never finish loading on a runner without internet.
export const waitForHydration = (page: Page) =>
	page.waitForFunction(
		() => {
			const container = document.getElementById("root") ?? document.getElementById("__next");
			const key = container && Object.keys(container).find((name) => name.startsWith("__reactContainer$"));
			const root = key ? (container as unknown as Record<string, ReactRoot>)[key] : undefined;
			return root?.stateNode.current.memoizedState?.isDehydrated === false;
		},
		undefined,
		{ timeout: APP_READY },
	);
