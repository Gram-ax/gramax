import AgentSkillService from "@ext/agent/components/skills/AgentSkillService";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { openPublishEntry } from "@ext/git/core/GitPublish/logic/publishEntryOpeners";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const entry = (type: string) =>
	({
		name: "Writing MR",
		provider: { id: "writing-mr", type },
		filepath: { new: ".gramax/skills/writing-mr.md" },
		overview: { status: FileStatus.conflict },
		type: "item",
	}) as DiffFlattenTreeAnyItem;

test("opens a skill of the agent where the conflict in it is answered", () => {
	const openItem = jest.spyOn(AgentSkillService, "openItem").mockImplementation(() => undefined);

	expect(openPublishEntry(entry("agentSkill"))).toBe(true);
	expect(openItem).toHaveBeenCalledWith({
		id: "writing-mr",
		title: "Writing MR",
		path: ".gramax/skills/writing-mr.md",
		hasConflict: true,
	});
});

// A prompt has no view of its own, and the panel stops at a row nobody claims rather than sending
// the router after a path a provider's article never had.
test("leaves a row of another provider to whoever owns it", () => {
	expect(openPublishEntry(entry("prompt"))).toBe(false);
});
