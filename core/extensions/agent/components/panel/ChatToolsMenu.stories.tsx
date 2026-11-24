import { ChatToolsMenu } from "@ext/agent/components/panel/ChatToolsMenu";
import type { SelectedSkill } from "@ext/agent/components/types/chat";
import { CATALOG_SKILLS, CHAT_CATALOG, TOOLS_OFF, toolsReady, WORKSPACE_SKILLS, withChatServer } from "@sb/agentChat";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { userEvent, within } from "storybook/test";

const openSkillsMenu = async (canvasElement: HTMLElement) => {
	const page = within(canvasElement.ownerDocument.body);
	await userEvent.click(within(canvasElement).getByRole("button"));
	const skills = await page.findByRole("menuitem", { name: /Скиллы|Skills/ });
	skills.focus();
	await userEvent.keyboard("{ArrowRight}");
};

/**
 * The «+» menu under the chat input, opened on its Skills submenu. In a workspace with shared materials the
 * submenu groups the skills of the catalog and of the workspace; in an ordinary workspace it is one list.
 */
const meta = {
	title: "core/extensions/agent/panel/ChatToolsMenu",
	component: ChatToolsMenu,
	parameters: { layout: "fullscreen" },
	args: { catalogName: CHAT_CATALOG, selectedSkill: null, onSkillChange: () => {}, onFileChange: () => {} },
	render: (args) => <SkillsMenu selected={args.selectedSkill} />,
	play: ({ canvasElement }) => openSkillsMenu(canvasElement),
} satisfies Meta<typeof ChatToolsMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The menu opens upwards from the bottom of the chat, so the story leaves it room above. */
const SkillsMenu = ({ selected }: { selected: SelectedSkill | null }) => {
	const [skill, setSkill] = useState(selected);

	return (
		<div className="flex h-[32rem] w-[40rem] flex-col justify-end gap-2 p-6">
			<span className="text-xs text-muted">{skill ? `Подключен: ${skill.name}` : "Скилл не подключен"}</span>
			<ChatToolsMenu
				catalogName={CHAT_CATALOG}
				onFileChange={() => {}}
				onSkillChange={setSkill}
				selectedSkill={skill}
			/>
		</div>
	);
};

export const CatalogAndWorkspace: Story = {
	name: "GES: каталог и пространство",
	decorators: [
		withChatServer({ tools: toolsReady(), workspaceSkills: WORKSPACE_SKILLS, catalogSkills: CATALOG_SKILLS }),
	],
};

export const WorkspaceOnly: Story = {
	name: "GES: в каталоге скиллов нет",
	decorators: [withChatServer({ tools: toolsReady(), workspaceSkills: WORKSPACE_SKILLS })],
};

export const NoSkillsAnywhere: Story = {
	name: "GES: скиллов нет нигде",
	decorators: [withChatServer({ tools: toolsReady() })],
};

export const SharedMaterialsFailed: Story = {
	name: "GES: общие материалы не загрузились",
	decorators: [
		withChatServer({
			tools: toolsReady({
				status: "error",
				onDisk: false,
				error: { kind: "clone", message: "Нет связи с сервером", seq: 1, code: "network" },
			}),
			catalogSkills: CATALOG_SKILLS,
		}),
	],
	// The app tells of the failure in a dialog first; the menu is what the user finds after closing it.
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		await userEvent.click(await page.findByRole("button", { name: /Закрыть|Close/ }));
		await openSkillsMenu(canvasElement);
	},
};

export const OrdinaryWorkspace: Story = {
	name: "Обычное пространство",
	decorators: [withChatServer({ tools: TOOLS_OFF, catalogSkills: CATALOG_SKILLS })],
};
