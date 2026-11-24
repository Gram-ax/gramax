import { toSerializableProps } from "./serializableProps";

describe("toSerializableProps", () => {
	afterEach(() => jest.restoreAllMocks());

	test("outside production, returns the JSON copy the browser gets in production", () => {
		const props = {
			context: { user: { sessionExpired: undefined, info: null }, workspaces: [{ path: "/w", lfs: undefined }] },
			data: { currentBranch: undefined, items: [undefined, 1], repositoryError: new Error("no repository") },
		};

		expect(toSerializableProps(props)).toStrictEqual({
			context: { user: { info: null }, workspaces: [{ path: "/w" }] },
			data: { items: [null, 1], repositoryError: {} },
		});
	});

	test("in production the props are returned as-is", () => {
		jest.replaceProperty(process.env, "NODE_ENV", "production");
		const props = { context: { user: { sessionExpired: undefined } } };
		expect(toSerializableProps(props)).toBe(props);
	});
});
