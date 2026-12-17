/** @jest-environment node */
import { isEmbeddableAddress } from "@ext/workspace/layout/isEmbeddableAddress";

describe("isEmbeddableAddress", () => {
	test.each([
		"https://www.youtube.com/embed/abc",
		"https://example.com/page?x=1&y=2",
		"https://dashboard/metrics",
		"https://localhost:8443/",
	])("accepts an external HTTPS address: %s", (address) => {
		expect(isEmbeddableAddress(address)).toBe(true);
	});

	test("rejects the origin of Gramax itself", () => {
		expect(isEmbeddableAddress("https://app.gram.ax/gitlab.example.com/x/y")).toBe(false);
	});

	test.each(["http://example.com", "javascript:alert(1)", "data:text/html,hello", "not a url", ""])(
		"rejects an unsafe or invalid address: %s",
		(address) => {
			expect(isEmbeddableAddress(address)).toBe(false);
		},
	);
});
