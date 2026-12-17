import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { ConflictFileView } from "./ConflictFileView";

jest.mock("@components/Atoms/FileInput/DiffFileInput/DiffFileInput", () => () => <div data-testid="diff-file-input" />);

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

		expect(screen.getByText("Incoming Author")).toBeTruthy();
		expect(screen.getByText("18 September")).toBeTruthy();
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

	test("marks the selected side button in binary card mode", () => {
		view({ selectedSide: "mine" });

		expect(screen.getByRole("button", { name: "Take my version" }).getAttribute("aria-pressed")).toBe("true");
		expect(screen.getByRole("button", { name: "Take the repository version" }).getAttribute("aria-pressed")).toBe(
			"false",
		);
	});

	test("marks the selected side button in text diff mode", () => {
		view({
			incoming: { content: "theirs", oid: "bbbbbbbbbb", size: 6 },
			mine: { content: "ours", oid: "aaaaaaaaaa", size: 4 },
			selectedSide: "incoming",
		});

		expect(screen.getByTestId("diff-file-input")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Take my version" }).getAttribute("aria-pressed")).toBe("false");
		expect(screen.getByRole("button", { name: "Take the repository version" }).getAttribute("aria-pressed")).toBe(
			"true",
		);
	});

	test("renders image previews side by side without byte sizes or hashes", () => {
		view({
			incoming: { imageUrl: "data:image/webp;base64,BBBB", oid: "bbbbbbbbbb", size: 4096 },
			mine: { imageUrl: "data:image/webp;base64,AAAA", oid: "aaaaaaaaaa", size: 2048 },
			path: "korotkie-video/scenarii-14-7.webp",
		});

		const images = screen.getAllByRole("img") as HTMLImageElement[];
		expect(images).toHaveLength(2);
		expect(images[0].src).toContain("data:image/webp;base64,AAAA");
		expect(images[1].src).toContain("data:image/webp;base64,BBBB");
		expect(screen.getByText("Incoming Author")).toBeTruthy();
		expect(screen.getByText("18 September")).toBeTruthy();
		expect(screen.queryByText("2 KB")).toBeNull();
		expect(screen.queryByText("4 KB")).toBeNull();
		expect(screen.queryByText("aaaaaaa")).toBeNull();
		expect(screen.queryByText("bbbbbbb")).toBeNull();
	});

	test("shows empty placeholder when incoming image was deleted in repository", () => {
		const onResolve = jest.fn();
		view({
			incoming: null,
			mine: { imageUrl: "data:image/webp;base64,AAAA", oid: "aaaaaaaaaa", size: 2048 },
			onResolve,
			path: "korotkie-video/scenarii-14-7.webp",
		});

		expect(screen.getAllByRole("img")).toHaveLength(1);
		expect(screen.getByText("No file on this side")).toBeTruthy();

		screen.getByRole("button", { name: "Take my version" }).click();
		screen.getByRole("button", { name: "Take the repository version" }).click();
		expect(onResolve).toHaveBeenNthCalledWith(1, "mine");
		expect(onResolve).toHaveBeenNthCalledWith(2, "incoming");
	});

	test("shows unavailable state when image snapshot has no preview URL or fails to load", () => {
		view({
			incoming: { oid: "bbbbbbbbbb", size: 4096 },
			mine: { imageUrl: "data:image/webp;base64,AAAA", oid: "aaaaaaaaaa", size: 2048 },
			path: "korotkie-video/scenarii-14-7.webp",
		});

		const mineImage = screen.getByRole("img");
		expect(mineImage.getAttribute("alt")).toContain("korotkie-video/scenarii-14-7.webp");
		expect(screen.getByText("Preview unavailable")).toBeTruthy();

		fireEvent.error(mineImage);
		expect(screen.getAllByText("Preview unavailable")).toHaveLength(2);
	});
});
