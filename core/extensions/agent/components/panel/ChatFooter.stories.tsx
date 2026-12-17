import type { AttachFiles } from "@ext/agent/components/hooks/useAttachFiles";
import { ChatFooter } from "@ext/agent/components/panel/ChatFooter";
import { setAgentChatHealthcheck } from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { setChatState } from "@ext/agent/components/store/ChatStore";
import type { SelectedSkill } from "@ext/agent/components/types/chat";
import type { AiAgentModel } from "@ext/agent/llm";
import { CATALOG_SKILLS, CHAT_CATALOG, TOOLS_OFF, toolsReady, WORKSPACE_SKILLS, withChatServer } from "@sb/agentChat";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";

/** The bottom of the chat panel whole: the input, the «+» menu, the tag of the attached skill, the model and Send. */
/** The panel around the footer owns file drops; the stories attach nothing. */
const NO_ATTACH: AttachFiles = {
	attachFiles: () => Promise.resolve([]),
	detachFile: () => {},
	dropAttachment: () => {},
	restoreAttachment: () => {},
	deleteAttachmentFile: () => {},
	isAttaching: () => false,
	fileError: null,
	setFileError: () => {},
};

const meta = {
	title: "core/extensions/agent/panel/ChatFooter",
	component: ChatFooter,
	parameters: { layout: "centered" },
	args: { attach: NO_ATTACH },
} satisfies Meta<typeof ChatFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

const model = (name: string, title: string): AiAgentModel => ({
	id: name,
	name,
	title,
	type: "anthropic",
	protocol: "anthropic-messages",
	reasoningPick: { available: false },
});

const MODELS = [model("claude-sonnet-5-5", "Claude Sonnet 5.5"), model("claude-haiku-5-5", "Claude Haiku 5.5")];

type Chat = { draft?: string; skill?: SelectedSkill; sending?: boolean };

/** The footer reads the chat's stores; set during render, so its first paint already shows the state. */
const withChat =
	({ draft = "", skill, sending = false }: Chat): Decorator =>
	(Story) => {
		setAgentChatHealthcheck({ status: "available", models: MODELS, modelPickAvailable: true });
		setChatState({
			activeSessionId: "session",
			catalogName: CHAT_CATALOG,
			draft,
			selectedSkill: skill ?? null,
			isSending: sending,
			onDraftChange: (value) => setChatState({ draft: value }),
			onSkillChange: (selectedSkill) => setChatState({ selectedSkill }),
			onCancel: sending ? () => setChatState({ isSending: false }) : null,
		});

		return (
			<div className="w-[26rem] rounded-2xl bg-secondary-bg pt-2">
				<Story />
			</div>
		);
	};

const ges = withChatServer({ tools: toolsReady(), workspaceSkills: WORKSPACE_SKILLS, catalogSkills: CATALOG_SKILLS });

export const Empty: Story = {
	name: "Пустое поле",
	decorators: [withChat({}), ges],
};

export const WorkspaceSkillAttached: Story = {
	name: "Подключен скилл пространства",
	decorators: [
		withChat({ draft: "Перепиши введение", skill: { name: "Стиль компании", workspaceId: "style" } }),
		ges,
	],
};

export const CatalogSkillAttached: Story = {
	name: "Подключен скилл каталога",
	decorators: [withChat({ draft: "Напиши заметку о релизе 6.4", skill: { name: "Заметка о релизе" } }), ges],
};

export const LongSkillName: Story = {
	name: "Длинное название скилла",
	decorators: [
		withChat({
			draft: "Проверь статью",
			skill: { name: "Правила оформления примеров кода и снимков экрана в документации", workspaceId: "code" },
		}),
		ges,
	],
};

export const Sending: Story = {
	name: "Сообщение отправляется",
	decorators: [withChat({ skill: { name: "Стиль компании", workspaceId: "style" }, sending: true }), ges],
};

export const OrdinaryWorkspace: Story = {
	name: "Обычное пространство",
	decorators: [
		withChat({ draft: "Напиши заметку о релизе 6.4", skill: { name: "Заметка о релизе" } }),
		withChatServer({ tools: TOOLS_OFF, catalogSkills: CATALOG_SKILLS }),
	],
};
