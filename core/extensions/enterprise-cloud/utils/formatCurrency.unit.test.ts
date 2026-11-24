import { formatCurrency } from "./formatCurrency";

let mockCurrentLanguage: "en" | "ru" = "ru";

jest.mock("@ext/localization/locale/translate", () => ({
	getCurrentLanguage: () => mockCurrentLanguage,
}));

describe("formatCurrency", () => {
	it("formats RUB according to the Russian interface locale", () => {
		mockCurrentLanguage = "ru";

		expect(formatCurrency(1650, "RUB")).toBe("1650\u00A0₽");
		expect(formatCurrency(9900, "RUB")).toBe("9900\u00A0₽");
		expect(formatCurrency(16500, "RUB")).toBe("16\u00A0500\u00A0₽");
		expect(formatCurrency(587.44, "RUB")).toBe("587,44\u00A0₽");
	});

	it("formats RUB with the ruble symbol before the amount for the English interface locale", () => {
		mockCurrentLanguage = "en";

		expect(formatCurrency(9900, "RUB")).toBe("₽9,900");
		expect(formatCurrency(16500, "RUB")).toBe("₽16,500");
		expect(formatCurrency(587.44, "RUB")).toBe("₽587.44");
	});
});
