import resolveBackendModule from "@app/resolveModule/backend";
import BootError from "@ext/errorHandlers/logic/BootError";
import { storageRefusalReport } from "../../apps/web/crates/gramax-wasm/js/boot";
import getApp from "./app";

jest.mock("@app/resolveModule/backend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
	initBackendModules: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@ext/loggers/bootLogging", () => ({ bootLogging: jest.fn().mockResolvedValue(undefined) }));

test("the optional read-only flag does not bypass the startup storage check", async () => {
	const blocked = new DOMException("The operation is insecure.", "SecurityError");
	const storage = jest.spyOn(window, "localStorage", "get").mockImplementation(() => {
		throw blocked;
	});
	const expected = new BootError({
		...storageRefusalReport(blocked),
		attempt: 1,
		userAgent: navigator.userAgent,
		hardwareConcurrency: navigator.hardwareConcurrency,
	});
	const initWasm = jest.fn().mockRejectedValue(expected);
	jest.mocked(resolveBackendModule).mockReturnValue(initWasm);

	try {
		await expect(getApp()).rejects.toBe(expected);
		expect(initWasm).toHaveBeenCalledTimes(1);
		expect(storage).not.toHaveBeenCalled();
	} finally {
		storage.mockRestore();
		delete (window as Window & { app?: Promise<unknown> }).app;
	}
});
