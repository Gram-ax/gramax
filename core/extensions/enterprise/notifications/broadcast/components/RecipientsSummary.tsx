import type { BroadcastPreviewResult } from "@ext/enterprise/notifications/broadcast/types";
import { useNotificationLoading } from "@ext/enterprise/notifications/useNotificationLoading";
import t, { pluralFormOf } from "@ext/localization/locale/translate";
import { Skeleton } from "@ui-kit/Skeleton";

const RecipientsSummary = ({ preview, loading }: { preview: BroadcastPreviewResult | null; loading: boolean }) => {
	const { pending, showSkeleton } = useNotificationLoading(loading);
	return (
		<span
			aria-busy={pending}
			aria-label={pending ? t("notifications.loading") : undefined}
			className="flex h-4 items-center"
			data-testid="broadcast-recipients"
			role="status"
		>
			{pending
				? showSkeleton && <Skeleton className="h-3 w-32" />
				: preview && <RecipientsCount preview={preview} />}
		</span>
	);
};

const RecipientsCount = ({ preview }: { preview: BroadcastPreviewResult }) => {
	const count = t(`notifications.broadcast.recipients.${pluralFormOf(preview.recipients)}`, {
		count: preview.recipients,
	});
	return count;
};

export default RecipientsSummary;
