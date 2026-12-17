import { fireEvent, render, screen } from "@testing-library/react";
import { RatingReasonForm } from "./RatingReasonForm";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/Textarea", () => ({
	AutogrowTextarea: (props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...props} />,
}));
jest.mock("@ui-kit/Tooltip", () => ({
	Tooltip: ({ children }: { children: React.ReactNode }) => <span data-testid="tooltip">{children}</span>,
	TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	TooltipContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	TooltipShortcut: ({ value }: { value: string }) => <kbd>{value}</kbd>,
}));

describe("RatingReasonForm", () => {
	test("sends the review on Mod-Enter, as a comment is sent, and names the keys on the button's tooltip", () => {
		const onSend = jest.fn();
		render(<RatingReasonForm onSend={onSend} saving={false} />);
		const field = screen.getByRole("textbox");

		fireEvent.change(field, { target: { value: " Нет даты " } });
		fireEvent.keyDown(field, { key: "Enter", metaKey: true });

		expect(onSend).toHaveBeenCalledWith("Нет даты");
		expect(screen.getByTestId("tooltip").textContent).toContain("Mod-Enter");
	});

	test("sends nothing on Mod-Enter while the field is empty or a review is being sent", () => {
		const onSend = jest.fn();
		const { rerender } = render(<RatingReasonForm onSend={onSend} saving={false} />);
		fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter", ctrlKey: true });

		rerender(<RatingReasonForm onSend={onSend} saving />);
		fireEvent.change(screen.getByRole("textbox"), { target: { value: "Нет даты" } });
		fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter", ctrlKey: true });

		expect(onSend).not.toHaveBeenCalled();
	});
});
