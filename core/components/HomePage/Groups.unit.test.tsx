import FetchService from "@core-ui/ApiServices/FetchService";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { confirmSaveEmptySections } from "./confirmations";
import Groups from "./Groups";
import { useHomepageLayoutStore } from "./store/homepageLayoutStore";
import { UNCATEGORIZED_ID } from "./utils/homeLayoutTypes";

let mockBackend = { isGesWorkspace: false, isCloudWorkspace: false };
jest.mock("@core-ui/ApiServices/FetchService", () => ({ fetch: jest.fn() }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({
		saveWorkspaceSections: () => "local",
		saveEnterpriseWorkspaceSections: () => "ges",
		saveEnterpriseCloudWorkspaceSections: () => "cloud",
	}),
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	current: () => ({
		path: "workspace",
		enterpriseCloud: { url: mockBackend.isCloudWorkspace ? "cloud" : undefined },
	}),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	get value() {
		return { conf: { enterprise: { gesUrl: mockBackend.isGesWorkspace ? "ges" : undefined } } };
	},
}));
jest.mock("@core-ui/utils/initGlobalFuncs", () => ({ refreshPage: jest.fn() }));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({}) }));
jest.mock("./useHomepageLayoutShortcuts", () => ({ useHomepageLayoutShortcuts: () => {} }));
jest.mock("./sections/useGeneratedGroups", () => ({ useGeneratedGroups: () => [] }));
jest.mock("./sections/lazyEditors", () => ({ SectionsDnd: () => null, useHomeEditorsLoaded: () => true }));
jest.mock("./sections/SectionGroups", () => () => null);
jest.mock("./folders/FolderDraftView", () => () => null);
jest.mock("./folders/FolderPage", () => () => null);
jest.mock("./Group", () => () => null);
jest.mock("./HomeGroupContext", () => ({ HomeGroupProvider: ({ children }: { children: unknown }) => children }));
jest.mock("./scroll/useHomeScroll", () => ({
	HomeScrollContext: require("react").createContext(null),
	useHomeScrollPosition: () => {},
}));
jest.mock("./confirmations", () => ({
	confirmSaveEmptySections: jest.fn(),
	emptySectionsConfirmation: () => ({}),
}));
jest.mock(
	"./HomeLayoutEditBar",
	() => (props: { editScope: string | null; isSaving: boolean; onSave: () => void; onSaveOnExit: () => void }) =>
		props.editScope
			? require("react").createElement(
					"div",
					null,
					require("react").createElement(
						"button",
						{ disabled: props.isSaving, onClick: props.onSave },
						"Save",
					),
					require("react").createElement(
						"button",
						{ disabled: props.isSaving, onClick: props.onSaveOnExit },
						"Save on exit",
					),
				)
			: null,
);

const state = () => useHomepageLayoutStore.getState();
const section = { href: "/", title: "Home", catalogLinks: [], sections: {} };
const props = {
	hasPersonalOverride: false,
	views: { global: { section, breadcrumb: [] }, personal: { section, breadcrumb: [] } },
} as ComponentProps<typeof Groups>;
const fetchCommand = jest.mocked(FetchService.fetch);

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(confirmSaveEmptySections).mockResolvedValue(true);
	mockBackend = { isGesWorkspace: false, isCloudWorkspace: false };
	const snapshot = { sections: [{ id: UNCATEGORIZED_ID, items: [{ type: "catalog", name: "a" }] }] };
	useHomepageLayoutStore.setState({
		workspacePath: "workspace",
		views: { global: snapshot, personal: snapshot },
		activeView: "global",
		editScope: null,
		editSession: null,
		editSnapshot: null,
		hasOverwrittenResources: false,
		history: [],
		future: [],
		selectedWidget: null,
		widgetEdit: null,
		widgetResize: null,
		hasPersonalOverride: false,
	} as never);
});
const edit = (scope: "global" | "personal") => {
	state().beginEdit(scope);
	state().addGroup();
	render(<Groups {...props} />);
};

test("saving on exit preserves the warning before removing empty sections", async () => {
	jest.mocked(confirmSaveEmptySections).mockResolvedValue(false);
	edit("global");
	fireEvent.click(screen.getByRole("button", { name: "Save on exit" }));
	await waitFor(() => expect(confirmSaveEmptySections).toHaveBeenCalledTimes(1));
	expect(fetchCommand).not.toHaveBeenCalled();
	expect(state().editScope).toBe("global");
	expect(state().hasUnsavedChanges()).toBe(true);
});

test("saving on exit keeps editing when the request fails", async () => {
	fetchCommand.mockResolvedValue({ ok: false } as never);
	edit("global");
	fireEvent.click(screen.getByRole("button", { name: "Save on exit" }));
	await waitFor(() => expect(fetchCommand).toHaveBeenCalledTimes(1));
	expect(state().editScope).toBe("global");
	expect(state().hasUnsavedChanges()).toBe(true);
});

