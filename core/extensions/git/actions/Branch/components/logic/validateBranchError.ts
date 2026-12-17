export enum NewBranchNameError {
	HaveEncodingSymbolsError = "HaveEncodingSymbolsError",
	HaveDotsSequenceAndLeadingDotError = "HaveDotsSequenceAndLeadingDotError",
	HaveDotAndSlashAtEndAndContainSequencesOfSlashesError = "HaveDotAndSlashAtEndAndContainSequencesOfSlashesError",
	IsReservedNamesError = "IsReservedNamesError",
	AlreadyExistsError = "AlreadyExistsError",
	HaveExistingPrefixBranchError = "HaveExistingPrefixBranchError",
	NotEndWithLockError = "NotEndWithLockError",
}

/** What git forbids in a branch name, whatever branches the repository has. */
export const getBranchNameSyntaxError = (value: string): NewBranchNameError => {
	const name = value.toLowerCase();

	if (/[\s\p{Cc}*?[\]~:"<>|^\\]/u.test(name)) return NewBranchNameError.HaveEncodingSymbolsError;
	if (name.startsWith(".") || name.includes("..")) return NewBranchNameError.HaveDotsSequenceAndLeadingDotError;
	if (name.includes("//") || /[/.]$/.test(name))
		return NewBranchNameError.HaveDotAndSlashAtEndAndContainSequencesOfSlashesError;
	if (name === "head") return NewBranchNameError.IsReservedNamesError;
	if (name.endsWith(".lock")) return NewBranchNameError.NotEndWithLockError;

	return null;
};

const validateBranchError = (value: string, branches: string[]): NewBranchNameError => {
	const syntaxError = getBranchNameSyntaxError(value);
	if (syntaxError) return syntaxError;

	const name = value.toLowerCase();
	const branchesToLowerCase = branches.map((b) => b.toLowerCase());
	if (branchesToLowerCase.includes(name)) return NewBranchNameError.AlreadyExistsError;
	if (isHavePrefixInNewBranch(name, branchesToLowerCase)) return NewBranchNameError.HaveExistingPrefixBranchError;

	return null;
};

const isHavePrefixInNewBranch = (value: string, branches: string[]): boolean => {
	for (const branch of branches) {
		const isExistingPrefixOfNew = value.startsWith(`${branch}/`);
		const isNewPrefixOfExisting = branch.startsWith(`${value}/`);
		if (value === branch || isExistingPrefixOfNew || isNewPrefixOfExisting) {
			return true;
		}
	}
	return false;
};

export default validateBranchError;
