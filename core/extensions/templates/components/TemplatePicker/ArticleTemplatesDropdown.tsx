import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { cn } from "@core-ui/utils/cn";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import t from "@ext/localization/locale/translate";
import { TemplatePickerItems } from "@ext/templates/components/TemplatePicker/TemplatePickerItems";
import { useTemplatePicker } from "@ext/templates/components/TemplatePicker/useTemplatePicker";
import { useToolTitle } from "@ext/workspaceTools/components"; // workspace-tools seam
import { DropdownMenu, DropdownMenuContent, DropdownMenuTriggerButton } from "@ui-kit/Dropdown";
import { Skeleton } from "@ui-kit/Skeleton";
import { useEffect } from "react";

const useSelectedTemplateTitle = (templates: ProviderItemProps[]) => {
	const templateId = useArticlePropsStore((state) => state.data.template);
	const workspaceTitle = useToolTitle("template", templateId);
	const selected = templateId && templates.find((template) => template.id === templateId);
	if (selected) return selected.title || t("article.no-name");
	if (workspaceTitle !== undefined) return workspaceTitle || t("article.no-name");
	return t("template.no-template");
};

interface ArticleTemplatesDropdownProps {
	itemRefPath: string;
	className?: string;
}

export const ArticleTemplatesDropdown = ({ itemRefPath, className }: ArticleTemplatesDropdownProps) => {
	const picker = useTemplatePicker(itemRefPath);
	const { fetchTemplates } = picker;
	const selectedTemplateTitle = useSelectedTemplateTitle(picker.templates);

	useEffect(() => {
		void fetchTemplates();
	}, [fetchTemplates]);

	if (!picker.isReady) return <Skeleton className={cn("h-7 w-24 shrink-0 rounded-md", className)} />;

	return (
		<DropdownMenu modal={false} onOpenChange={picker.onOpenChange}>
			<DropdownMenuTriggerButton
				className={cn(
					"shrink-0 opacity-50 hover:opacity-100 data-[state=open]:opacity-100 p-1.5 px-2 h-auto",
					className,
				)}
				data-testid="article-templates"
				endIcon="chevron-down"
				size="sm"
				variant="ghost"
			>
				{selectedTemplateTitle}
			</DropdownMenuTriggerButton>
			<DropdownMenuContent
				align="end"
				className="flex max-w-[min(20rem,var(--radix-dropdown-menu-content-available-width,100%))] flex-col"
				onFocusOutside={picker.handleFocusOutside}
				onKeyDown={picker.handleContentKeyDown}
				ref={picker.contentRef}
			>
				<TemplatePickerItems picker={picker} />
			</DropdownMenuContent>
		</DropdownMenu>
	);
};
