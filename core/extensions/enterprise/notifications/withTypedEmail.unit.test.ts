import { withTypedEmail } from "@ext/enterprise/notifications/withTypedEmail";

const found = { value: "ivan@test.com", label: "ivan@test.com (Ivan)" };

describe("withTypedEmail", () => {
	test("offers the typed email when the directory found nobody", () => {
		expect(withTypedEmail(" reader@test.com ", [])).toEqual([
			{ value: "reader@test.com", label: "reader@test.com" },
		]);
	});

	test("puts the typed email before the users the directory found", () => {
		expect(withTypedEmail("reader@test.com", [found])).toEqual([
			{ value: "reader@test.com", label: "reader@test.com" },
			found,
		]);
	});

	test("does not repeat an email the directory already found", () => {
		expect(withTypedEmail("Ivan@test.com", [found])).toEqual([found]);
	});

	test("offers nothing extra for text that is not an email", () => {
		expect(withTypedEmail("ivan", [found])).toEqual([found]);
	});
});
