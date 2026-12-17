use std::fs;
use std::io::Read;
use std::io::Seek;
use std::io::SeekFrom;
use std::io::Write;
use std::path::Path;
use std::path::PathBuf;
use std::sync::atomic::AtomicUsize;
use std::sync::atomic::Ordering;

use super::sandbox_resolve;
use super::Fs;
use super::Result;
use crate::compress::CompressOptions;
use crate::error::IoError;
use crate::DirStat;
use crate::FileInfo;

const TAG: &str = "fs::disk";

/// Why the OS could not rename in place, which decides how the move copies instead.
#[derive(Debug, PartialEq)]
enum CopyInstead {
	/// A busy resource (os error 10 or 29). WasmFS on OPFS answers so for every directory, so no rename will do: the
	/// copy goes straight to its place.
	Busy,
	/// A target on another volume — a part of `.workspace` moved into a catalog that a symlink keeps on another disk.
	/// That volume renames, so the copy is made on it and renamed into place.
	OtherVolume,
}

fn copy_instead(err: &std::io::Error) -> Option<CopyInstead> {
	if matches!(err.raw_os_error(), Some(10 | 29)) {
		return Some(CopyInstead::Busy);
	}
	(err.kind() == std::io::ErrorKind::CrossesDevices).then_some(CopyInstead::OtherVolume)
}

/// A folder is copied into one it creates: a copy that fails removes it, and a folder already at `to` fails the copy
/// before anything is written.
fn copy_whole(from: &Path, to: &Path, is_dir: bool) -> std::io::Result<()> {
	if !is_dir {
		return fs::copy(from, to).map(|_| ());
	}
	fs::create_dir(to)?;
	fill_folder(from, to).inspect_err(|_| remove_failed_copy(to, true))
}

/// Every entry or an error: an entry that can not be read fails the copy rather than being left out of it.
fn fill_folder(from: &Path, to: &Path) -> std::io::Result<()> {
	if fs::canonicalize(to)?.starts_with(fs::canonicalize(from)?) {
		return Err(std::io::Error::other(format!("can not copy {} into itself", from.display())));
	}
	copy_entries(from, to)
}

fn copy_entries(from: &Path, to: &Path) -> std::io::Result<()> {
	for entry in fs::read_dir(from)? {
		let entry = entry?;
		let target = to.join(entry.file_name());
		let kind = entry.file_type()?;
		if kind.is_symlink() {
			copy_link(&entry.path(), &target)?;
		} else if kind.is_dir() {
			fs::create_dir(&target)?;
			copy_entries(&entry.path(), &target)?;
			fs::set_permissions(&target, entry.metadata()?.permissions())?;
		} else {
			fs::copy(entry.path(), &target)?;
		}
	}
	Ok(())
}

/// A link is copied as the link, as a rename would keep it: copying what it points at fails for a folder.
#[cfg(unix)]
fn copy_link(from: &Path, to: &Path) -> std::io::Result<()> {
	std::os::unix::fs::symlink(fs::read_link(from)?, to)
}

#[cfg(windows)]
fn copy_link(from: &Path, to: &Path) -> std::io::Result<()> {
	let link = fs::read_link(from)?;
	if fs::metadata(from).is_ok_and(|meta| meta.is_dir()) {
		std::os::windows::fs::symlink_dir(link, to)
	} else {
		std::os::windows::fs::symlink_file(link, to)
	}
}

/// Copies to a file this copy creates: a file another writer made at `to` meanwhile is theirs, and stays.
fn copy_to_new_file(from: &Path, to: &Path) -> std::io::Result<()> {
	fs::File::create_new(to)?;
	fs::copy(from, to).map(|_| ()).inspect_err(|_| remove_failed_copy(to, false))
}

fn remove_whole(path: &Path, is_dir: bool) -> std::io::Result<()> {
	if is_dir {
		fs::remove_dir_all(path)
	} else {
		fs::remove_file(path)
	}
}

