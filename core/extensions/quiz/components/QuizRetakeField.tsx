import { ArticleSettingField, ArticleSettingRow } from "@ext/item/actions/propsEditor/components/ArticleSettingRow";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import { Collapsible, CollapsibleContent } from "@ui-kit/Collapsible";
import { Input } from "@ui-kit/Input";
import { Switch } from "@ui-kit/Switch";
import { useEffect } from "react";
import { type UseFormReturn, useWatch } from "react-hook-form";

export const QuizRetakeField = ({ form }: { form: UseFormReturn<PropsEditorFormValues> }) => {
	const { control, getValues, setValue } = form;
	const canRetake = useWatch({ control, name: "quiz.canRetake" }) === true;
	const isSurvey = useWatch({ control, name: "quiz.mode" }) === "survey";
	const maxAttempts = useWatch({ control, name: "quiz.maxAttempts" });
	const title = t(isSurvey ? "quiz.settings.survey-retake.title" : "quiz.settings.retake.title");
	const description = t(isSurvey ? "quiz.settings.survey-retake.description" : "quiz.settings.retake.description");

	useEffect(() => {
		if (!canRetake && getValues("quiz.maxAttempts") !== undefined)
			setValue("quiz.maxAttempts", undefined, { shouldDirty: true, shouldValidate: true });
	}, [canRetake, getValues, setValue]);

	return (
		<Collapsible open={canRetake}>
			<ArticleSettingRow
				control={
					<Switch
						aria-label={title}
						checked={canRetake}
						onCheckedChange={(value) => setValue("quiz.canRetake", value, { shouldDirty: true })}
						size="sm"
					/>
				}
				description={description}
				id="quiz.canRetake"
				layout="inline"
				title={title}
			/>
			<CollapsibleContent className="overflow-visible data-[state=closed]:overflow-hidden">
				<div className="border-b border-secondary-border">
					<ArticleSettingField
						controlWidth="field"
						id="quiz.maxAttempts"
						layout="inline"
						render={(field) => (
							<Input
								{...field}
								min={2}
								onChange={(event) =>
									field.onChange(event.target.value === "" ? undefined : Number(event.target.value))
								}
								placeholder={t("quiz.settings.unlimited")}
								step={1}
								type="number"
								value={maxAttempts ?? ""}
							/>
						)}
					/>
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
};
