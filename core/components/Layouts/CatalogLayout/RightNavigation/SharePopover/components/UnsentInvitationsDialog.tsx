import t, { pluralize } from "@ext/localization/locale/translate";
import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@ui-kit/AlertDialog";
import { Button } from "@ui-kit/Button";

export const UnsentInvitationsDialog = ({
	count,
	open,
	canSend,
	isSending,
	saveOnly = false,
	onDiscard,
	onDismiss,
	onSend,
}: {
	count: number;
	open: boolean;
	canSend: boolean;
	isSending: boolean;
	saveOnly?: boolean;
	onDiscard: () => void;
	onDismiss: () => void;
	onSend: () => void;
}) => {
	const users = pluralize(count, {
		one: t("catalog.share.unsent-invitations.users-one"),
		few: t("catalog.share.unsent-invitations.users-few"),
		many: t("catalog.share.unsent-invitations.users-many"),
	});
	const invitations =
		count === 1
			? t("catalog.share.unsent-invitations.invitation-one")
			: t("catalog.share.unsent-invitations.invitation-many");
	const key = saveOnly ? "unsaved-changes" : "unsent-invitations";

	return (
		<AlertDialog onOpenChange={(isOpen) => !isOpen && !isSending && onDismiss()} open={open}>
			<AlertDialogContent className="lg:max-w-[min(400px,calc(100vw-64px))]">
				<AlertDialogHeader>
					<AlertDialogTitle>{t(`catalog.share.${key}.title`)}</AlertDialogTitle>
					<AlertDialogDescription>
						{t(`catalog.share.${key}.description`, { users, invitations })}
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<Button disabled={isSending} onClick={onDiscard} type="button" variant="outline">
						{t(`catalog.share.${key}.cancel`)}
					</Button>
					<Button disabled={!canSend || isSending} onClick={onSend} type="button" variant="primary">
						{t(`catalog.share.${key}.confirm`)}
					</Button>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
};
