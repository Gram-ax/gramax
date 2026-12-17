import type { PageProps } from "@components/Pages/models/Pages";
import catalogSubject from "@core/Operations/catalogSubject";
import type { OperationEvent, OperationState } from "@core/Operations/Operation";
import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import Workspace from "@core-ui/ContextServices/Workspace";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type { PublishProgress } from "@ext/git/core/GitPublish/logic/PublishProgress";
import { PublishFooter, type PublishFooterProps } from "@ext/git/core/GitPublish/PublishPanel/components/PublishFooter";
import { PUBLISH_COMPLETED_HOLD_MS } from "@ext/git/core/GitPublish/PublishPanel/components/usePublishActionState";
import { PublishProgressDelayContext } from "@ext/git/core/GitPublish/useIsLongPublish";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { CATALOG_NAME } from "@sb/harness";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { PANEL_DEFAULT_WIDTH } from "@ui-kit/FloatingPanel/constants";
import { GlassPanel } from "@ui-kit/GlassPanel";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useCallback, useEffect, useRef, useState } from "react";

const WORKSPACE_PATH = "/workspaces/docs";
const SOURCE_NAME = "gitlab.example.com";

const PAGE_PROPS = {
	context: { workspace: { current: WORKSPACE_PATH, workspaces: [{ path: WORKSPACE_PATH, name: "Docs" }] } },
} as PageProps;

/** One object per run: the provider writes `data` to the store on every new reference. */
const CATALOG_PROPS = { name: CATALOG_NAME, sourceName: SOURCE_NAME } as ClientCatalogProps;

/** A valid source of the catalog: without one the footer offers to connect a storage instead of publishing. */
const SOURCES: GitSourceData[] = [
	{
		sourceType: SourceType.gitLab,
		domain: SOURCE_NAME,
		token: "storybook",
		userName: "Docs Writer",
		userEmail: "writer@example.com",
	},
];

const apiUrlCreator = new ApiUrlCreator("", CATALOG_NAME);

const withPublishContext: Decorator = (Story) => (
	<Workspace.Init pageProps={PAGE_PROPS}>
		<ApiUrlCreatorStoreProvider value={apiUrlCreator}>
			<SourceDataService.Provider value={SOURCES}>
				<CatalogStoreProvider data={CATALOG_PROPS}>
					<Story />
				</CatalogStoreProvider>
			</SourceDataService.Provider>
		</ApiUrlCreatorStoreProvider>
	</Workspace.Init>
);

/**
 * The surface and the wrappers `FloatingPanel`, `PublishPanel` and `PublishPanelContent` put around the footer.
 * A story that shows something else than the footer opts out with `parameters.outsidePanel`.
 */
const withPanelBottom: Decorator = (Story, { parameters }) =>
	parameters.outsidePanel ? (
		<Story />
	) : (
		<GlassPanel style={{ width: PANEL_DEFAULT_WIDTH }}>
			<ComponentVariantProvider variant="glass">
				<div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
					<Story />
				</div>
			</ComponentVariantProvider>
		</GlassPanel>
	);

/** What the stubbed `operations/watch` tells: the operations it starts with, and whatever a story shows it later. */
type OperationsFeed = {
	cancel: () => Response;
	onCancel: (listener: () => void) => () => void;
	open: (signal?: AbortSignal | null) => Response;
	show: (operations: OperationState[]) => void;
};

const operationsFeed = (initial: OperationState[]): OperationsFeed => {
	let operations = initial;
	const streams = new Set<(shown: OperationState[]) => void>();
	const cancellationListeners = new Set<() => void>();

	return {
		cancel() {
			operations = operations.map((operation) =>
				operation.status === "running"
					? { ...operation, status: "cancelled", cancellable: false, seq: operation.seq + 1 }
					: operation,
			);
			for (const send of streams) send(operations);
			for (const listener of cancellationListeners) listener();
			return Response.json(true);
		},
		onCancel(listener) {
			cancellationListeners.add(listener);
			return () => cancellationListeners.delete(listener);
		},
		show(shown) {
			operations = shown;
			for (const send of streams) send(shown);
		},
		// Left open, like the real one: a stream that ends makes the store reconnect every two seconds.
		open(signal) {
			const stream = new ReadableStream<Uint8Array>({
				start(controller) {
					const send = (shown: OperationState[]) => {
						const event: OperationEvent = { type: "snapshot", operations: shown };
						controller.enqueue(new TextEncoder().encode(`${JSON.stringify(event)}\n`));
					};
					const close = () => {
						streams.delete(send);
						controller.error(signal.reason);
					};

					send(operations);
					streams.add(send);
					signal?.addEventListener("abort", close, { once: true });
				},
			});
			return new Response(stream, { headers: { "content-type": "application/x-ndjson" } });
		},
	};
};

