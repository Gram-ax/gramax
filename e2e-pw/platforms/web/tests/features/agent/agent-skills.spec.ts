import { expect } from "@playwright/test";
import { AGENT_TEST_ARTICLE_TITLE, agentTest, agentTestOptions, openAgentChat, openAgentSkills } from "./agent.fixture";

agentTest.use(agentTestOptions);

import { CATALOG_REINDEX } from "@utils/budgets";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { getAgentSkillContentByName } from "./mocks/catalogAssertions";
import { installAgentLlmRouteMock, type PlannedCall, uninstallAgentLlmRouteMock } from "./mocks/llmRouteMock";
import { getFailedToolErrors, getInvokedToolNames, getSuccessfulToolNames } from "./mocks/sessionAssertions";

const CATALOG = "agent-test";
const SKILL_NAME = "E2E Test Skill";
const SKILL_BODY = "E2E skill description.\n\n## Rule\n\nAlways greet.";

const plannedCalls: PlannedCall[] = [
	{ name: "read_catalog_item", args: { catalogName: CATALOG, itemPath: `@skills/${SKILL_NAME}` } },
];

agentTest.beforeEach(async ({ agentPage }) => {
	await installAgentLlmRouteMock(agentPage, plannedCalls);
});

agentTest.afterEach(async ({ agentPage }) => {
	await uninstallAgentLlmRouteMock(agentPage);
});

agentTest("creates skill in UI and agent reads it via read_catalog_item", async ({ agentPage, catalogPage }) => {
	await expect(agentPage.getByTestId("article-scroll-container")).toBeVisible();

	await openAgentSkills(agentPage);
	await agentPage.getByTestId("create-agent-skill").click();

	const editor = agentPage.locator('[data-qa="article-editor"]');
	await expect(editor).toBeVisible();
	await editor.locator(".ProseMirror p").first().click();
	await agentPage.keyboard.insertText(SKILL_NAME);
	await agentPage.keyboard.press("Enter");
	await agentPage.keyboard.insertText(SKILL_BODY);
	await agentPage.keyboard.press("Escape");

	// Редактор навыков (SmallEditor) владеет несохранённой работой так же, как редактор статьи,
	// поэтому здесь есть и точка несохранённого, и настоящий forceSave. Ждём то, что видит
	// пользователь, и только потом форсируем запись — раньше на этом месте стоял оптиональный
	// вызов, который молча ничего не делал, и тест ждал запись вслепую.
	await expect(agentPage.getByTestId("save-status")).toHaveAttribute("data-state", "saving");
	await new ArticleEditorPom(catalogPage).forceSave();
	await expect(agentPage.getByTestId("save-status")).toHaveAttribute("data-state", "saved");

	const skillItem = agentPage.getByTestId("agent-skill-row").filter({ hasText: SKILL_NAME });
	await expect(skillItem).toBeVisible();
	await skillItem.click();
	await expect(editor.locator(".ProseMirror")).toContainText("Always greet");

	await agentPage.locator("[data-qa^='catalog-navigation-']", { hasText: AGENT_TEST_ARTICLE_TITLE }).click();
	await expect(agentPage.getByTestId("article-scroll-container")).toBeVisible();

	await openAgentChat(agentPage);
	const chat = agentPage.locator('[data-floating-panel-id="agent-chat"]');
	await expect(chat).toBeVisible();
	const input = chat.getByRole("textbox");
	await input.fill("read the e2e skill");
	await input.press("Enter");

	await expect
		.poll(async () => getSuccessfulToolNames(agentPage).then((names) => names.includes("read_catalog_item")))
		.toBe(true);

	expect(await getFailedToolErrors(agentPage)).toEqual([]);
	expect(await getInvokedToolNames(agentPage)).toContain("read_catalog_item");
});

agentTest("input typed right before leaving the skill editor is not lost", async ({ agentPage }) => {
	const LATE_EDIT = "Never lose this line";
	const NAME = "E2E Unmount Flush";

	await expect(agentPage.getByTestId("article-scroll-container")).toBeVisible();

	await openAgentSkills(agentPage);
	await agentPage.getByRole("button", { name: "New skill", exact: true }).click();

	const editor = agentPage.locator('[data-qa="article-editor"]');
	await expect(editor).toBeVisible();
	await editor.locator(".ProseMirror p").first().click();
	await agentPage.keyboard.insertText(NAME);
	await agentPage.keyboard.press("Enter");
	await agentPage.keyboard.insertText(LATE_EDIT);

	// Предмет теста — окно debounce. Уходим в статью, пока правка ещё не записана: до того как
	// редактор навыков получил владение, невыстреливший debounce на размонтировании отменялся, и
	// эта строка пропадала молча. Точка несохранённого подтверждает, что окно действительно
	// открыто, — иначе тест был бы вакуумным и прошёл бы на любом поведении.
	await expect(agentPage.getByTestId("save-status")).toHaveAttribute("data-state", "saving");
	await agentPage
		.getByRole("navigation", { name: "Catalog navigation" })
		.getByRole("button", { name: AGENT_TEST_ARTICLE_TITLE, exact: true })
		.click();
	await expect(editor).toContainText(AGENT_TEST_ARTICLE_TITLE);
	await expect(editor).not.toContainText(LATE_EDIT);

	await expect
		.poll(async () => (await getAgentSkillContentByName(agentPage, CATALOG, NAME)) ?? "", {
			timeout: CATALOG_REINDEX,
		})
		.toContain(LATE_EDIT);
});
