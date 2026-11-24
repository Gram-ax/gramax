import { $ } from "bun";
import fs from "fs/promises";
import path from "path";
import { project } from "./util";

// Tauri lays out the dmg window by scripting Finder and skips that when CI=true (tauri#592): a runner has
// no one to let a process drive Finder. dmgbuild writes the window's .DS_Store itself, without Finder.
// These are the last versions that run on python 3.9 — the /usr/bin/python3 that comes with Xcode.
const requirements = [
	"dmgbuild==1.6.5 --hash=sha256:e19ab8c5e8238e6455d9ccb9175817be7fd62b9cdd1eef20f63dd88e0ec469ab",
	"ds-store==1.3.1 --hash=sha256:fbacbb0bd5193ab3e66e5a47fff63619f15e374ffbec8ae29744251a6c8f05b5",
	"mac-alias==2.2.2 --hash=sha256:504ab8ac546f35bbd75ad014d6ad977c426660aa721f2cd3acf3dc2f664141bd",
];

// tauri.conf.json has no keys for these; Tauri's own dmg draws 128pt icons with 16pt labels
export const ICON_SIZE = 128;
const TEXT_SIZE = 13;

// unlike Tauri's windowPosition, Finder counts this one from the bottom-left corner of the screen
const WINDOW_POSITION = { x: 400, y: 400 };

type Point = { x: number; y: number };

type DmgConfig = {
	background: string;
	windowSize: { width: number; height: number };
	appPosition: Point;
	applicationFolderPosition: Point;
};

const tauriDir = path.join(project, "apps/tauri/src-tauri");
const venvDir = path.join(project, "target/dmgbuild");

const dmgbuild = async (): Promise<string> => {
	const python = path.join(venvDir, "bin/python");
	if (!(await fs.exists(python))) await $`/usr/bin/python3 -m venv ${venvDir}`.quiet().throws(true);

	const requirementsFile = path.join(venvDir, "requirements.txt");
	await fs.writeFile(requirementsFile, requirements.join("\n"));
	await $`${python} -m pip install --quiet --disable-pip-version-check --require-hashes -r ${requirementsFile}`.throws(
		true,
	);

	return python;
};

export const createDmg = async (app: string, volumeName: string, out: string): Promise<void> => {
	const config = await Bun.file(path.join(tauriDir, "tauri.conf.json")).json();
	const dmg: DmgConfig = config.bundle.macOS.dmg;
	const appName = path.basename(app);
	const { width, height } = dmg.windowSize;

	// Finder draws dot files when "show hidden files" is on; they are parked outside the window
	const outside = [width + 100, height / 2];

	const settings = {
		format: "UDZO",
		files: [app],
		symlinks: { Applications: "/Applications" },
		hide_extensions: [appName],
		icon: path.join(app, "Contents/Resources/icon.icns"),
		// dmgbuild picks up background@2x.png next to it and joins both into one tiff for retina screens
		background: path.join(tauriDir, dmg.background),
		window_rect: [
			[WINDOW_POSITION.x, WINDOW_POSITION.y],
			[width, height],
		],
		icon_size: ICON_SIZE,
		text_size: TEXT_SIZE,
		icon_locations: {
			[appName]: [dmg.appPosition.x, dmg.appPosition.y],
			Applications: [dmg.applicationFolderPosition.x, dmg.applicationFolderPosition.y],
			".background.tiff": outside,
			".VolumeIcon.icns": outside,
			".DS_Store": outside,
		},
	};

	const python = await dmgbuild();
	const settingsFile = path.join(venvDir, "settings.json");
	await fs.writeFile(settingsFile, JSON.stringify(settings, null, "\t"));

	await fs.mkdir(path.dirname(out), { recursive: true });
	await fs.rm(out, { force: true });

	// Finder on macOS 26.2 reads the background from the pBBk bookmark, which no longer resolves once the image
	// is compressed, and shows none. dmgbuild 1.6.7 stops writing it (dmgbuild#273); it needs python 3.10, so
	// 1.6.5 gets the same fix here.
	const script = [
		"import dmgbuild, json, sys",
		"from mac_alias import Bookmark",
		"Bookmark.for_file = staticmethod(lambda path: None)",
		"dmgbuild.build_dmg(sys.argv[1], sys.argv[2], settings=json.load(open(sys.argv[3])))",
	].join("; ");
	await $`${python} -c ${script} ${out} ${volumeName} ${settingsFile}`.throws(true);

	// tauri signed its dmg with the same identity; notarization and `codesign --verify` expect a signed image
	const identity = process.env.APPLE_SIGNING_IDENTITY;
	if (identity) await $`codesign --force -s ${identity} ${out}`.throws(true);
};
