import isSameEmail from "./isSameEmail";

describe("isSameEmail", () => {
	it("ignores letter case", () => {
		expect(isSameEmail("Ivan.Petrov@Mail.RU", "ivan.petrov@mail.ru")).toBe(true);
	});

	it("tells different emails apart", () => {
		expect(isSameEmail("ivan@mail.ru", "petr@mail.ru")).toBe(false);
	});

	it("treats a missing email as different from a present one", () => {
		expect(isSameEmail(undefined, "ivan@mail.ru")).toBe(false);
		expect(isSameEmail("ivan@mail.ru", undefined)).toBe(false);
	});
});
