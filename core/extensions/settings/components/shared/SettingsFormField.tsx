import { cn } from "@core-ui/utils/cn";
import { FormControl, FormDescription, FormFieldControl, FormItem, FormLabel, FormMessage } from "@ui-kit/Form";
import type { ReactNode } from "react";
import type { ControllerFieldState, ControllerRenderProps, FieldPath, FieldValues } from "react-hook-form";
import {
	SettingsRowContent,
	type SettingsRowContentProps,
	settingsDescriptionClassName,
	settingsLabelClassName,
	settingsRowClassName,
} from "./SettingsRow";

export type SettingsFormFieldProps<TForm extends FieldValues, Name extends FieldPath<TForm>> = Pick<
	SettingsRowContentProps,
	"layout" | "controlWidth"
> & {
	name: Name;
	title: string;
	description?: ReactNode;
	required?: boolean;
	labelSuffix?: ReactNode;
	messageAction?: ReactNode;
	render: (field: ControllerRenderProps<TForm, Name>, fieldState: ControllerFieldState) => ReactNode;
};

export const SettingsFormField = <TForm extends FieldValues, Name extends FieldPath<TForm>>({
	name,
	title,
	description,
	required,
	labelSuffix,
	messageAction,
	render,
	...look
}: SettingsFormFieldProps<TForm, Name>) => (
	<FormFieldControl<TForm, Name>
		name={name}
		render={({ field, fieldState }) => (
			<FormItem className={cn(settingsRowClassName, "space-y-0")} data-setting-id={name}>
				<SettingsRowContent
					{...look}
					control={<FormControl>{render(field, fieldState)}</FormControl>}
					description={
						description && (
							<FormDescription className={settingsDescriptionClassName}>{description}</FormDescription>
						)
					}
					label={
						<div className="flex items-center gap-1">
							<FormLabel className={settingsLabelClassName} required={required}>
								{title}
							</FormLabel>
							{labelSuffix}
						</div>
					}
				/>
				{messageAction ? (
					<div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
						<FormMessage />
						{messageAction}
					</div>
				) : (
					<FormMessage />
				)}
			</FormItem>
		)}
	/>
);
