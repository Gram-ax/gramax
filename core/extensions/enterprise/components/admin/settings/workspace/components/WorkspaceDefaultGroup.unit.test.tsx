import { GesError } from "@ext/enterprise/errors/GesError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { LoadOptionsParams } from "@ui-kit/AsyncSearchSelect";
import { useState } from "react";
import { useWorkspaceSettings } from "../hooks/useWorkspaceSettings";
import type { SavedGitGroup } from "../types/WorkspaceComponent";
import { WorkspaceDefaultGroup } from "./WorkspaceDefaultGroup";
import { WorkspaceInfoDefault } from "./WorkspaceInfo";

const mockNotify = jest.fn();
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: (error: unknown) => mockNotify(error) },
}));

const mockSearchGitGroups = jest.fn();
const mockGetGitGroup = jest.fn();
const mockUpdate = jest.fn();
const mockWorkspace = {
	name: "Workspace",
	git: { source: { url: "https://broken.gitlab.test", type: "GitLab", repos: [] }, defaultGroup: { id: 7 } },
	wordTemplates: [],
	pdfTemplates: [],
};
jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({
		searchGitGroups: mockSearchGitGroups,
		getGitGroup: mockGetGitGroup,
		settings: { workspace: mockWorkspace },
		update: mockUpdate,
		gesUrl: "https://ges.test",
	}),
}));
jest.mock("@ext/enterprise/components/admin/contexts/ScrollContainerContext", () => ({
	useScrollContainer: () => null,
}));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@ext/enterprise/components/admin/ui-kit/StyledField", () => ({
	StyledField: ({ control }: { control: (props: { id?: string }) => JSX.Element }) => control({}),
}));

type Group = { id: number; fullPath: string };

const groups: Group[] = [
	{ id: 101, fullPath: "docs/alpha" },
	{ id: 1560, fullPath: "docs/beta" },
];

const searchGroups = async ({ searchQuery }: LoadOptionsParams) =>
	groups.filter((group) => group.fullPath.includes(searchQuery));

const ControlledField = ({
	onChange,
	initial,
}: {
	onChange: (group: Group | null) => void;
	initial: SavedGitGroup | null;
}) => {
	const [value, setValue] = useState(initial);
	return (
		<WorkspaceDefaultGroup
			onChange={(group) => {
				onChange(group);
				setValue(group);
			}}
			value={value}
		/>
	);
};

const WorkspaceForm = () => {
	const form = useWorkspaceSettings();
	return (
		<>
			<WorkspaceInfoDefault
				localSettings={form.localSettings}
				onDefaultGroupChange={form.handleDefaultGroupChange}
				onInputChange={form.handleInputChange}
			/>
			<button onClick={form.handleSave} type="button">
				Save workspace
			</button>
		</>
	);
};

const clearButton = () => screen.getByRole("button", { name: "" });

