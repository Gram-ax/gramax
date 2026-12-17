import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type ComponentProps, useState } from "react";
import type { FormData } from "../logic/createFormSchema";
import CatalogPropsEditorBody from "./CatalogPropsEditorBody";
import type { SectionComponent, SettingsTab } from "./Sections";

const mockSave = jest.fn();
const mockFetch = jest.fn();
const mockGetOriginalProps = jest.fn(async () => ({ title: "Guide", url: "guide", icons: [] }));

jest.mock("../logic/useCatalogPropsEditorActions", () => ({
	useCatalogPropsEditorActions: () => ({
		allCatalogNames: [],
		reservedCatalogNames: [],
		getOriginalProps: mockGetOriginalProps,
		onSubmit: mockSave,
		onToggleAutoLfs: () => undefined,
	}),
}));
jest.mock("./CatalogCardPreview", () => ({ CatalogCardPreview: () => null }));
jest.mock("@ext/enterprise/notifications/subscriptions/useObjectSubscriptionDraft", () => ({
	useObjectSubscriptionDraft: () => ({
		dirty: false,
		state: { saving: false },
		saveChanges: async () => true,
	}),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useGetApiUrlCreator: () => () => ({ checkCatalogTitleAvailability: () => "title-url" }),
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	fetch: (...args: unknown[]) => mockFetch(...args),
}));
jest.mock("@ext/settings/components/SettingsDirtyContext", () => ({ useReportSettingsDirty: () => undefined }));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("./Sections", () => ({
	SectionComponent: ({ activeTab, form, titleRetry }: ComponentProps<typeof SectionComponent>) => {
		const { title, url } = form.formState.errors;
		return activeTab === "general" ? (
			<>
				<input {...form.register("title")} aria-invalid={!!title} aria-label="Title" />
				<input {...form.register("description")} aria-label="Description" />
				{title?.message}
				{titleRetry}
			</>
		) : activeTab === "storage" ? (
			<>
				<input {...form.register("url")} aria-invalid={!!url} aria-label="Repository" />
				{url?.message}
			</>
		) : null;
	},
}));

const EditorWithTabs = ({ onSubmit }: { onSubmit?: (props: FormData) => void }) => {
	const [tab, setTab] = useState<SettingsTab>("general");
	return (
		<>
			<button onClick={() => setTab("storage")} type="button">
				Storage
			</button>
			<CatalogPropsEditorBody
				activeTab={tab}
				hideOpenInGit
				onActiveTabChange={setTab}
				onClose={jest.fn()}
				onSubmit={onSubmit}
			/>
		</>
	);
};

test.each([false, true])("focuses a taken title on Save (available during typing: %s)", async (initiallyAvailable) => {
	mockFetch.mockReset().mockImplementation(async (_url, body: string) => ({
		ok: true,
		json: async () => ({ available: initiallyAvailable && !JSON.parse(body).refresh }),
	}));
	mockSave.mockClear();
	render(<EditorWithTabs />);
	const title = await screen.findByRole("textbox", { name: "Title" });
	fireEvent.change(title, { target: { value: "Taken" } });
	await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
	if (!initiallyAvailable)
		expect(await screen.findByText("forms.catalog-edit-props.props.title.already-exists")).toBeTruthy();

	fireEvent.click(screen.getByRole("button", { name: "Storage" }));
	expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull();
	const save = screen.getByRole<HTMLButtonElement>("button", { name: "save" });
	expect(save.disabled).toBe(false);
	fireEvent.click(save);

	await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Title" })));
	expect(mockFetch.mock.lastCall[1]).toBe(JSON.stringify({ title: "taken", refresh: true }));
	expect(mockSave).not.toHaveBeenCalled();
});

