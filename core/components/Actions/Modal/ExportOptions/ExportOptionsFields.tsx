import type { ExportFormValues, ExportScope } from "@components/Actions/Modal/ExportOptions/useExportForm";
import t from "@ext/localization/locale/translate";
import { CheckboxField } from "@ui-kit/Checkbox";
import { Collapsible, CollapsibleContent } from "@ui-kit/Collapsible";
import { FormField } from "@ui-kit/Form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import type { ReactNode } from "react";
import { Controller, type UseFormReturn } from "react-hook-form";

type OptionName = Exclude<keyof ExportFormValues, "template">;

interface Option {
	name: OptionName;
	label: string;
	description: string;
}

interface ExportOptionsFieldsProps {
	form: UseFormReturn<ExportFormValues>;
	scope: ExportScope;
	/** The exported item is a category, so an article export of it can show its list of children. */
	isCategoryItem: boolean;
	disabled: boolean;
	/** The title page and table of contents; a DOCX leaves them to its template. */
	frontPages?: { tocPageDescription: string };
	articleTitleDescription: string;
	templates: string[];
	templateDescription: string;
	templateDocsLink: string;
	templateLabel?: (template: string) => string;
	useTemplate: boolean;
	onUseTemplateChange: (checked: boolean) => void;
}

const getOptions = (props: ExportOptionsFieldsProps): Option[] => {
	const { scope, isCategoryItem, frontPages, articleTitleDescription } = props;
	const hideChildLinks: Option = {
		name: "hideChildLinks",
		label: t("export.form.hideChildLinks"),
		description: t("export.form.hideChildLinksDescription"),
	};

	// A title page would repeat the article's title, a table of contents would list only it, numbering numbers articles.
	if (scope === "article") {
		const articleTitle: Option = {
			name: "articleTitle",
			label: t("export.form.articleTitle"),
			description: articleTitleDescription,
		};
		return isCategoryItem ? [articleTitle, hideChildLinks] : [articleTitle];
	}

	const frontPageOptions: Option[] = frontPages
		? [
				{
					name: "titlePage",
					label: t("export.form.titlePage"),
					description: t("export.form.titlePageDescription"),
				},
				{ name: "tocPage", label: t("export.form.tocPage"), description: frontPages.tocPageDescription },
			]
		: [];

	return [
		...frontPageOptions,
		{
			name: "titleNumber",
			label: t("export.form.titleNumber"),
			description: t("export.form.titleNumberDescription"),
		},
		hideChildLinks,
	];
};

const DescriptionWithLink = ({ text, link }: { text: string; link: string }): ReactNode => (
	<span>
		{text}{" "}
		<a href={link} rel="noreferrer" target="_blank">
			{t("export.form.more")}
		</a>
	</span>
);

const ExportOptionsFields = (props: ExportOptionsFieldsProps) => {
	const {
		form,
		disabled,
		templates,
		templateDescription,
		templateDocsLink,
		templateLabel = (template) => template,
		useTemplate,
		onUseTemplateChange,
	} = props;
	const hasTemplates = templates.length > 0;

	return (
		<div className="space-y-3">
			<div className="space-y-5 lg:space-y-4">
				{getOptions(props).map((option) => (
					<Controller
						control={form.control}
						key={option.name}
						name={option.name}
						render={({ field: { value, onChange, name } }) => (
							<CheckboxField
								checked={!!value}
								className="items-start"
								description={option.description}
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
						className="items-start"
						description={templateDescription}
						disabled={disabled}
						label={t("export.form.template")}
						name="useTemplate"
						onCheckedChange={(checked) => onUseTemplateChange(!!checked)}
					/>
				)}
			</div>

			{hasTemplates && (
				<Collapsible open={useTemplate}>
					<CollapsibleContent>
						<FormField
							control={({ field }) => (
								<Select onValueChange={field.onChange} value={field.value || undefined}>
									<SelectTrigger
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
							description={<DescriptionWithLink link={templateDocsLink} text={templateDescription} />}
							layout="vertical"
							name="template"
							title={t("export.form.template")}
						/>
					</CollapsibleContent>
				</Collapsible>
			)}
		</div>
	);
};

export { DescriptionWithLink };
export default ExportOptionsFields;
