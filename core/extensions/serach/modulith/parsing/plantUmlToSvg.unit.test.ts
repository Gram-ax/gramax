/**
 * @jest-environment node
 */
import { PLANTUML_INDEX_TIMEOUT_MS, plantUmlToSvg } from "./plantUmlToSvg";

describe("plantUmlToSvg", () => {
	afterEach(() => jest.restoreAllMocks());

	test("gives up on a diagram renderer that does not answer", async () => {
		const timeout = new AbortController();
		const timeoutSpy = jest.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
		jest.spyOn(global, "fetch").mockImplementation(
			(_, init) =>
				new Promise((_, reject) => {
					init?.signal?.addEventListener("abort", () => reject(init.signal.reason));
				}),
		);

		const svg = plantUmlToSvg("@startuml\nAlice -> Bob\n@enduml", "https://renderer.example");
		timeout.abort(new DOMException("The operation timed out.", "TimeoutError"));

		await expect(svg).rejects.toThrow("The operation timed out.");
		expect(timeoutSpy).toHaveBeenCalledWith(PLANTUML_INDEX_TIMEOUT_MS);
	});
});
