import InputFile from "@components/Atoms/InputFile";
import { RequestStatus, useApi } from "@core-ui/hooks/useApi";
import { useAgentChatIsOpen } from "@ext/agent/components/store/AgentChatIsOpenStore";
import type { SelectedSkill } from "@ext/agent/components/types/chat";
import { useOpenAgentSecretsSettings } from "@ext/agent/components/utils/openAgentSecretsSettings";
import type { AgentSkill, UserAgentSkill } from "@ext/agent/core/agentResourcesProvider";
import t from "@ext/localization/locale/translate";
import { useToolsEnabled } from "@ext/workspaceTools/components"; // workspace-tools seam
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { FloatingTriggerButton } from "@ui-kit/FloatingPanel";
import { Icon } from "@ui-kit/Icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type ChangeEventHandler, useState } from "react";
import { ChatSkillsMenu } from "./ChatSkillsMenu";

type ListedSkill = AgentSkill | UserAgentSkill;

type SkillsListResponse = { skills: ListedSkill[] };

type Props = {
	catalogName: string | null;
	selectedSkill: SelectedSkill | null;
	onSkillChange: (skill: SelectedSkill | null) => void;
	onFileChange: ChangeEventHandler<HTMLInputElement>;
};

const ChatToolsMenu = ({ catalogName, selectedSkill, onSkillChange, onFileChange }: Props) => {
	const isPanelOpen = useAgentChatIsOpen();
	const openSecretsSettings = useOpenAgentSecretsSettings();
	const toolsEnabled = useToolsEnabled(); // workspace-tools seam
	const [open, setOpen] = useState(false);
	if (open && !isPanelOpen) setOpen(false);
	const {
		data: skills,
		status,
		call: refetchSkills,
	} = useApi<SkillsListResponse, ListedSkill[]>({
		url: (api) => api.getAgentSkillsListUrl(catalogName),
		map: (data) => data?.skills ?? [],
		opts: { consumeError: true },
	});

	const skillList = skills ?? [];
	const isLoading = status === RequestStatus.Init || status === RequestStatus.Loading;

	const handleSkillDeleted = (skill: UserAgentSkill) => {
		if (selectedSkill && !selectedSkill.workspaceId && selectedSkill.name === skill.name) onSkillChange(null);
		void refetchSkills();
	};

	const handleFileChange: ChangeEventHandler<HTMLInputElement> = (e) => {
		setOpen(false);
		onFileChange(e);
	};

	return (
		<DropdownMenu
			modal={false}
			onOpenChange={(next) => {
				if (next && catalogName) void refetchSkills();
				setOpen(next);
			}}
			open={open}
		>
			<Tooltip>
				<TooltipTrigger asChild>
					<span className="inline-flex">
						<DropdownMenuTrigger asChild>
							<FloatingTriggerButton
								aria-label={t("agent.tooltips.add")}
								className="size-7 text-primary-fg lg:hover:text-primary-fg active:text-primary-fg data-[state=open]:text-primary-fg"
							>
								<Icon className="h-4 w-4" icon="plus" />
							</FloatingTriggerButton>
						</DropdownMenuTrigger>
					</span>
				</TooltipTrigger>
				<TooltipContent>{t("agent.tooltips.add")}</TooltipContent>
			</Tooltip>
			<DropdownMenuContent align="start" side="top">
				<InputFile className="w-full" multiple onChange={handleFileChange}>
					<DropdownMenuItem onSelect={(e) => e.preventDefault()}>
						<Icon icon="paperclip" />
						{t("agent.skills.attach-file")}
					</DropdownMenuItem>
				</InputFile>
				{(catalogName || toolsEnabled) && (
					<ChatSkillsMenu
						catalogName={catalogName}
						isLoading={isLoading}
						onClose={() => setOpen(false)}
						onSkillChange={onSkillChange}
						onSkillDeleted={handleSkillDeleted}
						selectedSkill={selectedSkill}
						skills={skillList}
					/>
				)}
				<DropdownMenuItem onSelect={openSecretsSettings}>
					<Icon icon="key-round" />
					{t("editor.keys-and-passwords.name")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

export { ChatToolsMenu };
