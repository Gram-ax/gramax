import { type ChildProcess, spawn } from "node:child_process";
import { expect } from "@playwright/test";

type ServerOptions = {
	name: string;
	command: string[];
	cwd: string;
	env: NodeJS.ProcessEnv;
	/** The server is up once a GET of `url` answers `status`. */
	ready: { url: string; status: number };
};

/** A server a test starts itself; its output is reported if it exits before it is up. */
export const startServer = async ({ name, command, cwd, env, ready }: ServerOptions) => {
	const [program, ...args] = command;
	const server: ChildProcess = spawn(program, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
	let log = "";
	server.stdout?.on("data", (chunk) => (log += chunk));
	server.stderr?.on("data", (chunk) => (log += chunk));

	await expect
		.poll(
			async () => {
				if (server.exitCode !== null) throw new Error(`${name} exited with ${server.exitCode}:\n${log}`);
				return fetch(ready.url).then(
					(response) => response.status,
					() => 0,
				);
			},
			{ message: `${name} answers`, timeout: 60_000 },
		)
		.toBe(ready.status);

	return {
		pid: server.pid,
		stop: async () => {
			if (server.exitCode !== null) return;
			const exited = new Promise((done) => server.once("exit", done));
			server.kill();
			await exited;
		},
	};
};
