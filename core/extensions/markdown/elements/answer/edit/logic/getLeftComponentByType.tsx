import type { AnswerType, AnswerValueType } from "@ext/markdown/elements/answer/types";
import { Checkbox } from "@ui-kit/Checkbox";
import { RadioGroup, RadioGroupItem } from "@ui-kit/RadioGroup";
import { memo, useCallback } from "react";

interface BaseComponentProps<T extends AnswerType> {
	value: AnswerValueType<T>;
	labelledBy?: string;
	disabled?: boolean;
	onChange?: (value: AnswerValueType<T>) => void;
}

interface Props<T extends AnswerType = AnswerType> extends BaseComponentProps<T> {
	type: T;
}

const styles = { minWidth: "1rem", minHeight: "1rem" };

const CheckboxComponent = memo((props: BaseComponentProps<"checkbox">): JSX.Element => {
	const { value, onChange, disabled, labelledBy } = props;

	const onChangeHandler = useCallback(
		(v: boolean) => {
			onChange?.(v);
		},
		[onChange],
	);

	return (
		<Checkbox
			aria-labelledby={labelledBy}
			checked={value}
			contentEditable={false}
			data-selected={value}
			disabled={disabled}
			onCheckedChange={onChangeHandler}
			style={styles}
		/>
	);
});

const RadioComponent = memo((props: BaseComponentProps<"radio">): JSX.Element => {
	const { value, onChange, disabled, labelledBy } = props;

	const onChangeHandler = () => {
		onChange?.(!!value);
	};

	return (
		<RadioGroup contentEditable={false}>
			<RadioGroupItem
				aria-labelledby={labelledBy}
				checked={value}
				data-selected={value}
				disabled={disabled}
				onPointerDown={onChangeHandler}
				value="1"
			/>
		</RadioGroup>
	);
});

function getLeftComponentByType<T extends AnswerType>(props: Props<T>): JSX.Element {
	const { type, ...restProps } = props;

	switch (type) {
		case "checkbox":
			return <CheckboxComponent {...(restProps as BaseComponentProps<"checkbox">)} />;
		case "radio":
			return <RadioComponent {...(restProps as BaseComponentProps<"radio">)} />;
		default:
			throw new Error(`Unknown answer type: ${type}`);
	}
}

export { getLeftComponentByType };
