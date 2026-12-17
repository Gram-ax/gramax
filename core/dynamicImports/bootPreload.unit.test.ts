const mockLoaded: string[] = [];

jest.mock("jszip", () => {
	mockLoaded.push("jszip");
	return { default: class {} };
});
jest.mock("mathjax-full/js/mathjax.js", () => {
	mockLoaded.push("mathjax");
	return { mathjax: {} };
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("modules only the Word export needs", () => {
	beforeEach(() => {
		mockLoaded.length = 0;
	});

	test("importing jszip's wrapper does not load jszip", async () => {
		jest.isolateModules(() => require("./jszip"));
		await flush();

		expect(mockLoaded).toEqual([]);
	});

	test("importing mathjax's wrapper does not load mathjax", async () => {
		jest.isolateModules(() => require("./mathjaxOmml"));
		await flush();

		expect(mockLoaded).toEqual([]);
	});
});