fn remove_failed_copy(path: &Path, is_dir: bool) {
	match remove_whole(path, is_dir) {
		Err(err) if err.kind() != std::io::ErrorKind::NotFound => {
			warn!(target: "gramax-fs::mv", "the failed copy {} was not removed: {err}", path.display())
		}
		_ => {}
	}
}

static COPIES: AtomicUsize = AtomicUsize::new(0);

/// Where a copy is made before it is renamed to `to`: on `to`'s volume, and where a crash can not leave it among the
/// files git commits — in the `.git` of the repository `to` is in, when one is found under `root`, else beside `to`.
fn staging_path(root: &Path, to: &Path) -> PathBuf {
	let name = to.file_name().unwrap_or_default().to_string_lossy();
	let unique = format!("{name}.{}.{}.copying", std::process::id(), COPIES.fetch_add(1, Ordering::Relaxed));
	let repository = (!root.as_os_str().is_empty())
		.then(|| {
			to.ancestors()
				.skip(1)
				.take_while(|dir| dir.starts_with(root))
				.find(|dir| dir.join(".git").is_dir())
		})
		.flatten();
	match repository {
		Some(dir) => dir.join(".git").join("gramax-copying").join(unique),
		None => to.with_file_name(format!(".{unique}")),
	}
}

/// Copies `from` to a staging path and renames the copy into place: `to` never shows a partial copy, and a copy
/// that fails leaves `to` as it was.
fn copy_into_place(root: &Path, from: &Path, to: &Path, is_dir: bool) -> std::io::Result<()> {
	let temp = staging_path(root, to);
	if let Some(parent) = temp.parent() {
		fs::create_dir_all(parent)?;
	}
	let Err(err) = copy_whole(from, &temp, is_dir).and_then(|()| fs::rename(&temp, to)) else {
		return Ok(());
	};
	remove_failed_copy(&temp, is_dir);
	Err(err)
}

/// A move the OS would not rename: the source goes only once its copy is whole at `to`.
fn move_by_copy(root: &Path, from: &Path, to: &Path, how: CopyInstead) -> std::io::Result<()> {
	let is_dir = fs::metadata(from)?.is_dir();
	match how {
		// OPFS renames no folder, so a staged copy could not be renamed into place either: the copy goes to `to`.
		CopyInstead::Busy if is_dir => copy_whole(from, to, true)?,
		CopyInstead::Busy if !to.exists() => copy_to_new_file(from, to)?,
		_ => copy_into_place(root, from, to, is_dir)?,
	}
	remove_whole(from, is_dir).map_err(|err| {
		std::io::Error::new(
			err.kind(),
			format!("{} is copied to {}, but is not removed: {err}", from.display(), to.display()),
		)
	})
}

const MAX_RANGE_PREALLOC: usize = 16 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct DiskFs {
	root: PathBuf,
}

impl DiskFs {
	pub fn new(root: PathBuf) -> Self {
		Self { root }
	}

	fn sanitize(&self, path: &Path) -> Result<PathBuf> {
		sandbox_resolve(&self.root, path)
	}
}

pub fn getstat(path: PathBuf, follow_link: bool) -> Result<FileInfo> {
	let meta = fs::metadata(&path)?;
	if meta.is_symlink() && follow_link {
		return getstat(fs::read_link(path)?, follow_link);
	}
	FileInfo::new(meta, &path)
}

impl Fs for DiskFs {
	fn root(&self) -> &Path {
		&self.root
	}

	fn exists(&self, path: &Path) -> Result<bool> {
		// `Path::exists` answers `false` for every failure, including a refusal — which is how a
		// directory we are merely not allowed to look at ends up reported as absent.
		//
		// Only the refusal is worth propagating. Callers lean on `false` meaning "cannot see it,
		// carry on" for failures that are nobody's fault and have a sensible fallback — a path
		// component that is not a directory, a bad filename, a network mount mid-blip — and
		// turning those into hard errors breaks them for no gain.
		match self.sanitize(path)?.try_exists() {
			Ok(exists) => Ok(exists),
			Err(err) if err.kind() == std::io::ErrorKind::PermissionDenied => Err(err.into()),
			Err(_) => Ok(false),
		}
	}

