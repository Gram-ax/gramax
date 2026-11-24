import { useRouter } from "@core/Api/useRouter";
import type { PageError, UnreadableArticle } from "@core/SitePresenter/types/ArticlePage";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { cn } from "@core-ui/utils/cn";
import { defaultRefreshPage } from "@core-ui/utils/initGlobalFuncs";
import ErrorDetails from "@ext/errorHandlers/client/components/ErrorDetails";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import {
	type PathnamePullStatus,
	usePathnamePullStatus,
} from "@ext/git/core/GitPathnameHandler/pull/logic/pathnamePull";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import { tCode, translateTemplate } from "@ext/localization/locale/translateTemplate";
import { Button } from "@ui-kit/Button";
import { Collapsible, CollapsibleButtonTrigger, CollapsibleContent } from "@ui-kit/Collapsible";
import { InlineCode } from "@ui-kit/InlineCode";
import { Loader } from "@ui-kit/Loader";
import {
	PageState,
	PageStateButtonGroup,
	PageStateDescription,
	PageStateFeatureIcon,
	PageStateTitle,
} from "@ui-kit/PageState";
import { type ComponentType, type ReactNode, useState } from "react";

/** The file around the failure. The line is marked by contrast, not colour: the claim is «look here». */
const Source = ({ source, line }: { source: UnreadableArticle["source"]; line: number }) => {
	const width = String(source[source.length - 1].number).length;

	return (
		<pre className="mt-2 max-w-full overflow-x-auto rounded-md bg-secondary-bg p-3 text-left text-xs leading-relaxed">
			{source.map((sourceLine) => {
				const isFailing = sourceLine.number === line;
				return (
					<div
						className={cn(
							"flex gap-3 whitespace-pre px-1",
							isFailing && "rounded-sm bg-primary-bg font-medium text-primary-fg",
						)}
						key={sourceLine.number}
					>
						<span className={cn("select-none", isFailing ? "text-primary-fg" : "text-muted")}>
							{String(sourceLine.number).padStart(width)}
						</span>
						<span>{sourceLine.text || " "}</span>
					</div>
				);
			})}
		</pre>
	);
};

