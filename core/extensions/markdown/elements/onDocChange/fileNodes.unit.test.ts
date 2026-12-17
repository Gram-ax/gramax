import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { FILE_ATTRS, FILE_MARK } from "@ext/markdown/elements/onDocChange/resourceDeletions";

/** The attributes the article writes a file into; `renderSrc`, `staticSrc` and the like are derived from them. */
const NAMING_A_FILE = ["src", "path", "cover", "resourcePath"];

const fileAttrsOf = (types: Record<string, { spec: { attrs?: object } }>) =>
	Object.entries(types).flatMap(([name, type]) =>
		Object.keys(type.spec.attrs ?? {})
			.filter((attr) => NAMING_A_FILE.includes(attr))
			.map((attr) => [name, attr] as const),
	);

/** Video files follow the video. Links, fragments and includes reference articles. DB diagram schemas are shared. */
const FILES_ELSEWHERE: Record<string, string> = {
	video: "path",
	link: "resourcePath",
	fragment: "path",
	include: "path",
	"db-diagram": "src",
};

const isKnown = (name: string, attr: string) => FILE_ATTRS[name] === attr || FILES_ELSEWHERE[name] === attr;

describe("Every file an element of the schema names", () => {
	test.each(fileAttrsOf(getSchema().nodes))(
		"node %s, attribute %s, is known to deletion, paste and undo",
		(name, attr) => {
			expect(isKnown(name, attr)).toBe(true);
		},
	);

	test.each(fileAttrsOf(getSchema().marks))(
		"mark %s, attribute %s, is known to deletion, paste and undo",
		(name, attr) => {
			expect(isKnown(name, attr) || (name === FILE_MARK && attr === "resourcePath")).toBe(true);
		},
	);
});
