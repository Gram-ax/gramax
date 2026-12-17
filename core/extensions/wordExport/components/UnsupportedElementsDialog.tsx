import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import type { UnsupportedElement, UnsupportedElements } from "@ext/import/model/UnsupportedElements";
import t from "@ext/localization/locale/translate";
import { Dialog, DialogBody, DialogContent, DialogFooterTemplate } from "@ui-kit/Dialog";
import { FormHeader } from "@ui-kit/Form";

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

const row = "flex items-start justify-between gap-4 border-secondary-border border-b";

/** One row per article: the article and what of it DOCX leaves out. */
const ArticlesTable = ({ unsupported }: { unsupported: UnsupportedElements[] }) => (
	<div className="flex max-h-72 flex-col overflow-y-auto">
		<div className={`${row} pb-1.5 text-xs font-medium text-muted`}>
			<span>{t("export.docx.form.unsupported.article")}</span>
			<span>{t("export.docx.form.unsupported.elements")}</span>
		</div>
		{unsupported.map(({ article, elements }) => (
			<div className={`${row} py-2 text-sm`} key={article.link}>
				<span className="min-w-0">
					<ArticleLink link={article.link} title={article.title} />
				</span>
				<span className="max-w-[240px] shrink-0 text-right text-muted">{formatElements(elements)}</span>
			</div>
		))}
	</div>
);

const UnsupportedElementsDialog = ({
	unsupported,
	onContinue,
	onCancel,
}: {
	unsupported: UnsupportedElements[];
	onContinue: () => void;
	onCancel: () => void;
}) => (
	<Dialog onOpenChange={(open) => !open && onCancel()} open>
		<DialogContent>
			<FormHeader
				description={`${t("unsupported-elements-warning1")} ${t("unsupported-elements-warning3")}`}
				icon="triangle-alert"
				title={t("export.docx.form.unsupported.title")}
			/>
			<DialogBody>
				<ArticlesTable unsupported={unsupported} />
			</DialogBody>
			<DialogFooterTemplate
				primaryButton={t("continue")}
				primaryButtonProps={{ onClick: onContinue, variant: "primary" }}
				secondaryButton={t("cancel")}
				secondaryButtonProps={{ onClick: onCancel }}
			/>
		</DialogContent>
	</Dialog>
);

export default UnsupportedElementsDialog;
