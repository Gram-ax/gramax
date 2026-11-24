import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { collectPendingAutoLfsPatterns } from "@core/GitLfs/logic/collectCatalogAutoLfsPatterns";
import { workspaceLfsPolicy } from "@core/GitLfs/logic/workspaceManagedLfs";
import type { Workspace } from "@ext/workspace/Workspace";

jest.mock("@core/GitLfs/logic/workspaceManagedLfs", () => ({ workspaceLfsPolicy: jest.fn() }));

describe("collectPendingAutoLfsPatterns", () => {
	test("reads no article when the workspace does not turn auto LFS on", async () => {
		jest.mocked(workspaceLfsPolicy).mockResolvedValue({});
		const getContentItems = jest.fn(() => []);
		const catalog = { getContentItems, props: {} } as unknown as Catalog;

		const patterns = await collectPendingAutoLfsPatterns(
			{} as Application,
			{} as Context,
			{} as Workspace,
			catalog,
		);

		expect(patterns).toEqual([]);
		expect(getContentItems).not.toHaveBeenCalled();
	});
});