	#[instrument(target = TAG)]
	fn stat(&self, path: &Path, follow_link: bool) -> Result<FileInfo> {
		getstat(self.sanitize(path)?, follow_link)
	}

	fn read(&self, path: &Path) -> Result<Vec<u8>> {
		Ok(fs::read(self.sanitize(path)?)?)
	}

	#[instrument(target = TAG)]
	fn read_range(&self, path: &Path, offset: u64, length: usize) -> Result<Vec<u8>> {
		let mut file = fs::File::open(self.sanitize(path)?)?;
		file.seek(SeekFrom::Start(offset))?;
		let mut buf = Vec::with_capacity(length.min(MAX_RANGE_PREALLOC));
		file.take(length as u64).read_to_end(&mut buf)?;
		Ok(buf)
	}

	fn read_partial(&self, path: &Path, max_bytes: usize) -> Result<Vec<u8>> {
		let path = self.sanitize(path)?;
		let file = fs::File::open(&path)?;
		let mut buf = Vec::with_capacity(max_bytes.min(8192));
		file.take(max_bytes as u64).read_to_end(&mut buf)?;
		Ok(buf)
	}

	fn read_frontmatter(&self, path: &Path) -> Result<Vec<u8>> {
		use std::io::BufRead;
		use std::io::BufReader;

		let path = self.sanitize(path)?;
		let file = fs::File::open(&path)?;
		let mut reader = BufReader::with_capacity(4096, file);

		let mut buf = Vec::with_capacity(4096);
		reader.read_until(b'\n', &mut buf)?;
		if super::open_delimiter_len(&buf).is_none() {
			return Ok(Vec::new());
		}

		loop {
			let before = buf.len();
			let n = reader.read_until(b'\n', &mut buf)?;
			if n == 0 || super::open_delimiter_len(&buf[before..]).is_some() {
				return Ok(buf);
			}
		}
	}

	#[instrument(target = TAG)]
	fn read_dir_names(&self, path: &Path) -> Result<Vec<String>> {
		let path = self.sanitize(path)?;
		let mut res = Vec::new();
		for entry in fs::read_dir(path)? {
			res.push(entry?.file_name().to_string_lossy().into_owned());
		}
		res.sort();
		Ok(res)
	}

	#[instrument(target = TAG)]
	fn read_dir_stats(&self, path: &Path) -> Result<Vec<DirStat>> {
		let path = self.sanitize(path)?;
		let entries: Vec<_> = fs::read_dir(path)?.collect::<std::io::Result<_>>()?;
		let mut res = Vec::with_capacity(entries.len());
		for entry in entries {
			let stat = match getstat(entry.path(), false) {
				Ok(stat) => stat,
				// A dangling symlink, or an entry removed after the listing: it must not empty the whole folder.
				Err(IoError::NotFound { .. }) => continue,
				Err(err) => return Err(err),
			};
			res.push(DirStat {
				name: entry.file_name().to_string_lossy().into_owned(),
				stat,
			});
		}
		res.sort_by(|a, b| a.name.cmp(&b.name));
		Ok(res)
	}

	fn read_link(&self, path: &Path) -> Result<PathBuf> {
		Ok(fs::read_link(self.sanitize(path)?)?)
	}

	#[instrument(target = TAG, skip(data))]
	fn write(&self, path: &Path, data: &[u8], compress: Option<CompressOptions>) -> Result<()> {
		if let Some(compress) = compress {
			crate::compress::write_compressed(self.sanitize(path)?, data, compress)?;
		} else {
			fs::write(self.sanitize(path)?, data)?;
		}
		Ok(())
	}

	#[instrument(target = TAG, skip(data))]
	fn append(&self, path: &Path, data: &[u8]) -> Result<()> {
		let mut file = fs::OpenOptions::new().append(true).open(self.sanitize(path)?)?;
		file.write_all(data)?;
		Ok(())
	}

