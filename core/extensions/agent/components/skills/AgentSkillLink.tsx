import { useOpenAgentSkill } from "@ext/agent/components/skills/useOpenAgentSkill";
import { agentConfig } from "@ext/agent/core/agentConfig";
import { useOpenNamedTool } from "@ext/workspaceTools/components"; // workspace-tools seam
import type { MouseEvent, ReactNode } from "react";

type AgentSkillLinkProps = { catalogName: string; skillName: string; children: ReactNode };

export const AgentSkillLink = ({ catalogName, skillName, children }: AgentSkillLinkProps) => {
	const openCatalogSkill = useOpenAgentSkill();
	const openWorkspaceSkill = useOpenNamedTool("skill"); // workspace-tools seam
	const openSkill = catalogName === agentConfig.workspacePrefix ? openWorkspaceSkill : openCatalogSkill;

	const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
		event.preventDefault();
		event.stopPropagation();
		void openSkill(skillName);
	};

	return (
		<a href={`#${skillName}`} onClick={onClick}>
			{children}
		</a>
	);
};
