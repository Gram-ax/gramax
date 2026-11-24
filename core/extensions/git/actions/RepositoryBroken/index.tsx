import { RepositoryHealthcheckFailed } from "@ext/git/actions/RepositoryBroken/RepositoryHealthcheckFailed";
import { RepositoryNotFullyCloned } from "@ext/git/actions/RepositoryBroken/RepositoryNotFullyCloned";

export type RepositoryBrokenProps = {
	trigger: JSX.Element;
	error: Error;
};

/** An interrupted clone leaves a lock file with this command in it (`crates/git/src/actions/clone.rs`). */
const CLONE_ERROR_MARKER = `"cmd": "clone"`;

/** The git text sits on the error itself or, once wrapped, on its cause. */
const gitText = (error: Error) => `${error.message ?? ""}\n${(error.cause as Error)?.message ?? ""}`;

const RepositoryBroken = ({ trigger, error }: RepositoryBrokenProps) => {
	if (!error) return null;

	if (gitText(error).includes(CLONE_ERROR_MARKER))
		return <RepositoryNotFullyCloned error={error} trigger={trigger} />;

	return <RepositoryHealthcheckFailed error={error} trigger={trigger} />;
};

export default RepositoryBroken;
