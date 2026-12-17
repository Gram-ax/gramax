import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import EditMarkdown from "./EditMarkdown";

// jest.setup stubs the kit's dialog, and the editor opens in the glass window built on it.
jest.unmock("ics-ui-kit/components/dialog");

jest.mock("@components/Atoms/FileInput/FileInput", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) =>
		require("react").createElement("textarea", {
			"aria-label": "code",
			value: value ?? "",
			onChange: (event: { target: { value: string } }) => onChange(event.target.value),
		}),
}));

const renderEditor = async () => {
	const saveContent = jest.fn(() => Promise.resolve());
	const onClose = jest.fn();
	await act(async () => {
		render(
			createElement(
				TooltipProvider,
				null,
				createElement(EditMarkdown, { loadContent: () => Promise.resolve("# a"), saveContent, onClose }),
			),
		);
	});
	return { saveContent, onClose };
};

describe("EditMarkdown", () => {
	test("closing without an edit closes at once", async () => {
		const { saveContent, onClose } = await renderEditor();

		fireEvent.click(screen.getByRole("button", { name: "Close" }));

		expect(onClose).toHaveBeenCalled();
		expect(saveContent).not.toHaveBeenCalled();
	});

	test("closing with an edit asks first, and Don't save closes without saving", async () => {
		const { saveContent, onClose } = await renderEditor();

		fireEvent.change(screen.getByLabelText("code"), { target: { value: "# b" } });
		fireEvent.click(screen.getByRole("button", { name: "Close" }));
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Don't save" }));

		expect(onClose).toHaveBeenCalled();
		expect(saveContent).not.toHaveBeenCalled();
	});
});
