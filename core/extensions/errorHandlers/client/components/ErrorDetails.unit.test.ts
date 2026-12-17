import { detailsRecord } from "./ErrorDetails";

// The build line is read from the page conf, which is a React context; none is rendered here.
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: undefined },
}));

const cause = (name: string, message: string, stack: string) => Object.assign(new Error(message), { name, stack });

describe("detailsRecord", () => {
	it("adds no header over the block MainMiddleware wrote", () => {
		const stack = "Version: 0.0.0 dev\nCommand: catalog/create\nMessage: test\n\n@http://localhost/create.ts:49:22";

		expect(detailsRecord({ cause: cause("Error", "catalog/create test", stack) })).toBe(stack);
	});

	it("names a call that is not a bare Error, and skips a message the stack already has", () => {
		const stack = "Error: 403 Forbidden\n    at g";

		expect(detailsRecord({ cause: cause("GET https://ges/x", "403 Forbidden", stack) })).toBe(
			`Fn: GET https://ges/x\n\n${stack}`,
		);
	});

	it("keeps the message of a bare Error whose stack has no heading", () => {
		expect(detailsRecord({ cause: cause("Error", "boom", "@http://localhost/a.ts:1:1") })).toBe(
			"Message: boom\n\n@http://localhost/a.ts:1:1",
		);
	});

	it("shows the message of a cause that crossed the api without a stack", () => {
		expect(detailsRecord({ cause: cause("Error", "cannot read catalog", "null") })).toBe(
			"Message: cannot read catalog",
		);
		expect(detailsRecord({ cause: cause("GET https://ges/x", "403 Forbidden", undefined) })).toBe(
			"Fn: GET https://ges/x\nMessage: 403 Forbidden",
		);
	});

	it("shows nothing for a cause with neither a stack nor a message", () => {
		expect(detailsRecord({ cause: cause("Error", "", undefined) })).toBeUndefined();
	});
});
