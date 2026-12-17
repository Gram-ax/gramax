import { type Environment, getExecutingEnvironment } from "@app/resolveModule/env";
import { GesEvents } from "@ext/enterprise/events/GesEvents";
import { NotificationCenter } from "@ext/enterprise/notifications/center/components/NotificationCenter";
import type { ComponentType, PropsWithChildren } from "react";

const GES_EVENTS = { id: "ges", component: GesEvents };
const NOTIFICATION_EVENTS = { id: "notifications", component: NotificationCenter };
const EVENTS: Partial<Record<Environment, { id: string; component: ComponentType }[]>> = {
	web: [GES_EVENTS, NOTIFICATION_EVENTS],
	tauri: [GES_EVENTS, NOTIFICATION_EVENTS],
	docportal: [NOTIFICATION_EVENTS, GES_EVENTS],
};
const DEFAULT_EVENTS = [NOTIFICATION_EVENTS];

export const EventBoundary = ({
	children,
	platform = getExecutingEnvironment(),
	disabled = false,
}: PropsWithChildren<{ platform?: Environment; disabled?: boolean }>) => (
	<>
		{!disabled && (EVENTS[platform] ?? DEFAULT_EVENTS).map(({ id, component: Event }) => <Event key={id} />)}
		{children}
	</>
);
