/**
 * @jest-environment node
 */
import type Logger from "../../services/core/Logic/Loggers/Logger";
import getEnvProxy from "../../services/core/Logic/Proxy/getEnvProxy";
import UserEncoder from "../../services/core/Logic/UserEncoder";
import { SqlDbAuthSessionRepository } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/AuthSessionRepository/SqlDbAuthSessionRepository";
import {
	createTestDb,
	type TestDb,
} from "../../services/target/enterprise-cloud/src/Infrastructure/DB/SqlDb/__testutils__/createTestDb";
import {
	createGesCloudSeedConfig,
	createGesCloudSeedSession,
	seedGesCloudDatabase,
	seedGesCloudMember,
} from "./ges-cloud-seed";

describe("GES Cloud e2e database seed", () => {
	let db: TestDb;
	const config = createGesCloudSeedConfig({ rootGroup: "e2e/prepared" });
	const query = () => db.storage.query().withSchema(db.schema);
	const seed = () => seedGesCloudDatabase(db.storage, db.schema, config);

	beforeAll(async () => {
		db = await createTestDb();
	}, 120_000);

	afterEach(async () => {
		await db.truncate();
	});

	afterAll(async () => {
		await db?.stop();
	});

	it("prepares an owner, an active free subscription and the workspace's tools repository", async () => {
		await seed();

		const user = await query().selectFrom("users").selectAll().executeTakeFirstOrThrow();
		expect(user).toMatchObject({ email: config.email, name: config.email });
		expect(await query().selectFrom("organizations").select(["id", "name"]).execute()).toEqual([
			{ id: config.organizationId, name: config.organizationName },
		]);
		expect(
			await query()
				.selectFrom("users_organizations as uo")
				.innerJoin("membership_roles as mr", "mr.id", "uo.role_id")
				.innerJoin("membership_access_statuses as mas", "mas.id", "uo.access_status_id")
				.select([
					"uo.user_id",
					"uo.organization_id",
					"mr.code as role",
					"mas.code as access",
					"uo.ai_agent_access",
				])
				.execute(),
		).toEqual([
			{
				user_id: user.id,
				organization_id: config.organizationId,
				role: "owner",
				access: "full",
				ai_agent_access: true,
			},
		]);
		expect(
			await query()
				.selectFrom("subscriptions as s")
				.innerJoin("plans as p", "p.id", "s.plan_id")
				.innerJoin("subscription_statuses as ss", "ss.id", "s.status_id")
				.innerJoin("billing_modes as bm", "bm.id", "s.billing_mode_id")
				.select(["p.code as plan", "ss.code as status", "bm.code as billingMode", "s.ai_wallet"])
				.execute(),
		).toEqual([{ plan: "free", status: "active", billingMode: "individual", ai_wallet: "100.00" }]);
		expect(await query().selectFrom("org_balance_ledger").selectAll().execute()).toMatchObject([
			{ organization_id: config.organizationId, account: "ai_wallet", amount: "100.00" },
		]);
		expect(
			await query().selectFrom("organization_configs").select(["key", "value"]).orderBy("key").execute(),
		).toEqual([{ key: "GES_ADMIN_EMAILS", value: config.email }]);
		expect(await query().selectFrom("workspace_configs").selectAll().execute()).toMatchObject([
			{
				organization_id: config.organizationId,
				workspace_id: config.workspaceId,
				tools_repository: config.toolsRepository,
			},
		]);
		expect(
			await query()
				.selectFrom("workspace_members as wm")
				.innerJoin("workspace_roles as wr", "wr.id", "wm.role_id")
				.select(["wm.workspace_id", "wm.email", "wr.code as role"])
				.execute(),
		).toEqual([{ workspace_id: config.workspaceId, email: config.email, role: "editor" }]);
		expect(
			await query().selectFrom("repository_configs").select(["workspace_id", "repository_id"]).execute(),
		).toEqual([{ workspace_id: config.workspaceId, repository_id: config.toolsRepository }]);
		expect(await query().selectFrom("auth_sessions").selectAll().execute()).toEqual([]);
		expect(await query().selectFrom("auth_email_codes").selectAll().execute()).toEqual([]);
	});

	it("can run again without duplicating users, subscriptions or the welcome grant", async () => {
		await seed();
		const user = await query().selectFrom("users").selectAll().executeTakeFirstOrThrow();
		const subscription = await query().selectFrom("subscriptions").selectAll().executeTakeFirstOrThrow();
		const ledger = await query().selectFrom("org_balance_ledger").selectAll().execute();

		await seed();

		expect(await query().selectFrom("users").selectAll().execute()).toEqual([user]);
		expect(await query().selectFrom("subscriptions").selectAll().execute()).toEqual([subscription]);
		expect(await query().selectFrom("org_balance_ledger").selectAll().execute()).toEqual(ledger);
	});

	it("refuses a different owner or GitLab namespace for an existing organization", async () => {
		await seed();

		await expect(
			seedGesCloudDatabase(db.storage, db.schema, { ...config, email: "other@example.com" }),
		).rejects.toThrow("different seed configuration");
		await expect(
			seedGesCloudDatabase(db.storage, db.schema, { ...config, toolsRepository: "other/ws1/workspace-tools" }),
		).rejects.toThrow("different seed configuration");
		expect(await query().selectFrom("users").select("email").execute()).toEqual([{ email: config.email }]);
	});

	it("rolls back the whole account when the workspace id is already taken", async () => {
		await query().insertInto("organizations").values({ id: "other", name: "Another organization" }).execute();
		await query()
			.insertInto("workspace_configs")
			.values({ workspace_id: config.workspaceId, organization_id: "other" })
			.execute();

		await expect(seed()).rejects.toThrow();

		expect(await query().selectFrom("users").selectAll().execute()).toEqual([]);
		expect(await query().selectFrom("organizations").select("id").execute()).toEqual([{ id: "other" }]);
		expect(await query().selectFrom("subscriptions").selectAll().execute()).toEqual([]);
		expect(await query().selectFrom("org_balance_ledger").selectAll().execute()).toEqual([]);
		expect(await query().selectFrom("organization_configs").selectAll().execute()).toEqual([]);
	});

	it("prepares active admins and pending readers in the existing organization", async () => {
		await seed();
		await seedGesCloudMember(db.storage, db.schema, config, {
			email: "admin@example.com",
			active: true,
			admin: true,
			aiAgentAccess: true,
		});
		await seedGesCloudMember(db.storage, db.schema, config, { email: "invited@example.com" });
		expect(await query().selectFrom("organizations").select("id").execute()).toEqual([
			{ id: config.organizationId },
		]);
		expect(await query().selectFrom("users").select("email").orderBy("email").execute()).toEqual([
			{ email: "admin@example.com" },
			{ email: config.email },
		]);
		expect(
			await query()
				.selectFrom("users_organizations as uo")
				.innerJoin("users as u", "u.id", "uo.user_id")
				.innerJoin("membership_roles as mr", "mr.id", "uo.role_id")
				.where("u.email", "=", "admin@example.com")
				.select(["mr.code as role", "uo.ai_agent_access"])
				.executeTakeFirstOrThrow(),
		).toEqual({ role: "admin", ai_agent_access: true });
		expect(
			await query()
				.selectFrom("workspace_members as wm")
				.innerJoin("workspace_roles as wr", "wr.id", "wm.role_id")
				.where("wm.email", "=", "admin@example.com")
				.select("wr.code as role")
				.executeTakeFirstOrThrow(),
		).toEqual({ role: "editor" });
		expect(
			await query()
				.selectFrom("invites as i")
				.innerJoin("invite_statuses as s", "s.id", "i.invite_status_id")
				.innerJoin("workspace_roles as wr", "wr.id", "i.workspace_role_id")
				.select(["i.email", "s.code as status", "wr.code as role"])
				.execute(),
		).toEqual([{ email: "invited@example.com", status: "pending", role: "reader" }]);
	});

	it("rejects seeding the owner as a disposable member", async () => {
		await seed();
		await expect(
			seedGesCloudMember(db.storage, db.schema, config, { email: config.email, active: true }),
		).rejects.toThrow("different from the seed owner");
		expect(await query().selectFrom("users").select("email").execute()).toEqual([{ email: config.email }]);
	});

	it("issues a real session with an organization-bound cookie for an existing member", async () => {
		await seed();
		const previousKey = process.env.ENTERPRISE_SERVICE_ENCRYPTION_KEY;
		process.env.ENTERPRISE_SERVICE_ENCRYPTION_KEY = "e2e-session-test-key";
		const logger: Logger = {
			info: jest.fn(),
			debug: jest.fn(),
			warn: jest.fn(),
			error: jest.fn(),
			fatal: jest.fn(),
		};
		try {
			const cookie = await createGesCloudSeedSession(db.storage, db.schema, config, config.email, logger);
			const sessions = new SqlDbAuthSessionRepository(db.storage, db.schema);
			const encoder = new UserEncoder(logger, getEnvProxy(), { isValid: (id) => sessions.isActive(id) });
			const user = await encoder.getUser(cookie.value);
			expect(cookie).toMatchObject({
				name: "__Host-ges-cloud-token",
				url: `https://${config.organizationId}.gramax.com/`,
				secure: true,
				httpOnly: true,
				sameSite: "Lax",
			});
			expect(user.info.mail).toBe(config.email);
			expect(user.audience).toBe(config.organizationId);
			expect(await sessions.isActive(user.sessionId)).toBe(true);
			await expect(
				createGesCloudSeedSession(db.storage, db.schema, config, "absent@example.com", logger),
			).rejects.toThrow("No prepared member");
			expect(await query().selectFrom("auth_sessions").selectAll().execute()).toHaveLength(1);
		} finally {
			if (previousKey === undefined) delete process.env.ENTERPRISE_SERVICE_ENCRYPTION_KEY;
			else process.env.ENTERPRISE_SERVICE_ENCRYPTION_KEY = previousKey;
		}
	});
});

