import startClone from "@app/commands/storage/startClone";
import type Context from "@core/Context/Context";

describe("storage/startClone params", () => {
	it("keeps the encoded slash of a nested group in the redirect it takes from the body", () => {
		const data = { name: "docs", group: "org01/ws1", source: { sourceType: "GitLab" } };
		const redirectOnClone = "org01.cloud.gram.ax/org01%2Fws1/docs/-/-";

		const params = startClone.params({} as Context, { path: "docs" }, { data, redirectOnClone });

		expect(params.data).toEqual(data);
		expect(params.redirectOnClone).toBe(redirectOnClone);
	});
});
