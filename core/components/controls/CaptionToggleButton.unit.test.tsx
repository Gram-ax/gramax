import CaptionToggleButton from "@components/controls/CaptionToggleButton";
import { fireEvent, render, screen } from "@testing-library/react";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const renderButton = (active: boolean, caption: string | null) => {
	const onToggle = jest.fn();
	render(
		<TooltipProvider>
			<GlassToolbar>
				<CaptionToggleButton active={active} caption={caption} onToggle={onToggle} tooltipText="Caption" />
			</GlassToolbar>
		</TooltipProvider>,
	);
	return { onToggle, button: screen.getByRole("button", { name: "Caption" }) };
};

describe("CaptionToggleButton", () => {
	test("turns on a caption at once", () => {
		const { onToggle, button } = renderButton(false, null);

		fireEvent.click(button);

		expect(onToggle).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});

	test("turns off an empty caption at once", () => {
		const { onToggle, button } = renderButton(true, "");

		fireEvent.click(button);

		expect(onToggle).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});

	test("keeps a caption with text until the removal is confirmed", async () => {
		const { onToggle, button } = renderButton(true, "A cat");

		fireEvent.click(button);
		await screen.findByRole("alertdialog", { name: "confirmation.remove-caption.title" });
		expect(onToggle).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole("button", { name: "confirmation.remove-caption.buttons.primary" }));
		expect(onToggle).toHaveBeenCalledTimes(1);
	});

	test("keeps a caption with text when the removal is cancelled", async () => {
		const { onToggle, button } = renderButton(true, "A cat");

		fireEvent.click(button);
		await screen.findByRole("alertdialog");
		fireEvent.click(screen.getByRole("button", { name: "cancel" }));

		expect(onToggle).not.toHaveBeenCalled();
	});
});
