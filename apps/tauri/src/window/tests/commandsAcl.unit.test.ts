import { readFileSync } from "node:fs";
import { join } from "node:path";

const srcTauri = join(__dirname, "../../../src-tauri");
const read = (path: string) => readFileSync(join(srcTauri, path), "utf8");

const registeredCommands = () => {
	const handler = read("src/commands.rs").match(/generate_handler!\[([\s\S]*?)\]\)/)[1];
	return handler
		.replace(/#\[[^\]]*\]/g, "")
		.split(",")
		.map((entry) => entry.trim().split("::").pop())
		.filter(Boolean);
};

const allowedCommands = () => {
	const acl = read("permissions/default.toml");
	const granted = acl.match(/\[default\][\s\S]*?permissions = \[([\s\S]*?)\]/)[1].match(/"([^"]+)"/g);
	const commandsOf = new Map(
		[...acl.matchAll(/identifier = "([^"]+)"\s*\ncommands\.allow = \[([^\]]*)\]/g)].map(([, id, commands]) => [
			id,
			commands.match(/"([^"]+)"/g).map((command) => command.slice(1, -1)),
		]),
	);
	return granted.flatMap((id) => commandsOf.get(id.slice(1, -1)) ?? []);
};

describe("The desktop app's command ACL", () => {
	test("allows every command the app registers, so invoke is not refused silently", () => {
		const allowed = new Set(allowedCommands());

		expect(registeredCommands().filter((command) => !allowed.has(command))).toEqual([]);
	});
});
