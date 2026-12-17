import type { ResourcesSettings } from "../components/admin/settings/resources/types/ResourcesComponent";

export interface ResourceAccessConfig extends ResourcesSettings {
	administrators?: string[];
	isCatalogOwner?: boolean;
}

export async function getResourceConfig(
	gesUrl: string,
	resourceId: string,
	token: string | undefined,
	signal?: AbortSignal,
): Promise<ResourceAccessConfig | null> {
	if (!token) return null;
	try {
		const response = await fetch(
			`${gesUrl}/enterprise/config/resources/getOne?resourceId=${encodeURIComponent(resourceId)}`,
			{ headers: { Authorization: `Bearer ${token}` }, ...(signal && { signal }) },
		);

		if (!response.ok) return null;
		return await response.json();
	} catch {
		return null;
	}
}
