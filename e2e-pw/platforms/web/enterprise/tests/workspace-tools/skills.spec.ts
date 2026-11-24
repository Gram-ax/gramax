import { expect } from "@playwright/test";
import { addSubArticleButton, articleActionsButton, navItem } from "@utils/catalogTree";
import { skillsTest as test } from "../../fixtures/workspaceSkills.fixture";
import { ARTICLES, CATALOG_SKILL } from "../../fixtures/workspaceTools.fixture";
import { toolLink, toolsLinks } from "../../utils/toolsApp";
import { SKILL, TOOLS } from "../../utils/toolsData";
import { switchUiLanguage } from "../../utils/ui";

/** What the agent is told before the text of a skill the user attached by hand. */
const ATTACHED_SKILL = "Пользователь попросил использовать именно этот скилл.";
/** The heading of the workspace skills in the list of skills the agent may read by itself. */
const WORKSPACE_SKILLS = 'Скиллы пространства (read-only). catalogName: "@workspace".';
/** What tells the agent that the address is a read-only alias, against the rule that a catalogName is a real catalog. */
const WORKSPACE_ALIAS_RULE = 'второй алиас только для чтения, как "@system"';

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test.describe("Workspace skills in the chat's skills menu", () => {
	test("are listed under Workspace in every catalog of the workspace", async ({
		chat,
		openArticle,
		openOtherCatalog,
	}) => {
		await test.step("a catalog with a skill of its own", async () => {
			await openArticle();
			await chat.open();
			const picker = await chat.openSkillsMenu();

			await expect(picker.catalogGroupItem(CATALOG_SKILL.title)).toBeVisible();
			await expect(picker.workspaceGroupNode(TOOLS.skill.id)).toBeVisible();
			await picker.assertSelectable(TOOLS.skill.id);
			// A section only groups skills and starts closed; an empty article is no skill to attach.
			await picker.assertFolder(TOOLS.skillSection.id, false);
			await expect(picker.node(TOOLS.nestedSkill.id)).toHaveCount(0);
			await picker.assertInactive(TOOLS.emptySkill.id);
		});

		await test.step("a catalog without skills", async () => {
			await openOtherCatalog();
			await chat.open();
			const picker = await chat.openSkillsMenu();

			await expect(picker.catalogGroupItem(CATALOG_SKILL.title)).toHaveCount(0);
			await expect(picker.workspaceGroupNode(TOOLS.skill.id)).toBeVisible();
			await picker.assertSelectable(TOOLS.skill.id);
		});
	});
});

test.describe("A workspace skill attached by hand", () => {
	test("goes to the agent whole, not the catalog skill of the same title", async ({ chat, model, openArticle }) => {
		const request = "Rewrite the introduction";
		await openArticle();
		await chat.open();
		await chat.attachWorkspaceSkill(TOOLS.skill.id, TOOLS.skill.title);

		await chat.send(request);
		await expect.poll(() => model.turns().length, { message: "requests to the model" }).toBeGreaterThan(0);
		const turn = model.turns()[0]!;

		await test.step("the message carries the workspace skill's text after the attached-skill preamble", async () => {
			expect(turn.user).toContain(ATTACHED_SKILL);
			expect(turn.user).toContain(`- @skills/${TOOLS.skill.title}: ${SKILL.description}`);
			expect(turn.user).toContain(SKILL.instruction);
			expect(turn.user.indexOf(ATTACHED_SKILL)).toBeLessThan(turn.user.indexOf(SKILL.instruction));
			expect(turn.user).toContain(request);
			expect(turn.user).not.toContain(CATALOG_SKILL.instruction);
		});

		await test.step("the system prompt lists both skills of that title, each at its own address", async () => {
			const section = turn.system.slice(turn.system.indexOf(WORKSPACE_SKILLS));
			expect(section.split("\n")[0]).toContain(WORKSPACE_ALIAS_RULE);
			expect(section.split("\n")[1]).toBe(`- @workspace/@skills/${TOOLS.skill.title}: ${SKILL.description}`);
			expect(turn.system).toContain(`- ${ARTICLES}/@skills/${CATALOG_SKILL.title}: ${CATALOG_SKILL.description}`);
		});

		await test.step("the chat sent the skill with the id of its article", async () => {
			expect(await chat.sentMessages()).toEqual([
				expect.objectContaining({
					content: request,
					useSkill: TOOLS.skill.title,
					useSkillWorkspaceId: TOOLS.skill.id,
				}),
			]);
		});
	});

	test("opens in the tools catalog from its tag", async ({ sharedPage, chat, editor, openArticle }) => {
		await openArticle();
		await chat.open();
		await chat.attachWorkspaceSkill(TOOLS.skill.id, TOOLS.skill.title);

		const target = await toolLink(sharedPage, "skill", TOOLS.skill.id);
		await chat.skillTag(TOOLS.skill.title).click();
		await expect(sharedPage).toHaveURL((current) => current.pathname === target);
		await expect(editor.body.getByText(SKILL.instruction, { exact: true })).toBeVisible();
	});
});

