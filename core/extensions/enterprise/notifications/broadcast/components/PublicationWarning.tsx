import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { PopoverContent } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useId, useRef } from "react";

type Props = {
	kind: "unpublished" | "changed" | "republished";
	onBack: () => void;
	onPublish: () => void;
	onSend: () => void;
};

export const PublicationWarning = ({ kind, onBack, onPublish, onSend }: Props) => {
	const blocked = kind === "unpublished";
	const republished = kind === "republished";
	const titleId = useId();
	const descriptionId = useId();
	const initialButton = useRef<HTMLButtonElement>(null);

	return (
		<ComponentVariantProvider variant="glass">
			<PopoverContent
				align="end"
				aria-describedby={descriptionId}
				aria-labelledby={titleId}
				className="flex w-80 max-w-[calc(100vw-1rem)] flex-col gap-3 p-3"
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					initialButton.current?.focus();
				}}
				role="alertdialog"
				side="top"
			>
				<div className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2 gap-y-1">
					<Icon className="mt-0.5 text-status-warning" icon="triangle-alert" size="md" />
					<div className="text-sm font-semibold text-primary-fg" id={titleId}>
						{republished ? t("notifications.broadcast.republished") : t("unpublished-changes")}
					</div>
					<div className="col-start-2 text-xs text-muted" id={descriptionId}>
						{t(`notifications.broadcast.article-warning.${kind}`)}
					</div>
				</div>
				<div className="flex flex-wrap justify-end gap-2">
					<Button
						onClick={blocked || republished ? onBack : onSend}
						ref={republished ? initialButton : undefined}
						size="sm"
						variant="outline"
					>
						{blocked || republished
							? t("notifications.broadcast.back-to-form")
							: t("notifications.broadcast.send")}
					</Button>
					<Button
						onClick={republished ? onSend : onPublish}
						ref={republished ? undefined : initialButton}
						size="sm"
					>
						{republished ? t("notifications.broadcast.send") : t("notifications.broadcast.go-to-publish")}
					</Button>
				</div>
			</PopoverContent>
		</ComponentVariantProvider>
	);
};