	#[instrument(target = TAG)]
	fn mv(&self, from: &Path, to: &Path) -> Result<()> {
		let from = self.sanitize(from)?;
		let to = self.sanitize(to)?;

		if let Some(parent) = to.parent() {
			if !parent.exists() {
				fs::create_dir_all(parent)?;
			}
		}

		let Err(err) = fs::rename(&from, &to) else { return Ok(()) };
		let Some(how) = copy_instead(&err) else { return Err(err.into()) };
		warn!(target: "gramax-fs::mv", "can not rename {} in place ({err}); copying instead", from.display());
		Ok(move_by_copy(&super::lexically_normalize(&self.root), &from, &to, how)?)
	}

	#[instrument(target = TAG)]
	fn copy(&self, from: &Path, to: &Path) -> Result<()> {
		let from = self.sanitize(from)?;
		let to = self.sanitize(to)?;
		let is_dir = fs::metadata(&from)?.is_dir();
		Ok(copy_whole(&from, &to, is_dir)?)
	}

	#[instrument(target = TAG)]
	fn make_dir(&self, path: &Path, recursive: bool) -> Result<()> {
		let path = self.sanitize(path)?;
		let res = match recursive {
			true => fs::create_dir_all(path),
			false => fs::create_dir(path),
		};
		Ok(res?)
	}

	#[instrument(target = TAG)]
	fn remove_dir(&self, path: &Path, recursive: bool) -> Result<()> {
		let path = self.sanitize(path)?;
		let res = match recursive {
			true => fs::remove_dir_all(path),
			false => fs::remove_dir(path),
		};
		Ok(res?)
	}

	#[instrument(target = TAG)]
	fn rmfile(&self, path: &Path) -> Result<()> {
		Ok(fs::remove_file(self.sanitize(path)?)?)
	}

	#[instrument(target = TAG)]
	fn hardlink(&self, from: &Path, to: &Path) -> Result<()> {
		Ok(fs::hard_link(self.sanitize(from)?, self.sanitize(to)?)?)
	}

	#[instrument(target = TAG)]
	fn delete_empty_dirs(&self, path: &Path) -> Result<()> {
		fn walk(path: &Path) -> Result<()> {
			if !path.exists() || path.file_name().is_some_and(|f| f.eq(".git")) || !path.is_dir() {
				return Ok(());
			}

			let entries: Vec<_> = fs::read_dir(path)?.collect::<std::io::Result<_>>()?;
			for entry in entries {
				if entry.file_type()?.is_dir() {
					let child = entry.path();
					walk(&child)?;
					if child.exists() {
						let mut iter = fs::read_dir(&child)?;
						let empty = iter.next().is_none();
						drop(iter);
						if empty {
							fs::remove_dir(&child)?;
						}
					}
				}
			}

			if path.exists() {
				let mut iter = fs::read_dir(path)?;
				let empty = iter.next().is_none();
				drop(iter);
				if empty {
					fs::remove_dir(path)?;
				}
			}

			Ok(())
		}

		walk(&self.sanitize(path)?)
	}
}

#[cfg(test)]
mod tests {
	use super::copy_instead;
	use super::copy_into_place;
	use super::copy_to_new_file;
	use super::move_by_copy;
	use super::staging_path;
	use super::CopyInstead;
	use std::fs;
	use std::io;

	#[test]
	fn a_rename_across_volumes_is_copied_beside_the_target() {
		assert_eq!(
			copy_instead(&io::Error::from(io::ErrorKind::CrossesDevices)),
			Some(CopyInstead::OtherVolume)
		);
		#[cfg(unix)]
		assert_eq!(copy_instead(&io::Error::from_raw_os_error(18)), Some(CopyInstead::OtherVolume), "EXDEV");
		#[cfg(windows)]
		assert_eq!(
			copy_instead(&io::Error::from_raw_os_error(17)),
			Some(CopyInstead::OtherVolume),
			"ERROR_NOT_SAME_DEVICE"
		);
	}

