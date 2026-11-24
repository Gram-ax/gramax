import LucideIcon from "@components/Atoms/Icon/LucideIcon";
import FetchService from "@core-ui/ApiServices/FetchService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { UnsupportedElement, UnsupportedElements } from "@ext/import/model/UnsupportedElements";
import t from "@ext/localization/locale/translate";
import { Alert, AlertButton, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Collapsible, CollapsibleContent } from "@ui-kit/Collapsible";
import { Loader } from "@ui-kit/Loader";
import { useEffect, useState } from "react";

const useUnsupportedElements = (isCategory: boolean, itemRefPath: string) => {
	const apiUrlCreator = useApiUrlCreator();
	const [unsupported, setUnsupported] = useState<UnsupportedElements[]>();

	useEffect(() => {
		const controller = new AbortController();
		const load = async () => {
			// A failed check must not leave the dialog on its loader: export still works, the list is just empty.
			let elements: UnsupportedElements[] = [];
			try {
				const url = apiUrlCreator.getErrorWordElementsUrl(isCategory, itemRefPath);
				const res = await FetchService.fetch<UnsupportedElements[]>(
					url,
					undefined,
					undefined,
					undefined,
					true,
					undefined,
					controller.signal,
				);
				if (res.ok) elements = await res.json();
			} catch {}
			if (!controller.signal.aborted) setUnsupported(elements);
		};
		void load();
		return () => controller.abort();
	}, [apiUrlCreator, isCategory, itemRefPath]);

	return unsupported;
};

const ArticleLink = ({ title, link }: { title: string; link: string }) => {
	const { isTauri } = usePlatform();
	const domain = PageDataContextService.value.domain;

	if (isTauri) return <span className="text-sm">{title}</span>;
	return (
		<a className="text-sm" href={`${domain}/${link}`} rel="noreferrer" target="_blank">
			{title}
		</a>
	);
};

const formatElements = (elements: UnsupportedElement[]) =>
	[...elements]
		.sort((a, b) => b.count - a.count)
		.map(({ name, count }) => `${name} ${count}`)
		.join(", ");

const row = "flex items-start justify-between gap-4 border-status-warning-secondary-border border-b";

/** One row per article: the article and what of it DOCX leaves out, wrapping in a narrow column. */
const ArticlesTable = ({ unsupported }: { unsupported: UnsupportedElements[] }) => (
	<div className="flex max-h-56 flex-col overflow-y-auto">
		<div className={`${row} pb-1.5 text-xs font-medium text-muted`}>
			<span>{t("export.docx.form.unsupported.article")}</span>
			<span>{t("export.docx.form.unsupported.elements")}</span>
		</div>
		{unsupported.map(({ article, elements }) => (
			<div className={`${row} py-2 text-sm`} key={article.link}>
				<span className="min-w-0">
					<ArticleLink link={article.link} title={article.title} />
				</span>
				<span className="max-w-[190px] shrink-0 text-right text-muted">{formatElements(elements)}</span>
			</div>
		))}
	</div>
);

/** What DOCX leaves out, article by article, checked as soon as the dialog opens. */
const UnsupportedElementsAlert = ({ isCategory, itemRefPath }: { isCategory: boolean; itemRefPath: string }) => {
	const unsupported = useUnsupportedElements(isCategory, itemRefPath);
	const [expanded, setExpanded] = useState(false);

	if (!unsupported)
		return (
			<div className="flex items-center gap-2 text-sm text-muted-foreground">
				<Loader size="sm" />
				{t("export.docx.form.unsupported.checking")}
			</div>
		);

	if (!unsupported.length) return null;

	return (
		<Collapsible asChild onOpenChange={setExpanded} open={expanded}>
			<Alert className="min-w-0" focus="high" status="warning">
				<AlertIcon icon="triangle-alert" />
				<AlertTitle>{t("export.docx.form.unsupported.title")}</AlertTitle>
				<AlertButton
					aria-expanded={expanded}
					endIcon={LucideIcon(expanded ? "chevron-up" : "chevron-down")}
					onClick={() => setExpanded(!expanded)}
					type="button"
				>
					{t(expanded ? "export.docx.form.unsupported.hide" : "export.docx.form.unsupported.show")}
				</AlertButton>
				{/* The Alert's row gap is taken back and the spacing moved inside, so it collapses with the height animation instead of after it. */}
				<CollapsibleContent className="@sm:col-end-4 col-start-2 -mt-1.5">
					<div className="pt-3">
						<ArticlesTable unsupported={unsupported} />
					</div>
				</CollapsibleContent>
			</Alert>
		</Collapsible>
	);
};

export default UnsupportedElementsAlert;
