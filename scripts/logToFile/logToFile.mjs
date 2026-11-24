/* global process */
// Usage: logToFile.mjs <command> [args...]
// Runs the command and mirrors its stdout/stderr into a size-rotated file (see FileLog.mjs for the env vars).
// The output still reaches stdout/stderr unchanged, so `docker logs` keeps working.
import { spawn } from "child_process";
import { constants } from "os";
import { format } from "util";
import FileLog, { readFileLogOptions } from "./FileLog.mjs";

const [command, ...args] = process.argv.slice(2);
if (!command) {
	process.stderr.write("Usage: logToFile.mjs <command> [args...]\n");
	process.exit(2);
}

const log = new FileLog(readFileLogOptions(process.env));
let logFailed = false;

// own process group: signals go to the whole tree, since `npm run` → `sh -c` does not pass them on
const child = spawn(command, args, { stdio: ["inherit", "pipe", "pipe"], detached: true });

const tee = (source, target) =>
	source.on("data", (chunk) => {
		target.write(chunk);
		if (logFailed) return;
		try {
			log.write(chunk);
		} catch (e) {
			logFailed = true;
			process.stderr.write(`Log file write failed, file logging disabled: ${format(e)}\n`);
		}
	});

tee(child.stdout, process.stdout);
tee(child.stderr, process.stderr);

for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) {
	process.on(signal, () => {
		try {
			process.kill(-child.pid, signal);
		} catch {
			child.kill(signal);
		}
	});
}

child.on("error", (e) => {
	process.stderr.write(`Failed to start ${command}: ${format(e)}\n`);
	process.exit(127);
});

child.on("close", async (code, signal) => {
	await log.flush();
	log.close();
	process.exit(code ?? 128 + (constants.signals[signal] ?? 0));
});
