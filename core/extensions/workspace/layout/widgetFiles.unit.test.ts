/** @jest-environment node */
import { isWidgetResourceName, toWidgetResourceName } from "./widgetFiles";

test.each([
	["Report 10:30?.png", "Report 10_30_.png"],
	['a<b>c"d|e*f.png', "a_b_c_d_e_f.png"],
	["report.png. ", "report.png"],
	["CON", "_CON"],
	["nul.txt", "_nul.txt"],
	["COM1.png", "_COM1.png"],
	["LPT².txt", "_LPT².txt"],
	["dir\\file.png", "file.png"],
	["../", "file"],
	[". ", "file"],
	["My image.png", "My image.png"],
])("normalizes %s to a portable resource name", (wanted, expected) => {
	expect(toWidgetResourceName(wanted)).toBe(expected);
	expect(isWidgetResourceName(expected)).toBe(true);
});

test.each([
	"CON",
	"con.txt",
	"NUL",
	"COM9.png",
	"LPT1",
	"LPT³.txt",
	"CON .txt",
	"report.",
	"report ",
	"a:b",
	"a?b",
	"a*b",
	'a"b',
	"a<b",
	"a>b",
	"a|b",
	"..",
	".",
	"",
])("rejects a non-portable incoming name: %s", (name) => expect(isWidgetResourceName(name)).toBe(false));

test.each(["conifer.png", "COM10.png", "My image.png", "image-1.png", "отчёт.png"])(
	"accepts a portable incoming name: %s",
	(name) => expect(isWidgetResourceName(name)).toBe(true),
);
