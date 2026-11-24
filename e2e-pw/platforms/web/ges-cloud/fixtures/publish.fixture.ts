import { GesCloudPublishDialogPom } from "../pom/publishDialog.pom";
import { deletePublishedRepository, getWorkspaceGroup } from "../utils/gitlab";
import { gesCloudTest } from "./gesCloud.fixture";

export interface PublishTestFixture {
	/** Publishes the open local catalog to a repository removed after the test and returns the repository's name. */
	publishCatalog: (title: string) => Promise<string>;
}

export const publishTest = gesCloudTest.extend<PublishTestFixture>({
	publishCatalog: async ({ member }, use) => {
		const group = await getWorkspaceGroup(member.page);
		const repositories: string[] = [];
		try {
			await use((title) =>
				new GesCloudPublishDialogPom(member.page).publish(title, (name) =>
					repositories.push(`${group}/${name}`),
				),
			);
		} finally {
			for (const repository of repositories) await deletePublishedRepository(member.page, repository);
		}
	},
});
