import type { NotificationsGrouping } from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import { useNotificationsViewStore } from "@ext/enterprise/notifications/center/stores/NotificationsViewStore";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import { ReviewMenu, ReviewMenuRadioOption, ReviewMenuSection } from "@ext/review/components/Menu/ReviewMenu";
import { RadioGroup } from "@ui-kit/RadioGroup";

const GROUPING_OPTIONS: { value: NotificationsGrouping; label: TranslationKey }[] = [
	{ value: "none", label: "notifications.center.grouping.none" },
	{ value: "catalog", label: "notifications.center.grouping.catalog" },
	{ value: "actor", label: "notifications.center.grouping.actor" },
];

const NotificationsView = () => {
	const { grouping, setGrouping } = useNotificationsViewStore();

	return (
		<ReviewMenu align="end" className="w-48" icon="settings-2" title={t("notifications.center.view")}>
			<ReviewMenuSection title={t("notifications.center.grouping.title")}>
				<RadioGroup
					className="gap-0"
					onValueChange={(value) => setGrouping(value as NotificationsGrouping)}
					value={grouping}
				>
					{GROUPING_OPTIONS.map((option) => (
						<ReviewMenuRadioOption key={option.value} label={t(option.label)} value={option.value} />
					))}
				</RadioGroup>
			</ReviewMenuSection>
		</ReviewMenu>
	);
};

export default NotificationsView;
