export interface GesCloudSeedConfig {
	/** The Playwright worker's `parallelIndex` the account is prepared for. */
	account: number;
	email: string;
	organizationId: string;
	organizationName: string;
	workspaceId: string;
	toolsRepository: string;
}

export interface GesCloudSeedMember {
	email: string;
	active?: boolean;
	editor?: boolean;
	admin?: boolean;
	aiAgentAccess?: boolean;
}

/**
 * The billing state the prepared organization is put into: a paid one is an individual monthly subscription
 * ten days into its period. Its `cards` are Visa cards ending in 4242, then 1111; the first one is the default.
 */
export type GesCloudSeedSubscription =
	| { plan: "free" }
	| { plan: "paid"; seats: number; cards: number; pendingSeatPurchase?: boolean };

export type GesCloudSeedMemberTarget = { type: "user"; email: string } | { type: "invite"; id: string };

/**
 * Each Playwright worker signs in to an organization of its own. Workspace IDs are unique across organizations, so the
 * workspace is numbered too.
 */
const preparedAccount = (account: number) => ({
	email: `owner-e2e-${account + 1}@example.com`,
	organizationId: `e2e${String(account + 1).padStart(2, "0")}`,
	workspaceId: `ws${account + 1}`,
});

/** Shared by the Bun DB command and Playwright's Node fixtures; keeps backend imports out of test loading. */
export const resolveGesCloudSeedConfig = (
	options: Partial<Omit<GesCloudSeedConfig, "toolsRepository">> & { rootGroup?: string } = {},
): GesCloudSeedConfig => {
	const account = options.account ?? 0;
	const prepared = preparedAccount(account);
	const email = (options.email ?? prepared.email).trim().toLowerCase();
	const organizationId = options.organizationId ?? prepared.organizationId;
	const workspaceId = options.workspaceId ?? prepared.workspaceId;
	const organizationName = options.organizationName?.trim() ?? "GES Cloud E2E";
	const rootGroup = options.rootGroup?.replace(/^\/+|\/+$/g, "");
	const toolsRepository = `${rootGroup ? `${rootGroup}/` : ""}${organizationId}/${workspaceId}/workspace-tools`;
	return { account, email, organizationId, organizationName, workspaceId, toolsRepository };
};
