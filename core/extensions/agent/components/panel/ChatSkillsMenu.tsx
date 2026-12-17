import { AGENT_CHAT_PANEL_ID } from "@ext/agent/components/store/AgentChatIsOpenStore";
import type { SelectedSkill } from "@ext/agent/components/types/chat";
import { AGENT_SKILLS_PANEL_ID } from "@ext/agent/components/types/constants";
import { isAttachedSkill } from "@ext/agent/components/utils/selectedSkill";
import type { AgentSkill, UserAgentSkill } from "@ext/agent/core/agentResourcesProvider";
import t from "@ext/localization/locale/translate";
import { useToolsEnabled, WorkspaceOnlyToolsPicker, WorkspaceToolsPicker } from "@ext/workspaceTools/components"; // workspace-tools seam
import {
	DropdownEmpty,
	DropdownMenuEmptyItem,
	DropdownMenuItem,
	DropdownMenuSearchItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	useSearchableMenu,
} from "@ui-kit/Dropdown";
import { useFloatingPanelStore, usePanelToggle } from "@ui-kit/FloatingPanel";
import { PANEL_GAP } from "@ui-kit/FloatingPanel/constants";
import { getPanelPositionByTrigger } from "@ui-kit/FloatingPanel/utils/getPanelPositionByTrigger";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useMemo } from "react";
import { ChatSkillActions } from "./ChatSkillActions";

type ChatSkillsMenuProps = {
	catalogName: string | null;
	skills: (AgentSkill | UserAgentSkill)[];
	isLoading: boolean;
	selectedSkill: SelectedSkill | null;
	onSkillChange: (skill: SelectedSkill | null) => void;
	onSkillDeleted: (skill: UserAgentSkill) => void;
	onClose: () => void;
};

// Only a catalog skill is listed here with an id: system skills have none, workspace skills come from the picker.
const isCatalogSkill = (skill: AgentSkill | UserAgentSkill): skill is UserAgentSkill => typeof skill.id === "string";

export const ChatSkillsMenu = ({
	catalogName,
	skills,
	isLoading,
	selectedSkill,
	onSkillChange,
	onSkillDeleted,
	onClose,
}: ChatSkillsMenuProps) => {
	const { open } = usePanelToggle(AGENT_SKILLS_PANEL_ID);
	const panelSize = useFloatingPanelStore((state) => state.panels[AGENT_SKILLS_PANEL_ID]?.size);
	const { search, setSearch, contentRef, inputRef, handleContentKeyDown, handleInputKeyDown, filterItems } =
		useSearchableMenu();
	const toolsEnabled = useToolsEnabled(); // workspace-tools seam
	const unnamedSkillLabel = t("agent.skills.unnamed-skill");
	const filteredSkills = useMemo(
		() =>
			filterItems(
				skills.map((skill, index) => {
					const name = skill.name?.trim();
					return {
						...skill,
						key: `${name || "unnamed"}-${index}`,
						label: name || unnamedSkillLabel,
						name,
					};
				}),
			),
		[filterItems, skills, unnamedSkillLabel],
	);

	const toggleSkill = (skill: SelectedSkill) => onSkillChange(isAttachedSkill(selectedSkill, skill) ? null : skill);

	const skillItems = filteredSkills.map((skill) => (
		<DropdownMenuItem
			disabled={!skill.name || !skill.content}
			key={skill.key}
			onSelect={() => skill.name && toggleSkill({ name: skill.name })}
			textValue={skill.label}
		>
			<TextOverflowTooltip className="min-w-0 flex-1 truncate whitespace-nowrap">
				{skill.label}
			</TextOverflowTooltip>
			{isCatalogSkill(skill) && <ChatSkillActions onClose={onClose} onDeleted={onSkillDeleted} skill={skill} />}
		</DropdownMenuItem>
	));
	const isLoadingSkills = skills.length === 0 && isLoading;
	const loadingItem = <DropdownMenuItem disabled>{t("agent.skills.loading")}</DropdownMenuItem>;

	const handleManageSkills = () => {
		const agentPanel = document.querySelector<HTMLElement>(`[data-floating-panel-id="${AGENT_CHAT_PANEL_ID}"]`);
		if (agentPanel && panelSize) {
			const placement = getPanelPositionByTrigger({
				gap: PANEL_GAP,
				panelSize,
				trigger: agentPanel.getBoundingClientRect(),
				viewport: { height: window.innerHeight, width: window.innerWidth },
			});
			open(placement);
		} else {
			open();
		}
		onClose();
	};

	return (
		<DropdownMenuSub onOpenChange={(open) => !open && setSearch("")}>
			<DropdownMenuSubTrigger>
				<Icon icon="scroll-text" />
				{t("agent.skills.menu-name")}
			</DropdownMenuSubTrigger>
			<DropdownMenuSubContent
				className={toolsEnabled || !catalogName ? "flex flex-col" : undefined}
				onKeyDown={handleContentKeyDown}
				ref={contentRef}
				sideOffset={8}
			>
				<DropdownMenuSearchItem
					onChange={(e) => setSearch(e.target.value)}
					onClick={(e) => e.stopPropagation()}
					onKeyDown={handleInputKeyDown}
					placeholder={t("agent.skills.search-placeholder")}
					ref={inputRef}
					value={search}
				/>
				<DropdownMenuSeparator />
				{!catalogName ? (
					<WorkspaceOnlyToolsPicker
						onSelect={(tool, title) => toggleSkill({ name: title, workspaceId: tool.id })}
						query={search}
						type="skill"
					/>
				) : toolsEnabled ? (
					/* workspace-tools seam */
					<WorkspaceToolsPicker
						catalogEmpty={!isLoadingSkills && skills.length === 0}
						catalogItems={
							isLoadingSkills
								? loadingItem
								: skills.length > 0 &&
									(skillItems.length ? (
										skillItems
									) : (
										<DropdownEmpty>{t("list.no-results-found")}</DropdownEmpty>
									))
						}
						catalogNotFound={skills.length > 0 && skillItems.length === 0}
						onSelect={(tool, title) => toggleSkill({ name: title, workspaceId: tool.id })}
						query={search}
						type="skill"
					/>
				) : (
					<div className="max-h-64 overflow-y-auto">
						{isLoadingSkills ? (
							loadingItem
						) : skillItems.length === 0 ? (
							<DropdownMenuEmptyItem className="max-w-56 py-3.5">
								{t("agent.skills.no-skills")}
							</DropdownMenuEmptyItem>
						) : (
							skillItems
						)}
					</div>
				)}
				{(catalogName || toolsEnabled) && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuItem onSelect={handleManageSkills}>
							<Icon icon="settings" />
							{t("agent.skills.manage")}
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
};
