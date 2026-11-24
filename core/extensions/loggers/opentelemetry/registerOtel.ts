import { getExecutingEnvironment } from "@app/resolveModule/env";

export const registerOtel = async (): Promise<void> => {
	if (getExecutingEnvironment() === "docportal" || getExecutingEnvironment() === "cli") {
		await (await import("./node/registerOtel")).registerOtel();
	} else {
		await (await import("./web/registerOtel")).registerOtel();
	}
};
