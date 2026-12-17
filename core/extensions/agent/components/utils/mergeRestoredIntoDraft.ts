import type { RestoredAgentMessage } from "@ext/agent/core/session";
import type { AgentDraftType } from "../types/chat";

export const mergeRestoredIntoDraft = (restored: RestoredAgentMessage[], draft: AgentDraftType): AgentDraftType => {
	if (!restored.length) return draft;
	const withSkill = restored.find((message) => message.useSkill);
	return {
		text: [...restored.map((message) => message.text), draft.text].filter((text) => text.trim()).join("\n\n"),
		attachments: [...restored.flatMap((message) => message.attachments), ...draft.attachments],
		quote: draft.quote ?? restored.find((message) => message.quote)?.quote ?? null,
		skill:
			draft.skill ??
			(withSkill?.useSkill ? { name: withSkill.useSkill, workspaceId: withSkill.useSkillWorkspaceId } : null),
	};
};
