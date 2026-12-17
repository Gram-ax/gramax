import type { ExportFormValues } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useExportForm";
import type { ExportLevel } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import t from "@ext/localization/locale/translate";
import { CheckboxField } from "@ui-kit/Checkbox";
import { Collapsible, CollapsibleContent } from "@ui-kit/Collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { TextLink } from "@ui-kit/TextLink";
import { Controller, type UseFormReturn } from "react-hook-form";

type OptionName = Exclude<keyof ExportFormValues, "template">;

interface Option {
	name: OptionName;
	label: string;
}

interface ExportOptionsFieldsProps {
	form: UseFormReturn<ExportFormValues>;
	scope: ExportLevel;
	/** The exported item is a category, so an article export of it can show its list of children. */
	isCategoryItem: boolean;
	disabled: boolean;
	/** The title page and table of contents; a DOCX leaves them to its template. */
	withFrontPages: boolean;
	templates: string[];
	templateDescription: string;
	templateDocsLink: string;
	templateLabel: (template: string) => string;
	useTemplate: boolean;
	onUseTemplateChange: (checked: boolean) => void;
}

const CHECKBOX_CLASS_NAME = "items-start [&_label]:text-[13px] [&_label]:font-normal";

const getOptions = ({ scope, isCategoryItem, withFrontPages }: ExportOptionsFieldsProps): Option[] => {
	const hideChildLinks: Option = { name: "hideChildLinks", label: t("export.form.hideChildLinks") };

	// A title page would repeat the article's title, a table of contents would list only it, numbering numbers articles.
	if (scope === "article") {
		const articleTitle: Option = { name: "articleTitle", label: t("export.form.articleTitle") };
		return isCategoryItem ? [articleTitle, hideChildLinks] : [articleTitle];
	}

	const frontPageOptions: Option[] = withFrontPages
		? [
				{ name: "titlePage", label: t("export.form.titlePage") },
				{ name: "tocPage", label: t("export.form.tocPage") },
			]
		: [];

	return [...frontPageOptions, { name: "titleNumber", label: t("export.form.titleNumber") }, hideChildLinks];
};

export const ExportOptionsFields = (props: ExportOptionsFieldsProps) => {
	const {
		form,
		disabled,
		templates,
		templateDescription,
		templateDocsLink,
		templateLabel,
		useTemplate,
		onUseTemplateChange,
	} = props;
	const hasTemplates = templates.length > 0;

	return (
		<div className="space-y-3">
			<div className="space-y-2.5">
				{getOptions(props).map((option) => (
					<Controller
						control={form.control}
						key={option.name}
						name={option.name}
						render={({ field: { value, onChange, name } }) => (
							<CheckboxField
								checked={!!value}
								className={CHECKBOX_CLASS_NAME}
								disabled={disabled}
								label={option.label}
								name={name}
								onCheckedChange={(checked) => onChange(!!checked)}
							/>
						)}
					/>
				))}
				{hasTemplates && (
					<CheckboxField
						checked={useTemplate}
						className={CHECKBOX_CLASS_NAME}
						disabled={disabled}
						label={t("export.form.template")}
						name="useTemplate"
						onCheckedChange={(checked) => onUseTemplateChange(!!checked)}
					/>
				)}
			</div>

			{hasTemplates && (
				<Collapsible open={useTemplate}>
					<CollapsibleContent className="space-y-1.5">
						<Controller
							control={form.control}
							name="template"
							render={({ field }) => (
								<Select onValueChange={field.onChange} value={field.value || undefined}>
									<SelectTrigger
										aria-label={t("export.form.template")}
										className="w-full"
										disabled={disabled}
										onClear={field.value ? () => field.onChange(undefined) : undefined}
										type="button"
									>
										<SelectValue placeholder={t("no-selected")} />
									</SelectTrigger>
									<SelectContent>
										{templates.map((template) => (
											<SelectItem data-qa={"qa-clickable"} key={template} value={template}>
												{templateLabel(template)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							)}
						/>
						<p className="text-xs text-muted-foreground">
							{templateDescription}{" "}
							<TextLink href={templateDocsLink} rel="noreferrer" target="_blank">
								{t("export.form.more")}
							</TextLink>
						</p>
					</CollapsibleContent>
				</Collapsible>
			)}
		</div>
	);
};
