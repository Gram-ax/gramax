import type { ResourcesSettings } from "../components/admin/settings/resources/types/ResourcesComponent";

export async function getResourceConfig(
	gesUrl: string,
	resourceId: string,
	token: string | undefined,
): Promise<ResourcesSettings | null> {
	if (!token) return null;
	try {
		const response = await fetch(
			`${gesUrl}/enterprise/config/resources/getOne?resourceId=${encodeURIComponent(resourceId)}`,
			{ headers: { Authorization: `Bearer ${token}` } },
		);

		if (!response.ok) {
			return null;
		}

		return await response.json();
	} catch {
		return null;
	}
}
