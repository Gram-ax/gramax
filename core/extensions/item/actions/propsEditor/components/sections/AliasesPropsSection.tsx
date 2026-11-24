import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import { SectionContainer } from "@ext/catalog/actions/propsEditor/components/Sections/SectionContainer";
import AliasesInput from "@ext/item/actions/propsEditor/components/AliasesInput";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import SectionHeader from "@ext/settings/components/SectionHeader";
import { IconButton } from "@ui-kit/Button";
import { FormField } from "@ui-kit/Form";
import { Icon } from "@ui-kit/Icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useCallback, useMemo } from "react";
import type { UseFormReturn } from "react-hook-form";

interface AliasesPropsSectionProps {
	form: UseFormReturn<PropsEditorFormValues>;
	item: ClientArticleProps;
}

const AutoAliasMark = () => (
	<Tooltip>
		<TooltipTrigger asChild>
			<span
				aria-label={t("forms.article-edit-props.props.aliases.auto-tooltip")}
				className="inline-flex shrink-0 items-center text-muted"
				role="img"
			>
				<Icon icon="pencil-sparkles" size="sm" />
			</span>
		</TooltipTrigger>
		<TooltipContent>{t("forms.article-edit-props.props.aliases.auto-tooltip")}</TooltipContent>
	</Tooltip>
);

const ClearAutoAliasesButton = ({ onClick }: { onClick: () => void }) => (
	<Tooltip>
		<TooltipTrigger asChild>
			<IconButton
				aria-label={t("forms.article-edit-props.props.aliases.clear-auto")}
				className="p-0"
				icon="trash-2"
				onClick={onClick}
				size="xs"
				type="button"
				variant="text"
			/>
		</TooltipTrigger>
		<TooltipContent>{t("forms.article-edit-props.props.aliases.clear-auto")}</TooltipContent>
	</Tooltip>
);

const useAutoAliases = (form: UseFormReturn<PropsEditorFormValues>, item: ClientArticleProps) => {
	const autoAliasPaths = useMemo(
		() => new Set((item.aliases ?? []).filter((a) => typeof a !== "string").map((a) => a.path)),
		[item.aliases],
	);
	const aliases = form.watch("aliases");
	const hasAutoAliases = (aliases ?? []).some((path) => autoAliasPaths.has(path));

	const clearAutoAliases = useCallback(() => {
		form.setValue(
			"aliases",
			(aliases ?? []).filter((path) => !autoAliasPaths.has(path)),
			{ shouldValidate: true, shouldDirty: true },
		);
	}, [aliases, autoAliasPaths, form]);

	return { autoAliasPaths, hasAutoAliases, clearAutoAliases };
};

export const AliasesPropsSection = ({ form, item }: AliasesPropsSectionProps) => {
	const { autoAliasPaths, hasAutoAliases, clearAutoAliases } = useAutoAliases(form, item);

	return (
		<SectionContainer header={<SectionHeader title={t("forms.article-edit-props.tabs.aliases")} />}>
			<FormField
				control={({ field }) => (
					<AliasesInput
						itemSuffix={(alias) => (autoAliasPaths.has(alias) ? <AutoAliasMark /> : null)}
						onChange={field.onChange}
						placeholder={t("forms.article-edit-props.props.aliases.placeholder")}
						value={field.value || []}
					/>
				)}
				description={t("forms.article-edit-props.props.aliases.description")}
				labelClassName="w-max"
				labelSuffix={hasAutoAliases ? <ClearAutoAliasesButton onClick={clearAutoAliases} /> : null}
				layout="vertical"
				name="aliases"
				title={t("forms.article-edit-props.props.aliases.name")}
			/>
		</SectionContainer>
	);
};
