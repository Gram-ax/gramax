import { fireEvent, render, screen } from "@testing-library/react";
import { GlassModal } from "@ui-kit/GlassModal";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { type KeyboardEvent, useState } from "react";

// jest.setup stubs the kit's dialog; the window's Escape and focus are Radix's own, so they are what is tested.
jest.unmock("ics-ui-kit/components/dialog");

const onClose = jest.fn();

/** Stands for the article editor: it keeps Escape for itself while it has the focus. */
const ArticleEditor = () => (
	<div
		contentEditable
		data-testid="article"
		onKeyDown={(event: KeyboardEvent) => event.key === "Escape" && event.preventDefault()}
		suppressContentEditableWarning
	/>
);

const App = ({ dismissible }: { dismissible?: boolean }) => {
	const [open, setOpen] = useState(false);
	return (
		<TooltipProvider>
			<ArticleEditor />
			<button onClick={() => setOpen(true)} type="button">
				open
			</button>
			{open && (
				<GlassModal dismissible={dismissible} icon="bpmn" kind="BPMN" onClose={onClose}>
					<div />
				</GlassModal>
			)}
		</TooltipProvider>
	);
};

const openFromArticle = (dismissible?: boolean) => {
	render(<App dismissible={dismissible} />);
	screen.getByTestId("article").focus();
	fireEvent.click(screen.getByText("open"));
};

const pressEscape = () => fireEvent.keyDown(document.activeElement, { key: "Escape" });

beforeEach(() => jest.clearAllMocks());

describe("GlassModal", () => {
	test("Escape closes a window opened from the article editor", () => {
		openFromArticle();

		pressEscape();

		expect(onClose).toHaveBeenCalled();
	});

	test("Escape closes the window after the article editor takes the focus back", () => {
		openFromArticle();
		screen.getByTestId("article").focus();

		pressEscape();

		expect(onClose).toHaveBeenCalled();
	});

	test("Escape leaves a window that is not dismissible open", () => {
		openFromArticle(false);

		pressEscape();

		expect(onClose).not.toHaveBeenCalled();
	});
});
