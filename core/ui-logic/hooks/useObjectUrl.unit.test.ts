import { act, renderHook } from "@testing-library/react";
import useObjectUrl from "./useObjectUrl";

const createObjectUrl = jest.fn<string, [Blob]>();
const revokeObjectUrl = jest.fn<void, [string]>();

beforeAll(() => {
	globalThis.URL.createObjectURL = createObjectUrl;
	globalThis.URL.revokeObjectURL = revokeObjectUrl;
});

beforeEach(() => {
	createObjectUrl.mockReset();
	revokeObjectUrl.mockReset();
	createObjectUrl.mockReturnValueOnce("blob:first").mockReturnValueOnce("blob:second");
});

describe("useObjectUrl", () => {
	it("revokes every owned URL when blobs replace each other before a render", () => {
		const { result, unmount } = renderHook(() => useObjectUrl());

		act(() => {
			result.current.setBlob(new Blob(["first"]));
			result.current.setBlob(new Blob(["second"]));
		});

		expect(result.current.url).toBe("blob:second");
		expect(revokeObjectUrl).toHaveBeenCalledWith("blob:first");

		unmount();

		expect(revokeObjectUrl).toHaveBeenCalledWith("blob:second");
		expect(revokeObjectUrl).toHaveBeenCalledTimes(2);
	});

	it("immediately revokes a URL created by a late callback after unmount", () => {
		const { result, unmount } = renderHook(() => useObjectUrl());
		const setBlob = result.current.setBlob;

		unmount();
		setBlob(new Blob(["late"]));

		expect(revokeObjectUrl).toHaveBeenCalledWith("blob:first");
	});

	it("revokes the current URL when explicitly cleared", () => {
		const { result } = renderHook(() => useObjectUrl());

		act(() => result.current.setBlob(new Blob(["image"])));
		act(() => result.current.clear());

		expect(result.current.url).toBeNull();
		expect(revokeObjectUrl).toHaveBeenCalledWith("blob:first");
	});
});