	#[test]
	fn a_copy_lands_under_its_name_whole_and_leaves_no_temporary_file() {
		let dir = tempfile::tempdir().unwrap();
		let from = dir.path().join("part");
		let to = dir.path().join("clip.mp4");
		fs::write(&from, b"video").unwrap();

		copy_into_place(dir.path(), &from, &to, false).unwrap();

		assert_eq!(fs::read(&to).unwrap(), b"video");
		assert_eq!(names(dir.path()), ["clip.mp4", "part"]);
	}

	#[test]
	fn a_copy_that_can_not_take_its_place_leaves_nothing_behind() {
		let dir = tempfile::tempdir().unwrap();
		let from = dir.path().join("part");
		let to = dir.path().join("clip.mp4");
		fs::write(&from, b"video").unwrap();
		fs::create_dir(&to).unwrap();
		fs::write(to.join("inside"), b"").unwrap();

		assert!(copy_into_place(dir.path(), &from, &to, false).is_err());

		assert_eq!(names(dir.path()), ["clip.mp4", "part"]);
		assert_eq!(names(&to), ["inside"]);
	}

	#[test]
	fn a_copy_into_a_repository_is_made_in_its_git_folder_and_leaves_nothing_there() {
		let dir = tempfile::tempdir().unwrap();
		let catalog = dir.path().join("catalog");
		fs::create_dir_all(catalog.join(".git")).unwrap();
		fs::create_dir_all(catalog.join("article")).unwrap();
		let from = dir.path().join("part");
		let to = catalog.join("article/clip.mp4");
		fs::write(&from, b"video").unwrap();

		assert!(staging_path(dir.path(), &to).starts_with(catalog.join(".git")));
		copy_into_place(dir.path(), &from, &to, false).unwrap();

		assert_eq!(fs::read(&to).unwrap(), b"video");
		assert_eq!(names(&catalog.join("article")), ["clip.mp4"]);
		assert!(names(&catalog.join(".git/gramax-copying")).is_empty());
	}

	#[test]
	fn a_copy_outside_a_repository_is_made_beside_its_target() {
		let dir = tempfile::tempdir().unwrap();
		let to = dir.path().join("folder/clip.mp4");

		assert_eq!(staging_path(dir.path(), &to).parent(), to.parent());
		assert_eq!(staging_path(std::path::Path::new(""), &to).parent(), to.parent());
	}

	fn names(dir: &std::path::Path) -> Vec<String> {
		let mut names: Vec<String> = fs::read_dir(dir)
			.unwrap()
			.map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
			.collect();
		names.sort();
		names
	}

	#[cfg(unix)]
	fn set_mode(path: &std::path::Path, mode: u32) {
		use std::os::unix::fs::PermissionsExt;
		fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
	}

	#[cfg(unix)]
	#[test]
	fn a_busy_move_whose_copy_fails_halfway_leaves_no_target_and_keeps_the_source() {
		let dir = tempfile::tempdir().unwrap();
		let from = dir.path().join("category");
		let to = dir.path().join("renamed");
		fs::create_dir(&from).unwrap();
		fs::write(from.join("a.md"), b"a").unwrap();
		fs::write(from.join("b.md"), b"b").unwrap();
		set_mode(&from.join("b.md"), 0o000);
		if fs::read(from.join("b.md")).is_ok() {
			return set_mode(&from.join("b.md"), 0o644);
		}

		let moved = move_by_copy(dir.path(), &from, &to, CopyInstead::Busy);
		set_mode(&from.join("b.md"), 0o644);

		assert!(moved.is_err());
		assert!(!to.exists(), "a half-written copy stayed at the target");
		assert_eq!(names(&from), ["a.md", "b.md"]);
	}

