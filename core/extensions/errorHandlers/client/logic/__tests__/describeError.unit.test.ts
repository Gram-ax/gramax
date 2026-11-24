import describeError from "@ext/errorHandlers/client/logic/describeError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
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