/**
 * Storybook has no server, so `operations/watch` is stubbed. Patched during render, not in an
 * effect: child effects run before the decorator's, and the store would open the stream first.
 */
const withOperationsFeed = (feed: OperationsFeed): Decorator => {
	return (Story) => {
		const original = useRef(window.fetch).current;
		window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
			const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
			if (url.includes("operations/watch")) return Promise.resolve(feed.open(init?.signal));
			if (url.includes("operations/cancel")) return Promise.resolve(feed.cancel());
			return original(input, init);
		}) as typeof window.fetch;

		useEffect(() => {
			return () => {
				window.fetch = original;
			};
		}, [original]);

		return <Story />;
	};
};

const withOperations = (operations: OperationState[]): Decorator => withOperationsFeed(operationsFeed(operations));

const withImmediateProgress: Decorator = (Story) => (
	<PublishProgressDelayContext.Provider value={0}>
		<Story />
	</PublishProgressDelayContext.Provider>
);

const withCompleteOnMount = (feed: OperationsFeed, progress: PublishProgress): Decorator => {
	return (Story) => {
		useEffect(() => {
			feed.show([publishAt(progress)]);
			const timer = window.setTimeout(() => {
				feed.show([{ ...publishAt(progress), status: "done", cancellable: false, seq: 2 }]);
			}, 100);
			return () => window.clearTimeout(timer);
		}, []);
		return <Story />;
	};
};

const publishAt = (progress: PublishProgress): OperationState<PublishProgress> => ({
	id: "publish-1",
	kind: "publish",
	subject: catalogSubject(WORKSPACE_PATH, CATALOG_NAME),
	status: "running",
	progress,
	seq: 1,
	cancellable: true,
	error: null,
});

type PushData = PublishProgress["data"];

const push = (phase: PushData["phase"], counts: Partial<PushData> = {}): PublishProgress => ({
	type: "push",
	data: {
		id: 1,
		phase,
		objectsHandled: 0,
		totalObjects: 0,
		bytes: 0,
		uploadSpeedBytes: 0,
		sentBytes: 0,
		totalBytes: 0,
		...counts,
	},
});

const lfsUpload = push("lfs", {
	objectsHandled: 3,
	totalObjects: 5,
	bytes: 13_002_342,
	sentBytes: 13_002_342,
	totalBytes: 50_331_648,
	uploadSpeedBytes: 2_202_010,
});

const negotiating = push("negotiating");
const buildingPack = push("buildingPack", { objectsHandled: 120, totalObjects: 340 });
const uploadCounts = {
	objectsHandled: 80,
	totalObjects: 340,
	bytes: 6_501_171,
	sentBytes: 6_501_171,
	totalBytes: 15_518_925,
	uploadSpeedBytes: 1_887_437,
};
const uploading = push("uploading", uploadCounts);
const uploadingStart = push("uploading", { totalObjects: 340, totalBytes: 15_518_925 });
const remoteMessages = push("remoteMessages");

const meta = {
	title: "core/extensions/git/core/GitPublish/PublishPanel/PublishFooter",
	component: PublishFooter,
	decorators: [withPanelBottom, withPublishContext],
} satisfies Meta<typeof PublishFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

const noop = () => {};

const idle = {
	// The message `formatComment` offers for three selected files.
	message: "Update 3 files\n\n - docs/install.md\n - docs/update.md\n - docs/faq.md",
	fileCount: 3,
	totalBytes: Math.round(14.8 * 1024 * 1024),
	isPublishing: false,
	isInputDisabled: false,
	isPublishDisabled: false,
	isProtectedBranch: false,
	hasGitConflicts: false,
	onMessageChange: noop,
	onPublish: noop,
};

const publishing = { ...idle, isPublishing: true, isInputDisabled: true, isPublishDisabled: true };

const INTERACTIVE_TOTAL_BYTES = Math.round(14.8 * 1024 * 1024);
const INTERACTIVE_SPEED_BYTES = Math.round(1.8 * 1024 * 1024);
const INTERACTIVE_PROGRESS_STEP = 2;
const INTERACTIVE_PROGRESS_INTERVAL_MS = 120;

