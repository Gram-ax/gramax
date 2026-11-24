import type { ProcessInfo } from "./processes";

export type StartedServer =
	| { kind: "ours" }
	| { kind: "foreign"; listener: ProcessInfo }
	| { kind: "unattributed" }
	| { kind: "not-listening" };

export const isMockServer = (proc: ProcessInfo): boolean => proc.command?.includes("git-http-mock-server") === true;

/**
 * Who is listening on the mock server's port right after `start` succeeded. `listeners` is `null` where the
 * platform cannot list them at all; a listener without a readable command line has no known owner.
 */
export function judgeStartedServer(
	answers: boolean,
	listeners: ProcessInfo[] | null,
	servesOurFixtures: (listener: ProcessInfo) => boolean,
): StartedServer {
	const known = (listeners ?? []).filter((l) => l.command !== null);
	const foreign = known.find((l) => !isMockServer(l) || (l.cwd !== null && !servesOurFixtures(l)));
	if (foreign) return { kind: "foreign", listener: foreign };
	if (known.length) return { kind: "ours" };
	const listening = answers || (listeners !== null && listeners.length > 0);
	return listening ? { kind: "unattributed" } : { kind: "not-listening" };
}