/** What is copied into a bug report. Folded and labelled as `board/standards/alert-dialogs.md` requires. */
const Details = ({ unreadable }: { unreadable: UnreadableArticle }) => {
	const [open, setOpen] = useState(false);
	const { line, path, source, mismatch, reason } = unreadable;
	if (!source && !reason) return null;

	// Markup the parser could not recognise falls through to ordinary text, hence `paragraph`.
	const isPlainText = mismatch?.got === "paragraph" || mismatch?.got === "text";

	return (
		// `PageState` sizes children to their content, so `overflow-x` needs the width pinned first.
		<Collapsible className="mt-3 w-full min-w-0 max-w-3xl text-left" onOpenChange={setOpen} open={open}>
			<CollapsibleButtonTrigger open={open}>{t("technical-details")}</CollapsibleButtonTrigger>
			<CollapsibleContent>
				{path && <div className="mt-2 text-xs text-muted">{t("article.unreadable.file", { path })}</div>}
				{source && <Source line={line} source={source} />}
				<div className="mt-3 space-y-2 text-xs text-muted">
					{mismatch && (
						<div>
							{tCode(isPlainText ? "article.unreadable.mismatch-text" : "article.unreadable.mismatch", {
								node: mismatch.node,
								expected: mismatch.expected.join(", "),
								got: mismatch.got,
							})}
							{/* The schema breaks at the first thing that does not fit, which can sit far below
							    the tag that never closed — so where the construct opened is often where the
							    mistake actually is. */}
							{mismatch.nodeLine && mismatch.nodeLine !== line
								? ` ${t("article.unreadable.opened-at", { line: String(mismatch.nodeLine) })}`
								: ""}
						</div>
					)}
					{reason && (
						<div>
							{t("article.unreadable.reason")} <span className="font-mono">{reason}</span>
						</div>
					)}
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
};

/** The unknown failure keeps a fold too — its own words are all it has to offer. */
const UnknownDetails = ({ path, reason }: { path?: string; reason?: string }) => {
	if (!reason) return null;
	const record = path ? `${t("article.unreadable.file", { path })}\n\n${reason}` : reason;
	return <ErrorDetails className="mt-3 w-full min-w-0 max-w-3xl text-left" content={record} />;
};

/** The article may be in the changes being downloaded, so «not found» would be premature. */
const ArticlePulling = () => (
	<PageState className="my-8">
		<Loader size="3xl" />
		<PageStateTitle className="text-center">
			{t("article.page-error.article-not-found.pulling.title")}
		</PageStateTitle>
		<PageStateDescription className="max-w-md text-balance">
			{t("article.page-error.article-not-found.pulling.desc")}
		</PageStateDescription>
	</PageState>
);

/** The reader's own changes keep the pull out, so the page cannot tell yet whether the article exists. */
const ArticleNeedsSync = ({ path }: { path: string }) => {
	const apiUrlCreator = useApiUrlCreator();

	return (
		<PageState className="my-8">
			<PageStateFeatureIcon icon="circle-alert" />
			<PageStateTitle className="text-center">
				{t("article.page-error.article-not-found.needs-sync.title")}
			</PageStateTitle>
			<PageStateDescription className="max-w-md text-balance">
				{translateTemplate("article.page-error.article-not-found.needs-sync.desc", {
					path: <InlineCode>{path}</InlineCode>,
				})}
			</PageStateDescription>
			<PageStateDescription className="max-w-md text-balance">
				{t("article.page-error.article-not-found.needs-sync.remedy")}
			</PageStateDescription>
			<PageStateButtonGroup>
				<Button onClick={() => void SyncService.sync(apiUrlCreator)} startIcon="refresh-cw" variant="primary">
					{t("sync")}
				</Button>
			</PageStateButtonGroup>
		</PageState>
	);
};

/** Statuses in which the missing article gets a page of its own instead of «not found». */
const missingArticlePages: Partial<Record<PathnamePullStatus, ComponentType<{ path: string }>>> = {
	pulling: ArticlePulling,
	"needs-sync": ArticleNeedsSync,
};

const missingArticleRemedies: Record<PathnamePullStatus, TranslationKey> = {
	idle: "article.page-error.article-not-found.remedy",
	pulling: "article.page-error.article-not-found.remedy",
	"needs-sync": "article.page-error.article-not-found.remedy",
	synced: "article.page-error.article-not-found.remedy-synced",
	failed: "article.page-error.article-not-found.remedy-failed",
};

type PageText = { title: string; diagnosis: ReactNode; remedy: ReactNode };

/** Diagnosis and remedy as separate paragraphs; values the reader must carry are set as code. */
const useText = (
	error: PageError,
	canRepair: boolean,
	pullStatus: PathnamePullStatus,
	catalogTitle?: string,
): PageText => {
	if (error.kind === "article-not-found") {
		const path = <InlineCode>{error.path}</InlineCode>;
		// A catalog with no title of its own is left out rather than named as empty quotes.
		return {
			title: t("article.page-error.article-not-found.title"),
			diagnosis: catalogTitle
				? translateTemplate("article.page-error.article-not-found.desc", { catalog: catalogTitle, path })
				: translateTemplate("article.page-error.article-not-found.desc-no-catalog", { path }),
			remedy: t(missingArticleRemedies[pullStatus]),
		};
	}

	if (error.kind === "catalog-not-found")
		return {
			title: t("article.page-error.catalog-not-found.title"),
			// Nothing to quote back when the request named no catalog at all.
			diagnosis: error.path
				? tCode("article.page-error.catalog-not-found.desc", { path: error.path })
				: t("article.page-error.catalog-not-found.desc-no-path"),
			remedy: t("article.page-error.catalog-not-found.remedy"),
		};

	if (error.kind === "forbidden")
		return {
			title: t("article.page-error.forbidden.title"),
			diagnosis: t("article.page-error.forbidden.desc"),
			remedy: t("article.page-error.forbidden.remedy"),
		};

	if (error.kind === "unknown")
		return {
			title: t("article.page-error.unknown.title"),
			diagnosis: t("article.page-error.unknown.desc"),
			remedy: t("article.page-error.unknown.remedy"),
		};

	// Which half of the file broke means something only to whoever can open the source.
	if (!canRepair)
		return {
			title: t("article.page-error.read-only.title"),
			diagnosis: t("article.page-error.read-only.desc"),
			remedy: t("article.page-error.read-only.remedy"),
		};

	if (error.kind === "properties")
		return {
			title: t("article.unreadable.properties.title"),
			diagnosis: t("article.unreadable.properties.desc"),
			remedy: t("article.unreadable.properties.remedy"),
		};

	return {
		title: t("article.unreadable.markup.title"),
		diagnosis: error.line
			? tCode("article.unreadable.markup.at-line", { line: String(error.line) })
			: t("article.unreadable.markup.somewhere"),
		remedy: t("article.unreadable.markup.remedy"),
	};
};

/** Where the page sends the reader. A button is offered only when there is somewhere to go. */
const useActions = (error: PageError, canRepair: boolean): ReactNode => {
	const router = useRouter();
	const { isWeb } = usePlatform();
	const { isLogged } = PageDataContextService.value;
	const apiUrlCreator = useApiUrlCreator();
	const catalogPathname = useCatalogPropsStore((state) => state.data?.link?.pathname);

	if (error.kind === "article-not-found") {
		const buttons = [
			catalogPathname && (
				<Button key="home" onClick={() => void router.pushPath(`/${catalogPathname}`)} variant="primary">
					{t("article.page-error.article-not-found.action")}
				</Button>
			),
			// Only in the browser: elsewhere the reader is already in the desktop app.
			isWeb && error.path && (
				<Button
					key="desktop"
					onClick={() => {
						window.location.href = `gramax://${error.path}`;
					}}
					variant="outline"
				>
					{t("article.page-error.article-not-found.open-in-desktop")}
				</Button>
			),
		].filter(Boolean);

		// An empty fragment is still truthy, and would leave the page with an empty button group.
		return buttons.length ? buttons : null;
	}

	if (error.kind === "catalog-not-found")
		return (
			<Button onClick={() => void router.pushPath("/")} variant="primary">
				{t("article.page-error.catalog-not-found.action")}
			</Button>
		);

	if (error.kind === "forbidden")
		return isLogged ? null : (
			<Button
				onClick={() => {
					window.location.href = apiUrlCreator.getAuthUrl(router, false).toString();
				}}
				variant="primary"
			>
				{t("article.page-error.forbidden.action")}
			</Button>
		);

	const openMarkup = (line?: number, variant: "primary" | "outline" = "primary") => (
		<Button
			key="markup"
			onClick={() =>
				router.pushQuery({ ...(router.query || {}), mode: "markdown", ...(line && { line: String(line) }) })
			}
			startIcon="markdown"
			variant={variant}
		>
			{t("article.unreadable.open-markup")}
		</Button>
	);

	if (error.kind === "unknown")
		return [
			<Button key="refresh" onClick={() => defaultRefreshPage()} variant="primary">
				{t("article.page-error.unknown.action")}
			</Button>,
			canRepair && openMarkup(undefined, "outline"),
		];

	if (!canRepair) return null;

	return openMarkup(error.line);
};

/** One page for every reason there is no article to show. */
const ArticlePageError = ({ error }: { error: PageError }) => {
	// A reader who cannot edit here cannot repair the article either.
	const canRepair = !PageDataContextService.value.conf.isReadOnly;
	const catalogTitle = useCatalogPropsStore((state) => state.data?.title);
	const pullStatus = usePathnamePullStatus();
	const text = useText(error, canRepair, pullStatus, catalogTitle);
	const actions = useActions(error, canRepair);

	const MissingArticlePage = error.kind === "article-not-found" && missingArticlePages[pullStatus];
	if (MissingArticlePage) return <MissingArticlePage path={error.path} />;

	return (
		<PageState className="my-8">
			<PageStateFeatureIcon icon="circle-alert" />
			<PageStateTitle className="text-center">{text.title}</PageStateTitle>
			{/* Centred lines start where their length puts them: narrow and balanced, they share a left edge. */}
			<PageStateDescription className="max-w-md text-balance">{text.diagnosis}</PageStateDescription>
			<PageStateDescription className="max-w-md text-balance">{text.remedy}</PageStateDescription>
			{actions && <PageStateButtonGroup>{actions}</PageStateButtonGroup>}
			{canRepair && (error.kind === "markup" || error.kind === "properties") && <Details unreadable={error} />}
			{error.kind === "unknown" && <UnknownDetails path={error.path} reason={error.reason} />}
		</PageState>
	);
};

export default ArticlePageError;
