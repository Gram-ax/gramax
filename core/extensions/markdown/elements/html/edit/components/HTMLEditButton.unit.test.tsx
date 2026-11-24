import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import HTMLEditor from "./HTMLEditButton";

jest.mock("@components/Atoms/FileInput/FileInput", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) =>
		require("react").createElement("textarea", {
			"aria-label": "code",
			value,
			onChange: (event: { target: { value: string } }) => onChange(event.target.value),
		}),
}));

const renderEditor = (props: { validate?: (content: string) => string | null } = {}) => {
	const onSave = jest.fn();
	const onClose = jest.fn();
	render(
		createElement(
			TooltipProvider,
			null,
			createElement(HTMLEditor, { content: "<p>a</p>", onSave, onClose, ...props }),
		),
	);
	return { onSave, onClose };
};

const typeCode = (code: string) => fireEvent.change(screen.getByLabelText("code"), { target: { value: code } });

describe("HTMLEditor", () => {
	test("hands the edited code to the save callback and closes", () => {
		const { onSave, onClose } = renderEditor();

		typeCode("<p>b</p>");
		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		expect(onSave).toHaveBeenCalledWith("<p>b</p>");
		expect(onClose).toHaveBeenCalled();
	});

	test("Ctrl+Enter saves", () => {
		const { onSave } = renderEditor();

		typeCode("<p>b</p>");
		fireEvent.keyDown(window, { code: "Enter", ctrlKey: true });

		expect(onSave).toHaveBeenCalledWith("<p>b</p>");
	});

	test("stays open with the reason when the code does not pass", () => {
		const { onSave, onClose } = renderEditor({ validate: () => "Embed one iframe" });

		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		expect(screen.getByRole("alert").textContent).toBe("Embed one iframe");
		expect(onSave).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();
	});

	test("an edit clears the reason", () => {
		renderEditor({ validate: () => "Embed one iframe" });

		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		typeCode("<p>c</p>");

		expect(screen.queryByRole("alert")).toBeNull();
	});

	test("cancel closes without saving", () => {
		const { onSave, onClose } = renderEditor();

		typeCode("<p>b</p>");
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

		expect(onSave).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalled();
	});
});
