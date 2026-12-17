import tailwindcss from "@tailwindcss/postcss";
import { dirname } from "path";
import { fileURLToPath } from "url";

const rootDir = dirname(fileURLToPath(import.meta.url));

export default {
	plugins: [tailwindcss({ base: rootDir })],
};
