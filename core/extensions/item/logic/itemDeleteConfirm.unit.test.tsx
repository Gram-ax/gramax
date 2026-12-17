import { getExecutingEnvironment } from "@app/resolveModule/env";
import { render, screen } from "@testing-library/react";
import { itemsDeleteConfirm } from "./itemDeleteConfirm";

// The real Russian strings: the wording is what is tested.
jest.mock("@ext/localization/locale/translate", () => {
	const actual = jest.requireActual("@ext/localization/locale/translate");
	const { ru } = jest.requireActual("@ext/localization/core/model/Language").default;
	return {
		// biome-ignore lint/style/useNamingConvention: Jest uses this marker for default-export interop.
		__esModule: true,
		...actual,
		default: (key: string, values?: Record<string, string | number>) => actual.default(key, values ?? {}, ru),
	};
});

// Read while modules load, so the factory can't close over a variable of this file.
jest.mock("@app/resolveModule/env", () => {
	const actual = jest.requireActual("@app/resolveModule/env");
	return { ...actual, getExecutingEnvironment: jest.fn(actual.getExecutingEnvironment) };
});

describe("itemsDeleteConfirm", () => {
	test("names neither the rows nor their number in the text, only on the button", () => {
		const { title, description, confirmText, confirmCount } = itemsDeleteConfirm(3, 3, false);

		expect(title).toBe("Удалить выбранные статьи?");
		expect(description).toBe("Выбранные статьи будут удалены.");
		expect(confirmText).toBe("Удалить");
		expect(confirmCount).toBe(3);
	});

	test("warns about the nested articles, and counts them on the button", () => {
		const { description, confirmCount } = itemsDeleteConfirm(2, 6, false);

		expect(description).toBe("Выбранные статьи будут удалены. Вместе с ними будут удалены вложенные статьи.");
		expect(confirmCount).toBe(6);
	});

	test("tells the desktop user the articles can be restored from the trash", () => {
		jest.mocked(getExecutingEnvironment).mockReturnValueOnce("tauri");

		expect(itemsDeleteConfirm(2, 2, false).description).toBe(
			"Выбранные статьи будут удалены. Вы можете восстановить их из корзины.",
		);
	});

	test("warns about the other languages of a multilingual catalog", () => {
		expect(itemsDeleteConfirm(2, 2, true).description).toBe(
			"Выбранные статьи будут удалены. Версии на других языках тоже будут удалены.",
		);
	});

	test("puts the note about unchecked files under the text, as for a single article", () => {
		const note = <span data-testid="files-note" />;
		render(<>{itemsDeleteConfirm(2, 2, false, note).description}</>);

		expect(screen.getByText("Выбранные статьи будут удалены.")).toBeTruthy();
		expect(screen.getByTestId("files-note")).toBeTruthy();
	});
});
