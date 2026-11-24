/** biome-ignore-all lint/correctness/useExhaustiveDependencies: apiUrlCreator changes on workspace switch */
import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import {
	ProviderPanelBody,
	providerPanelStatus,
} from "@ext/articleProvider/components/ProviderPanel/ProviderPanelBody";
import { ProviderPanelSearch } from "@ext/articleProvider/components/ProviderPanel/ProviderPanelSearch";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import t from "@ext/localization/locale/translate";
import TemplateService from "@ext/templates/components/TemplateService";
import { mergeTemplateItems } from "@ext/templates/logic/updateTemplateItem";
import { usePanelScope } from "@ext/workspaceTools/components"; // workspace-tools seam
import type { JSONContent } from "@tiptap/core";
import {
	FloatingIconButton,
	FloatingPanel,
	PanelList,
	PanelListItem,
	useFloatingPanelStore,
} from "@ui-kit/FloatingPanel";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TemplateActions } from "./TemplateActions";
import { TEMPLATES_PANEL_ID, type TemplateItemProps } from "./types/constants";
import { filterTemplates, getTemplateDescription } from "./utils/templatesListUtils";

export const TemplatesPanel = () => {
	const apiUrlCreator = useApiUrlCreator();
	const { templates, selectedID } = TemplateService.value;
	const templatesRef = useRef(templates);
	const selectedIDRef = useRef(selectedID);
	templatesRef.current = templates;
	selectedIDRef.current = selectedID;
	const [query, setQuery] = useState("");
	const [isLoading, setIsLoading] = useState(true);
	const [hasLoadedSuccessfully, setHasLoadedSuccessfully] = useState(() => templates.size > 0);
	const isOpen = useFloatingPanelStore((state) => state.panels[TEMPLATES_PANEL_ID]?.isOpen ?? false);
	const scope = usePanelScope("template", () => setQuery("")); // workspace-tools seam

	const refresh = useCallback(async () => {
		setIsLoading(true);
		const requestRevisions = new Map(
			Array.from(templatesRef.current.values()).map((template) => [template.id, template.revision ?? 0]),
		);

		try {
			const response = await FetchService.fetch<ProviderItemProps[]>(
				apiUrlCreator.getArticleListInGramaxDir("template"),
			);
			if (!response.ok) {
				setHasLoadedSuccessfully(templatesRef.current.size > 0);
				return mergeTemplateItems(
					Array.from(templatesRef.current.values()),
					null,
					selectedIDRef.current,
					requestRevisions,
				);
			}

			const metadata = await response.json();
			const enrichedTemplates = await Promise.all(
				metadata.map(async (template): Promise<TemplateItemProps> => {
					try {
						const contentResponse = await FetchService.fetch<JSONContent>(
							apiUrlCreator.getEditTreeInGramaxDir(template.id, "template"),
						);
						if (!contentResponse.ok) {
							return { ...template, description: templatesRef.current.get(template.id)?.description };
						}

						const content = await contentResponse.json();
						return { ...template, description: getTemplateDescription(content) };
					} catch {
						return { ...template, description: templatesRef.current.get(template.id)?.description };
					}
				}),
			);

			const mergedTemplates = mergeTemplateItems(
				Array.from(templatesRef.current.values()),
				enrichedTemplates,
				selectedIDRef.current,
				requestRevisions,
			);
			templatesRef.current = new Map(mergedTemplates.map((template) => [template.id, template]));
			TemplateService.setItems(mergedTemplates);
			setHasLoadedSuccessfully(true);
			return mergedTemplates;
		} catch {
			setHasLoadedSuccessfully(templatesRef.current.size > 0);
			return mergeTemplateItems(
				Array.from(templatesRef.current.values()),
				null,
				selectedIDRef.current,
				requestRevisions,
			);
		} finally {
			setIsLoading(false);
		}
	}, [apiUrlCreator]);

	useEffect(() => {
		if (!isOpen) return;
		void refresh();
	}, [isOpen, refresh]);

	const createTemplate = useCallback(async () => {
		const createdTemplate = await TemplateService.addNewTemplate(apiUrlCreator);
		if (!createdTemplate) return;

		const refreshedTemplates = await refresh();
		const templateToOpen =
			refreshedTemplates.find((template) => template.id === createdTemplate.id) ?? createdTemplate;
		TemplateService.openItem(templateToOpen);
	}, [apiUrlCreator, refresh]);

	const filteredTemplates = useMemo(() => filterTemplates(Array.from(templates.values()), query), [templates, query]);

	return (
		<FloatingPanel
			headerActions={
				scope.value === "catalog" && (
					<Tooltip>
						<TooltipTrigger asChild>
							<FloatingIconButton
								data-testid="create-template"
								icon="plus"
								onClick={() => void createTemplate()}
								size="md"
							/>
						</TooltipTrigger>
						<TooltipContent>{t("templates-panel-create")}</TooltipContent>
					</Tooltip>
				)
			}
			icon="layout-template"
			id={TEMPLATES_PANEL_ID}
			title={t("templates-panel-title")}
		>
			<ComponentVariantProvider variant="glass">
				<div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
					{scope.switcher}
					{scope.content ?? (
						<>
							<ProviderPanelSearch
								onQueryChange={setQuery}
								placeholder={t("templates-panel-search")}
								query={query}
							/>
							<ProviderPanelBody
								data-testid="templates-empty-state"
								empty={{
									icon: "layout-template",
									title: t("template.empty-state.title"),
									description: t("template.empty-state.description"),
								}}
								loadingLabel={t("templates-panel-loading")}
								notFound={t("templates-panel-empty")}
								status={providerPanelStatus(
									isLoading || !hasLoadedSuccessfully,
									templates.size,
									filteredTemplates.length,
								)}
							>
								<PanelList>
									{filteredTemplates.map((template) => (
										<PanelListItem
											actions={<TemplateActions onRefresh={refresh} template={template} />}
											data-testid="template-row"
											description={template.description || t("templates-panel-no-content")}
											key={template.id}
											onOpen={() => TemplateService.openItem(template)}
											selected={template.id === selectedID}
											title={template.title || t("templates-panel-untitled")}
										/>
									))}
								</PanelList>
							</ProviderPanelBody>
						</>
					)}
				</div>
			</ComponentVariantProvider>
		</FloatingPanel>
	);
};
