import { isolatedPortalDir } from "../utils/isolatedPortal";

// Starts the built portal the way the image does: from `dist` and `package.json` alone.
const portal = Bun.spawn(["bun", "run", "start"], {
	cwd: isolatedPortalDir(),
	env: process.env,
	stdio: ["inherit", "inherit", "inherit"],
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => portal.kill(signal));
process.exitCode = await portal.exited;
