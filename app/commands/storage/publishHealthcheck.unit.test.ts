import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import { PublishHealthcheckCode } from "@ext/git/core/GitPublish/PublishHealthcheck";
import checkPublishHealth from "../../../core/extensions/git/core/GitPublish/logic/checkPublishHealth";
import publishHealthcheck from "./publishHealthcheck";

jest.mock("../../../core/extensions/git/core/GitPublish/logic/checkPublishHealth", () => jest.fn());

const check = checkPublishHealth as jest.Mock;

const mountPublishHealthcheck = () => {
	const workspace = {
		config: jest.fn().mockResolvedValue({}),
		getContextlessCatalog: jest.fn().mockResolvedValue({ name: "catalog" }),
	};
	Reflect.set(publishHealthcheck, "_app", { wm: { current: () => workspace } });
	check.mockResolvedValue({ code: PublishHealthcheckCode.Ok });
};

afterEach(() => {
	releasePull("catalog");
	check.mockReset();
});

test("waits until the catalog's folder is free before checking", async () => {
	mountPublishHealthcheck();
	expect(tryAcquirePull("catalog")).toBe(true);

	const result = publishHealthcheck.do({ catalogName: "catalog", ctx: {} as never });
	await new Promise((resolve) => setTimeout(resolve, 250));
	expect(check).not.toHaveBeenCalled();

	releasePull("catalog");
	await expect(result).resolves.toEqual({ code: PublishHealthcheckCode.Ok });
	expect(check).toHaveBeenCalledTimes(1);
});

test("holds the catalog's folder while it checks", async () => {
	mountPublishHealthcheck();
	let heldDuringCheck: boolean | undefined;
	check.mockImplementation(async () => {
		heldDuringCheck = !tryAcquirePull("catalog");
		return { code: PublishHealthcheckCode.Ok };
	});

	await publishHealthcheck.do({ catalogName: "catalog", ctx: {} as never });

	expect(heldDuringCheck).toBe(true);
});
