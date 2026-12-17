import { expect, type Locator } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { editorTest } from "@web/fixtures/editor.fixture";

const LONG_TITLE = "An article whose title is much longer than the title field of its settings can show at once";
const SHORT_TITLE = "Short";

catalogTest.use({
	startUrl: "/input-fade/article",
	files: {
		"input-fade": {
			"doc-root.yml": "title: Input Fade\n",
			"article.md": `---\ntitle: ${LONG_TITLE}\n---\n\nstub\n`,
		},
	},
});

const maskOf = (input: Locator) => input.evaluate((element) => getComputedStyle(element).maskImage);

const openTitleField = async (catalogPage: import("@web/pom/catalog.page").default) => {
	await catalogPage.openArticleProps(LONG_TITLE);
	const input = catalogPage.modal.getByRole("textbox").first();
	await expect(input).toHaveValue(LONG_TITLE);
	return input;
};

catalogTest("a value that does not fit fades out at the frame", async ({ basePage, catalogPage }) => {
	await basePage.waitForLoad();
	const input = await openTitleField(catalogPage);
	await input.evaluate((element) => (element as HTMLInputElement).blur());
	await expect(input).toHaveAttribute("data-text-overflow");
	await expect(input).not.toHaveAttribute("data-text-scrolled");

	const { textRight, frameRight, frameBorder, frameMask } = await input.evaluate((element) => {
		const frame = element.parentElement;
		const style = getComputedStyle(frame);
		return {
			textRight: element.getBoundingClientRect().right - parseFloat(getComputedStyle(element).paddingRight),
			frameRight: frame.getBoundingClientRect().right - parseFloat(style.borderRightWidth),
			frameBorder: parseFloat(style.borderRightWidth),
			frameMask: style.maskImage,
		};
	});
	expect(textRight).toBeCloseTo(frameRight, 0);
	expect(frameBorder).toBeGreaterThan(0);
	expect(frameMask).toBe("none");
	expect(await maskOf(input)).toContain("linear-gradient");
});

catalogTest(
	"the caret after the last character keeps the start's room, and the start fades",
	async ({ basePage, catalogPage }) => {
		await basePage.waitForLoad();
		const input = await openTitleField(catalogPage);
		await input.focus();
		await input.press("End");
		await expect(input).not.toHaveAttribute("data-text-overflow");
		await expect(input).toHaveAttribute("data-text-scrolled");

		const room = await input.evaluate((element) => {
			const frame = element.parentElement;
			const textEnd = element.getBoundingClientRect().right - parseFloat(getComputedStyle(element).paddingRight);
			return frame.getBoundingClientRect().right - parseFloat(getComputedStyle(frame).borderRightWidth) - textEnd;
		});
		expect(room).toBeCloseTo(12, 0);
		await expect
			.poll(() => input.evaluate((element) => element.scrollLeft + element.clientWidth - element.scrollWidth))
			.toBe(0);

		await input.press("ArrowLeft");
		await expect(input).toHaveAttribute("data-text-scrolled");
	},
);

