import {
	buildElementTextIndex,
	findTextRange,
} from "@components/Article/SearchHandler/logic/ArticleSearchFragmentHander";

describe("buildElementTextIndex", () => {
	test("excludes SVG text from ancestor text", () => {
		const root = document.createElement("div");
		root.innerHTML = "<svg><text>needle</text></svg><p>needle</p>";

		const index = buildElementTextIndex(root);

		expect(index.get(root)?.match(/needle/g)).toHaveLength(1);
	});

	test("separates block children without splitting inline text", () => {
		const root = document.createElement("div");
		root.innerHTML = "<h2>Настройка</h2><p>сервера</p><p>тест<strong>овый</strong></p>";
		const inlineParagraph = root.lastElementChild;

		const index = buildElementTextIndex(root);

		expect(index.get(root)).not.toContain("Настройкасервера");
		expect(index.get(inlineParagraph)).toBe("тестовый");
	});
});

describe("findTextRange", () => {
	const article = (html: string) => {
		const root = document.createElement("div");
		root.innerHTML = html;
		return root;
	};

	test("finds a fragment that crosses inline markup", () => {
		const range = findTextRange(article("<p>слушает <strong>порт</strong> 8080</p>"), { start: "порт 8080" });

		expect(range?.toString()).toBe("порт 8080");
	});

	test("takes the occurrence the surroundings point to", () => {
		const root = article("<p>раздел Условия: порт 8080</p><p>раздел Как открыть: порт 8080 и ждёт</p>");
		const range = findTextRange(root, { start: "порт 8080", prefix: "Как открыть:", suffix: "и ждёт" });

		expect(range?.startContainer.parentElement).toBe(root.lastElementChild);
	});

	test("a range from one block to another is found by its start and end", () => {
		const root = article("<p>контейнер слушает порт.</p><h2>Как открыть</h2><p>Откройте вклад.</p>");
		const range = findTextRange(root, { start: "слушает", end: "Откройте" });

		expect(range?.startContainer.parentElement).toBe(root.firstElementChild);
		expect(range?.endContainer.parentElement).toBe(root.lastElementChild);
	});

	test("the surroundings may stand in the block in front of the quote", () => {
		const root = article("<p>раздел A.</p><p>порт 8080</p><p>раздел B.</p><p>порт 8080</p>");
		const range = findTextRange(root, { start: "порт 8080", prefix: "раздел B." });

		expect(range?.startContainer.parentElement).toBe(root.lastElementChild);
	});

	test("answers null when the text is gone", () => {
		expect(findTextRange(article("<p>другой текст</p>"), { start: "порт 8080" })).toBeNull();
	});
});
