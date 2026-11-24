import hasEnterpriseWorkspace from "./hasEnterpriseWorkspace";

const GES = "https://ges.example.com";

describe("hasEnterpriseWorkspace", () => {
	it("is false without an active GES url", () => {
		expect(hasEnterpriseWorkspace(undefined, [{ enterprise: { gesUrl: GES } }])).toBe(false);
	});

	it("is false when no workspace belongs to the active GES url", () => {
		expect(hasEnterpriseWorkspace(GES, [{}, { enterprise: { gesUrl: "https://other.example.com" } }])).toBe(false);
	});

	it("is true when a workspace belongs to the active GES url", () => {
		expect(hasEnterpriseWorkspace(GES, [{}, { enterprise: { gesUrl: GES } }])).toBe(true);
	});
});
