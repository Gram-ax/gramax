import { ArticleSettingField } from "@ext/item/actions/propsEditor/components/ArticleSettingRow";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import { Collapsible, CollapsibleContent } from "@ui-kit/Collapsible";
import { InputGroup, InputGroupInput, InputGroupText } from "@ui-kit/Input";
import { type ComponentProps, forwardRef, useEffect } from "react";
import { type UseFormReturn, useWatch } from "react-hook-form";

const QuizTimeLimitInput = forwardRef<HTMLInputElement, ComponentProps<typeof InputGroupInput>>((props, ref) => (
	<InputGroup>
		<InputGroupInput {...props} ref={ref} />
		<InputGroupText>{t("quiz.settings.time-limit.unit")}</InputGroupText>
	</InputGroup>
));

export const QuizTimeLimitField = ({ form }: { form: UseFormReturn<PropsEditorFormValues> }) => {
	const { control, getValues, setValue } = form;
	const value = useWatch({ control, name: "quiz.timeLimit" });
	const mode = useWatch({ control, name: "quiz.mode" });
	const visible = mode !== "survey";

	useEffect(() => {
		if (!visible && getValues("quiz.timeLimit") !== undefined)
			setValue("quiz.timeLimit", undefined, { shouldDirty: true, shouldValidate: true });
	}, [visible, getValues, setValue]);

	return (
		<Collapsible open={visible}>
			<CollapsibleContent className="overflow-visible data-[state=closed]:overflow-hidden">
				<div className="border-b border-secondary-border">
					<ArticleSettingField
						controlWidth="field"
						id="quiz.timeLimit"
						layout="inline"
						render={(field) => (
							<QuizTimeLimitInput
								{...field}
								min={1}
								onChange={(event) =>
									field.onChange(event.target.value === "" ? undefined : Number(event.target.value))
								}
								placeholder={t("quiz.settings.unlimited")}
								step={1}
								type="number"
								value={value ?? ""}
							/>
						)}
					/>
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
};
