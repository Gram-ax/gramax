import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";

// Every label sits in one grid cell, so the button keeps the width of the longest one and does not jump.
export const SendInvitationsButton = ({
	disabled,
	draftCount,
	isLoading = false,
	onClick,
	saveOnly = false,
}: {
	disabled: boolean;
	draftCount: number;
	isLoading?: boolean;
	onClick: () => void;
	saveOnly?: boolean;
}) => {
	const labels = [
		{ key: "send-invitations", isShown: !saveOnly && draftCount <= 1 },
		{ key: "send-invitations-many", isShown: !saveOnly && draftCount > 1 },
	] as const;

	return (
		<Button
			aria-label={isLoading ? t("loading") : undefined}
			className="text-xs w-full"
			disabled={disabled || isLoading}
			onClick={onClick}
			startIcon={!isLoading ? (saveOnly ? "save" : "send") : null}
			variant="outline"
		>
			{saveOnly && !isLoading ? (
				<span className="[grid-area:1/1] text-center">{t(`save`)}</span>
			) : (
				<span className="grid">
					{isLoading && (
						<span className="[grid-area:1/1] flex justify-center">
							<Icon aria-hidden className="size-4 animate-spin" icon="loader-circle" />
						</span>
					)}

					{labels.map(({ key, isShown }) => (
						<span
							aria-hidden={isLoading || !isShown}
							className={cn("[grid-area:1/1] text-center", (!isShown || isLoading) && "invisible")}
							key={key}
						>
							{t(`catalog.share.share-toggle.access.${key}`)}
						</span>
					))}
				</span>
			)}
		</Button>
	);
};
