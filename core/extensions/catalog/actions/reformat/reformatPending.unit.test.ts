import reformatPending from "@ext/catalog/actions/reformat/reformatPending";

describe("The mark that a catalog was reformatted and not yet published", () => {
	beforeEach(() => localStorage.clear());

	test("a catalog nobody reformatted carries no mark", () => {
		expect(reformatPending.is("docs")).toBe(false);
	});

	test("marking one catalog leaves the others alone", () => {
		reformatPending.mark("docs");

		expect(reformatPending.is("docs")).toBe(true);
		expect(reformatPending.is("board")).toBe(false);
	});

	test("publishing clears the mark", () => {
		reformatPending.mark("docs");
		reformatPending.clear("docs");

		expect(reformatPending.is("docs")).toBe(false);
	});

	test("without a catalog name there is nothing to ask about", () => {
		expect(reformatPending.is("")).toBe(false);
		expect(reformatPending.is(undefined)).toBe(false);
	});

	describe("a browser that refuses storage costs the pre-filled message, nothing else", () => {
		const throwing = () => {
			throw new Error("storage is disabled");
		};

		beforeEach(() => {
			jest.spyOn(Storage.prototype, "setItem").mockImplementation(throwing);
			jest.spyOn(Storage.prototype, "getItem").mockImplementation(throwing);
			jest.spyOn(Storage.prototype, "removeItem").mockImplementation(throwing);
		});

		afterEach(() => jest.restoreAllMocks());

		test("marking does not throw", () => {
			expect(() => reformatPending.mark("docs")).not.toThrow();
		});

		test("clearing does not throw", () => {
			expect(() => reformatPending.clear("docs")).not.toThrow();
		});

		test("asking answers no", () => {
			expect(reformatPending.is("docs")).toBe(false);
		});
	});
});