describe("GES Cloud seed configuration", () => {
	it("gives each worker an organization and a workspace of its own", () => {
		expect(createGesCloudSeedConfig({ account: 1, rootGroup: "e2e/prepared" })).toMatchObject({
			email: "owner-e2e-2@example.com",
			organizationId: "e2e02",
			workspaceId: "ws2",
			toolsRepository: "e2e/prepared/e2e02/ws2/workspace-tools",
		});
	});

	it("normalizes the email and derives the tools path from the prepared namespace", () => {
		expect(createGesCloudSeedConfig({ email: " Owner@Example.com ", rootGroup: "/e2e/prepared/" })).toMatchObject({
			email: "owner@example.com",
			toolsRepository: "e2e/prepared/e2e01/ws1/workspace-tools",
		});
	});

	it.each([
		{ account: -1 },
		{ account: 9 },
		{ email: "not-an-email" },
		{ organizationId: "too-long" },
		{ organizationId: "app" },
		{ organizationId: "admin" },
		{ workspaceId: "long" },
		{ workspaceId: "a/b" },
		{ organizationName: "   " },
		{ rootGroup: "https://gitlab.example.com/group" },
		{ rootGroup: "e2e/../other" },
	])("rejects an invalid seed configuration: %j", (options) => {
		expect(() => createGesCloudSeedConfig(options)).toThrow();
	});
});
