import t from "@ext/localization/locale/translate";
import RecipientFields from "../components/RecipientFields";
import type { Subscriber, SubscriberCandidate, SubscriptionTarget } from "./types";

const SubscriptionSubscribers = ({
	value,
	onChange,
	search,
	disabled,
	nodeKind,
	canManageGroups = true,
}: {
	value: Subscriber[];
	onChange: (value: Subscriber[]) => void;
	search: (query: string, kind: Subscriber["kind"]) => Promise<SubscriberCandidate[]>;
	disabled: boolean;
	nodeKind: SubscriptionTarget["nodeKind"];
	canManageGroups?: boolean;
}) => {
	const selectProps = (kind: Subscriber["kind"]) => ({
		search,
		value: value.filter((subscriber) => subscriber.kind === kind),
		onChange: (subscribers: Subscriber[]) =>
			onChange([...value.filter((person) => person.kind !== kind), ...subscribers]),
	});
	return (
		<RecipientFields
			disabled={disabled}
			groups={
				canManageGroups
					? {
							...selectProps("group"),
							description: t(`notifications.subscriptions.subscriber-groups-${nodeKind}-description`),
						}
					: undefined
			}
			title={t("notifications.subscriptions.subscribers")}
			users={{
				...selectProps("user"),
				description: t(`notifications.subscriptions.subscriber-users-${nodeKind}-description`),
			}}
		/>
	);
};

export default SubscriptionSubscribers;
