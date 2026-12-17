import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "@utils/utils";

type PgClient = {
	connect(): Promise<void>;
	query<T>(sql: string, values?: unknown[]): Promise<{ rowCount: number | null; rows: T[] }>;
	end(): Promise<void>;
};

// The Postgres client is a dependency of GES, not of the e2e.
const servicesRequire = createRequire(
	resolve(dirname(fileURLToPath(import.meta.url)), "../../../../../services/package.json"),
);
const { Client } = servicesRequire("pg") as { Client: new (config: object) => PgClient };

/** GES keeps its tables in this schema of the stand's database (`DataStorageFactory`). */
const SCHEMA = "gramax";

const withStandDatabase = async <T>(run: (client: PgClient) => Promise<T>) => {
	const client = new Client({
		host: env("ENTERPRISE_DB_HOST"),
		port: Number(env.optional("ENTERPRISE_DB_PORT") ?? 5432),
		user: env("ENTERPRISE_DB_USER"),
		password: env("ENTERPRISE_DB_PASSWORD"),
		database: env("ENTERPRISE_DB_NAME"),
	});
	await client.connect();
	try {
		return await run(client);
	} finally {
		await client.end();
	}
};

/** The cards for one submission of the Share form, including every recipient. */
export const catalogShareCards = (owner: string, resource: string, eventId: string) =>
	withStandDatabase(async (client) => {
		const command = JSON.stringify([owner, resource, eventId]);
		const result = await client.query<{ mail: string; read: boolean }>(
			`SELECT n.user_mail AS mail, n.read_at IS NOT NULL AS read
			 FROM ${SCHEMA}.notifications n JOIN ${SCHEMA}.notification_events e ON e.id = n.event_id
			 WHERE e.publisher_kind = 'catalog.shared' AND e.payload->'module'->>'subject' = $1
			 AND (e.publisher_id = $2 OR starts_with(e.publisher_id, $3))
			 ORDER BY n.user_mail`,
			[resource, command, `[${JSON.stringify(command)},`],
		);
		return result.rows;
	});

/** Removes the cards created by broadcasts in the test catalog. */
export const forgetBroadcasts = (resourceId: string) =>
	withStandDatabase(async (client) => {
		await client.query(
			`DELETE FROM ${SCHEMA}.notifications WHERE event_id IN (SELECT event_id FROM ${SCHEMA}.broadcasts WHERE resource_id = $1)`,
			[resourceId],
		);
	});
