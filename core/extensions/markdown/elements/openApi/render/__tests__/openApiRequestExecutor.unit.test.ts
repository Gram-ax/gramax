import { getExecutingEnvironment } from "@app/resolveModule/env";
import resolveModule from "@app/resolveModule/frontend";

jest.mock("@app/resolveModule/env", () => ({ getExecutingEnvironment: jest.fn() }));
jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));

/**
 * The executor is decided once, when the module is first evaluated, so every case re-imports it under its
 * own environment rather than reassigning a mock afterwards.
 */
const executorFor = (environment: string) => {
	jest.mocked(getExecutingEnvironment).mockReturnValue(environment as ReturnType<typeof getExecutingEnvironment>);
	let executor: typeof import("../openApiRequestExecutor").default;
	jest.isolateModules(() => {
		executor = require("../openApiRequestExecutor").default;
	});
	return executor;
};

describe("Try it out transport", () => {
	beforeEach(() => jest.clearAllMocks());

	it("Goes through the desktop HTTP stack in the desktop app", async () => {
		// Не настоящий Response: executor его не трогает, а пробрасывает — и в этой среде глобального
		// Response нет. Подменыш ловит и это: если бы executor начал что-то из ответа читать, тест упал бы.
		const answer = { status: 200 } as Response;
		const httpFetch = jest.fn().mockResolvedValue(answer);
		jest.mocked(resolveModule).mockReturnValue(httpFetch as never);

		const executor = executorFor("tauri");
		const init: RequestInit = { method: "POST", headers: { cookie: "session=1" } };
		const response = await executor.execute("https://api.example.com/v1/users", init);

		// Именно этот модуль: mockReturnValue отвечает на любой аргумент, а неверный ключ в настоящей
		// сборке бросает «module not found» — тест обязан отличать одно от другого.
		expect(jest.mocked(resolveModule)).toHaveBeenCalledWith("httpFetch");
		expect(httpFetch).toHaveBeenCalledWith("https://api.example.com/v1/users", init, {
			timeout: { type: "off" },
		});
		expect(response).toBe(answer);
	});

	it("Does not claim a Cookie header the desktop build would drop", () => {
		jest.mocked(resolveModule).mockReturnValue(jest.fn() as never);

		// Плагин режет запрещённые заголовки на стороне Rust, пока не собран с `unsafe-headers`, и `Cookie`
		// в этом списке. Заявить обратное значит заставить вьюер требовать cookie-параметры и отправлять
		// запрос без них.
		expect(executorFor("tauri").supportsCookieHeader).toBe(false);
	});

	it("Leaves every other build on its own fetch", () => {
		// Значения из `Environment`, а не выдуманные: «browser» такой средой не бывает, и проверка им
		// проходила бы даже если бы executor включился в вебе.
		expect(executorFor("web")).toBeUndefined();
		expect(executorFor("static")).toBeUndefined();
		expect(executorFor("docportal")).toBeUndefined();
		expect(executorFor("docportal")).toBeUndefined();
	});
});
