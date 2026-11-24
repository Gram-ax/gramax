import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";
import search from "./search";

jest.mock("@ext/enterprise/EnterpriseApi");
jest.mock("@ext/enterprise/utils/getGesUserToken");

type Args = Parameters<typeof search.do>[0];

const run = (enterprise: object, query = "ива", user: object = {}) => {
	Reflect.set(search, "_app", {
		wm: { current: () => ({ config: async () => ({ enterprise }), path: () => "ws" }) },
		rp: { getSourceDatas: () => [] },
	});
	return search.do({ ctx: { user } as unknown as Args["ctx"], query });
};

describe("quiz/users/search command", () => {
	const searchQuizUsers = jest.fn();

	beforeEach(() => {
		jest.resetAllMocks();
		(EnterpriseApi as unknown as jest.Mock).mockImplementation(() => ({ searchQuizUsers }));
	});

	test("returns nothing when quiz is off or there is no GES", async () => {
		await expect(run({ gesUrl: "https://ges", modules: { quiz: false } })).resolves.toEqual([]);
		await expect(run({ modules: { quiz: true } })).resolves.toEqual([]);
		expect(searchQuizUsers).not.toHaveBeenCalled();
	});

	test("returns nothing without a token", async () => {
		(getGesUserToken as jest.Mock).mockReturnValue(undefined);
		await expect(run({ gesUrl: "https://ges", modules: { quiz: true } })).resolves.toEqual([]);
		expect(searchQuizUsers).not.toHaveBeenCalled();
	});

	test("returns nothing to a guest without asking GES", async () => {
		const guest = new EnterpriseUser(
			true,
			{ mail: "g@test.com", name: "G", id: "g" },
			null,
			null,
			null,
			undefined,
			"t",
			1,
		);
		(getGesUserToken as jest.Mock).mockReturnValue("tok");
		await expect(run({ gesUrl: "https://ges", modules: { quiz: true } }, "ива", guest)).resolves.toEqual([]);
		expect(searchQuizUsers).not.toHaveBeenCalled();
	});

	test("passes the token and the query to GES", async () => {
		const users = [{ name: "Иванов Иван", email: "ivanov@rshb.ru" }];
		(getGesUserToken as jest.Mock).mockReturnValue("tok");
		searchQuizUsers.mockResolvedValue(users);

		await expect(run({ gesUrl: "https://ges", modules: { quiz: true } }, "ива")).resolves.toEqual(users);
		expect(EnterpriseApi).toHaveBeenCalledWith("https://ges");
		expect(searchQuizUsers).toHaveBeenCalledWith("tok", "ива");
	});
});