const InteractivePublishFooter = ({ feed, ...props }: PublishFooterProps & { feed: OperationsFeed }) => {
	const [isPublishing, setIsPublishing] = useState(false);
	const interval = useRef<number | null>(null);
	const completionTimer = useRef<number | null>(null);

	const stopTimers = useCallback(() => {
		if (interval.current !== null) window.clearInterval(interval.current);
		if (completionTimer.current !== null) window.clearTimeout(completionTimer.current);
		interval.current = null;
		completionTimer.current = null;
	}, []);

	const reset = useCallback(() => {
		stopTimers();
		feed.show([]);
		setIsPublishing(false);
	}, [feed, stopTimers]);

	useEffect(() => {
		const unsubscribe = feed.onCancel(() => {
			stopTimers();
			setIsPublishing(false);
		});
		return () => {
			unsubscribe();
			reset();
		};
	}, [feed, reset, stopTimers]);

	const start = useCallback(() => {
		stopTimers();
		setIsPublishing(true);

		let percent = 0;
		let seq = 1;
		const showProgress = () => {
			const bytes = Math.round((INTERACTIVE_TOTAL_BYTES * percent) / 100);
			feed.show([
				{
					...publishAt(
						push("uploading", {
							objectsHandled: percent,
							totalObjects: 100,
							bytes,
							sentBytes: bytes,
							totalBytes: INTERACTIVE_TOTAL_BYTES,
							uploadSpeedBytes: INTERACTIVE_SPEED_BYTES,
						}),
					),
					seq,
				},
			]);
			seq += 1;
		};

		showProgress();
		interval.current = window.setInterval(() => {
			percent = Math.min(100, percent + INTERACTIVE_PROGRESS_STEP);
			showProgress();

			if (percent < 100) return;

			stopTimers();
			setIsPublishing(false);
			feed.show([
				{ ...publishAt(push("uploading", { objectsHandled: 100, totalObjects: 100 })), status: "done", seq },
			]);
			completionTimer.current = window.setTimeout(reset, PUBLISH_COMPLETED_HOLD_MS);
		}, INTERACTIVE_PROGRESS_INTERVAL_MS);
	}, [feed, reset, stopTimers]);

	return (
		<PublishFooter
			{...props}
			isInputDisabled={isPublishing}
			isPublishDisabled={isPublishing}
			isPublishing={isPublishing}
			onPublish={start}
		/>
	);
};

const interactiveFeed = operationsFeed([]);

/** Click through the complete lifecycle: publish, live progress, cancel, cancelled hold, and idle. */
export const InteractiveLifecycle: Story = {
	decorators: [withOperationsFeed(interactiveFeed)],
	args: idle,
	render: (args) => <InteractivePublishFooter {...args} feed={interactiveFeed} />,
};

/** No publish is going: the full-width black action. */
export const Idle: Story = {
	decorators: [withOperations([])],
	args: idle,
};

/** The publish started before the operation reported its first progress event. */
export const Started: Story = {
	decorators: [withOperations([])],
	args: publishing,
};

/** LFS objects go before the push: the percent counts their bytes. */
export const LfsUpload: Story = {
	decorators: [withOperations([publishAt(lfsUpload)])],
	args: publishing,
};

/** Negotiation occupies its own point on the overall publication timeline. */
export const Negotiating: Story = {
	decorators: [withOperations([publishAt(negotiating)])],
	args: publishing,
};

/** Packing advances through its own range even though it has no transfer speed. */
export const BuildingPack: Story = {
	decorators: [withOperations([publishAt(buildingPack)])],
	args: publishing,
};

/** The upload advances through the main transfer range with its speed and byte count. */
export const Uploading: Story = {
	decorators: [withImmediateProgress, withOperations([publishAt(uploading)])],
	args: publishing,
};

/** The first upload event starts at the beginning of the transfer range, before speed is known. */
export const UploadingStart: Story = {
	decorators: [withImmediateProgress, withOperations([publishAt(uploadingStart)])],
	args: publishing,
};

export const CompletedFast: Story = {
	decorators: [withOperations([{ ...publishAt(uploading), status: "done", cancellable: false, seq: 2 }])],
	args: publishing,
};

const completedFeed = operationsFeed([publishAt(uploading)]);

export const Completed: Story = {
	decorators: [
		withImmediateProgress,
		withOperationsFeed(completedFeed),
		withCompleteOnMount(completedFeed, uploading),
	],
	args: publishing,
};

/** The storage response is the final range before completion, even without byte metrics. */
export const RemoteMessages: Story = {
	decorators: [withOperations([publishAt(remoteMessages)])],
	args: publishing,
};

/** A publish found going after a window reload: this panel did not start it, and the indicator replaces the button all the same. */
export const RevivedAfterReload: Story = {
	decorators: [withOperations([publishAt(uploading)])],
	args: idle,
};
