#!/usr/bin/env bun
/**
 * The database of one GES Cloud e2e run: GES migrates an empty one on start, and the run drops it at the end.
 *
 *   bun scripts/ges-cloud-db.ts create   prints the name of a new database
 *   bun scripts/ges-cloud-db.ts drop <name>
 *   bun scripts/ges-cloud-db.ts sweep    drops the databases of runs older than GES_E2E_DB_MAX_AGE_HOURS (default 6)
 *   bun scripts/ges-cloud-db.ts seed     adds the prepared owner, organization and workspace after GES migrations
 *   bun scripts/ges-cloud-db.ts seed-subscription <json>
 *                                        puts the prepared organization's subscription into a billing state
 *   bun scripts/ges-cloud-db.ts seed-ai-wallet <amount>
 *                                        sets the prepared organization's AI wallet, a negative amount included
 *   bun scripts/ges-cloud-db.ts restrict-member <email>
 *                                        puts a member of the prepared organization into restricted mode
 *
 * `seed`, `seed-member`, `seed-subscription`, `seed-ai-wallet`, `restrict-member` and `session` act on the account prepared for Playwright worker
 * GES_E2E_ACCOUNT (default 0).
 *   bun scripts/ges-cloud-db.ts shift-email-codes <email> <seconds>
 *                                        moves the sign-in codes of the email that far into the past, in the run's
 *                                        database (GES_CLOUD_DB_NAME); the specs use it to let a code expire or a send
 *                                        limit pass without waiting for it
 *
 * Connects with the stand's GES_CLOUD_DB_* credentials, to GES_E2E_DB_MAINTENANCE (default `postgres`) for the
 * databases themselves; the user needs CREATEDB. Postgres keeps no creation time for a database, so the name carries it.
 */
import { SQL } from "bun";
import type Logger from "../../services/core/Logic/Loggers/Logger";
import { createGesCloudDbStorage } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/SqlDb/GesCloudDbFactory";
import type { GesCloudDbStorage } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/SqlDb/GesCloudDbStorage";
import type { GesCloudDatabase } from "../../services/target/enterprise-cloud/src/Infrastructure/DB/SqlDb/types/GesCloudDbEntities";
import { env } from "../utils/utils";
import {
	createGesCloudSeedSession,
	restrictGesCloudMember,
	seedConfigFromEnv,
	seedGesCloudAiWallet,
	seedGesCloudDatabase,
	seedGesCloudMember,
	seedGesCloudSubscription,
	stderrLogger,
} from "./ges-cloud-seed";

const PREFIX = "ges_e2e_";
const NAME_PATTERN = /^ges_e2e_(\d+)_[a-z0-9_]+$/;
const SCHEMA_PATTERN = /^[a-z_][a-z0-9_]*$/;
const POSTGRES_NAME_MAX_LENGTH = 63;

const connect = (database: string) => {
	const user = encodeURIComponent(env("GES_CLOUD_DB_USER"));
	const password = encodeURIComponent(env("GES_CLOUD_DB_PASSWORD"));
	const host = env("GES_CLOUD_DB_HOST");
	const port = env.optional("GES_CLOUD_DB_PORT") ?? "5432";
	return new SQL(`postgres://${user}:${password}@${host}:${port}/${database}`);
};

const connectToMaintenance = () => connect(env.optional("GES_E2E_DB_MAINTENANCE") ?? "postgres");

const runId = () =>
	(env.optional("GX_E2E_RUN_ID") ?? `local_${process.env.USER ?? "user"}`).toLowerCase().replace(/[^a-z0-9_]/g, "_");

const newDatabaseName = () => `${PREFIX}${Math.floor(Date.now() / 1000)}_${runId()}`.slice(0, POSTGRES_NAME_MAX_LENGTH);

const assertRunDatabase = (name: string) => {
	if (!NAME_PATTERN.test(name)) throw new Error(`${name} is not a GES Cloud e2e database`);
};

const create = async (sql: SQL) => {
	const name = newDatabaseName();
	await sql.unsafe(`CREATE DATABASE "${name}"`);
	console.log(name);
};

const drop = async (sql: SQL, name: string) => {
	assertRunDatabase(name);
	await sql.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
};

