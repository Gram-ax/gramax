function splitHost(url: URL): { subdomain: string; domain: string } | null {
	const [subdomain, ...domainParts] = url.hostname.split(".");
	if (domainParts.length < 2) return null;
	return { subdomain, domain: domainParts.join(".") };
}

export function updateGesCloudUrl(
	newAppUrl: string,
	currentGesCloudUrl: string,
): { updated: false } | { updated: true; newGesCloudUrl: string } {
	let appUrl: URL;
	let currentUrl: URL;
	try {
		appUrl = new URL(newAppUrl);
		currentUrl = new URL(currentGesCloudUrl);
	} catch {
		return { updated: false };
	}

	const app = splitHost(appUrl);
	const current = splitHost(currentUrl);
	if (!app || !current || current.domain === app.domain) return { updated: false };

	if (current.subdomain === app.subdomain) return { updated: true, newGesCloudUrl: appUrl.origin };

	const port = appUrl.port ? `:${appUrl.port}` : "";
	return { updated: true, newGesCloudUrl: `${appUrl.protocol}//${current.subdomain}.${app.domain}${port}` };
}

export interface LinkOrganization {
	organizationId: string;
	needsSwitch: boolean;
}

/**
 * The GES Cloud organization a short editor link (`orgId/wsId/repo`) opened from `linkHost` belongs to, or `null` when
 * the link is not from the GES Cloud the current organization `gesCloudUrl` lives in.
 */
export function getLinkOrganization(linkHost: string, gesCloudUrl: string, group: string): LinkOrganization | null {
	let link: ReturnType<typeof splitHost>;
	let current: ReturnType<typeof splitHost>;
	try {
		link = splitHost(new URL(`https://${linkHost}`));
		current = splitHost(new URL(gesCloudUrl));
	} catch {
		return null;
	}

	if (!link || !current || link.domain !== current.domain) return null;
	if (group.split("/")[0] !== link.subdomain) return null;

	return { organizationId: link.subdomain, needsSwitch: link.subdomain !== current.subdomain };
}
