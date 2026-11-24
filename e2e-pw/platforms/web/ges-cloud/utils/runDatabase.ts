import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

const DB_SCRIPT = join(import.meta.dirname, "../../../../scripts/ges-cloud-db.ts");

/**
 * Moves every sign-in code of the email `seconds` into the past in the run's database, as if that much time had
 * passed for GES: a code expires, a send limit lets go. Only the server's clock moves — a countdown already on the
 * screen keeps its own.
 */
export const shiftEmailCodes = async (email: string, seconds: number): Promise<void> => {
	// The specs run on Node; the script talks to Postgres through Bun's client.
	await promisify(execFile)("bun", [DB_SCRIPT, "shift-email-codes", email.toLowerCase(), String(seconds)]);
};
