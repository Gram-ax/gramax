import { DiffLineContainer } from "@ext/git/core/Diff/components/DiffLine/DiffLineContainer";
import { DiffLineMarker } from "@ext/git/core/Diff/components/DiffLine/DiffLineMarker";
import useConflictPopoverLayout from "@ext/git/core/Diff/components/DiffLine/useConflictPopoverLayout";
import useGlideOnReposition from "@ext/git/core/Diff/components/DiffLine/useGlideOnReposition";
import { ARTICLE_PANELS, usePanelOpen } from "@ext/git/core/Diff/components/store/OpenConflictStore";
import useArticlePathRect from "@ext/git/core/Diff/logic/hooks/useArticlePathRect";
import { useArticleConflict } from "@ext/git/core/GitConflict/components/articleConflictContext";
import { DisputeConflictPanel } from "@ext/git/core/GitConflict/components/DisputeConflictPanel";
import useDisputeConflict from "@ext/git/core/GitConflict/components/useDisputeConflict";
import useFrontmatterFields from "@ext/git/core/GitConflict/components/useFrontmatterFields";
import { hasArticleSettingsDispute, isCatalogProperty } from "@ext/git/core/GitConflict/logic/articleSettings";
import type { PropertyDispute } from "@ext/git/core/GitConflict/logic/mergeProperties";
import t from "@ext/localization/locale/translate";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useState } from "react";

const withoutCatalogProperty = (dispute: PropertyDispute) => !isCatalogProperty(dispute.key);

const ArticleSettingsConflict = () => {
	const { data } = useArticleConflict();
	const shown = hasArticleSettingsDispute(data?.disputes ?? []);
	const { author, chosen, date, pick, resolved, rows } = useDisputeConflict(
		useFrontmatterFields(),
		withoutCatalogProperty,
	);
	const rect = useArticlePathRect(shown, "title");
	const panel = usePanelOpen(ARTICLE_PANELS.settings);
	const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
	const layout = useConflictPopoverLayout(panel.open, trigger);
	const [content, setContent] = useState<HTMLDivElement | null>(null);
	useGlideOnReposition(content, trigger);

	if (!rect || !shown) return null;

	return (
		<DiffLineContainer className="article-move-mark z-[2]" hasControl interactive placement={rect} type="conflict">
			<Popover onOpenChange={panel.setOpen} open={panel.open}>
				<PopoverTrigger asChild>
					<button
						aria-label={resolved ? t("diff.conflict.resolved") : t("diff.type.conflict")}
						className="relative h-[inherit] w-full"
						data-testid="article-settings-conflict"
						ref={setTrigger}
						type="button"
					>
						<DiffLineMarker resolved={resolved} type="conflict" />
					</button>
				</PopoverTrigger>
				<ComponentVariantProvider variant="glass">
					<PopoverContent
						align="start"
						alignOffset={layout.alignOffset}
						aria-label={t("diff.type.conflict")}
						className="max-w-[var(--radix-popover-content-available-width)] p-0"
						ref={setContent}
						style={{ width: layout.width || undefined }}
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
		</DiffLineContainer>
	);
};

export default ArticleSettingsConflict;
