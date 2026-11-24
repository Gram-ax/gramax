import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { ConflictFileView } from "./ConflictFileView";

const incomingCommit = {
	authorEmail: "incoming@example.com",
	authorName: "Incoming Author",
	oid: "commit-oid",
	timestamp: 1_789_718_400,
};

const view = (props: Partial<Parameters<typeof ConflictFileView>[0]> = {}) =>
	render(
		<TooltipProvider>
			<ConflictFileView
				date="18 September"
				incoming={{ oid: "bbbbbbbbbb", size: 4096 }}
				incomingCommit={incomingCommit}
				mine={{ oid: "aaaaaaaaaa", size: 2048 }}
				onResolve={jest.fn()}
				path="operations/handbook.docx"
				{...props}
			/>
		</TooltipProvider>,
	);

describe("ConflictFileView", () => {
	test("tells the two versions apart by the only things a binary has", () => {
		view();

		expect(screen.getByText("operations/handbook.docx")).toBeTruthy();
		expect(screen.getByText("2 KB")).toBeTruthy();
		expect(screen.getByText("4 KB")).toBeTruthy();
		expect(screen.getByText("aaaaaaa")).toBeTruthy();
		expect(screen.getByText("bbbbbbb")).toBeTruthy();
	});

	test("says whose the incoming version is", () => {
		view();

		expect(screen.getByText(/Incoming Author · 18 September/)).toBeTruthy();
	});

	test("offers one way out per side", () => {
		const onResolve = jest.fn();
		view({ onResolve });

		screen.getByRole("button", { name: "Take the repository version" }).click();

		expect(onResolve).toHaveBeenCalledWith("incoming");
	});

	test("says when a side has no file at all", () => {
		view({ incoming: null });

		expect(screen.getByText("No file on this side")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Take the repository version" })).toBeTruthy();
	});
});
