/**
 * @jest-environment node
 */
import { parserQuery } from "@core/Api/Query";
import { Page } from "@ext/enterprise/types/Page";
import { hasAdminLink, parseAdminLink, withoutAdminLink } from "./adminLink";

describe("parseAdminLink", () => {
	test("opens the page the link names", () => {
		expect(parseAdminLink({ admin: "mail" })).toEqual({ page: Page.MAIL, params: undefined });
	});

	test("selects the test on the quiz page", () => {
		expect(parseAdminLink({ admin: "quiz", quizTest: "Заявка на пропуск" })).toEqual({
			page: Page.QUIZ,
			params: { tests: ["Заявка на пропуск"] },
		});
	});

	test("opens the quiz page unfiltered without a test", () => {
		expect(parseAdminLink({ admin: "quiz" })).toEqual({ page: Page.QUIZ, params: undefined });
	});

	test("ignores a page-specific param on another page", () => {
		expect(parseAdminLink({ admin: "users", quizTest: "Test" })).toEqual({ page: Page.USERS, params: undefined });
	});

	test.each([{}, { admin: "" }, { admin: "nope" }, { quizTest: "Test" }])("ignores %p", (query) => {
		expect(parseAdminLink(query)).toBeNull();
	});

	test("lands the GES survey mail link on that survey's answers", () => {
		const link = "https://gramax.rshb.ru/?admin=quiz&quizTest=A+%26+B+%2B+C";

		expect(parseAdminLink(parserQuery(new URL(link).search))).toEqual({
			page: Page.QUIZ,
			params: { tests: ["A & B + C"] },
		});
	});
});

describe("withoutAdminLink", () => {
	test("drops only the admin link params", () => {
		const query = { admin: "quiz", quizTest: "Test", view: "board", mode: "markdown" };

		expect(withoutAdminLink(query)).toEqual({ view: "board", mode: "markdown" });
		expect(query).toEqual({ admin: "quiz", quizTest: "Test", view: "board", mode: "markdown" });
	});

	test("cleans a stray page-specific param too", () => {
		expect(hasAdminLink({ quizTest: "Test" })).toBe(true);
		expect(withoutAdminLink({ quizTest: "Test" })).toEqual({});
	});

	test("leaves a link-free query alone", () => {
		expect(hasAdminLink({ view: "board" })).toBe(false);
	});
});

describe("About links", () => {
	test("opens the status page for an About link", () => {
		expect(parseAdminLink({ admin: "about" })).toEqual({ page: Page.ABOUT, params: undefined });
	});
	test("keeps existing license links on the license tab", () => {
		expect(parseAdminLink({ admin: "license" })).toEqual({ page: Page.ABOUT, params: { tab: "license" } });
	});
});