test.describe("A link to a workspace skill in the agent's answer", () => {
	test("opens the skill in the tools catalog", async ({ sharedPage, chat, editor, model, openArticle }) => {
		model.answer(`Use the [${TOOLS.skill.title}](<@workspace/@skills/${TOOLS.skill.title}>) skill.`);
		await openArticle();
		await chat.open();
		await chat.send("Which skill fits the introduction?");

		const target = await toolLink(sharedPage, "skill", TOOLS.skill.id);
		await chat.answerLink(TOOLS.skill.title).click();
		await expect(sharedPage).toHaveURL((current) => current.pathname === target);
		await expect(editor.body.getByText(SKILL.instruction, { exact: true })).toBeVisible();
	});
});

test.describe("Skills panel in an ordinary catalog", () => {
	test("shows the workspace skills read-only, and opens one in the tools catalog", async ({
		sharedPage,
		chat,
		editor,
		skillsPanel,
		openArticle,
	}) => {
		await openArticle();
		await chat.open();
		const picker = await chat.openSkillsMenu();
		await picker.manage.click();
		await expect(skillsPanel.panel).toBeVisible();

		// The catalog's own skills are created here; the workspace ones are managed in the tools catalog.
		await expect(skillsPanel.createButton).toBeVisible();
		await skillsPanel.switchTo("workspace");
		await expect(skillsPanel.tree).toBeVisible();
		await expect(skillsPanel.createButton).toHaveCount(0);
		await expect(skillsPanel.node(TOOLS.skill.id)).toHaveAccessibleName(TOOLS.skill.title);
		// The row says when the skill is used: its description opens the text under the title.
		await expect(skillsPanel.node(TOOLS.skill.id)).toHaveAccessibleDescription(
			new RegExp(`^${escapeRegExp(SKILL.description)}`),
		);

		await skillsPanel.switchTo("catalog");
		await expect(skillsPanel.createButton).toBeVisible();
		await expect(skillsPanel.node(TOOLS.skill.id)).toHaveCount(0);

		await skillsPanel.switchTo("workspace");
		const target = await toolLink(sharedPage, "skill", TOOLS.skill.id);
		await skillsPanel.open(TOOLS.skill.id);
		await expect(sharedPage).toHaveURL((current) => current.pathname === target);
		await expect(editor.body.getByText(SKILL.instruction, { exact: true })).toBeVisible();
	});
});

test.describe("Skills group of the tools catalog", () => {
	test("cannot be dragged, renamed or deleted", async ({ sharedPage, catalogPage }) => {
		const { catalog } = await toolsLinks(sharedPage);
		await catalogPage.goto(catalog);

		const group = navItem(sharedPage, "Skills");
		await expect(group).toBeVisible();
		await expect(group).not.toHaveAttribute("aria-roledescription", "draggable");
		// A group has no actions: it offers only its row's plus, a place for a new skill.
		await group.hover();
		await expect(addSubArticleButton(sharedPage, "Skills")).toBeVisible();
		await expect(articleActionsButton(sharedPage, "Skills")).toHaveCount(0);
		await expect(group.getByRole("button", { name: "Delete" })).toHaveCount(0);
	});

	test.describe("in the Russian interface", () => {
		test.afterEach(async ({ sharedPage }) => {
			await switchUiLanguage(sharedPage, "English");
		});

		// In English the group is "Skills", which is also what its article is titled: only another language tells them apart.
		test("is named in that language", async ({ sharedPage, catalogPage }) => {
			const { catalog } = await toolsLinks(sharedPage);
			// The navigation names itself in the interface language too, so the rows are found by their own names.
			const row = (name: string) => sharedPage.getByRole("navigation").getByRole("button", { name, exact: true });

			await switchUiLanguage(sharedPage, "Русский");
			await catalogPage.goto(catalog);
			await expect(row("Скиллы")).toBeVisible();
			await expect(row("Skills")).toHaveCount(0);
		});
	});
});
