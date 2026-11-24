export default interface GitErrorContextProps {
	repositoryPath: string;
	branchName: string;
	hash: string;
	filePath: string;
	/** The failure proved the repository broken and sent the catalog to recovery. */
	repositoryBroken: boolean;
}
