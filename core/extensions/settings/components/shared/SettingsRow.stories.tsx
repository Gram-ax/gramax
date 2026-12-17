import type { Meta, StoryObj } from "@storybook/react-vite";
import { Input } from "@ui-kit/Input";
import { Switch } from "@ui-kit/Switch";
import { SettingsGroup } from "./SettingsGroup";
import { SettingsRow, type SettingsRowProps } from "./SettingsRow";

const label = (text: string) => <span className="text-sm font-medium text-primary-fg">{text}</span>;

const meta = {
	title: "core/extensions/settings/components/shared/SettingsRow",
	component: SettingsRow,
	parameters: { layout: "padded" },
	decorators: [
		(Story) => (
			<div className="settings-content max-w-2xl px-3">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SettingsRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const stacked: SettingsRowProps = {
	settingId: "title",
	label: label("Название каталога"),
	description: "Отображается в списке каталогов, на карточке и в интерфейсе редактора.",
	control: <Input defaultValue="Gramax Board" />,
};

const inlineSwitch: SettingsRowProps = {
	settingId: "lfs.auto",
	layout: "inline",
	label: label("Хранить новые вложения в LFS"),
	description: "Изображения, видео и файлы, которые вы добавляете в статьи, будут сохраняться в Git LFS",
	control: <Switch defaultChecked size="sm" />,
};

export const Stacked: Story = { args: stacked };

export const InlineSwitch: Story = { args: inlineSwitch };

export const LongTextInline: Story = {
	args: {
		settingId: "docroot",
		layout: "inline",
		controlWidth: "field",
		label: label("Поддиректория с очень длинным названием, которое переносится на вторую строку"),
		description:
			"Путь до директории, где будет храниться вся документация в репозитории. По умолчанию — корневая папка репозитория. При указании все статьи будут перемещены в новую папку при сохранении.",
		control: <Input defaultValue="docs" />,
	},
};

export const InGroup: Story = {
	args: stacked,
	render: () => (
		<SettingsGroup
			description="Несколько версий каталога на основе веток или тегов Git с переключением между ними."
			title="Версионирование"
		>
			<SettingsRow {...stacked} />
			<SettingsRow {...inlineSwitch} />
		</SettingsGroup>
	),
};
