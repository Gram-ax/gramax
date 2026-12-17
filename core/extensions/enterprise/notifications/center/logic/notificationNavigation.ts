import { PlatformServiceNew } from "@core-ui/PlatformService";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import { getNotificationArticlePathname } from "@ext/enterprise/notifications/getNotificationArticlePathname";

type Target = NonNullable<NotificationItem["target"]>;
type OpenTarget = (target: Target, signal: AbortSignal) => Promise<void>;
const handlers = new Map<string, OpenTarget>();

/** A destination owns loading, focus and cancellation when its panel closes. */
export function registerNotificationTarget(kind: string, open: OpenTarget) {
	if (handlers.has(kind)) throw new Error(`Notification target already registered: ${kind}`);
	handlers.set(kind, open);
	return () => handlers.delete(kind);
}

export async function openNotificationTarget(
	target: Target,
	signal: AbortSignal,
	navigate: (href: string) => Promise<void>,
) {
	const base = "https://notification.invalid";
	if (!target.href.startsWith("/") || new URL(target.href, base).origin !== base || signal.aborted) return false;
	const open = handlers.get(target.kind);
	if (open) await open(target, signal);
	else if (target.kind === "catalog" && PlatformServiceNew.isDocPortal)
		await navigate(getNotificationArticlePathname(target.href));
	else await navigate(target.href);
	if (signal.aborted) return false;
	return open ? "handled" : "navigated";
}
