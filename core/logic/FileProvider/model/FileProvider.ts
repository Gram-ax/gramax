import type { Event } from "@core/Event/EventEmitter";
import type CompressOptions from "@core/FileProvider/model/CompressOptions";
import type ReadOnlyFileProvider from "@core/FileProvider/model/ReadOnlyFileProvider";
import type { ItemRefStatus } from "@ext/Watchers/model/ItemStatus";
import type Path from "../Path/Path";

export type FileProviderEvents = Event<"delete", { path: Path }> &
	Event<"write", { path: Path; data: string | Buffer }> &
	Event<"move", { from: Path; to: Path }> &
	Event<"copy", { from: Path; to: Path }>;

export default interface FileProvider extends ReadOnlyFileProvider {
	delete: (path: Path, preferTrash?: boolean) => Promise<void>;
	deleteEmptyDirs: (path: Path) => Promise<void>;
	/** `signal` stops a write that has not started; the web editor also stops between the pieces of a large file. */
	write: (path: Path, data: string | Buffer, compress?: CompressOptions, signal?: AbortSignal) => Promise<void>;
	move: (from: Path, to: Path) => Promise<void>;
	copy: (from: Path, to: Path) => Promise<void>;
	mkdir: (path: Path, mode?: number) => Promise<void>;
	createRootPathIfNeed: () => Promise<void>;
	watch: (onChange: (changeItems: ItemRefStatus[]) => void) => void;
	startWatch: () => void;
	stopWatch: () => void;
}
