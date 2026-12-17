export type PortalSettings = { rating: boolean; comments: boolean; download: boolean };

export type PortalProps = { [K in keyof PortalSettings]?: false };

export const PORTAL_KEYS: (keyof PortalSettings)[] = ["rating", "comments", "download"];

const asRecord = (props: unknown): Record<string, unknown> =>
	typeof props === "object" && props !== null ? (props as Record<string, unknown>) : {};

export const resolvePortalProps = (props: unknown): PortalSettings => {
	const stored = asRecord(props);
	return Object.fromEntries(PORTAL_KEYS.map((key) => [key, stored[key] !== false])) as PortalSettings;
};

/** Keys of `stored` this code does not know stay as they are: they may be hand-written or from a newer Gramax. */
export const toPortalProps = (settings: PortalSettings, stored?: unknown): PortalProps | null => {
	const unknown = Object.entries(asRecord(stored)).filter(
		([key]) => !PORTAL_KEYS.includes(key as keyof PortalSettings),
	);
	const off = PORTAL_KEYS.filter((key) => !settings[key]).map((key) => [key, false]);
	const props = Object.fromEntries([...unknown, ...off]);
	return Object.keys(props).length ? props : null;
};
