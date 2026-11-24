export type AgentSkill = {
	name: string;
	catalogName: string;
	itemPath: string;
	description: string;
	content: string;
	/** A workspace skill's file name: a chat keeps the skill attached by it while its title changes. */
	id?: string;
};

export type UserAgentSkill = AgentSkill & {
	id: string;
};
