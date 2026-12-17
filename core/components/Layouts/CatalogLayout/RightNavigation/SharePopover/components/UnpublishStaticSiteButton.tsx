import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { ConfirmPopover } from "@ui-kit/ConfirmPopover";
import type { WebPublishLevel } from "../model/webPublishScope";

export const unpublishConfirmOf = (level: WebPublishLevel) => ({
	title: t("catalog.share.web-publish.unpublish-confirm-title"),
	description: t(`catalog.share.web-publish.unpublish-confirm-description.${level}`),
	icon: "triangle-alert" as const,
	status: "error" as const,
	confirmText: t("catalog.share.web-publish.unpublish"),
	cancelText: t("cancel"),
});

interface UnpublishStaticSiteButtonProps {
	level: WebPublishLevel;
	disabled: boolean;
	onConfirm: () => void;
}

export const UnpublishStaticSiteButton = ({ level, disabled, onConfirm }: UnpublishStaticSiteButtonProps) => (
	<ConfirmPopover {...unpublishConfirmOf(level)} disabled={disabled} onConfirm={onConfirm}>
		<IconButton
			aria-label={t("catalog.share.web-publish.unpublish")}
			className="shrink-0"
			disabled={disabled}
			icon="trash"
			size="sm"
			status="error"
			type="button"
			variant="ghost"
		/>
	</ConfirmPopover>
);
