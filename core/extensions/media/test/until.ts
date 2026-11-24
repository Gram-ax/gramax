const DEADLINE_MS = 2000;

/** Waits for the event itself rather than for a guess at how long it takes. */
const until = async (happened: () => boolean | Promise<boolean>, what: string): Promise<void> => {
	const deadline = Date.now() + DEADLINE_MS;
	while (!(await happened())) {
		if (Date.now() > deadline) throw new Error(`never happened: ${what}`);
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
};

export default until;
