import type Logger from "../../services/core/Logic/Loggers/Logger";
import getEnvProxy from "../../services/core/Logic/Proxy/getEnvProxy";
import UserEncoder from "../../services/core/Logic/UserEncoder";
import { normalizeToolsRepository } from "../../services/core/Logic/WorkspaceTools/toolsResource";
import { SqlDbAuthSessionRepository } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/AuthSessionRepository/SqlDbAuthSessionRepository";
import { SqlDbOrganizationRepository } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/OrganizationRepository/SqlDbOrganizationRepository";
import type { GesCloudDbStorage } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/SqlDb/GesCloudDbStorage";
import type { GesCloudDatabase } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/SqlDb/types/GesCloudDbEntities";
import { SqlDbTransactionFactory } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/Transaction/SqlDbTransactionFactory";
import { SqlUserOrganizationRepository } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/UserOrganizationRepository/SqlUserOrganizationRepository";
import { SqlDbUserRepository } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/UserRepository/SqlDbUserRepository";
import { SqlDbWorkspaceConfigRepository } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/WorkspaceConfigRepository/SqlDbWorkspaceConfigRepository";
import {
	AI_WALLET_WELCOME_GRANT_ENV_NAME,
	parseAiWalletWelcomeGrant,
} from "../../services/target/enterprise-cloud/src/Logic/Billing/AiWallet/parseAiWalletWelcomeGrant";
import { isValidEmail } from "../../services/target/enterprise-cloud/src/utils/email";
import { GesCloudUrls } from "../../services/target/enterprise-cloud/src/utils/GesCloudUrls";
import { GES_CLOUD_TOKEN_COOKIE_NAME } from "../../services/target/enterprise-cloud/src/utils/gesCloudTokenCookie";
import { env } from "../utils/utils";
import { E2E_AI_MODEL_LIST } from "./ges-cloud-ai-models";
import {
	type GesCloudSeedConfig,
	type GesCloudSeedMember,
	type GesCloudSeedMemberTarget,
	type GesCloudSeedSubscription,
	resolveGesCloudSeedConfig,
} from "./ges-cloud-seed-config";

/** The stand consumes the stdout of the e2e CLIs, so their diagnostics go to stderr. */
export const stderrLogger: Logger = {
	debug: () => {},
	info: () => {},
	warn: (message, context) => console.error(message, context),
	error: (message, context) => console.error(message, context),
	fatal: (message, context) => console.error(message, context),
};

export const createGesCloudSeedConfig = (
	options: Partial<Omit<GesCloudSeedConfig, "toolsRepository">> & { rootGroup?: string } = {},
): GesCloudSeedConfig => {
	const config = resolveGesCloudSeedConfig(options);
	const { account, email, organizationId, workspaceId, organizationName, toolsRepository } = config;

	if (!Number.isInteger(account) || account < 0) throw new Error("GES_E2E_ACCOUNT must be a worker index");
	if (!isValidEmail(email)) throw new Error("Invalid owner email of the prepared account");
	if (
		!/^[a-z0-9]{1,5}$/.test(organizationId) ||
		new GesCloudUrls("https://app.gramax.com", "gramax.com").isReservedSubdomain(organizationId)
	)
		throw new Error("Organization ID must be 1–5 lowercase letters or digits and not a reserved subdomain");
	if (!/^[a-z0-9]{1,3}$/.test(workspaceId))
		throw new Error("Workspace ID must be 1–3 lowercase letters or digits: at most 9 prepared accounts");
	if (!organizationName || organizationName.length > 255) throw new Error("Invalid GES_E2E_ORGANIZATION_NAME");

	if (normalizeToolsRepository(toolsRepository) !== toolsRepository)
		throw new Error("GES_CLOUD_GITLAB_ROOT_GROUP must be a GitLab namespace path");

	return config;
};

export const seedConfigFromEnv = () =>
	createGesCloudSeedConfig({
		account: Number(env.optional("GES_E2E_ACCOUNT") ?? 0),
		organizationName: env.optional("GES_E2E_ORGANIZATION_NAME") ?? undefined,
		rootGroup: env.optional("GES_CLOUD_GITLAB_ROOT_GROUP") ?? undefined,
	});

const E2E_AI_MODEL_PRICING = JSON.stringify({
	version: 1,
	default: { input_price_per_million: 1, cached_input_price_per_million: 0.5, output_price_per_million: 2 },
});

