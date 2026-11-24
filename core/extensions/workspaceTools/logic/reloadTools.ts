import { withoutPulls } from "@core/AutoPull/PullDebounce";
import type { ToolsError } from "../model/types";
import type { FolderLease, default as ToolsRuntime } from "./ToolsRuntime";
import type { ToolsFailure } from "./toolsErrorText";

export const UNKNOWN_CONFIRMED = "unknown";

export type ReloadRequest = {
	clone: (lease: FolderLease) => Promise<void>;
	confirmed?: string;
	force?: boolean;
	probe?: () => Promise<ToolsFailure | null>;
};

export type ReloadConfirmation = { kind: "confirm"; unpublished: number | null };

export type ReloadRefusal = { kind: "refused"; refusal: ToolsError };

const isConfirmed = (unpublished: number | null, confirmed: string | undefined): boolean =>
	unpublished === null ? confirmed === UNKNOWN_CONFIRMED : !unpublished || confirmed === String(unpublished);

const askFirst = async (runtime: ToolsRuntime, request: ReloadRequest): Promise<ReloadConfirmation | null> => {
	if (request.force) return null;
	const unpublished = await runtime.reader.countUnpublished();
	return isConfirmed(unpublished, request.confirmed) ? null : { kind: "confirm", unpublished };
};

const reload = async (
	runtime: ToolsRuntime,
	request: ReloadRequest,
	lease: FolderLease,
): Promise<ReloadConfirmation | ReloadRefusal | null> => {
	const unconfirmed = await askFirst(runtime, request);
	if (unconfirmed) return unconfirmed;

	const unreachable = await request.probe?.();
	if (unreachable) return { kind: "refused", refusal: runtime.refusal(unreachable) };

	// Counted again after the network, right before the delete: a tool saved while the repository answered is not lost.
	const changed = await askFirst(runtime, request);
	if (changed) return changed;

	const entry = runtime.entry();
	if (entry) runtime.invalidatePublished(entry.repo);
	await runtime.workspace.removeCatalogByPath(runtime.folder, true);
	runtime.forgetDisk();
	runtime.clearError();

	await request.clone(lease);
	runtime.contentChanged();
	await runtime.invalidator.settle();
	return null;
};

/** Deletes the folder, unpublished changes with it, and clones again, once the user agreed to that exact loss. */
export const reloadTools = async (
	runtime: ToolsRuntime,
	request: ReloadRequest,
): Promise<ReloadConfirmation | ReloadRefusal | null> => {
	const { repository } = runtime;
	if (!repository) return null;
	const repo = runtime.entry()?.repo;
	const answer = await runtime.reloadOnce((lease) =>
		withoutPulls(repository.name, () => reload(runtime, request, lease)),
	);
	// The probe's fetch lands while the reload holds the folder, where the fetch's own listener reads nothing.
	if (repo && runtime.entry()?.repo === repo) await runtime.checkPublished(repo);
	if (answer) {
		// Nothing was deleted, and the parses the busy folder answered say the tools are still on their way.
		runtime.contentChanged();
		await runtime.invalidator.settle();
	}
	return answer;
};
