import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { useState } from "react";
import EditStyles from "./EditStyles";

// jest.setup stubs the kit's dialog, and the editor opens in the glass window built on it.
jest.unmock("ics-ui-kit/components/dialog");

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

/** Stands for the workspace settings: they hold the CSS until the whole form is saved. */
const Settings = () => {
	const [css, setCss] = useState("");
	return (
		<TooltipProvider>
			<output aria-label="css">{css}</output>
			<EditStyles customCss={css} setCustomCss={setCss}>
				<button type="button">edit</button>
			</EditStyles>
		</TooltipProvider>
	);
};

const editCss = (css: string) => {
	fireEvent.click(screen.getByRole("button", { name: "edit" }));
	fireEvent.change(screen.getByLabelText("code"), { target: { value: css } });
};

describe("EditStyles", () => {
	test("Don't save drops only what was typed since the sheet opened", () => {
		render(<Settings />);
		editCss("a {}");
		fireEvent.click(screen.getByRole("button", { name: "Continue" }));

		editCss("a {} b {}");
		fireEvent.click(screen.getByRole("button", { name: "Close" }));
		fireEvent.click(screen.getByRole("button", { name: "Don't save" }));

		expect(screen.getByLabelText("css").textContent).toBe("a {}");
	});
});
