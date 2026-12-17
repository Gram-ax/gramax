import CardStateFooter from "@components/HomePage/CardParts/CardStateFooter";
import type { CardState } from "@components/HomePage/CardParts/getCardState";
import Style from "@components/HomePage/Cards/model/Style";
import CardView from "@components/HomePage/CardView";
import type { CatalogLogo } from "@core-ui/ContextServices/CatalogLogoService/catalogLogoHooks";
import type { RemoteProgressPercentage } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { catalogLink, withHomePage } from "@sb/homePage";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { userEvent, within } from "storybook/test";

const links = {
	ready: catalogLink("user-guide", {
		title: "Руководство пользователя",
		description: "Как установить, настроить и обновить продукт",
		style: Style.blue,
	}),
	changes: catalogLink("api", {
		title: "API платёжного шлюза",
		description: "Методы, коды ответов и примеры запросов",
	}),
	unpublished: catalogLink("release-notes", {
		title: "Что нового",
		description: "Заметки о выпусках",
		status: "unpublished",
	}),
	broken: catalogLink("onboarding", {
		title: "Онбординг сотрудников",
		description: "Первая неделя в команде",
		status: "broken",
	}),
	notLoaded: catalogLink("security", {
		title: "Политика безопасности",
		description: "Доступы, пароли, работа с данными",
		status: "not-loaded",
	}),
	opening: catalogLink("architecture", { title: "Архитектура", description: "Сервисы и их связи" }),
	cloning: catalogLink("support", {
		title: "База знаний поддержки",
		description: "Ответы на частые вопросы",
		status: "cloning",
	}),
	spaceCloning: catalogLink("sales", {
		title: "Материалы для продаж",
		description: "Презентации и кейсы",
		status: "space-cloning",
	}),
	waitingServer: catalogLink("integrations", {
		title: "Интеграции",
		description: "Вебхуки и внешние сервисы",
		status: "cloning",
	}),
	cloneFailed: catalogLink("legacy", {
		title: "Старая документация",
		description: "Версии 1.x",
		status: "clone-failed",
	}),
	cloneError: catalogLink("handbook", {
		title: "Справочник инженера",
		description: "Стандарты кода и ревью",
		status: "cloning",
	}),
} satisfies Record<string, CatalogLink>;

const logos: Partial<Record<keyof typeof links, CatalogLogo>> = {
	ready: { iconCode: "book-open" },
	changes: { emoji: "💳" },
	unpublished: { iconCode: "sparkles" },
	broken: { emoji: "🧭" },
	notLoaded: { iconCode: "shield" },
	opening: { iconCode: "network" },
};

const SYNC_COUNTS = {
	[links.changes.name]: { pull: 3, push: 1, changed: 2, hasChanges: true },
	[links.broken.name]: { pull: 0, push: 0, changed: 0, hasChanges: false },
};

const progressAt = (percentage: number): RemoteProgressPercentage => ({
	type: "chunkedTransfer",
	data: {
		id: 1,
		transfer: {
			type: "receivingObjects",
			data: { received: percentage * 43, indexed: percentage * 43, total: 4310 },
		},
		bytes: percentage * 420_000,
		downloadSpeedBytes: 2_100_000,
	},
	percentage,
	cancellable: true,
});

/** A clone the network dropped, in the pause before it runs again. */
const WAITING_SERVER: RemoteProgressPercentage = {
	type: "waiting-server",
	data: {},
	percentage: null,
	cancellable: true,
};

const noop = () => {};

type StateCardProps = {
	state: CardState;
	link: CatalogLink;
	logo?: CatalogLogo;
	progress?: RemoteProgressPercentage;
};

/** The card as `Card` puts it together, without the hooks that read its state from the app. */
const StateCard = ({ state, link, logo, progress = null }: StateCardProps) => (
	<CardView
		footer={
			<CardStateFooter
				canManageClone
				isCancel={false}
				link={link}
				onCloneClick={noop}
				onRemoveFailedClone={noop}
				onRetryStarted={noop}
				operationId="clone-1"
				progress={progress}
				setIsCancel={noop}
				state={state}
			/>
		}
		link={link}
		logo={logo}
		onCardClick={noop}
		onErrorClick={noop}
		state={state}
	/>
);

/** The width of a column of the home page at its widest. */
const Column = ({ children }: { children: ReactNode }) => <div className="w-[256px]">{children}</div>;

const meta = {
	title: "core/HomePage/CardView",
	decorators: [
		withHomePage(SYNC_COUNTS),
		(Story, { parameters }) =>
			parameters.layout === "fullscreen" ? (
				<Story />
			) : (
				<Column>
					<Story />
				</Column>
			),
	],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const noControls = { controls: { disable: true } };

export const Ready: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.ready} logo={logos.ready} state="ready" />,
};

export const ReadyWithChanges: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.changes} logo={logos.changes} state="ready" />,
};

export const Unpublished: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.unpublished} logo={logos.unpublished} state="unpublished" />,
};

export const Broken: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.broken} logo={logos.broken} state="broken" />,
};

export const NotLoaded: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.notLoaded} logo={logos.notLoaded} state="not-loaded" />,
};

export const Opening: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.opening} logo={logos.opening} state="opening" />,
};

export const Cloning: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.cloning} progress={progressAt(42)} state="cloning" />,
};

export const SpaceCloning: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.spaceCloning} progress={progressAt(17)} state="space-cloning" />,
};

export const WaitingForServer: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.waitingServer} progress={WAITING_SERVER} state="cloning" />,
};

export const CloneFailed: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.cloneFailed} state="clone-failed" />,
};

/** The clone failed: an error that is not the network's, or the network's after the automatic retries ran out. */
export const CloneError: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.cloneError} state="clone-error" />,
};

/** ⟳ re-runs the same clone by hand; its tooltip says so. */
export const CloneErrorRetryTooltip: Story = {
	parameters: noControls,
	render: () => <StateCard link={links.cloneError} state="clone-error" />,
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			await within(canvasElement).findByRole("button", { name: /Загрузить заново|Load again/i }),
		);
	},
};

/** The cards side by side, four columns as on the home page at its widest. */
export const AllStates: Story = {
	decorators: [
		(Story) => (
			<div className="mx-auto w-[1144px] max-w-full px-9 py-8">
				<Story />
			</div>
		),
	],
	parameters: { layout: "fullscreen", ...noControls },
	render: () => (
		<div className="grid grid-cols-4 gap-4 [&_[data-card]]:min-w-[188px]">
			<StateCard link={links.ready} logo={logos.ready} state="ready" />
			<StateCard link={links.changes} logo={logos.changes} state="ready" />
			<StateCard link={links.unpublished} logo={logos.unpublished} state="unpublished" />
			<StateCard link={links.broken} logo={logos.broken} state="broken" />
			<StateCard link={links.notLoaded} logo={logos.notLoaded} state="not-loaded" />
			<StateCard link={links.opening} logo={logos.opening} state="opening" />
			<StateCard link={links.cloning} progress={progressAt(42)} state="cloning" />
			<StateCard link={links.spaceCloning} progress={progressAt(17)} state="space-cloning" />
			<StateCard link={links.waitingServer} progress={WAITING_SERVER} state="cloning" />
			<StateCard link={links.cloneFailed} state="clone-failed" />
			<StateCard link={links.cloneError} state="clone-error" />
		</div>
	),
};
