import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import ArticleAgentSkill from "@ext/agent/components/skills/Article/ArticleAgentSkill";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import { providerItemOf, registerPublishEntryOpener } from "@ext/git/core/GitPublish/logic/publishEntryOpeners";
import { createContext, useContext, useMemo, useState } from "react";

export type AgentSkillContextType = {
	skills: Map<string, ProviderItemProps>;
	selectedID: string | null;
	remoteVersion: number;
};

export const AgentSkillContext = createContext<AgentSkillContextType>({
	skills: new Map(),
	selectedID: null,
	remoteVersion: 0,
});

class AgentSkillService {
	private _setSkills: (skills: Map<string, ProviderItemProps>) => void = () => {};
	private _setSelectedID: (selectedID: string | null) => void = () => {};
	private _bumpRemoteVersion: () => void = () => {};
	private _isDocportal: boolean;

	Init = ({ children }: { children: JSX.Element }): JSX.Element => {
		const [skills, setSkills] = useState<Map<string, ProviderItemProps>>(new Map());
		const [selectedID, setSelectedID] = useState<string | null>(null);
		const [remoteVersion, setRemoteVersion] = useState(0);
		const { isDocportal } = usePlatform();

		this._isDocportal = isDocportal;
		this._setSkills = setSkills;
		this._setSelectedID = setSelectedID;
		this._bumpRemoteVersion = () => setRemoteVersion((v) => v + 1);
		const value = useMemo(() => ({ skills, selectedID, remoteVersion }), [skills, selectedID, remoteVersion]);
		return <AgentSkillContext.Provider value={value}>{children}</AgentSkillContext.Provider>;
	};

	get value(): AgentSkillContextType {
		return useContext(AgentSkillContext);
	}

	setItems(skills: ProviderItemProps[], isRemote = false) {
		this._setSkills(new Map(skills.map((skill) => [skill.id, skill])));
		if (isRemote) this._bumpRemoteVersion();
	}

	closeItem({ refresh = true } = {}) {
		ArticleViewService.setDefaultView();
		if (refresh && !this._isDocportal) refreshPage();
		this._setSelectedID(null);
	}

	openItem(skill: ProviderItemProps) {
		ArticleViewService.setView(() => <ArticleAgentSkill item={skill} />);
		this._setSelectedID(skill.id);
	}
}

const service = new AgentSkillService();
registerPublishEntryOpener((entry) => {
	const item = providerItemOf(entry, "agentSkill");
	if (!item) return false;
	service.openItem(item);
	return true;
});

export default service;