test("reports other field errors on Save without checking the title on the server", async () => {
	mockFetch.mockReset().mockResolvedValue({ ok: true, json: async () => ({ available: true }) });
	mockSave.mockClear();
	const onSubmit = jest.fn();
	render(<EditorWithTabs onSubmit={onSubmit} />);
	const title = await screen.findByRole("textbox", { name: "Title" });
	jest.useFakeTimers();
	try {
		await act(async () => {
			fireEvent.change(title, { target: { value: "New title" } });
			fireEvent.click(screen.getByRole("button", { name: "Storage" }));
		});
		const repository = screen.getByRole("textbox", { name: "Repository" });
		await act(async () => {
			fireEvent.change(repository, { target: { value: "x" } });
			fireEvent.click(screen.getByRole("button", { name: "save" }));
		});

		expect(screen.getByText("repository-name-min-length")).toBeTruthy();
		expect(document.activeElement).toBe(repository);
		expect(mockFetch).not.toHaveBeenCalled();
		expect(mockSave).not.toHaveBeenCalled();
		expect(onSubmit).not.toHaveBeenCalled();

		await act(() => jest.advanceTimersByTimeAsync(500));
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(mockFetch.mock.lastCall[1]).toBe(JSON.stringify({ title: "new title" }));
	} finally {
		jest.useRealTimers();
	}
});

test("shows and clears the minimum-length error without waiting for the availability check", async () => {
	mockFetch.mockReset().mockResolvedValue({ ok: true, json: async () => ({ available: false }) });
	render(
		<CatalogPropsEditorBody activeTab="general" hideOpenInGit onActiveTabChange={jest.fn()} onClose={jest.fn()} />,
	);
	const title = await screen.findByRole("textbox", { name: "Title" });
	jest.useFakeTimers();
	try {
		await act(async () => fireEvent.change(title, { target: { value: "" } }));
		expect(screen.getByText("directory-name-min-length")).toBeTruthy();

		await act(async () => fireEvent.change(title, { target: { value: "New title" } }));
		expect(screen.queryByText("directory-name-min-length")).toBeNull();
		expect(mockFetch).not.toHaveBeenCalled();

		await act(() => jest.advanceTimersByTimeAsync(500));
		expect(screen.getByText("forms.catalog-edit-props.props.title.already-exists")).toBeTruthy();
		expect(mockFetch).toHaveBeenCalledTimes(1);
	} finally {
		jest.useRealTimers();
	}
});

test("checks immediately on Save and cancels the pending check from typing", async () => {
	mockFetch.mockReset().mockResolvedValue({ ok: true, json: async () => ({ available: true }) });
	mockSave.mockClear();
	render(
		<CatalogPropsEditorBody activeTab="general" hideOpenInGit onActiveTabChange={jest.fn()} onClose={jest.fn()} />,
	);
	const title = await screen.findByRole("textbox", { name: "Title" });
	jest.useFakeTimers();
	try {
		fireEvent.change(title, { target: { value: "Free title" } });
		fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
			target: { value: "New description" },
		});
		await act(async () => {
			await jest.advanceTimersByTimeAsync(499);
			fireEvent.click(screen.getByRole("button", { name: "save" }));
		});

		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(mockFetch.mock.lastCall[1]).toBe(JSON.stringify({ title: "free title", refresh: true }));
		expect(mockSave).toHaveBeenCalledTimes(1);

		await act(() => jest.advanceTimersByTimeAsync(500));
		expect(mockFetch).toHaveBeenCalledTimes(1);
	} finally {
		jest.useRealTimers();
	}
});

