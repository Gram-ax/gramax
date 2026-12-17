import { expect } from "@playwright/test";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

const talk = md`
	<scenario>
	  <step id="card" title="Card type">
	    Ask which card it is.(*)

	    <choice to="loss" text="Lost card" />
	    <choice to="theft" text="Stolen card" />
	  </step>
	  <step id="loss" title="Loss">
	    Block the card.
	  </step>
	  <step id="theft" title="Theft">
	    Advise calling the police.
	  </step>
	</scenario>
`;

editorTest.describe("Scenario in the editor", () => {
	editorTest("the blocks menu inserts a scenario with one step", async ({ editor, sharedPage }) => {
		await editor.clickToolbar("semiBlocks");
		await sharedPage.getByRole("menuitemradio", { name: "Scenario" }).click();
		const title = sharedPage.getByPlaceholder("Step title").filter({ visible: true });
		await expect(title).toBeVisible();
		await expect(title).toHaveValue("");
		await expect(
			sharedPage.getByRole("group", { name: "Step description", exact: true }).getByRole("paragraph"),
		).toHaveAttribute("data-placeholder", "Step description");
		await editor.assertMarkdownContains(/<scenario>\s*<step id="[^"]+"/);
	});

	editorTest("the answer arrow opens its step and the path row returns", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(talk);
		const title = sharedPage.getByPlaceholder("Step title").filter({ visible: true });
		await expect(title).toHaveValue("Card type");

		await sharedPage.getByRole("button", { name: "→ Loss" }).click();
		await expect(title).toHaveValue("Loss");

		const row = sharedPage.getByRole("button", { name: /Card type · Lost card/ });
		await row.click();
		await expect(title).toHaveValue("Card type");
		await expect(row).toHaveCount(0);
	});

	editorTest("the add-answer button stands on the left edge of the answers", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(talk);
		const answer = sharedPage.getByPlaceholder("Client's answer").filter({ visible: true }).first();
		const add = sharedPage.getByRole("button", { name: "Answer", exact: true }).filter({ visible: true });
		await answer.hover();
		const answerEdge = await answer.evaluate(
			(input) => input.closest("[data-qa='qa-scenario-choice']").getBoundingClientRect().x,
		);
		const plusEdge = await add.evaluate((button) => button.querySelector("svg").getBoundingClientRect().x);
		expect(plusEdge).toBeCloseTo(answerEdge, 0);
	});

	editorTest("pasted Markdown stays in its step and brings no heading", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(talk);
		await editor.pasteText("## Pasted heading\n\nPasted text");

		await editor.assertMarkdownContains("Pasted heading");
		expect(await editor.markdown()).not.toContain("## Pasted heading");
		await expect(sharedPage.getByPlaceholder("Step title").filter({ visible: true })).toHaveValue("Card type");
	});

	editorTest(
		"paragraphs copied in Gramax and pasted into an empty step stay there",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown("One\n\nTwo(*)");
			await editor.press(`${"Shift+ArrowLeft ".repeat(7)}ControlOrMeta+C`);

			await editor.setMarkdown(md`
			<scenario>
			  <step id="card" title="Card type">
			    (*)
			  </step>
			  <step id="loss" title="Loss">
			    Block the card.
			  </step>
			</scenario>
		`);
			await editor.press("ControlOrMeta+V");

			await editor.assertMarkdownContains(/<step id="card" title="Card type">\s*One\s*Two/);
			await expect(sharedPage.getByPlaceholder("Step title").filter({ visible: true })).toHaveValue("Card type");
		},
	);

	editorTest(
		"an answer without a step gets a new step named after it, and the editor opens it",
		async ({ editor, sharedPage }) => {
			await editor.setMarkdown(md`
			<scenario>
			  <step id="card" title="Card type">
			    Ask which card it is.(*)

			    <choice text="Stolen card" />
			  </step>
			</scenario>
		`);
			await sharedPage.getByRole("button", { name: "Choose a step" }).click();
			await sharedPage.getByRole("option", { name: "Create step «Stolen card»" }).click();

			await editor.assertMarkdownContains(
				/<choice to="([^"]+)" text="Stolen card" \/>[\s\S]*<step id="\1" title="Stolen card">/,
			);
			// The editor goes on to the step just created
			await expect(sharedPage.getByPlaceholder("Step title").filter({ visible: true })).toHaveValue(
				"Stolen card",
			);
		},
	);

	editorTest("renaming a step keeps the answers that lead to it", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(talk);
		await sharedPage.getByRole("button", { name: "→ Theft" }).click();
		const title = sharedPage.getByPlaceholder("Step title").filter({ visible: true });
		await title.fill("Card theft");

		await editor.assertMarkdownContains('<step id="theft" title="Card theft">');
		await editor.assertMarkdownContains('<choice to="theft" text="Stolen card" />');
	});

	editorTest("the scenario toolbar shows the answers of every step as a list", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(talk);
		await sharedPage.getByPlaceholder("Scenario title").click();
		await sharedPage.getByRole("radio", { name: "Answers as a list" }).click();

		await editor.assertMarkdownContains('<scenario display="list">');
	});

	editorTest("the scenario title is written into the markdown", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(talk);
		await sharedPage.getByPlaceholder("Scenario title").fill("Card blocking");

		await editor.assertMarkdownContains('<scenario title="Card blocking">');
	});
});
