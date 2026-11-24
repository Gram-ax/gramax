import { render, screen } from "@testing-library/react";
import { MultiSelect } from "@ui-kit/MultiSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";

const CLEAR_BUTTONS = '[role="button"], [aria-label="Удалить"]';

const loadOptions = () => Promise.resolve({ options: [] });

describe("clear button on a disabled field", () => {
	const renderSelect = (disabled: boolean) =>
		render(
			<Select value="ru">
				<SelectTrigger disabled={disabled} onClear={() => {}}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="ru">Русский</SelectItem>
				</SelectContent>
			</Select>,
		);

	test("Select shows the clear button while enabled", () => {
		renderSelect(false);
		expect(screen.getByRole("combobox").querySelector('[role="button"]')).not.toBeNull();
	});

	test("Select with a disabled trigger hides the clear button", () => {
		renderSelect(true);
		expect(screen.getByRole("combobox").querySelector('[role="button"]')).toBeNull();
	});

	const renderMultiSelect = (disabled: boolean) =>
		render(
			<MultiSelect
				disabled={disabled}
				loadOptions={loadOptions}
				onClear={() => {}}
				value={[{ value: "heading", label: "Заголовок" }]}
			/>,
		);

	test("MultiSelect shows the clear and tag close buttons while enabled", () => {
		renderMultiSelect(false);
		expect(screen.getByRole("combobox").querySelectorAll(CLEAR_BUTTONS)).toHaveLength(2);
	});

	test("disabled MultiSelect hides the clear and tag close buttons", () => {
		renderMultiSelect(true);
		expect(screen.getByText("Заголовок")).not.toBeNull();
		expect(screen.getByRole("combobox").querySelectorAll(CLEAR_BUTTONS)).toHaveLength(0);
	});
});
