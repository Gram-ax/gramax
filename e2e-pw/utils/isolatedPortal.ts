import { cpSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../apps/docportal");

/**
 * A copy of the built portal that holds only what the Docker image holds: `dist` and `package.json`, in a folder
 * with no repository, `node_modules` or `crates` around it. Specs start the portal from here, so a file the server
 * opens at run time and the build did not put into `dist` fails the run instead of the production image.
 *
 * One copy per build (the folder is named after the bundle's modification time), shared by every worker.
 */
export const isolatedPortalDir = (): string => {
	const bundle = join(APP_DIR, "dist/index.js");
	if (!existsSync(bundle)) throw new Error(`${bundle} is missing: run \`bun run docportal:build\` first`);

	const target = join(tmpdir(), `gx-docportal-runtime-${Math.round(statSync(bundle).mtimeMs)}`);
	if (existsSync(join(target, "dist/index.js"))) return target;

	// Copy aside and rename: a worker that comes second must not start from a half-copied folder.
	const staging = `${target}-${process.pid}`;
	rmSync(staging, { recursive: true, force: true });
	mkdirSync(staging, { recursive: true });
	cpSync(join(APP_DIR, "dist"), join(staging, "dist"), { recursive: true });
	cpSync(join(APP_DIR, "package.json"), join(staging, "package.json"));
	try {
		renameSync(staging, target);
	} catch {
		// Another worker renamed first, the folder is complete either way.
		rmSync(staging, { recursive: true, force: true });
	}
	return target;
};
