import { SQL } from "bun";

const database = process.env.GES_CLOUD_DB_NAME;
if (!/^ges_e2e_\d+_[a-z0-9_]+$/.test(database ?? "")) throw new Error("A disposable e2e database is required");
const organizationId = process.argv[2];
if (!organizationId) throw new Error("The worker's organization ID is required");
const schema = process.env.GES_CLOUD_DB_SCHEMA ?? "ges_cloud";
if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error("Invalid schema");
const sql = new SQL({
	hostname: process.env.GES_CLOUD_DB_HOST,
	port: Number(process.env.GES_CLOUD_DB_PORT ?? 5432),
	username: process.env.GES_CLOUD_DB_USER,
	password: process.env.GES_CLOUD_DB_PASSWORD,
	database,
});
try {
	const rows = await sql.unsafe(
		`SELECT c.layout,
			(SELECT coalesce(json_agg(u.items), '[]'::json) FROM "${schema}".workspace_user_layouts u
				WHERE u.workspace_id = c.workspace_id) AS personal
		FROM "${schema}".workspace_configs c WHERE c.organization_id = $1`,
		[organizationId],
	);
	console.log(JSON.stringify({ global: rows[0]?.layout ?? [], personal: rows[0]?.personal ?? [] }));
} finally {
	await sql.close();
}
