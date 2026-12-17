import generateUniqueID from "@core/utils/generateUniqueID";
import FetchService from "@core-ui/ApiServices/FetchService";
import { useDeferApi } from "@core-ui/hooks/useApi";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import AgentSkillService from "@ext/agent/components/skills/AgentSkillService";
import { AGENT_SKILLS_PANEL_ID } from "@ext/agent/components/types/constants";
import {
	filterSkillItems,
	getSkillDescription,
	type AgentSkillListItem as SkillItem,
} from "@ext/agent/components/utils/skillListUtils";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import t from "@ext/localization/locale/translate";
import { usePanelScope } from "@ext/workspaceTools/components"; // workspace-tools seam
import { EmptyState } from "@ui-kit/EmptyState";
import {
	FloatingPanel,
	PanelEmptyState,
	PanelEmptyStateDescription,
	PanelEmptyStateIcon,
	PanelEmptyStateTitle,
	PanelHeaderButton,
	usePanelToggle,
} from "@ui-kit/FloatingPanel";
import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";
import { Loader } from "@ui-kit/Loader";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AgentSkillListItem } from "./AgentSkillListItem";

const LIST_OPTS = { consumeError: true } as const;

export const AgentSkillsPanel = ({ workspaceOnly = false }: { workspaceOnly?: boolean } = {}) => {
	const apiUrlCreator = useApiUrlCreator();
	const { isOpen } = usePanelToggle(AGENT_SKILLS_PANEL_ID);
	const { selectedID, skills } = AgentSkillService.value;
	const [items, setItems] = useState<SkillItem[]>([]);
	const [search, setSearch] = useState("");
	const [isLoading, setIsLoading] = useState(false);
	const { call: callList } = useDeferApi<ProviderItemProps[]>({ opts: LIST_OPTS });
	const { call: callCreate } = useDeferApi<void>({ opts: LIST_OPTS });
	const scope = usePanelScope("skill", () => setSearch(""), { workspaceOnly }); // workspace-tools seam

	const fetchSkills = useCallback(async () => {
		if (!apiUrlCreator) return [];
		setIsLoading(true);
		try {
			const skills = (await callList({ url: apiUrlCreator.getArticleListInGramaxDir("agentSkill") })) ?? [];
			AgentSkillService.setItems(skills);
			const nextItems = await Promise.all(
				skills.map(async (skill) => {
					const response = await FetchService.fetch(
						apiUrlCreator.getFileContentInGramaxDir(skill.id, "agentSkill"),
					);
					const markdown = response.ok ? await response.text() : "";
					return { ...skill, description: getSkillDescription(markdown) };
				}),
			);
			setItems(nextItems);
			return nextItems;
		} finally {
			setIsLoading(false);
		}
	}, [callList, apiUrlCreator]);

	useEffect(() => {
		if (isOpen && !workspaceOnly) void fetchSkills();
	}, [fetchSkills, isOpen, workspaceOnly]);

	const addNewSkill = useCallback(async () => {
		if (!apiUrlCreator) return;
		const id = generateUniqueID();
		await callCreate({ url: apiUrlCreator.createFileInGramaxDir(id, "agentSkill") });
		const nextItems = await fetchSkills();
		const skill = nextItems.find((item) => item.id === id);
		if (skill) AgentSkillService.openItem(skill);
	}, [callCreate, fetchSkills, apiUrlCreator]);

	const handleDelete = useCallback(
		(id: string) => {
			if (selectedID === id) AgentSkillService.closeItem();
			setItems((current) => {
				const next = current.filter((item) => item.id !== id);
				AgentSkillService.setItems(next);
				return next;
			});
		},
		[selectedID],
	);

	const handleMarkdownChange = useCallback(
		async (id: string) => {
			const nextItems = await fetchSkills();
			const skill = nextItems.find((item) => item.id === id);
			if (selectedID === id && skill) AgentSkillService.openItem(skill);
		},
		[fetchSkills, selectedID],
	);

	const visibleItems = useMemo(
		() =>
			filterSkillItems(
				items.map((item) => {
					const currentTitle = skills.get(item.id)?.title;
					return currentTitle !== undefined && currentTitle !== item.title
						? { ...item, title: currentTitle }
						: item;
				}),
				search,
			),
		[items, search, skills],
	);

	return (
		<FloatingPanel
			headerActions={
				scope.value === "catalog" && (
					<PanelHeaderButton
						data-testid="create-agent-skill"
						icon="plus"
						label={t("agent.skills.new-skill")}
						onClick={() => void addNewSkill()}
						size="md"
					/>
				)
			}
			icon="scroll-text"
			id={AGENT_SKILLS_PANEL_ID}
			title={t("agent.skills.menu-name")}
		>
			<ComponentVariantProvider variant="glass">
				<div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
					{scope.switcher}
					{scope.content ?? (
						<>
							<Input
								onChange={(event) => setSearch(event.target.value)}
								placeholder={t("agent.skills.search-placeholder")}
								startIcon={<Icon className="h-4 w-4 text-muted" icon="search" />}
								value={search}
								variant="panel"
							/>
							{isLoading && items.length === 0 ? (
								<Loader className="py-6" size="3xl" />
							) : items.length === 0 ? (
								<PanelEmptyState>
									<PanelEmptyStateIcon icon="wand-sparkles" />
									<PanelEmptyStateTitle>{t("agent.skills.empty-state.title")}</PanelEmptyStateTitle>
									<PanelEmptyStateDescription className="max-w-64">
										{t("agent.skills.empty-state.description")}
									</PanelEmptyStateDescription>
								</PanelEmptyState>
							) : visibleItems.length === 0 ? (
								<EmptyState>{t("agent.skills.no-skills")}</EmptyState>
							) : (
								<ScrollShadowContainer className="mt-2 flex min-h-0 flex-1 flex-col overflow-x-hidden">
									{visibleItems.map((item) => (
										<AgentSkillListItem
											isSelected={selectedID === item.id}
											item={item}
											key={item.id}
											onClick={(id) => {
												const skill = items.find((item) => item.id === id);
												if (skill) AgentSkillService.openItem(skill);
											}}
											onDelete={handleDelete}
											onMarkdownChange={handleMarkdownChange}
										/>
									))}
								</ScrollShadowContainer>
							)}
						</>
					)}
				</div>
			</ComponentVariantProvider>
		</FloatingPanel>
	);
};
