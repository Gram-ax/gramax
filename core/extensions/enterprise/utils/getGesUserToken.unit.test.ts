/** @jest-environment node */
import type Context from "@core/Context/Context";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import { getGesUserToken } from "./getGesUserToken";

const GES_URL = "https://ges.example";
const gesSource = { domain: "ges.example", token: "source-token" } as unknown as SourceData;
const ctxOf = (user: unknown) => ({ user }) as Context;
const readerOf = (token: string) =>
	new EnterpriseUser(true, undefined, undefined, undefined, undefined, undefined, token);

describe("The token of a quiz request", () => {
	test("comes from the GES source when the user has one", () => {
		expect(getGesUserToken(ctxOf(readerOf("user-token")), [gesSource], GES_URL)).toBe("source-token");
	});

	test("is the token of the user's own session for a reader without a GES source", () => {
		expect(getGesUserToken(ctxOf(readerOf("user-token")), [], GES_URL)).toBe("user-token");
	});

	test("is absent without a GES source or an enterprise user", () => {
		expect(getGesUserToken(ctxOf({}), [], GES_URL)).toBeUndefined();
	});
});
