import type { ConfigValue } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import { addEvent, Level } from "@ext/loggers/opentelemetry";

interface PendingFlagStore {
	getConfigVal(name: string): Promise<string>;
	setConfigVal(name: string, val: ConfigValue): Promise<void>;
}

// Local to the author's clone and dropped together with the branch section when the branch is deleted.
const pendingKey = (branch: string) => `branch.${branch}.gramaxReviewersPending`;

/**
 * Gives the merge request approvers the reviewer role: on the publish that creates the merge request, and on the
 * author's later publishes only while an earlier attempt is pending. A role the catalog owner took away afterwards is
 * not given back.
 */
export const grantReviewersOnPublish = async ({
	isCreated,
	branch,
	gvc,
	grant,
}: {
	isCreated: boolean;
	branch: string;
	gvc: PendingFlagStore;
	grant: () => Promise<void>;
}): Promise<void> => {
	const key = pendingKey(branch);
	if (!isCreated && (await gvc.getConfigVal(key)) !== "true") return;

	try {
		await grant();
	} catch (error) {
		await gvc.setConfigVal(key, { kind: "bool", val: true });
		if (isCreated) throw error;
		addEvent("initReviewers-failed", Level.Important, { branch, error: String(error) });
		return;
	}

	if (!isCreated) await gvc.setConfigVal(key, { kind: "bool", val: false });
};
