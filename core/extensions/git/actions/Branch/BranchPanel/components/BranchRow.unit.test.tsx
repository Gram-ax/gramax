import type GitBranchData from "@ext/git/core/GitBranch/model/GitBranchData";
import { fireEvent, render, screen } from "@testing-library/react";
import { BranchRow } from "./BranchRow";

jest.mock("@components/Atoms/Date", () =>
	Object.fromEntries([
		["__esModule", true],
		["default", ({ date }: { date: string }) => <span>{date}</span>],
	]),
);

jest.mock("@ext/git/actions/Branch/components/BranchMenu", () =>
	Object.fromEntries([
		["__esModule", true],
		["default", ({ trigger }: { trigger: React.ReactNode }) => <>{trigger}</>],
	]),
);

jest.mock("@ext/localization/locale/translate", () =>
	Object.fromEntries([
		["__esModule", true],
		["default", (key: string) => key],
	]),
);

jest.mock("@ui-kit/Tooltip", () => ({
	TextOverflowTooltip: ({ children, className }: { children: React.ReactNode; className?: string }) => (
		<span className={className}>{children}</span>
	),
	Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	TooltipContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const branch: GitBranchData = {
	name: "feature/loader",
	remoteName: "origin/feature/loader",
	lastCommitAuthor: "Nikita",
	lastCommitAuthorMail: "nikita@example.com",
	lastCommitModify: "2026-11-30T10:00:00Z",
	lastCommitOid: "abc123",
};

describe("BranchRow", () => {
	it("shows ellipsis menu button and no loader when idle", () => {
		render(
			<BranchRow
				author="Nikita"
				branch={branch}
				currentBranchName="develop"
				onRefresh={jest.fn()}
				showMenu={true}
			/>,
		);

		expect(screen.getByRole("button", { name: "git.branch.actions: feature/loader" })).toBeTruthy();
		expect(screen.queryByRole("status")).toBeNull();
	});

	it("replaces ellipsis with a textless Loader when switching", () => {
		render(
			<BranchRow
				author="Nikita"
				branch={branch}
				currentBranchName="develop"
				isDisabled={true}
				isSwitching={true}
				onRefresh={jest.fn()}
				showMenu={true}
			/>,
		);

		const loader = screen.getByRole("status", { name: "loading" });
		expect(loader).toBeTruthy();
		expect(loader.textContent).toBe("");
		expect(screen.queryByRole("button", { name: "git.branch.actions: feature/loader" })).toBeNull();
		expect(screen.getByTestId("branch-row").getAttribute("aria-busy")).toBe("true");
	});

	it("blocks row selection and hides menu button while another branch is switching", () => {
		const onSelect = jest.fn();
		render(
			<BranchRow
				author="Nikita"
				branch={branch}
				currentBranchName="develop"
				isDisabled={true}
				onRefresh={jest.fn()}
				onSelect={onSelect}
				showMenu={true}
			/>,
		);

		fireEvent.click(screen.getByTestId("branch-row"));
		expect(onSelect).not.toHaveBeenCalled();
		expect(screen.queryByRole("button", { name: "git.branch.actions: feature/loader" })).toBeNull();
	});
});
