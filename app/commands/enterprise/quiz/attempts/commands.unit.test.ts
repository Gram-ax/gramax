import Path from "@core/FileProvider/Path/Path";
import { QuizRequestError } from "@ext/quiz/logic/QuizRequestError";
import save from "./save";
import start from "./start";

const mockStart = jest.fn();
const mockSave = jest.fn();
const mockEnsure = jest.fn().mockResolvedValue(15);
jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({ startQuizAttempt: mockStart, saveQuizAttempt: mockSave })),
}));
jest.mock("@ext/quiz/logic/ensureQuizTestSnapshot", () => ({
	ensureQuizTestSnapshot: (...args: unknown[]) => mockEnsure(...args),
}));
jest.mock("@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData", () => ({
	getEnterpriseSourceData: () => ({ token: "user-token" }),
}));

const attempt = { attemptId: 2, remainingSeconds: 60, timeLimitSeconds: 60, draft: [], attemptsLeft: 2 };
const args = {
	ctx: { user: { info: { mail: "a@b" } } } as Parameters<typeof start.do>[0]["ctx"],
	catalogName: "catalog",
	articlePath: new Path("a.md"),
};
const setup = () => {
	const article = {
		props: { quiz: { timeLimit: 1 } },
		parsedContent: {
			isNull: async () => false,
			read: async (fn: (p: unknown) => unknown) => fn({ parsedContext: { questions: new Map() } }),
		},
	};
	const getCatalog = jest
		.fn()
		.mockResolvedValue({ name: "catalog", repo: { gvc: {} }, findItemByItemPath: () => article });
	const workspace = {
		config: async () => ({ enterprise: { gesUrl: "https://configured-ges", modules: { quiz: true } } }),
		getCatalog,
		path: () => "workspace",
	};
	for (const command of [start, save]) {
		Reflect.set(command, "_app", { wm: { current: () => workspace }, rp: { getSourceDatas: () => [] } });
		Reflect.set(command, "_commands", {
			enterprise: { quiz: { test: { add: { do: jest.fn() }, exist: { do: jest.fn() } } } },
		});
	}
	return { getCatalog };
};

describe("quiz attempt commands", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockStart.mockResolvedValue(attempt);
		mockSave.mockResolvedValue(attempt);
	});
	test("start resolves article through catalog access and registers snapshot before starting", async () => {
		const { getCatalog } = setup();
		await expect(start.do(args)).resolves.toEqual(attempt);
		expect(getCatalog).toHaveBeenCalledWith("catalog", args.ctx);
		expect(mockEnsure).toHaveBeenCalledWith(
			expect.objectContaining({ settings: { timeLimit: 1 }, supportsAttempts: true }),
		);
		expect(mockStart).toHaveBeenCalledWith("user-token", 15);
		expect(mockEnsure.mock.invocationCallOrder[0]).toBeLessThan(mockStart.mock.invocationCallOrder[0]);
	});
	test("unsupported start error survives with clear code", async () => {
		setup();
		mockStart.mockRejectedValue(new QuizRequestError("unsupported"));
		await expect(start.do(args)).rejects.toMatchObject({ code: "unsupported" });
	});
	test("save uses reader auth and sends only draft to configured GES", async () => {
		setup();
		await expect(save.do({ ...args, attemptId: 2, answers: [] })).resolves.toEqual(attempt);
		expect(mockSave).toHaveBeenCalledWith("user-token", 2, []);
		expect(mockEnsure).not.toHaveBeenCalled();
	});
	test("save failure is not reported as saved", async () => {
		setup();
		mockSave.mockRejectedValue(new QuizRequestError("offline"));
		await expect(save.do({ ...args, attemptId: 2, answers: [] })).rejects.toMatchObject({ code: "offline" });
	});
});
