import { DiffLineMarker } from "@ext/git/core/Diff/components/DiffLine/DiffLineMarker";
import { ARTICLE_PANELS, usePanelOpen } from "@ext/git/core/Diff/components/store/OpenConflictStore";
import { useDiffStyles } from "@ext/git/core/Diff/logic/hooks/useDiffStyles";
import { useArticleConflict } from "@ext/git/core/GitConflict/components/articleConflictContext";
import { DisputeConflictPanel } from "@ext/git/core/GitConflict/components/DisputeConflictPanel";
import useDisputeConflict from "@ext/git/core/GitConflict/components/useDisputeConflict";
import useFrontmatterFields from "@ext/git/core/GitConflict/components/useFrontmatterFields";
import { hasCatalogPropertyDispute, isCatalogProperty } from "@ext/git/core/GitConflict/logic/articleSettings";
import type { PropertyDispute } from "@ext/git/core/GitConflict/logic/mergeProperties";
import t from "@ext/localization/locale/translate";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";

const onlyCatalogProperty = (dispute: PropertyDispute) => isCatalogProperty(dispute.key);

const ArticlePropertiesConflict = () => {
	useDiffStyles();
	const { data } = useArticleConflict();
	const shown = hasCatalogPropertyDispute(data?.disputes ?? []);
	const { author, chosen, date, pick, resolved, rows } = useDisputeConflict(
		useFrontmatterFields(),
		onlyCatalogProperty,
	);
	const panel = usePanelOpen(ARTICLE_PANELS.properties);

	if (!shown) return null;

	return (
		<Popover onOpenChange={panel.setOpen} open={panel.open}>
			<PopoverTrigger asChild>
				<button
					aria-label={resolved ? t("diff.conflict.resolved") : t("diff.type.conflict")}
					className="diff-line diff-line-conflict has-content absolute inset-y-0 left-0 flex w-5 items-stretch justify-start opacity-50 hover:cursor-pointer hover:opacity-100"
					data-testid="article-properties-conflict"
					type="button"
				>
					<DiffLineMarker resolved={resolved} type="conflict" />
				</button>
			</PopoverTrigger>
			<ComponentVariantProvider variant="glass">
				<PopoverContent
					align="start"
					aria-label={t("diff.type.conflict")}
					className="max-w-full p-0"
					side="left"
					sideOffset={12}
					style={{ width: "32rem" }}
				>
					<DisputeConflictPanel
						author={author}
						chosen={chosen}
						date={date}
						onPick={(picked, side) => void pick(picked, side)}
						rows={rows}
					/>
				</PopoverContent>
			</ComponentVariantProvider>
		</Popover>
	);
};

export default ArticlePropertiesConflict;
