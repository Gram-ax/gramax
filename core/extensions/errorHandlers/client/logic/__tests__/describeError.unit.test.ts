import describeError from "@ext/errorHandlers/client/logic/describeError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import t from "@ext/localization/locale/translate";

describe("describeError — what the dialog is asking of the reader", () => {
	test("an error that marks itself a warning is a decision, not a breakage", () => {
		const error = new DefaultError("Ветка защищена от публикации", null, {}, true, "Защищенная ветка");

		expect(describeError(error).kind).toBe("user-action");
	});

	test("anything else stays unclassified, so the dialog keeps treating it as ours", () => {
		const error = new DefaultError("Что-то отвалилось", null, { showCause: true });

		expect(describeError(error).kind).toBeUndefined();
	});

	test("reads a plain object the same as an error, because that is what crosses the api", () => {
		const error = new DefaultError("Пространство уже существует", null, {}, true, "Уже существует");
		const overTheWire = JSON.parse(
			JSON.stringify({ message: error.message, props: error.props, title: error.title, isWarning: true }),
		);

		expect(describeError(overTheWire).kind).toBe("user-action");
	});
});

describe("describeError — the heading", () => {
	test("a title key wins over a built title, so the heading is translated on this side too", () => {
		const error = new DefaultError("тело", null, {
			titleTemplate: { key: "app.error.something-went-wrong", values: {} },
		});

		expect(describeError(error).title).toBe(t("app.error.something-went-wrong"));
	});

	test("without a key the built title is passed through", () => {
		const error = new DefaultError("тело", null, {}, false, "Свой заголовок");

		expect(describeError(error).title).toBe("Свой заголовок");
	});
});

describe("describeError — technical details only for what we do not know", () => {
	/** The plain-JSON shape the api delivers: `serializeError` sends `cause: null` when there is none. */
	const overTheWire = (error: DefaultError) =>
		JSON.parse(
			JSON.stringify({
				message: error.message,
				cause: error.cause
					? { name: error.cause.name, message: error.cause.message, stack: error.cause.stack }
					: null,
				props: error.props,
				title: error.title,
				isWarning: error.isWarning,
				type: error.type,
			}),
		);

	test("a handled error with its own sentence shows no stack, not even the raise site", () => {
		const error = new DefaultError("Не удалось восстановить: каталог открыт только для чтения");

		expect(describeError(error).showCause).toBe(false);
		expect(describeError(overTheWire(error)).showCause).toBe(false);
	});

	test("a sentence over a failure we caught but did not recognise keeps the details", () => {
		const error = new DefaultError("Не удалось загрузить каталог", new Error("EACCES: permission denied"));

		expect(describeError(error).showCause).toBe(true);
		expect(describeError(overTheWire(error)).showCause).toBe(true);
	});

	test("an error that is not ours at all keeps the details", () => {
		expect(describeError(new TypeError("x is undefined") as unknown as DefaultError).showCause).toBe(true);
	});

	test("an unknown failure keeps the details", () => {
		const error = new DefaultError(null, new Error("boom"), { errorCode: ErrorCode.CommandFailed });

		expect(describeError(overTheWire(error)).showCause).toBe(true);
	});

	test("the raise site decides when it says so, either way", () => {
		expect(describeError(new DefaultError("текст", null, { showCause: true })).showCause).toBe(true);
		expect(describeError(new DefaultError("текст", new Error("x"), { showCause: false })).showCause).toBe(false);
	});
});
