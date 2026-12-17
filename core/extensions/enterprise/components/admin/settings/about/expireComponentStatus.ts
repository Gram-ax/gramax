import type { SystemStatus } from "@ext/enterprise/types/SystemStatus";

export const expireComponentStatus = (snapshot: SystemStatus | undefined, now: number): SystemStatus | undefined => {
	if (!snapshot) return;
	let expired = false;
	const components = snapshot.components.map((component) => {
		if (!component.checkedAt || component.status === "disabled" || component.status === "initializing")
			return component;
		if (now - Date.parse(component.checkedAt) <= snapshot.staleAfterMs) return component;
		expired = true;
		return { ...component, status: "stale" as const };
	});
	return expired
		? { ...snapshot, components, status: snapshot.status === "healthy" ? "degraded" : snapshot.status }
		: snapshot;
};
