import type { AgentDraftSnapshot, SelectedSkill } from "../types/chat";

type DraftSkillFields = Pick<AgentDraftSnapshot, "selectedSkillName" | "selectedSkillWorkspaceId">;

export const isSameSkill = (left: SelectedSkill | null, right: SelectedSkill | null): boolean =>
	left?.name === right?.name && left?.workspaceId === right?.workspaceId;

/** A workspace skill is its article, whatever title it had when it was attached. */
export const isAttachedSkill = (attached: SelectedSkill | null, picked: SelectedSkill): boolean =>
	picked.workspaceId ? attached?.workspaceId === picked.workspaceId : isSameSkill(attached, picked);

export const skillOfDraft = (draft: DraftSkillFields | null): SelectedSkill | null => {
	if (!draft?.selectedSkillName) return null;
	const workspaceId = draft.selectedSkillWorkspaceId;
	return workspaceId ? { name: draft.selectedSkillName, workspaceId } : { name: draft.selectedSkillName };
};

export const draftFieldsOfSkill = (skill: SelectedSkill | null): DraftSkillFields => ({
	selectedSkillName: skill?.name ?? null,
	selectedSkillWorkspaceId: skill?.workspaceId,
});
