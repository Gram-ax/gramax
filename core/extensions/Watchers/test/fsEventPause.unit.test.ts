import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type Url from "@core-ui/ApiServices/Types/Url";
import trimRoutePrefix from "@core-ui/ApiServices/trimRoutePrefix";
import type { RepositoryState, RepositoryUnreadableState } from "@ext/git/core/Repository/state/RepositoryState";
import { shouldPauseFsEventsForCommand, shouldSkipFsEventsForRepositoryState } from "@ext/Watchers/fsEventPause";

const api = new ApiUrlCreator("/base", "catalog", "catalog/article.md");

describe("fsEventPause", () => {
	// useFsEventsWatcher reads the command the client emits for a request: its URL without the route prefix.
	test.each<[string, Url]>([
		["sync", api.getStorageSyncUrl()],
		["checkout", api.getVersionControlCheckoutBranchUrl("feature")],
		["merge into a branch", api.mergeInto("develop")],
		["branch reset", api.getVersionControlResetBranchesUrl()],
		["discard", api.getVersionControlDiscardUrl()],
		["merge abort", api.abortMerge()],
		["merge resolve", api.resolveMerge()],
		["resolve all article conflicts", api.resolveAllArticleConflictsUrl()],
		["resolve a conflicting property", api.resolveArticleDispute({ property: "title" }, "mine")],
		["resolve a deletion conflict", api.resolveArticleDispute("deletion", "incoming")],
		["resolve where a moved article stands", api.resolveArticleDispute("placement", "incoming")],
		["resolve a file conflict", api.resolveFileConflict("catalog/a.md", "mine")],
	])("pauses watcher events while the client runs %s", (_, url) => {
		expect(shouldPauseFsEventsForCommand(trimRoutePrefix(url))).toBe(true);
	});

	test("pauses watcher events while items are removed: the removal opens the next article itself", () => {
		expect(shouldPauseFsEventsForCommand("item/remove")).toBe(true);
	});

	test.each(["article/updateContent", "storage/publish", "fs/handleEvents"])(
		"does not pause watcher events for ordinary command %s",
		(command) => {
			expect(shouldPauseFsEventsForCommand(command)).toBe(false);
		},
	);

	// Typed by every state value, so a new repository state cannot ship without a decision here.
	const skipsByState: Record<(RepositoryState | RepositoryUnreadableState)["value"], boolean> = {
		default: false,
		mergeConflict: false,
		stashConflict: false,
		checkout: true,
		syncing: true,
		unreadable: true,
	};

	test.each(Object.entries(skipsByState))(
		"repository state %s skips backend watcher handling: %s",
		(state, skips) => {
			expect(shouldSkipFsEventsForRepositoryState(state)).toBe(skips);
		},
	);

	test("does not skip backend watcher handling without a repository state", () => {
		expect(shouldSkipFsEventsForRepositoryState(undefined)).toBe(false);
	});
});