test("saving on exit finishes editing after a successful save", async () => {
	fetchCommand.mockResolvedValue({ ok: true } as never);
	edit("global");
	fireEvent.click(screen.getByRole("button", { name: "Save on exit" }));
	await waitFor(() => expect(state().editScope).toBeNull());
	expect(fetchCommand).toHaveBeenCalledTimes(1);
});

test.each(["global", "personal"] as const)(
	"uploads a file-only %s edit to Cloud and retains it after a failed save",
	async (scope) => {
		mockBackend.isCloudWorkspace = true;
		const id = "01234567-89ab-cdef-0123-456789abcdef";
		const snapshot = {
			sections: [
				{
					id: UNCATEGORIZED_ID,
					items: [
						{
							type: "widget" as const,
							widget: "content" as const,
							id,
							w: 2,
							h: 4,
							props: { document: { type: "doc", content: [{ type: "paragraph" }] } },
						},
					],
				},
			],
		};
		useHomepageLayoutStore.setState({ views: { global: snapshot, personal: snapshot } });
		state().beginEdit(scope);
		state().markWidgetResourceOverwritten(id, "workspace", state().editSession);
		expect(state().views[scope]).toBe(state().editSnapshot);
		fetchCommand.mockResolvedValueOnce({ ok: false } as never);
		render(<Groups {...props} />);
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(fetchCommand).toHaveBeenCalledTimes(1));
		await waitFor(() =>
			expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false),
		);
		expect(fetchCommand.mock.calls[0][0]).toBe("cloud");
		expect(state().hasUnsavedChanges()).toBe(true);
		fetchCommand.mockResolvedValueOnce({ ok: true } as never);
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(state().editScope).toBeNull());
		expect(fetchCommand.mock.calls.map((call) => call[0])).toEqual(["cloud", "cloud"]);
		expect(state().hasOverwrittenResources).toBe(false);
	},
);

test.each([
	["personal", false, false, "local"],
	["global", false, false, "local"],
	["global", true, false, "ges"],
	["personal", true, false, "local"],
	["personal", false, true, "cloud"],
	["global", false, true, "cloud"],
] as const)("a failed %s save (GES %s, cloud %s) preserves the draft", async (scope, ges, cloud, endpoint) => {
	mockBackend = { isGesWorkspace: ges, isCloudWorkspace: cloud };
	fetchCommand.mockResolvedValue({ ok: false } as never);
	edit(scope);
	const draft = state().views[scope];
	const session = state().editSession;
	fireEvent.click(screen.getByRole("button", { name: "Save" }));
	await waitFor(() => expect(fetchCommand).toHaveBeenCalledTimes(1));
	await waitFor(() =>
		expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false),
	);
	expect(fetchCommand.mock.calls[0][0]).toBe(endpoint);
	expect(state().editScope).toBe(scope);
	expect(state().editSession).toBe(session);
	expect(state().views[scope]).toBe(draft);
	expect(state().hasUnsavedChanges()).toBe(true);
	expect(refreshPage).not.toHaveBeenCalled();
});

test("GES failure keeps the draft; retry sends one request and commits", async () => {
	mockBackend.isGesWorkspace = true;
	fetchCommand.mockResolvedValueOnce({ ok: false } as never);
	edit("global");
	fireEvent.click(screen.getByRole("button", { name: "Save" }));
	await waitFor(() => expect(fetchCommand).toHaveBeenCalledTimes(1));
	await waitFor(() =>
		expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false),
	);
	expect(fetchCommand.mock.calls.map((call) => call[0])).toEqual(["ges"]);
	fetchCommand.mockResolvedValue({ ok: true } as never);
	fireEvent.click(screen.getByRole("button", { name: "Save" }));
	await waitFor(() => expect(state().editScope).toBeNull());
	expect(fetchCommand.mock.calls.map((call) => call[0])).toEqual(["ges", "ges"]);
	expect(refreshPage).toHaveBeenCalledTimes(1);
});

test.each([
	["personal", false, false, "local"],
	["global", false, false, "local"],
	["personal", true, false, "local"],
	["global", true, false, "ges"],
	["personal", false, true, "cloud"],
	["global", false, true, "cloud"],
] as const)("saves %s with one payload to %s/%s (%s)", async (scope, ges, cloud, endpoint) => {
	mockBackend = { isGesWorkspace: ges, isCloudWorkspace: cloud };
	fetchCommand.mockResolvedValue({ ok: true } as never);
	edit(scope);
	fireEvent.click(screen.getByRole("button", { name: "Save" }));
	await waitFor(() => expect(state().editScope).toBeNull());
	expect(fetchCommand).toHaveBeenCalledTimes(1);
	expect(fetchCommand.mock.calls[0][0]).toBe(endpoint);
	expect(JSON.parse(fetchCommand.mock.calls[0][1] as string)).toEqual({ scope, sections: expect.any(Array) });
	expect(refreshPage).toHaveBeenCalledTimes(scope === "global" || cloud ? 1 : 0);
});
