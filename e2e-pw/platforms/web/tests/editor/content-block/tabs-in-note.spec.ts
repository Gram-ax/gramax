import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

const noteTypes = ["info", "tip", "note", "danger", "quote", "lab", "hotfixes"];
// The sticky header has no fill of its own: whatever lies under it shows through a blur, as in the settings headers.
const transparent = "rgba(0, 0, 0, 0)";
const blur = "blur(14px)";
const OUTSIDE = "outside";

// https://github.com/Gram-ax/gramax/issues/1038
editorTest(
	"tab header shows what lies under it through a blur, in a note and outside one",
	async ({ editor, sharedPage }) => {
		await editor.setMarkdown(
			[
				...noteTypes.map(
					(type) => md`
				<note type="${type}">

				<tabs>

				<tab name="First">

				First content

				</tab>

				<tab name="Second">

				Second content

				</tab>

				</tabs>

				</note>
			`,
				),
				md`
				<tabs>

				<tab name="First">

				First content

				</tab>

				</tabs>
			`,
			].join("\n\n"),
		);

		// biome-ignore lint/plugin: the tab header is a bare div with no role to select it by
		const switches = sharedPage.locator("[data-component='tabs'] .switch");
		await expect(switches).toHaveCount(noteTypes.length + 1);

		const headers = await switches.evaluateAll(
			(elements, outside) =>
				elements.map((element) => ({
					type: element.closest(".admonition")?.className ?? outside,
					background: getComputedStyle(element).backgroundColor,
					backdrop: getComputedStyle(element).backdropFilter,
				})),
			OUTSIDE,
		);
		// Every note holds its own tabs, and one tabs block stands outside them all.
		expect(headers.filter(({ type }) => type === OUTSIDE)).toHaveLength(1);
		for (const { type, background, backdrop } of headers) {
			expect.soft(background, type).toBe(transparent);
			expect.soft(backdrop, type).toBe(blur);
		}
	},
);

// backdrop-filter makes the header a containing block for fixed descendants: the tooltip must still open next to it.
editorTest("tab header tooltip opens next to its button", async ({ editor, sharedPage }) => {
	await editor.setMarkdown(md`
			<note type="info">

			<tabs>

			<tab name="First">

			First content

			</tab>

			</tabs>

			</note>
		`);

	const isNextTo = async (popup: ReturnType<typeof sharedPage.locator>, control: typeof popup) => {
		await expect(popup).toBeVisible();
		const [popupBox, controlBox] = [await popup.boundingBox(), await control.boundingBox()];
		const gap = Math.min(
			Math.abs(popupBox.y - (controlBox.y + controlBox.height)),
			Math.abs(controlBox.y - (popupBox.y + popupBox.height)),
		);
		expect(gap).toBeLessThan(40);
	};

	const add = sharedPage.getByRole("button", { name: "Add new tab" });
	await add.hover();
	await isNextTo(sharedPage.getByRole("tooltip").filter({ hasText: await add.getAttribute("aria-label") }), add);
});