test("retries a failed title check without saving the settings", async () => {
	const failedCheck = { ok: true, json: async () => ({ available: null }) };
	mockFetch
		.mockReset()
		.mockResolvedValueOnce(failedCheck)
		.mockResolvedValueOnce(failedCheck)
		.mockResolvedValueOnce({ ok: true, json: async () => ({ available: true }) });
	mockSave.mockClear();
	const onSubmit = jest.fn();
	render(<EditorWithTabs onSubmit={onSubmit} />);
	const title = await screen.findByRole("textbox", { name: "Title" });
	jest.useFakeTimers();
	try {
		await act(async () => {
			fireEvent.change(title, { target: { value: "New title" } });
			fireEvent.click(screen.getByRole("button", { name: "save" }));
		});

		const retryButton = () => screen.getByRole("button", { name: "retry" });
		await act(async () => fireEvent.click(retryButton()));
		expect(retryButton()).toBeTruthy();
		await act(async () => fireEvent.click(retryButton()));
		expect(screen.queryByRole("button", { name: "retry" })).toBeNull();
		expect(title.getAttribute("aria-invalid")).toBe("false");
		expect(mockFetch.mock.calls.map(([, body]) => JSON.parse(body))).toEqual([
			{ title: "new title", refresh: true },
			{ title: "new title", refresh: true },
			{ title: "new title", refresh: true },
		]);
		expect(mockSave).not.toHaveBeenCalled();
		expect(onSubmit).not.toHaveBeenCalled();
	} finally {
		jest.useRealTimers();
	}
});

test("checks only title edits and saves other settings after the original title is restored", async () => {
	mockFetch.mockReset().mockResolvedValue({ ok: true, json: async () => ({ available: false }) });
	mockSave.mockClear();
	render(
		<CatalogPropsEditorBody activeTab="general" hideOpenInGit onActiveTabChange={jest.fn()} onClose={jest.fn()} />,
	);
	const title = await screen.findByRole("textbox", { name: "Title" });
	jest.useFakeTimers();
	try {
		fireEvent.change(title, { target: { value: "Taken" } });
		await act(() => jest.advanceTimersByTimeAsync(500));
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(screen.getByText("forms.catalog-edit-props.props.title.already-exists")).toBeTruthy();

		fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
			target: { value: "New description" },
		});
		await act(() => jest.advanceTimersByTimeAsync(500));
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(screen.getByText("forms.catalog-edit-props.props.title.already-exists")).toBeTruthy();

		await act(async () => {
			fireEvent.change(title, { target: { value: "Guide" } });
			fireEvent.click(screen.getByRole("button", { name: "save" }));
		});
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(mockSave).toHaveBeenCalledWith(
			expect.objectContaining({ title: "Guide", description: "New description" }),
			expect.anything(),
		);
	} finally {
		jest.useRealTimers();
	}
});

test("does not save or show a stale error after the title changes during the Save check", async () => {
	let finishSaveCheck: (response: { ok: boolean; json: () => Promise<{ available: boolean }> }) => void;
	mockFetch.mockReset().mockImplementation((_url, body: string) =>
		JSON.parse(body).refresh
			? new Promise((resolve) => {
					finishSaveCheck = resolve;
				})
			: Promise.resolve({ ok: true, json: async () => ({ available: true }) }),
	);
	mockSave.mockClear();
	render(
		<CatalogPropsEditorBody activeTab="general" hideOpenInGit onActiveTabChange={jest.fn()} onClose={jest.fn()} />,
	);
	const title = await screen.findByRole("textbox", { name: "Title" });
	jest.useFakeTimers();
	try {
		await act(async () => {
			fireEvent.change(title, { target: { value: "Taken" } });
			fireEvent.click(screen.getByRole("button", { name: "save" }));
		});
		expect(mockFetch.mock.lastCall[1]).toBe(JSON.stringify({ title: "taken", refresh: true }));

		fireEvent.change(title, { target: { value: "New title" } });
		await act(() => jest.advanceTimersByTimeAsync(500));
		expect(mockFetch).toHaveBeenCalledTimes(2);
		await act(async () => finishSaveCheck({ ok: true, json: async () => ({ available: false }) }));
		await act(() => jest.advanceTimersByTimeAsync(500));

		expect(mockSave).not.toHaveBeenCalled();
		expect(mockFetch).toHaveBeenCalledTimes(2);
		expect(screen.queryByText("forms.catalog-edit-props.props.title.already-exists")).toBeNull();
	} finally {
		jest.useRealTimers();
	}
});
