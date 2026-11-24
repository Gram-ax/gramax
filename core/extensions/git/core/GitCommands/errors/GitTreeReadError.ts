export default class GitTreeReadError extends Error {
	constructor(path: string) {
		super(`Cannot read published Git tree for '${path}'`);
		this.name = "GitTreeReadError";
	}
}
