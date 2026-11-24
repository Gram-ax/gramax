export type AgentSkill = {
	name: string;
	catalogName: string;
	itemPath: string;
	description: string;
	content: string;
};

export type UserAgentSkill = AgentSkill & {
	id: string;
};