	#[cfg(unix)]
	#[test]
	fn a_busy_move_whose_source_can_not_be_removed_fails() {
		let dir = tempfile::tempdir().unwrap();
		let from = dir.path().join("category");
		let to = dir.path().join("renamed");
		fs::create_dir(&from).unwrap();
		fs::write(from.join("a.md"), b"a").unwrap();
		set_mode(&from, 0o555);

		let moved = move_by_copy(dir.path(), &from, &to, CopyInstead::Busy);
		set_mode(&from, 0o755);

		assert!(moved.is_err(), "a source left behind was reported as moved");
		assert_eq!(fs::read(to.join("a.md")).unwrap(), b"a");
	}

	#[test]
	fn a_busy_move_of_a_folder_onto_one_already_there_fails_before_copying() {
		let dir = tempfile::tempdir().unwrap();
		let from = dir.path().join("category");
		let to = dir.path().join("renamed");
		fs::create_dir(&from).unwrap();
		fs::write(from.join("a.md"), b"a").unwrap();
		fs::create_dir(&to).unwrap();

		let moved = move_by_copy(dir.path(), &from, &to, CopyInstead::Busy);

		assert_eq!(moved.unwrap_err().kind(), io::ErrorKind::AlreadyExists);
		assert!(names(&to).is_empty(), "the folder already there was written to");
		assert_eq!(names(&from), ["a.md"]);
		assert_eq!(names(dir.path()), ["category", "renamed"]);
	}

	#[cfg(unix)]
	#[test]
	fn a_busy_move_of_a_folder_keeps_a_link_to_a_folder_inside_as_a_link() {
		let dir = tempfile::tempdir().unwrap();
		let from = dir.path().join("category");
		let to = dir.path().join("renamed");
		fs::create_dir_all(dir.path().join("shared")).unwrap();
		fs::create_dir(&from).unwrap();
		std::os::unix::fs::symlink("../shared", from.join("link")).unwrap();

		move_by_copy(dir.path(), &from, &to, CopyInstead::Busy).unwrap();

		assert_eq!(fs::read_link(to.join("link")).unwrap(), std::path::Path::new("../shared"));
		assert!(!from.exists());
	}

	#[cfg(unix)]
	#[test]
	fn a_dangling_link_is_left_out_of_the_listing_and_a_valid_one_resolves_to_its_target() {
		use super::DiskFs;
		use crate::backend::Fs;

		let dir = tempfile::tempdir().unwrap();
		fs::create_dir(dir.path().join("shared")).unwrap();
		fs::write(dir.path().join("README.md"), b"readme").unwrap();
		std::os::unix::fs::symlink("CLAUDE.md", dir.path().join("AGENTS.md")).unwrap();
		std::os::unix::fs::symlink("shared", dir.path().join("board")).unwrap();

		let stats = DiskFs::new(dir.path().to_path_buf()).read_dir_stats(std::path::Path::new("")).unwrap();

		let listed: Vec<(&str, bool, bool)> = stats.iter().map(|d| (d.name.as_str(), d.stat.is_file(), d.stat.is_dir())).collect();
		assert_eq!(listed, [("README.md", true, false), ("board", false, true), ("shared", false, true)]);
	}

	#[test]
	fn a_file_another_writer_made_at_the_target_meanwhile_is_left_alone() {
		let dir = tempfile::tempdir().unwrap();
		let from = dir.path().join("part");
		let to = dir.path().join("clip.mp4");
		fs::write(&from, b"ours").unwrap();
		fs::write(&to, b"theirs").unwrap();

		assert_eq!(copy_to_new_file(&from, &to).unwrap_err().kind(), io::ErrorKind::AlreadyExists);
		assert_eq!(fs::read(&to).unwrap(), b"theirs");
	}

	#[test]
	fn a_busy_resource_is_copied_straight_to_its_place_and_a_missing_one_is_not_copied() {
		assert_eq!(copy_instead(&io::Error::from_raw_os_error(10)), Some(CopyInstead::Busy));
		assert_eq!(copy_instead(&io::Error::from_raw_os_error(29)), Some(CopyInstead::Busy));
		assert_eq!(copy_instead(&io::Error::from(io::ErrorKind::NotFound)), None);
	}
}