const sweep = async (sql: SQL) => {
	const maxAgeHours = Number(env.optional("GES_E2E_DB_MAX_AGE_HOURS") ?? 6);
	const cutoffSeconds = Date.now() / 1000 - maxAgeHours * 3600;
	const rows: { datname: string }[] = await sql`SELECT datname FROM pg_database WHERE datname LIKE ${`${PREFIX}%`}`;

	for (const { datname } of rows) {
		const createdAt = Number(NAME_PATTERN.exec(datname)?.[1]);
		if (!createdAt || createdAt > cutoffSeconds) continue;
		await drop(sql, datname);
		console.error(`dropped stale ${datname}`);
	}
};

const shiftEmailCodes = async (email: string, seconds: number) => {
	const database = env("GES_CLOUD_DB_NAME");
	assertRunDatabase(database);
	const schema = env.optional("GES_CLOUD_DB_SCHEMA") ?? "ges_cloud";
	if (!SCHEMA_PATTERN.test(schema)) throw new Error(`unexpected schema name ${schema}`);

	const sql = connect(database);
	try {
		await sql.unsafe(
			`UPDATE "${schema}".auth_email_codes
			SET created_at = created_at - make_interval(secs => $1), expires_at = expires_at - make_interval(secs => $1)
			WHERE email = $2`,
			[seconds, email],
		);
	} finally {
		await sql.close();
	}
};

const withRunStorage = async (
	run: (storage: GesCloudDbStorage<GesCloudDatabase>, schema: string, logger: Logger) => Promise<void>,
) => {
	const database = env("GES_CLOUD_DB_NAME");
	assertRunDatabase(database);
	const schema = env.optional("GES_CLOUD_DB_SCHEMA") ?? "ges_cloud";
	if (!SCHEMA_PATTERN.test(schema)) throw new Error(`unexpected schema name ${schema}`);

	const storage = createGesCloudDbStorage<GesCloudDatabase>(stderrLogger, {
		username: env("GES_CLOUD_DB_USER"),
		password: env("GES_CLOUD_DB_PASSWORD"),
		host: env("GES_CLOUD_DB_HOST"),
		port: Number(env.optional("GES_CLOUD_DB_PORT") ?? 5432),
		database,
		schema,
	});
	if (!storage) throw new Error("Failed to initialize GES Cloud e2e database storage");
	try {
		await run(storage, schema, stderrLogger);
	} finally {
		await storage.query().destroy();
	}
};

const seed = () =>
	withRunStorage(async (storage, schema) => {
		const config = seedConfigFromEnv();
		await seedGesCloudDatabase(storage, schema, config);
		console.log(JSON.stringify(config));
	});

const withMaintenance = async (run: (sql: SQL) => Promise<void>) => {
	const sql = connectToMaintenance();
	try {
		await run(sql);
	} finally {
		await sql.close();
	}
};

const [command, ...args] = process.argv.slice(2);
if (command === "create") await withMaintenance(create);
else if (command === "drop" && args[0]) await withMaintenance((sql) => drop(sql, args[0]));
else if (command === "sweep") await withMaintenance(sweep);
else if (command === "seed") await seed();
else if (command === "seed-member" && args[0])
	await withRunStorage(async (storage, schema) => {
		console.log(
			JSON.stringify(await seedGesCloudMember(storage, schema, seedConfigFromEnv(), JSON.parse(args[0]))),
		);
	});
else if (command === "seed-subscription" && args[0])
	await withRunStorage((storage, schema) =>
		seedGesCloudSubscription(storage, schema, seedConfigFromEnv(), JSON.parse(args[0])),
	);
else if (command === "seed-ai-wallet" && args[0])
	await withRunStorage((storage, schema) => seedGesCloudAiWallet(storage, schema, seedConfigFromEnv(), args[0]));
else if (command === "restrict-member" && args[0])
	await withRunStorage((storage, schema) => restrictGesCloudMember(storage, schema, seedConfigFromEnv(), args[0]));
else if (command === "session" && args[0])
	await withRunStorage(async (storage, schema, logger) => {
		console.log(
			JSON.stringify(await createGesCloudSeedSession(storage, schema, seedConfigFromEnv(), args[0], logger)),
		);
	});
else if (command === "shift-email-codes" && args[0] && Number(args[1]) > 0)
	await shiftEmailCodes(args[0], Number(args[1]));
else
	throw new Error(
		"usage: ges-cloud-db.ts create | drop <name> | sweep | seed | seed-member <json> | seed-subscription <json> | seed-ai-wallet <amount> | restrict-member <email> | session <email> | shift-email-codes <email> <seconds>",
	);