/** Prices the models of the fake ges-ai, which GES lists only when priced, and the rate GES charges them at. */
const seedAiModels = async (storage: GesCloudDbStorage<GesCloudDatabase>, schema: string): Promise<void> => {
	const db = storage.query().withSchema(schema);
	await db
		.insertInto("ai_models")
		.values(E2E_AI_MODEL_LIST.map(({ name }) => ({ code: name, pricing: E2E_AI_MODEL_PRICING })))
		.onConflict((conflict) => conflict.column("code").doNothing())
		.execute();
	await db
		.insertInto("ai_pricing_exchange_rate")
		.values({ id: 1, rub_per_usd: "90.00" })
		.onConflict((conflict) => conflict.column("id").doNothing())
		.execute();
};

/** Uses registration's DB repositories, without provisioning GitLab, writing Vault secrets or signing in. */
export const seedGesCloudDatabase = async (
	storage: GesCloudDbStorage<GesCloudDatabase>,
	schema: string,
	config: GesCloudSeedConfig,
): Promise<void> => {
	await seedAiModels(storage, schema);
	const organizations = new SqlDbOrganizationRepository(storage, schema);
	const memberships = new SqlUserOrganizationRepository(storage, schema);
	const workspaces = new SqlDbWorkspaceConfigRepository(storage, schema);
	const users = new SqlDbUserRepository(storage, schema);
	const organization = await organizations.getOrganizationById(config.organizationId);

	if (organization) {
		const ownerOrganization = await memberships.getOrganizationBelongsToUser(config.email);
		const workspace = await storage
			.query()
			.withSchema(schema)
			.selectFrom("workspace_configs")
			.select(["organization_id", "tools_repository"])
			.where("workspace_id", "=", config.workspaceId)
			.executeTakeFirst();

		if (
			ownerOrganization !== config.organizationId ||
			workspace?.organization_id !== config.organizationId ||
			workspace?.tools_repository !== config.toolsRepository
		)
			throw new Error(`Organization ${config.organizationId} already exists with a different seed configuration`);
		return;
	}

	if (await users.checkUserExistsByEmail(config.email))
		throw new Error(`Seed owner ${config.email} already exists without the expected organization`);

	const transaction = await new SqlDbTransactionFactory(storage).create();
	await users.initUser(transaction, { info: { id: config.email, name: config.email, mail: config.email } });
	await memberships.initOrganizationForUser(
		transaction,
		{ id: config.email, name: config.email, mail: config.email },
		{ id: config.organizationId, name: config.organizationName },
		{ GES_ADMIN_EMAILS: config.email },
		parseAiWalletWelcomeGrant(await getEnvProxy().getVariable(AI_WALLET_WELCOME_GRANT_ENV_NAME)),
	);
	try {
		await workspaces.createDefaultWorkspaceConfig(transaction, {
			organizationId: config.organizationId,
			workspaceId: config.workspaceId,
			editorEmails: [config.email],
		});
		await workspaces.saveToolsRepository(
			{ workspaceId: config.workspaceId, toolsRepository: config.toolsRepository },
			transaction,
		);
		await transaction.commit();
	} catch (error) {
		await transaction.rollback();
		throw error;
	}
};

