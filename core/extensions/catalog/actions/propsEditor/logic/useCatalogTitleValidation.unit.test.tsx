import { act, renderHook } from "@testing-library/react";
import { useCatalogTitleValidation } from "./useCatalogTitleValidation";

const mockFetch = jest.fn();
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	fetch: (...args: unknown[]) => mockFetch(...args),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useGetApiUrlCreator: () => () => ({ checkCatalogTitleAvailability: () => "title-url" }),
}));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

const waitForDebounce = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));
const response = (available: boolean | null) => ({ ok: true, json: async () => ({ available }) });

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
	mockFetch.mockReset();
	jest.useRealTimers();
});

test("debounces requests and settles superseded validations", async () => {
	mockFetch.mockResolvedValueOnce(response(false));
	const { result } = renderHook(useCatalogTitleValidation);

	const superseded = result.current.checkWhileTyping("First draft");
	await waitForDebounce(499);
	const current = result.current.checkWhileTyping("  Handbook ");
	await expect(superseded).resolves.toBeUndefined();
	await waitForDebounce(499);
	expect(mockFetch).not.toHaveBeenCalled();

	await waitForDebounce(1);
	expect(mockFetch.mock.calls[0][1]).toBe(JSON.stringify({ title: "handbook" }));
	await expect(current).resolves.toBe("forms.catalog-edit-props.props.title.already-exists");
});

test("ignores an in-flight answer after the title check is cancelled", async () => {
	let finishCheck: (value: ReturnType<typeof response>) => void;
	mockFetch.mockReturnValue(
		new Promise((resolve) => {
			finishCheck = resolve;
		}),
	);
	const { result } = renderHook(useCatalogTitleValidation);

	const obsolete = result.current.checkWhileTyping("Handbook");
	await waitForDebounce(500);
	result.current.cancelTitleCheck();
	await act(async () => {
		finishCheck(response(false));
	});

	expect(mockFetch).toHaveBeenCalledTimes(1);
	await expect(obsolete).resolves.toBeUndefined();
});

test("checks the latest availability immediately before saving", async () => {
	mockFetch.mockResolvedValueOnce(response(false));
	const { result } = renderHook(useCatalogTitleValidation);
	await expect(result.current.checkBeforeSave("Handbook")).resolves.toBe(
		"forms.catalog-edit-props.props.title.already-exists",
	);
	expect(mockFetch.mock.lastCall[1]).toBe(JSON.stringify({ title: "handbook", refresh: true }));
});

test("reports an inconclusive title check when saving", async () => {
	mockFetch.mockResolvedValueOnce(response(null));
	const { result } = renderHook(useCatalogTitleValidation);

	await expect(result.current.checkBeforeSave("Handbook")).resolves.toBe(
		"enterprise-cloud.forms.publish-new-catalog.catalog-title-check-failed",
	);
});