describe("WorkspaceDefaultGroup", () => {
	beforeAll(() => {
		// jsdom has no scrolling API used by the real dropdown.
		Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: jest.fn() });
	});
	afterAll(() => Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView"));
	beforeEach(() => {
		mockSearchGitGroups.mockReset();
		mockGetGitGroup.mockReset();
		mockUpdate.mockReset();
		mockNotify.mockReset();
	});

	it("searches groups on the server by the typed text and keeps the selected numeric ID", async () => {
		mockSearchGitGroups.mockImplementation(searchGroups);
		const onChange = jest.fn();
		render(<WorkspaceDefaultGroup onChange={onChange} value={null} />);
		fireEvent.click(screen.getByRole("combobox"));
		fireEvent.change(screen.getByPlaceholderText("find2"), { target: { value: "beta" } });
		await waitFor(() =>
			expect(mockSearchGitGroups).toHaveBeenLastCalledWith(expect.objectContaining({ searchQuery: "beta" })),
		);
		await waitFor(() => expect(screen.queryByRole("option", { name: "docs/alpha" })).toBeNull());
		fireEvent.click(await screen.findByRole("option", { name: "docs/beta" }));
		expect(onChange).toHaveBeenCalledWith({ id: 1560, fullPath: "docs/beta" });
	});

	it("shows the saved group without searching", () => {
		render(<WorkspaceDefaultGroup onChange={jest.fn()} value={groups[1]} />);
		expect(screen.getByText("docs/beta")).toBeTruthy();
		expect(mockSearchGitGroups).not.toHaveBeenCalled();
	});

	it("removes a picked group from the field when it is cleared", async () => {
		mockSearchGitGroups.mockImplementation(searchGroups);
		const onChange = jest.fn();
		render(<ControlledField initial={null} onChange={onChange} />);
		fireEvent.click(screen.getByRole("combobox"));
		fireEvent.click(await screen.findByRole("option", { name: "docs/beta" }));
		await waitFor(() => expect(screen.getByRole("combobox").textContent).toContain("docs/beta"));
		fireEvent.click(clearButton());
		expect(onChange).toHaveBeenLastCalledWith(null);
		await waitFor(() => expect(screen.getByRole("combobox").textContent).not.toContain("docs/beta"));
	});

	it("shows a GES failure in the dropdown and still lets the saved group be cleared", async () => {
		mockSearchGitGroups.mockRejectedValue(new GesError("unavailable"));
		const onChange = jest.fn();
		render(<WorkspaceDefaultGroup onChange={onChange} value={groups[1]} />);
		fireEvent.click(screen.getByRole("combobox"));
		expect(await screen.findByText("enterprise.admin.errors.causes.unavailable")).toBeTruthy();
		expect(mockNotify).not.toHaveBeenCalled();
		fireEvent.click(clearButton());
		expect(onChange).toHaveBeenCalledWith(null);
	});

	it("drops a search cancelled by further typing without reporting an error", async () => {
		mockSearchGitGroups.mockImplementation(({ searchQuery, signal }: LoadOptionsParams) =>
			searchQuery === "b"
				? new Promise((_, reject) =>
						signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
					)
				: searchGroups({ searchQuery }),
		);
		render(<WorkspaceDefaultGroup onChange={jest.fn()} value={null} />);
		fireEvent.click(screen.getByRole("combobox"));
		const search = screen.getByPlaceholderText("find2");
		fireEvent.change(search, { target: { value: "b" } });
		await waitFor(() =>
			expect(mockSearchGitGroups).toHaveBeenLastCalledWith(expect.objectContaining({ searchQuery: "b" })),
		);
		fireEvent.change(search, { target: { value: "beta" } });
		expect(await screen.findByRole("option", { name: "docs/beta" })).toBeTruthy();
		expect(mockNotify).not.toHaveBeenCalled();
	});

	it("hands an unexpected failure to the common error dialog without showing its text", async () => {
		const cause = new TypeError("boom");
		mockSearchGitGroups.mockRejectedValue(cause);
		render(<WorkspaceDefaultGroup onChange={jest.fn()} value={null} />);
		fireEvent.click(screen.getByRole("combobox"));
		expect(await screen.findByText("enterprise.admin.errors.causes.unknown")).toBeTruthy();
		expect(screen.queryByText("boom")).toBeNull();
		expect(mockNotify).toHaveBeenCalledTimes(1);
		expect(mockNotify.mock.calls[0][0].props.errorCode).toBe(ErrorCode.CommandFailed);
		expect(mockNotify.mock.calls[0][0].cause).toBe(cause);
	});

	it("resolves the saved ID without changing the workspace setting", async () => {
		mockGetGitGroup.mockResolvedValue(groups[1]);
		const onChange = jest.fn();
		render(<WorkspaceDefaultGroup onChange={onChange} value={{ id: 1560 }} />);
		expect(await screen.findByText("docs/beta")).toBeTruthy();
		expect(mockGetGitGroup).toHaveBeenCalledWith(1560, expect.any(AbortSignal));
		expect(onChange).not.toHaveBeenCalled();
	});

	it("keeps the workspace name editable and saves the unchanged group ID after a failed lookup", async () => {
		mockGetGitGroup.mockRejectedValue(new GesError("unavailable"));
		render(<WorkspaceForm />);
		expect(await screen.findByText("enterprise.admin.errors.causes.unavailable")).toBeTruthy();
		expect((screen.getByDisplayValue(mockWorkspace.git.source.url) as HTMLInputElement).disabled).toBe(true);
		fireEvent.change(screen.getByDisplayValue("Workspace"), { target: { value: "Renamed workspace" } });
		fireEvent.click(screen.getByRole("button", { name: "Save workspace" }));
		await waitFor(() =>
			expect(mockUpdate).toHaveBeenCalledWith(
				"workspace",
				expect.objectContaining({
					name: "Renamed workspace",
					git: expect.objectContaining({
						defaultGroup: { id: 7 },
						source: expect.objectContaining({ url: mockWorkspace.git.source.url }),
					}),
				}),
			),
		);
		expect(mockNotify).not.toHaveBeenCalled();
	});

	it("retries the group lookup without overwriting unsaved workspace fields", async () => {
		mockGetGitGroup
			.mockRejectedValueOnce(new GesError("unavailable"))
			.mockResolvedValueOnce({ id: 7, fullPath: "docs/renamed" });
		render(<WorkspaceForm />);
		await screen.findByText("enterprise.admin.errors.causes.unavailable");
		fireEvent.change(screen.getByDisplayValue("Workspace"), { target: { value: "Unsaved workspace name" } });
		fireEvent.click(screen.getByRole("button", { name: "try-again" }));
		expect(await screen.findByText("docs/renamed")).toBeTruthy();
		expect(screen.getByDisplayValue("Unsaved workspace name")).toBeTruthy();
		expect(mockGetGitGroup).toHaveBeenCalledTimes(2);
		expect(mockUpdate).not.toHaveBeenCalled();
	});

	it("allows a failed saved group to be explicitly cleared", async () => {
		mockGetGitGroup.mockRejectedValue(new GesError("unavailable"));
		const onChange = jest.fn();
		render(<ControlledField initial={{ id: 7 }} onChange={onChange} />);
		await screen.findByText("enterprise.admin.errors.causes.unavailable");
		fireEvent.click(clearButton());
		expect(onChange).toHaveBeenLastCalledWith(null);
		expect(screen.queryByText("#7")).toBeNull();
		expect(screen.queryByText("enterprise.admin.errors.causes.unavailable")).toBeNull();
	});

	it("shows a deleted group separately and retains its ID until the user changes it", async () => {
		mockGetGitGroup.mockResolvedValue(null);
		const onChange = jest.fn();
		render(<WorkspaceDefaultGroup onChange={onChange} value={{ id: 7 }} />);
		expect(await screen.findByText("enterprise.admin.workspace.default-group.not-found")).toBeTruthy();
		expect(screen.getByText("#7")).toBeTruthy();
		expect(onChange).not.toHaveBeenCalled();
	});

	it("ignores an old lookup after the group has been changed or cleared", async () => {
		let resolve: (group: Group) => void;
		mockGetGitGroup.mockReturnValue(
			new Promise<Group>((done) => {
				resolve = done;
			}),
		);
		const onChange = jest.fn();
		const view = render(<WorkspaceDefaultGroup onChange={onChange} value={{ id: 7 }} />);
		view.rerender(<WorkspaceDefaultGroup onChange={onChange} value={groups[1]} />);
		await act(async () => resolve({ id: 7, fullPath: "old/group" }));
		expect(screen.getByText("docs/beta")).toBeTruthy();
		expect(screen.queryByText("old/group")).toBeNull();
		expect(onChange).not.toHaveBeenCalled();
	});
});