/** Disposable participants for role/deletion tests; invitation acceptance is covered separately through the UI. */
export const seedGesCloudMember = async (
	storage: GesCloudDbStorage<GesCloudDatabase>,
	schema: string,
	config: GesCloudSeedConfig,
	member: GesCloudSeedMember,
): Promise<GesCloudSeedMemberTarget> => {
	if (
		!isValidEmail(member.email) ||
		member.email !== member.email.trim().toLowerCase() ||
		member.email === config.email
	)
		throw new Error("A disposable member must have a canonical email different from the seed owner");
	return storage
		.query()
		.transaction()
		.execute<GesCloudSeedMemberTarget>(async (transaction) => {
			const db = transaction.withSchema(schema);
			const membershipRole = await db
				.selectFrom("membership_roles")
				.select("id")
				.where("code", "=", member.admin ? "admin" : "member")
				.executeTakeFirstOrThrow();
			const workspaceRole = await db
				.selectFrom("workspace_roles")
				.select("id")
				.where("code", "=", member.editor || member.admin ? "editor" : "reader")
				.executeTakeFirstOrThrow();
			await db
				.insertInto("workspace_members")
				.values({
					workspace_id: config.workspaceId,
					email: member.email,
					role_id: workspaceRole.id,
				})
				.execute();
			if (!member.active) {
				const status = await db
					.selectFrom("invite_statuses")
					.select("id")
					.where("code", "=", "pending")
					.executeTakeFirstOrThrow();
				const invite = await db
					.insertInto("invites")
					.values({
						organization_id: config.organizationId,
						email: member.email,
						invite_status_id: status.id,
						workspace_role_id: workspaceRole.id,
						membership_role_id: membershipRole.id,
						ai_agent_access: Boolean(member.aiAgentAccess),
					})
					.returning("id")
					.executeTakeFirstOrThrow();
				return { type: "invite", id: invite.id };
			}
			const user = await db
				.insertInto("users")
				.values({ email: member.email, name: member.email })
				.returning("id")
				.executeTakeFirstOrThrow();
			await db
				.insertInto("users_organizations")
				.values({
					user_id: user.id,
					organization_id: config.organizationId,
					role_id: membershipRole.id,
					ai_agent_access: Boolean(member.aiAgentAccess),
				})
				.execute();
			return { type: "user", email: member.email };
		});
};

const DAY_MS = 24 * 60 * 60 * 1000;
const SEED_CARD_ENDINGS = ["4242", "1111"];

/**
 * Rewrites the organization's subscription in place and drops the billing records tests leave behind: payments with
 * their provider records, renewal attempts, payment methods and scheduled tasks. Seeded payments get no YooKassa
 * record, so reconciliation never picks them up.
 */
export const seedGesCloudSubscription = (
	storage: GesCloudDbStorage<GesCloudDatabase>,
	schema: string,
	config: GesCloudSeedConfig,
	state: GesCloudSeedSubscription,
): Promise<void> =>
	storage
		.query()
		.transaction()
		.execute(async (transaction) => {
			const db = transaction.withSchema(schema);
			const { id: subscriptionId } = await db
				.selectFrom("subscriptions")
				.select("id")
				.where("organization_id", "=", config.organizationId)
				.executeTakeFirstOrThrow();

			const organizationPayments = db
				.selectFrom("payments")
				.select("id")
				.where("organization_id", "=", config.organizationId);
			for (const table of ["yookassa_payments", "bank_transfer_payments", "legal_entity_invoices"] as const)
				await db.deleteFrom(table).where("payment_id", "in", organizationPayments).execute();
			await db.deleteFrom("org_balance_ledger").where("related_payment_id", "in", organizationPayments).execute();
			await db.deleteFrom("renewal_attempts").where("subscription_id", "=", subscriptionId).execute();
			for (const table of ["scheduled_billing_tasks", "payments", "payment_methods"] as const)
				await db.deleteFrom(table).where("organization_id", "=", config.organizationId).execute();

			const isPaid = state.plan === "paid";
			const periodStart = isPaid ? new Date(Date.now() - 10 * DAY_MS).toISOString() : null;
			const periodEnd = isPaid ? new Date(Date.now() + 20 * DAY_MS).toISOString() : null;
			await db
				.updateTable("subscriptions")
				.set((eb) => ({
					plan_id: eb.selectFrom("plans").select("plans.id").where("code", "=", state.plan),
					billing_period_id: isPaid
						? eb.selectFrom("billing_periods").select("billing_periods.id").where("code", "=", "month")
						: null,
					status_id: eb
						.selectFrom("subscription_statuses")
						.select("subscription_statuses.id")
						.where("code", "=", "active"),
					billing_mode_id: eb
						.selectFrom("billing_modes")
						.select("billing_modes.id")
						.where("code", "=", "individual"),
					billed_seats_count: isPaid ? state.seats : 0,
					current_period_start: periodStart,
					current_period_end: periodEnd,
					anchor_at: periodStart,
					next_charge_at: periodEnd,
					past_due_since: null,
					past_due_retry_count: 0,
					suspended_at: null,
					cancel_scheduled_at: null,
					updated_at: new Date().toISOString(),
				}))
				.where("id", "=", subscriptionId)
				.execute();

			if (!isPaid) return;

			for (const [index, last4] of SEED_CARD_ENDINGS.slice(0, state.cards).entries())
				await db
					.insertInto("payment_methods")
					.values({
						organization_id: config.organizationId,
						subscription_id: subscriptionId,
						yookassa_payment_method_id: `e2e-${crypto.randomUUID()}`,
						status: "active",
						is_default: index === 0,
						details_json: JSON.stringify({
							type: "bank_card",
							title: null,
							card: { last4, expiry_year: "2030", expiry_month: "12", card_type: "Visa" },
							phone: null,
							payerBankDetails: null,
						}),
					})
					.execute();

			if (state.pendingSeatPurchase)
				await db
					.insertInto("payments")
					.values((eb) => ({
						organization_id: config.organizationId,
						subscription_id: subscriptionId,
						payment_kind_id: eb
							.selectFrom("payment_kinds")
							.select("id")
							.where("code", "=", "seat_purchase"),
						payment_channel_id: eb
							.selectFrom("payment_channels")
							.select("id")
							.where("code", "=", "online_payment"),
						idempotence_key: crypto.randomUUID(),
						amount: "1100.00",
						status_id: eb.selectFrom("payment_statuses").select("id").where("code", "=", "pending"),
						seat_count_target: state.seats + 1,
						details_json: JSON.stringify({ type: "seat_addition", plan: "paid", addedSeats: 1 }),
					}))
					.execute();
		});

