import { getBranchCheckoutDecision } from "./getBranchCheckoutDecision";

describe("branch checkout choice", () => {
	test("asks until the user hides the dialog when there are changes to transfer", () => {
		expect(getBranchCheckoutDecision([{}], { mode: "transfer", hideConfirmation: false })).toEqual({
			mode: "transfer",
			needsConfirmation: true,
			blocked: false,
		});
	});

	test("does not ask when there is nothing to transfer", () => {
		expect(getBranchCheckoutDecision([], { mode: "transfer", hideConfirmation: false })).toEqual({
			mode: "transfer",
			needsConfirmation: false,
			blocked: false,
		});
	});

	test("transfers changes without confirmation after the dialog was hidden", () => {
		expect(getBranchCheckoutDecision([{}], { mode: "transfer", hideConfirmation: true })).toEqual({
			mode: "transfer",
			needsConfirmation: false,
			blocked: false,
		});
	});

	test.each([true, false])("blocks checkout with local changes when transfer is disabled", (hideConfirmation) => {
		expect(getBranchCheckoutDecision([{}], { mode: "block", hideConfirmation })).toEqual({
			mode: "block",
			needsConfirmation: false,
			blocked: true,
		});
	});

	test("allows a clean checkout when transfer is disabled", () => {
		expect(getBranchCheckoutDecision([], { mode: "block", hideConfirmation: false })).toEqual({
			mode: "block",
			needsConfirmation: false,
			blocked: false,
		});
	});
});
