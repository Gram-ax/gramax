#!/usr/bin/env bun
/**
 * The database of one GES Cloud e2e run: GES migrates an empty one on start, and the run drops it at the end.
 *
 *   bun scripts/ges-cloud-db.ts create   prints the name of a new database
 *   bun scripts/ges-cloud-db.ts drop <name>
 *   bun scripts/ges-cloud-db.ts sweep    drops the databases of runs older than GES_E2E_DB_MAX_AGE_HOURS (default 6)
 *   bun scripts/ges-cloud-db.ts shift-email-codes <email> <seconds>
 *                                        moves the sign-in codes of the email that far into the past, in the run's
 *                                        database (GES_CLOUD_DB_NAME); the specs use it to let a code expire or a send
 *                                        limit pass without waiting for it
 *   bun scripts/ges-cloud-db.ts organizations
 *                                        prints the ids of the organizations the run created, one a line
 *
 * Connects with the stand's GES_CLOUD_DB_* credentials, to GES_E2E_DB_MAINTENANCE (default `postgres`) for the
 * databases themselves; the user needs CREATEDB. Postgres keeps no creation time for a database, so the name carries it.
 */
import { SQL } from "bun";
import { env } from "../utils/utils";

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

/** Prints the organizations of the run's database, one id a line: each has a GitLab group under the root group. */
const listOrganizations = async () => {
	const database = env("GES_CLOUD_DB_NAME");
	assertRunDatabase(database);
	const schema = env.optional("GES_CLOUD_DB_SCHEMA") ?? "ges_cloud";
	if (!SCHEMA_PATTERN.test(schema)) throw new Error(`unexpected schema name ${schema}`);

	const sql = connect(database);
	try {
		// A stand that never came up has not migrated its database: it has no organizations to list.
		const [{ exists }]: { exists: string | null }[] =
			await sql`SELECT to_regclass(${`"${schema}".organizations`}) AS exists`;
		if (!exists) return;
		const rows: { id: string }[] = await sql.unsafe(`SELECT id FROM "${schema}".organizations`);
		for (const { id } of rows) console.log(id);
	} finally {
		await sql.close();
	}
};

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
else if (command === "shift-email-codes" && args[0] && Number(args[1]) > 0)
	await shiftEmailCodes(args[0], Number(args[1]));
else if (command === "organizations") await listOrganizations();
else
	throw new Error(
		"usage: ges-cloud-db.ts create | drop <name> | sweep | shift-email-codes <email> <seconds> | organizations",
	);