/** Sets the prepared organization's AI wallet; GES lets the agent work only while it is above zero. */
export const seedGesCloudAiWallet = async (
	storage: GesCloudDbStorage<GesCloudDatabase>,
	schema: string,
	config: GesCloudSeedConfig,
	balance: string,
): Promise<void> => {
	if (!/^-?\d+(\.\d{1,2})?$/.test(balance)) throw new Error(`AI wallet balance must be an amount, got "${balance}"`);
	const { numUpdatedRows } = await storage
		.query()
		.withSchema(schema)
		.updateTable("subscriptions")
		.set({ ai_wallet: balance, updated_at: new Date().toISOString() })
		.where("organization_id", "=", config.organizationId)
		.executeTakeFirst();
	if (numUpdatedRows !== 1n) throw new Error(`No subscription of organization ${config.organizationId}`);
};

/** Puts a member into the restricted mode a suspended subscription leaves the organization's members in. */
export const restrictGesCloudMember = async (
	storage: GesCloudDbStorage<GesCloudDatabase>,
	schema: string,
	config: GesCloudSeedConfig,
	email: string,
): Promise<void> => {
	if (email === config.email) throw new Error("The seed owner stays a member with full access");
	const db = storage.query().withSchema(schema);
	const { numUpdatedRows } = await db
		.updateTable("users_organizations")
		.set((eb) => ({
			access_status_id: eb
				.selectFrom("membership_access_statuses")
				.select("membership_access_statuses.id")
				.where("code", "=", "restricted"),
		}))
		.where("organization_id", "=", config.organizationId)
		.where("user_id", "=", (eb) => eb.selectFrom("users").select("users.id").where("email", "=", email))
		.executeTakeFirst();
	if (numUpdatedRows !== 1n) throw new Error(`No member ${email} in organization ${config.organizationId}`);
};

/** A real DB session and encrypted organization cookie, used only by the guarded e2e CLI. */
export const createGesCloudSeedSession = async (
	storage: GesCloudDbStorage<GesCloudDatabase>,
	schema: string,
	config: GesCloudSeedConfig,
	email: string,
	logger: Logger,
) => {
	const membership = await new SqlUserOrganizationRepository(storage, schema).getMembershipByEmailAndOrganization(
		email,
		config.organizationId,
	);
	const user = await new SqlDbUserRepository(storage, schema).getUserByEmail(email);
	if (!user || !membership) throw new Error(`No prepared member ${email} in organization ${config.organizationId}`);
	const sessions = new SqlDbAuthSessionRepository(storage, schema);
	const encoder = new UserEncoder(logger, getEnvProxy(), { isValid: (id) => sessions.isActive(id) });
	if (await encoder.isDisabled())
		throw new Error("ENTERPRISE_SERVICE_ENCRYPTION_KEY is required for prepared sessions");
	const sessionId = await sessions.create(email, "web");
	const value = await encoder.getSsoUserToken({ info: user.info, sessionId, audience: config.organizationId });
	return {
		name: GES_CLOUD_TOKEN_COOKIE_NAME,
		value,
		url: `https://${config.organizationId}.gramax.com/`,
		httpOnly: true,
		secure: true,
		sameSite: "Lax" as const,
	};
};
