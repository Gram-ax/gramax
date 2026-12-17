import { setFlagsFromString } from "v8";
import { runInNewContext } from "vm";

// A WeakRef target lives until the end of the job that read it, so the collection waits for the next macrotask.
export const collectGarbage = async () => {
	await new Promise((resolve) => setTimeout(resolve, 0));
	setFlagsFromString("--expose-gc");
	runInNewContext("gc")();
};

// Work started earlier may still hold the object for a few turns; a real leak keeps it through all of them.
export const isCollected = async (ref: WeakRef<object>) => {
	for (let attempt = 0; attempt < 5; attempt++) {
		await collectGarbage();
		if (!ref.deref()) return true;
	}
	return false;
};
