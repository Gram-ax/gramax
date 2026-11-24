// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { getValidationError, type TextFieldRules, textFieldSchema } from "./fieldFormat";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string, values?: { value?: string }) => (values?.value ? `${key}:${values.value}` : key),
}));

const errorOf = (value: string, rules: TextFieldRules) => getValidationError(textFieldSchema(rules), value);

describe("textFieldSchema", () => {
	test.each([
		["email", "name@example.com"],
		["phone", "+7 (900) 123-45-67"],
		["phone", "89001234567"],
		["url", "https://example.com/path"],
		["url", "http://intranet.local"],
	] as const)("%s accepts %p", (format, value) => {
		expect(errorOf(value, { format })).toBeNull();
	});

	test.each([
		["email", "name@"],
		["phone", "12345"],
		["phone", "+7 900 123-45-67 доб. 5"],
		["phone", "1234567890123456"],
		["url", "ftp://example.com"],
		["url", "example.com"],
	] as const)("%s rejects %p", (format, value) => {
		expect(errorOf(value, { format })).toBe(`quiz.field.errors.${format}`);
	});

	test("an empty value and the any format are never wrong", () => {
		expect(errorOf("", { format: "email", minLength: 3 })).toBeNull();
		expect(errorOf("   ", { format: "email" })).toBeNull();
		expect(errorOf("что угодно", { format: "any" })).toBeNull();
		expect(errorOf("что угодно", {})).toBeNull();
	});

	test("checks the format first, then the regex, then the length", () => {
		expect(errorOf("abc", { format: "email", pattern: "\\d+" })).toBe("quiz.field.errors.email");
		expect(errorOf("12a", { pattern: "\\d+" })).toBe("quiz.field.errors.pattern");
		expect(errorOf("12", { minLength: 3 })).toBe("quiz.field.errors.min-length:3");
		expect(errorOf("1234", { maxLength: 3 })).toBe("quiz.field.errors.max-length:3");
	});

	test("the regex must match the whole answer, and a broken regex blocks nothing", () => {
		expect(errorOf("123456x", { pattern: "\\d{6}" })).toBe("quiz.field.errors.pattern");
		expect(errorOf("anything", { pattern: "([" })).toBeNull();
	});
});
