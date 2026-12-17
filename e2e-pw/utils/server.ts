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
	let spawnError: Error | undefined;
	const exited = new Promise<void>((resolve) => {
		server.once("exit", () => resolve());
		server.once("error", (error) => {
			spawnError = error;
			resolve();
		});
	});
	const exitStatus = () => server.exitCode ?? server.signalCode;
	const stop = async () => {
		if (exitStatus() === null && !spawnError) server.kill();
		await exited;
	};
	server.stdout?.on("data", (chunk) => (log += chunk));
	server.stderr?.on("data", (chunk) => (log += chunk));

	try {
		await expect
			.poll(
				async () => {
					if (spawnError) throw spawnError;
					const status = exitStatus();
					if (status !== null) throw new Error(`${name} exited with ${status}:\n${log}`);
					return fetch(ready.url).then(
						(response) => response.status,
						() => 0,
					);
				},
				{ message: `${name} answers`, timeout: 60_000 },
			)
			.toBe(ready.status);
	} catch (error) {
		await stop();
		throw error;
	}

	return {
		pid: server.pid,
		log: () => log,
		exitStatus,
		stop,
	};
};
