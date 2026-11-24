export type Namespace = "fs" | "git";

export const parseCommand = (command: string): [Namespace, string] => {
	const dot = command.indexOf(".");
	if (dot <= 0)
		throw new Error(`rustCall: command must be namespaced as "fs.<cmd>" or "git.<cmd>", got "${command}"`);
	const namespace = command.slice(0, dot) as Namespace;
	if (namespace !== "fs" && namespace !== "git") throw new Error(`rustCall: unknown namespace "${namespace}"`);
	const cmd = command.slice(dot + 1);
	if (!cmd) throw new Error(`rustCall: empty subcommand for namespace "${namespace}"`);
	return [namespace, cmd];
};
