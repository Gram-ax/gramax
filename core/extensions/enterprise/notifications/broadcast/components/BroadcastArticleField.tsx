import { ItemType } from "@core/FileStructue/Item/ItemType";
import { cn } from "@core-ui/utils/cn";
import type { useBroadcastForm } from "@ext/enterprise/notifications/broadcast/useBroadcastForm";
import t from "@ext/localization/locale/translate";
import { AsyncSearchSelect } from "@ui-kit/AsyncSearchSelect";
import { Field } from "@ui-kit/Field";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

export const BroadcastArticleField = ({
	form,
	disabled,
}: {
	form: ReturnType<typeof useBroadcastForm>;
	disabled: boolean;
}) => {
	const { article } = form.fields;

	return (
		<Field
			className="gap-1.5 py-3"
			control={() => (
				<AsyncSearchSelect
					disabled={disabled}
					invalid={!!form.errors.articles}
					loadOptions={form.loadArticleOptions}
					onChange={(option) =>
						form.set.article(option ? (form.articlesByPath.get(String(option.value)) ?? null) : null)
					}
					onClear={() => form.set.article(null)}
					placeholder={t("notifications.broadcast.add-article")}
					renderOption={(row) => {
						const item = form.articlesByPath.get(String(row.option.value));
						if (!item) return null;

						const section = item.type === ItemType.category;
						const kind = t(
							section
								? "notifications.subscriptions.kind-section"
								: "notifications.subscriptions.kind-article",
						);
						const breadcrumb = item.breadcrumb?.join(" / ");
						const detail = breadcrumb ? `${kind} · ${breadcrumb}` : kind;
						const inTrigger = row.type === "trigger";
						const searching = row.type === "list" && !!row.searchQuery.trim();
						const depth = !inTrigger && !searching ? (item.breadcrumb?.length ?? 0) : 0;

						// The select clamps direct spans. Keep the selected icon and text in a flex row.
						return (
							<span
								className={cn(
									"min-w-0 flex-1 items-center gap-2 [contain:inline-size]",
									inTrigger ? "flex! self-center pl-1.5 text-fade-none" : "flex",
								)}
								style={depth ? { paddingInlineStart: `min(${depth * 1.375}rem, 40%)` } : undefined}
							>
								<Icon
									aria-hidden
									className="size-4 shrink-0 text-muted"
									icon={section ? "folder" : "file"}
								/>
								<span
									className={cn("flex min-w-0 flex-1", inTrigger ? "items-center gap-2" : "flex-col")}
								>
									<TextOverflowTooltip
										className="block min-w-0 text-ellipsis! text-fade-none"
										tooltipClassName="break-words"
									>
										{item.title.trim()}
									</TextOverflowTooltip>
									{inTrigger || (searching && breadcrumb) ? (
										<TextOverflowTooltip
											className={cn(
												"block min-w-0 text-xs text-muted",
												inTrigger && "max-w-[45%] shrink-0 text-ellipsis! text-fade-none",
											)}
											tooltipClassName="break-words"
										>
											{detail}
										</TextOverflowTooltip>
									) : (
										<span className="sr-only">{detail}</span>
									)}
								</span>
							</span>
						);
					}}
					searchPlaceholder={t("notifications.broadcast.find-article")}
					value={article ? { value: article.refPath, label: article.refPath } : null}
				/>
			)}
			description={t("notifications.broadcast.articles-description")}
			error={form.errors.articles}
			layout="vertical"
			required
			title={t("notifications.broadcast.articles")}
		/>
	);
};
