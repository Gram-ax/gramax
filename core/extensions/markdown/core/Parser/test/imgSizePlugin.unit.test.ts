import { parseImageSize } from "@ext/markdown/core/render/logic/Markdoc/src/tokenizer/plugins/imgSizePlugin";

describe("imgSizePlugin", () => {
	test("правильно парсит размер изображения", () => {
		const tokenString = "![test](./ljrhwtkjwrlt.png){width=92% height=599px}";
		const result = parseImageSize(tokenString);
		expect(result).toEqual({ width: "92%", height: "599px" });
	});

	test("читает ширину, до которой картинку растянули, рядом с её размером", () => {
		const result = parseImageSize("![test](./y.jpeg){width=700px height=270px scale=476px}");
		expect(result).toEqual({ width: "700px", height: "270px", scale: "476px" });
	});
});