catalogTest("a value that leaves less room than the padding already fades", async ({ basePage, catalogPage }) => {
	await basePage.waitForLoad();
	const input = await openTitleField(catalogPage);
	const fades = () => input.evaluate((element) => element.hasAttribute("data-text-overflow"));
	let length = 60;
	do {
		length += 1;
		await input.fill("i".repeat(length));
		await input.press("Home");
		await input.evaluate(
			() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
		);
	} while (!(await fades()) && length < 300);
	expect(await fades()).toBe(true);
	expect(await input.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});

catalogTest("a value that fits does not fade, and one set from outside is seen", async ({ basePage, catalogPage }) => {
	await basePage.waitForLoad();
	const input = await openTitleField(catalogPage);
	await input.fill(SHORT_TITLE);
	await expect.poll(() => maskOf(input)).toBe("none");

	await input.fill(LONG_TITLE);
	await input.press("Home");
	await expect.poll(() => maskOf(input)).toContain("linear-gradient");
});

catalogTest("a field without a frame fades the same way", async ({ basePage, catalogPage }) => {
	await basePage.waitForLoad();
	const search = catalogPage.search();
	await search.open();
	const input = search.modal.getByRole("combobox");
	await input.fill(LONG_TITLE.repeat(2));
	await input.press("Home");
	await expect(input).toHaveAttribute("data-text-overflow");
	await expect(input).not.toHaveAttribute("data-text-scrolled");
	await input.press("End");
	await expect(input).not.toHaveAttribute("data-text-overflow");
	await expect(input).toHaveAttribute("data-text-scrolled");
});

catalogTest("a button's cut-off text fades on to the icon beside it", async ({ basePage, catalogPage }) => {
	await basePage.waitForLoad();
	await catalogPage.openCatalogSettings();
	const trigger = await catalogPage.modal.getByRole("button", { name: "Blue", exact: true }).elementHandle();
	await trigger.evaluate((element: HTMLElement) => {
		element.style.width = "125px";
		const pickRandomStyle = element.querySelector(".ml-auto svg").parentElement;
		pickRandomStyle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	});
	const gapToFirstIcon = () =>
		trigger.evaluate((element) => {
			const text = element.querySelector(".truncate");
			if (!text.hasAttribute("data-text-fade-reach")) return null;
			const icons = element.querySelectorAll(".ml-auto svg");
			if (icons.length < 3) return null;
			return Math.round(icons[0].getBoundingClientRect().left - text.getBoundingClientRect().right);
		});
	await expect.poll(gapToFirstIcon).toBe(0);
});

catalogTest("a textarea fades at the top and bottom, and its frame stays whole", async ({ basePage, catalogPage }) => {
	await basePage.waitForLoad();
	await catalogPage.openCatalogSettings();
	const textarea = catalogPage.modal.getByRole("textbox", { name: "Description" });
	const hasFade = (attribute: string) => textarea.evaluate((element, name) => element.hasAttribute(name), attribute);

	await textarea.fill("short");
	await expect.poll(() => maskOf(textarea)).toBe("none");

	await textarea.fill(Array.from({ length: 30 }, (_, line) => `Line ${line}`).join("\n"));
	await expect(textarea).not.toHaveAttribute("data-text-overflow");
	await expect(textarea).toHaveAttribute("data-text-scrolled");

	await textarea.evaluate((element) => {
		(element as HTMLTextAreaElement).setSelectionRange(5, 5);
		element.scrollTop = 40;
	});
	await expect(textarea).toHaveAttribute("data-text-overflow");
	expect(await hasFade("data-text-scrolled")).toBe(true);
	expect(await maskOf(textarea)).toContain("linear-gradient");

	const frame = await textarea.evaluate((element) => {
		const style = getComputedStyle(element.parentElement);
		return { border: parseFloat(style.borderTopWidth), mask: style.maskImage };
	});
	expect(frame.border).toBeGreaterThan(0);
	expect(frame.mask).toBe("none");

	await textarea.evaluate((element) => {
		(element as HTMLTextAreaElement).setSelectionRange(0, 0);
		element.dispatchEvent(new Event("scroll"));
	});
	await expect(textarea).toHaveAttribute("data-text-overflow");
	await expect(textarea).not.toHaveAttribute("data-text-scrolled");
});

catalogTest("a textarea shows two and a half lines by default", async ({ basePage, catalogPage }) => {
	await basePage.waitForLoad();
	await catalogPage.openCatalogSettings();
	const textarea = catalogPage.modal.getByRole("textbox", { name: "Description" });
	await textarea.fill("short");
	await expect(textarea).toBeFocused();
	expect(await textarea.evaluate((element) => element.clientHeight)).toBe(60);
	expect(await textarea.evaluate((element) => getComputedStyle(element).borderTopWidth)).toBe("0px");
});

catalogTest(
	"a textarea scrolled away from its caret stays where it was scrolled",
	async ({ basePage, catalogPage, sharedPage }) => {
		await basePage.waitForLoad();
		await catalogPage.openCatalogSettings();
		const textarea = catalogPage.modal.getByRole("textbox", { name: "Description" });
		await textarea.fill(Array.from({ length: 30 }, (_, line) => `Line ${line}`).join("\n"));
		await expect(textarea).toHaveAttribute("data-text-scrolled");
		const scrollTop = () => textarea.evaluate((element) => element.scrollTop);
		const bottom = await scrollTop();

		await textarea.hover();
		await sharedPage.mouse.wheel(0, -100);
		await expect.poll(scrollTop).toBeLessThan(bottom);
		await textarea.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
		expect(await scrollTop()).toBeLessThan(bottom);
		await expect(textarea).toHaveAttribute("data-text-overflow");
	},
);

catalogTest(
	"every framed field starts its text at the same distance from the frame",
	async ({ basePage, catalogPage }) => {
		await basePage.waitForLoad();
		await catalogPage.openCatalogSettings();
		const inputStart = (input: Locator) =>
			input.evaluate((element) => {
				const style = getComputedStyle(element);
				const textLeft =
					element.getBoundingClientRect().left + parseFloat(style.paddingLeft) + parseFloat(style.textIndent);
				return Math.round(textLeft - element.parentElement.getBoundingClientRect().left);
			});
		const start = await inputStart(catalogPage.modal.getByRole("textbox", { name: "Catalog Title" }));
		expect(start).toBe(13);

		await catalogPage.modal.getByRole("button", { name: "Languages and Versions" }).click();
		expect(await inputStart(catalogPage.modal.getByPlaceholder("Specify the versions"))).toBe(start);
		const selectStart = await catalogPage.modal
			.getByRole("combobox")
			.first()
			.evaluate((element) =>
				Math.round(
					element.querySelector("span").getBoundingClientRect().left - element.getBoundingClientRect().left,
				),
			);
		expect(selectStart).toBe(start);
	},
);

catalogTest(
	"fields share one font, and a field without a frame takes the text around it",
	async ({ basePage, catalogPage }) => {
		await basePage.waitForLoad();
		await catalogPage.openCatalogSettings();
		const family = (field: Locator) => field.evaluate((element) => getComputedStyle(element).fontFamily);
		const input = catalogPage.modal.getByRole("textbox", { name: "Catalog Title" });
		const textarea = catalogPage.modal.getByRole("textbox", { name: "Description" });
		expect(await family(input)).toBe(await family(textarea));
		expect(await family(input)).toContain("Inter");
		await catalogPage.modal.getByRole("button", { name: "Close" }).click();

		const search = catalogPage.search();
		await search.open();
		const weight = await search.modal
			.getByRole("combobox")
			.evaluate((element) => getComputedStyle(element).fontWeight);
		expect(weight).toBe("400");
	},
);

catalogTest("a button's icons stand as close as a select's clear and chevron", async ({ basePage, catalogPage }) => {
	await basePage.waitForLoad();
	await catalogPage.openCatalogSettings();
	const trigger = await catalogPage.modal.getByRole("button", { name: "Blue", exact: true }).elementHandle();
	await trigger.evaluate((element) => {
		const pickRandomStyle = element.querySelector(".ml-auto svg").parentElement;
		pickRandomStyle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	});
	const gaps = () =>
		trigger.evaluate((element) => {
			const icons = [...element.querySelectorAll(".ml-auto svg")].map((icon) => icon.getBoundingClientRect());
			return icons.slice(1).map((icon, index) => Math.round(icon.left - icons[index].right));
		});
	await expect.poll(gaps).toEqual([10, 10]);
});

catalogTest("the url prefix fades only when it does not fit", async ({ basePage, catalogPage }) => {
	await basePage.waitForLoad();
	await catalogPage.openArticleProps(LONG_TITLE);
	const url = catalogPage.modal.getByRole("textbox", { name: "URL" });
	const prefixMask = () =>
		url.evaluate(
			(element) => getComputedStyle(element.previousElementSibling.querySelector(".truncate")).maskImage,
		);
	await expect.poll(prefixMask).toBe("none");

	await url.evaluate((element) => {
		(element.previousElementSibling as HTMLElement).style.width = "60px";
	});
	await expect.poll(prefixMask).toContain("linear-gradient");
});

catalogTest("a fade stops short of transparent everywhere", async ({ basePage, catalogPage }) => {
	const FLOOR = "rgba(0, 0, 0, 0.15)";
	await basePage.waitForLoad();
	await catalogPage.openCatalogSettings();
	const textarea = catalogPage.modal.getByRole("textbox", { name: "Description" });
	await textarea.fill(Array.from({ length: 30 }, (_, line) => `Line ${line}`).join("\n"));
	await expect(textarea).toHaveAttribute("data-text-scrolled");
	expect(await maskOf(textarea)).toContain(FLOOR);

	const title = catalogPage.modal.getByRole("textbox", { name: "Catalog Title" });
	await title.fill(LONG_TITLE.repeat(2));
	await title.press("Home");
	await expect(title).toHaveAttribute("data-text-overflow");
	expect(await maskOf(title)).toContain(FLOOR);

	const trigger = await catalogPage.modal.getByRole("button", { name: "Blue", exact: true }).elementHandle();
	await trigger.evaluate((element: HTMLElement) => {
		element.style.width = "125px";
	});
	const textMask = () =>
		trigger.evaluate((element) => getComputedStyle(element.querySelector(".truncate")).maskImage);
	await expect.poll(textMask).toContain(FLOOR);
});

editorTest("the search field of a menu fades as any other field", async ({ sharedPage }) => {
	await sharedPage.getByTestId("tb-semi-blocks").click();
	await sharedPage.getByText("Icon and emoji").hover();
	const search = sharedPage.getByRole("menu", { name: "Icon and emoji" }).getByPlaceholder("Search icon");
	await search.fill(LONG_TITLE);
	await search.press("Home");
	await expect(search).toHaveAttribute("data-text-overflow");
	await expect(search).not.toHaveAttribute("data-text-scrolled");
	await search.press("End");
	await expect(search).not.toHaveAttribute("data-text-overflow");
	await expect(search).toHaveAttribute("data-text-scrolled");
});
