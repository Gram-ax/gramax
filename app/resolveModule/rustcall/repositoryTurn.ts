type Turn = { calls: number; started: Promise<void>; end: () => void };

const turns = new Map<string, Turn>();

const takeTurn = (repoPath: string): Turn => {
	let start: () => void;
	let end: () => void;
	const started = new Promise<void>((resolve) => {
		start = resolve;
	});
	const ended = new Promise<void>((resolve) => {
		end = resolve;
	});
	void navigator.locks.request(`gramax-repository-files:${repoPath}`, () => {
		start();
		return ended;
	});
	return { calls: 0, started, end };
};

// Wasm opens OPFS files with exclusive handles: git of another tab fails with an I/O error on any file this tab has
// open, reads included. The calls of one tab run together; tabs take the repository in turns.
export const withRepositoryTurn = async <T>(repoPath: string, run: () => Promise<T>): Promise<T> => {
	if (!navigator.locks) return run();

	const turn = turns.get(repoPath) ?? takeTurn(repoPath);
	turns.set(repoPath, turn);
	turn.calls++;
	try {
		await turn.started;
		return await run();
	} finally {
		turn.calls--;
		if (turn.calls === 0) {
			turns.delete(repoPath);
			turn.end();
		}
	}
};
