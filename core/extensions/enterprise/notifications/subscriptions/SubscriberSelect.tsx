import NotificationMultiSelect from "@ext/enterprise/notifications/components/NotificationMultiSelect";
import t from "@ext/localization/locale/translate";
import { Description } from "@ui-kit/Description";
import { Icon } from "@ui-kit/Icon";
import type { SearchSelectOption } from "@ui-kit/SearchSelect";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useCallback, useId } from "react";
import type { Subscriber, SubscriberCandidate } from "./types";

type Option = SearchSelectOption & { subscriber: Subscriber; hasAccess: boolean };
const optionOf = (subscriber: Subscriber, hasAccess = true): Option => ({
	value: subscriber.value,
	label: subscriber.name,
	subscriber,
	hasAccess,
	disabled: !hasAccess,
});

const subscriptionWarning = (subscriber: Subscriber) => {
	if (subscriber.kind !== "group") return;
	if (subscriber.withoutAccess) return t("notifications.subscriptions.no-access");
};

const SubscriberSelect = ({
	kind,
	label = t(kind === "group" ? "notifications.mailing-list-groups" : "notifications.mailing-list-users"),
	value,
	onChange,
	search,
	getWarning = subscriptionWarning,
	description,
	disabled,
	invalid,
}: {
	kind: Subscriber["kind"];
	label?: string;
	value: Subscriber[];
	onChange: (value: Subscriber[]) => void;
	search: (query: string, kind: Subscriber["kind"]) => Promise<SubscriberCandidate[]>;
	getWarning?: (subscriber: Subscriber) => string | undefined;
	description?: string;
	disabled: boolean;
	invalid?: boolean;
}) => {
	const descriptionId = useId();
	const loadOptions = useCallback(
		async ({ searchQuery }: { searchQuery: string }) => ({
			options: (await search(searchQuery, kind))
				.filter((subscriber) => subscriber.kind === kind)
				.map((subscriber) => optionOf(subscriber, subscriber.hasAccess)),
		}),
		[kind, search],
	);
	const placeholder = t(
		kind === "group" ? "notifications.mailing-list-select-groups" : "notifications.subscriptions.find-users",
	);

	return (
		<fieldset aria-describedby={description ? descriptionId : undefined} className="flex min-w-0 flex-col gap-2">
			<legend className="mb-2 text-sm font-medium">{label}</legend>
			<NotificationMultiSelect<Option>
				disabled={disabled}
				emptyText={t(
					kind === "group" ? "notifications.subscriptions.no-groups" : "notifications.subscriptions.no-users",
				)}
				errorText={t("enterprise.admin.search-error")}
				getWarning={({ subscriber }) => getWarning(subscriber)}
				invalid={invalid}
				label={label}
				loadOptions={loadOptions}
				onChange={(options) => onChange(options.map((option) => option.subscriber))}
				placeholder={placeholder}
				renderOption={(data) => {
					const { option } = data;
					const detail = !option.hasAccess
						? t("notifications.subscriptions.no-access")
						: kind === "user"
							? option.subscriber.value
							: undefined;
					return (
						<>
							<div className="flex min-w-0 flex-1 flex-col">
								<TextOverflowTooltip>{option.subscriber.name}</TextOverflowTooltip>
								{detail && <span className="text-xs text-muted-foreground">{detail}</span>}
							</div>
							{data.type === "list" && data.isSelected && (
								<Icon className="ml-auto shrink-0" icon="check" />
							)}
						</>
					);
				}}
				searchPlaceholder={placeholder}
				value={value.map((person) => optionOf(person))}
			/>
			{description && (
				<Description id={descriptionId} size="xs">
					{description}
				</Description>
			)}
		</fieldset>
	);
};

export default SubscriberSelect;
