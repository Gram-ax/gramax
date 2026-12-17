import { act, renderHook } from "@testing-library/react";
import { useArticleRating } from "./useArticleRating";

const mockSend = jest.fn();
const mockToast = jest.fn();
jest.mock("@ui-kit/Toast", () => ({ toast: (...args: unknown[]) => mockToast(...args) }));
let mockStatus = 0;
let mockOnDone: (state: unknown) => void;
let mockLoaded: unknown;
let mockWriteOpts: { consumeError?: boolean } | undefined;
const mockErrorWindow = jest.fn();

jest.mock("@core-ui/hooks/useApi", () => ({
	BACKGROUND_READ: { background: true },
	RequestStatus: { Loading: 2 },
	useApi: ({ onDone }: { onDone: (state: unknown) => void }) => {
		mockOnDone = onDone;
		return { data: mockLoaded };
	},
	useDeferApi: ({ opts }: { opts?: { consumeError?: boolean } }) => {
		mockWriteOpts = opts;
		return { call: mockSend, status: mockStatus };
	},
}));

const SCALE = { kind: "scale", explainUpTo: 2 };

const setup = (loaded: unknown) => {
	mockLoaded = loaded;
	const hook = renderHook(() => useArticleRating());
	act(() => mockOnDone(loaded));
	return hook;
};

beforeEach(() => {
	jest.clearAllMocks();
	mockStatus = 0;
	mockSend.mockResolvedValue({ success: true });
});

describe("useArticleRating", () => {
	test("takes the reader's earlier mark from the server", () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: 2 });

		expect(result.current.mine).toBe(2);
		expect(result.current.thanked).toBe(false);
	});

	test("keeps no mark for a guest", () => {
		const { result } = setup({ kind: "guest" });

		expect(result.current.mine).toBeNull();
	});

	test("sends a first mark and remembers it with thanks", async () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: null });

		await act(() => result.current.rate(4));

		expect(mockSend).toHaveBeenCalledWith({ opts: { parse: "json", body: { value: 4 } } });
		expect(result.current.mine).toBe(4);
		expect(result.current.thanked).toBe(true);
	});

	test("sends a changed mark", async () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: 4 });

		await act(() => result.current.rate(1));

		expect(mockSend).toHaveBeenCalledWith({ opts: { parse: "json", body: { value: 1 } } });
		expect(result.current.mine).toBe(1);
	});

	test("sends nothing for the mark already given", async () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: 3 });

		await act(() => result.current.rate(3));

		expect(mockSend).not.toHaveBeenCalled();
		expect(result.current.thanked).toBe(false);
	});

	test("sends nothing while another mark is being saved", async () => {
		mockStatus = 2;
		const { result } = setup({ kind: "ready", rating: SCALE, mine: null });

		await act(() => result.current.rate(5));

		expect(mockSend).not.toHaveBeenCalled();
	});

	test("shows the new mark and asks why at once, before the server answers", () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: 5 });
		mockSend.mockReturnValue(new Promise(() => {}));

		act(() => void result.current.rate(1));

		expect(result.current.mine).toBe(1);
		expect(result.current.asking).toBe(true);
		expect(result.current.thanked).toBe(false);
	});

	test("keeps the earlier mark when the server did not take the new one", async () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: 5 });
		mockSend.mockResolvedValue({ success: false });

		await act(() => result.current.rate(2));

		expect(result.current.mine).toBe(5);
		expect(result.current.thanked).toBe(false);
		expect(mockToast).toHaveBeenCalledTimes(1);
	});

	// As useApi does: a failed request answers nothing and opens the error window unless the caller consumes the error.
	test("a mark lost on the way is told once, by the toast, not by the error window as well", async () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: 5 });
		mockSend.mockImplementation(async () => {
			if (!mockWriteOpts?.consumeError) mockErrorWindow();
			return undefined;
		});

		await act(() => result.current.rate(2));

		expect(result.current.mine).toBe(5);
		expect(mockToast).toHaveBeenCalledTimes(1);
		expect(mockErrorWindow).not.toHaveBeenCalled();
	});

	test("tells nothing when the mark was saved", async () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: null });

		await act(() => result.current.rate(5));

		expect(mockToast).not.toHaveBeenCalled();
	});

	test("asks what is wrong after a mark at or below the threshold, and not after a better one", async () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: null });

		await act(() => result.current.rate(3));
		expect(result.current.asking).toBe(false);

		await act(() => result.current.rate(2));
		expect(result.current.asking).toBe(true);
	});

	test("thanks after a mark that asks for nothing, and only after the explanation when it asks", async () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: null });

		await act(() => result.current.rate(4));
		expect(result.current.thanked).toBe(true);

		await act(() => result.current.rate(2));
		expect(result.current.thanked).toBe(false);

		await act(() => result.current.explain("Устарело"));
		expect(result.current.thanked).toBe(true);
	});

	test("asks nobody when the workspace asks for no explanation", async () => {
		const { result } = setup({ kind: "ready", rating: { kind: "yes-no", explainUpTo: null }, mine: null });

		await act(() => result.current.rate(0));

		expect(result.current.asking).toBe(false);
	});

	test("sends the explanation with the mark it explains and stops asking", async () => {
		const { result } = setup({ kind: "ready", rating: { kind: "yes-no", explainUpTo: 0 }, mine: null });
		await act(() => result.current.rate(0));

		await act(() => result.current.explain("Нет примера"));

		expect(mockSend).toHaveBeenLastCalledWith({
			opts: { parse: "json", body: { value: 0, reason: "Нет примера" } },
		});
		expect(result.current.asking).toBe(false);
	});

	test("keeps asking when the server did not take the explanation", async () => {
		const { result } = setup({ kind: "ready", rating: SCALE, mine: null });
		await act(() => result.current.rate(1));
		mockSend.mockResolvedValue({ success: false });

		await act(() => result.current.explain("Устарело"));

		expect(result.current.asking).toBe(true);
		expect(mockToast).toHaveBeenCalledTimes(1);
	});
});
