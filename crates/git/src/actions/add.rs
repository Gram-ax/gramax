use std::path::Path;
use std::path::PathBuf;

use git2::*;
use unicode_normalization::is_nfc;
use unicode_normalization::UnicodeNormalization;

use crate::creds::Creds;
use crate::error::Result;
use crate::prelude::*;

const TAG: &str = "git:add";

pub trait Add {
	fn add_all(&self) -> Result<()>;
	fn add<P: AsRef<Path>>(&self, path: P) -> Result<()>;
	fn add_glob<S: IntoCString + AsRef<Path>>(&self, patterns: Vec<S>) -> Result<()>;
	fn add_glob_force<S: IntoCString + AsRef<Path>>(&self, patterns: Vec<S>) -> Result<()>;
}

impl<C: Creds> Add for Repo<'_, C> {
	fn add_all(&self) -> Result<()> {
		self.add_glob(vec!["."])
	}

	fn add<P: AsRef<Path>>(&self, path: P) -> Result<()> {
		let mut index = self.0.index()?;
		add_path(&mut index, path.as_ref(), precomposes_unicode(&self.0))?;
		index.write()?;
		Ok(())
	}

	fn add_glob<S: IntoCString + AsRef<Path>>(&self, patterns: Vec<S>) -> Result<()> {
		use std::collections::HashSet;

		self.ensure_crlf_configured()?;

		let mut index = self.0.index()?;

		let conflicts = index
			.conflicts()?
			.filter_map(|i| i.ok().and_then(|i| i.our))
			.filter_map(|i| String::from_utf8(i.path).ok())
			.map(PathBuf::from)
			.collect::<HashSet<_>>();

		info!(target: TAG, "add {} paths; {} conflicts", patterns.len(), conflicts.len());

		let use_add_all = is_whole_workdir(&patterns);

		let is_conflict = |path: &Path| -> bool {
			if conflicts.contains(path) {
				warn!(target: TAG, "skipping path '{}' due to conflicts", path.display());
				return true;
			}
			false
		};

		let workdir = self.0.workdir().ok_or(crate::error::Error::NoWorkdir)?;
		let mut skip = skip_unstageable(workdir);
		let mut cb = |path: &Path, spec: &[u8]| if is_conflict(path) { 1 } else { skip(path, spec) };

		if use_add_all {
			info!(target: TAG, "using add_all since `.` or '*' was provided");
			index.add_all(patterns.into_iter(), IndexAddOption::DEFAULT, Some(&mut cb))?;
			unstage_new_ignored(self.repo(), &mut index)?;
			index.write()?;
			return Ok(());
		}

		let paths = patterns.iter().filter(|p| !is_conflict(p.as_ref())).collect::<Vec<_>>();
		stage_paths(self.repo(), &mut index, &paths, &[])?;

		index.write()?;
		Ok(())
	}

	fn add_glob_force<S: IntoCString + AsRef<Path>>(&self, patterns: Vec<S>) -> Result<()> {
		info!(target: TAG, "add files without conflict check: {:?}", patterns.iter().map(|s| s.as_ref().display()).collect::<Vec<_>>());

		let mut index = self.0.index()?;

		if is_whole_workdir(&patterns) {
			info!(target: TAG, "using add_all since `.` or `*` was provided");
			let workdir = self.0.workdir().ok_or(crate::error::Error::NoWorkdir)?;
			index.add_all(patterns.into_iter(), IndexAddOption::DEFAULT, Some(&mut skip_unstageable(workdir)))?;
			unstage_new_ignored(self.repo(), &mut index)?;
			index.write()?;
			return Ok(());
		}

		stage_paths(self.repo(), &mut index, &patterns, &[])?;

		index.write()?;
		Ok(())
	}
}

/// Stages every path by hashing the file itself, never by trusting a cached stat, and a path that is
/// gone as a deletion. Ignored untracked paths are skipped, as `IndexAddOption::DEFAULT` skips them.
///
/// A path in one of the `committed` trees counts as tracked whatever the index holds: a commit that resets
/// the index to `HEAD` passes its parents here, so a merge keeps an ignored file the other branch committed.
pub(crate) fn stage_paths<S: AsRef<Path>>(repo: &Repository, index: &mut Index, paths: &[S], committed: &[Tree]) -> Result<()> {
	let workdir_path = repo.workdir().ok_or(crate::error::Error::NoWorkdir)?;
	let precompose = precomposes_unicode(repo);
	let head = head_tree(repo);
	let tracking = Tracking {
		head: head.as_ref(),
		committed,
		merging: index.has_conflicts(),
	};

	let mut del_pathspecs = vec![];
	for path in paths {
		let absolute_path = workdir_path.join(path.as_ref());

		// `exists` follows the link and asks about its target, so a symlink whose target is gone
		// reads as "no such path" and would be staged as a deletion — while git tracks the link
		// itself, which is still there. `symlink_metadata` asks about the path as it is.
		if absolute_path.symlink_metadata().is_ok() {
			add_all_not_ignored(repo, index, &tracking, workdir_path, &absolute_path, precompose)?;
		} else {
			del_pathspecs.push(path.as_ref());
		}
	}

	if !del_pathspecs.is_empty() {
		index.remove_all(del_pathspecs, None)?;
	}

	Ok(())
}

/// Office keeps an owner file beside a document it has open — `~$Book.xlsx` for `Book.xlsx` — and on Windows
/// holds it locked until the document is closed. Reading it fails, and that one read used to abort staging of the
/// whole catalog: nothing was staged and publishing failed. The file is a lock, never content, so it is never staged.
pub(crate) fn is_office_owner_file(path: &Path) -> bool {
	path.file_name().and_then(|name| name.to_str()).is_some_and(|name| name.starts_with("~$"))
}

/// The callback of `Index::add_all` that leaves out what is never staged: a positive value skips the path.
/// A deletion goes through: an owner file committed before this check leaves the index once Office removes it.
pub(crate) fn skip_unstageable(workdir: &Path) -> impl FnMut(&Path, &[u8]) -> i32 + '_ {
	move |path: &Path, _: &[u8]| {
		if !is_office_owner_file(path) || workdir.join(path).symlink_metadata().is_err() {
			return 0;
		}
		info!(target: TAG, "skipping office owner file '{}'", path.display());
		1
	}
}

/// `.` and `*` mean "everything in the working copy" — the only case where a full
/// workdir diff is what the caller actually asked for.
fn is_whole_workdir<S: AsRef<Path>>(patterns: &[S]) -> bool {
	let [pattern] = patterns else { return false };
	pattern.as_ref() == Path::new(".") || pattern.as_ref() == Path::new("*")
}

/// A directory to walk, as git sees it: a symlink is an entry of its own even when it points at a folder,
/// and `Path::is_dir` follows the link.
fn is_walkable_dir(path: &Path) -> bool {
	path.symlink_metadata().is_ok_and(|meta| meta.is_dir())
}

/// Whether names go into the index composed (NFC): libgit2 sets `core.precomposeunicode` at init/clone on macOS.
pub(crate) fn precomposes_unicode(repo: &Repository) -> bool {
	repo
		.config()
		.and_then(|config| config.get_bool("core.precomposeunicode"))
		.unwrap_or(false)
}

/// `Index::add_path`, storing the name composed when `precompose` is on — as core git does (`precompose_argv`).
///
/// libgit2 composes names only in its workdir iterator, not in `git_index_add_bypath`, and a name read with
/// `read_dir` on macOS comes as the file was created: decomposed (NFD) for a file from Finder or a browser. Staged
/// as is, it reaches every other Mac decomposed, and their status, which reads names composed, shows it deleted
/// and the composed one new. The blob is read through the real path, so filters and LFS apply as usual; only
/// the entry is renamed, and it replaces a decomposed entry left from before.
pub(crate) fn add_path(index: &mut Index, path: &Path, precompose: bool) -> Result<()> {
	index.add_path(path)?;

	if !precompose || path.to_str().is_none_or(is_nfc) {
		return Ok(());
	}

	let Some(mut entry) = index.get_path(path, 0) else { return Ok(()) };
	let Ok(name) = std::str::from_utf8(&entry.path) else { return Ok(()) };
	let composed = name.nfc().collect::<String>();

	index.remove_path(path)?;
	entry.path = composed.into_bytes();
	index.add(&entry)?;
	Ok(())
}

/// Stages a path, walking a directory recursively, with the `.gitignore` behaviour of `index.add_all` with
/// [`IndexAddOption::DEFAULT`]: an ignored path is skipped unless it is already tracked. An ignored path
/// staged as new — absent from HEAD — is unstaged instead, see [`unstage_new_ignored`].
fn add_all_not_ignored(repo: &Repository, index: &mut Index, tracking: &Tracking, workdir_path: &Path, path: &Path, precompose: bool) -> Result<()> {
	if !is_walkable_dir(path) {
		let Ok(relative_path) = path.strip_prefix(workdir_path) else {
			return Ok(());
		};

		if is_office_owner_file(relative_path) {
			info!(target: TAG, "skipping office owner file '{}'", relative_path.display());
			return Ok(());
		}

		// Every stage, not only 0: a conflicted entry lives in stages 1-3 and has no stage 0 at all, so
		// asking about 0 alone would call a conflicted file untracked — and an ignored one would then be
		// skipped, losing the resolution the caller just wrote.
		let tracked = (0..=3).any(|stage| index.get_path(relative_path, stage).is_some()) || tracking.is_committed(relative_path);

		if repo.is_path_ignored(relative_path)? {
			if !tracked {
				info!(target: TAG, "skipping ignored path '{}'", relative_path.display());
				return Ok(());
			}

			if tracking.is_staged_as_new(index, relative_path) {
				info!(target: TAG, "unstaging new ignored path '{}'", relative_path.display());
				index.remove_path(relative_path)?;
				return Ok(());
			}
		}

		add_path(index, relative_path, precompose)?;
		return Ok(());
	}

	for entry in std::fs::read_dir(path)? {
		let path = entry?.path();

		add_all_not_ignored(repo, index, tracking, workdir_path, &path, precompose)?;
	}

	Ok(())
}

fn head_tree(repo: &Repository) -> Option<Tree<'_>> {
	repo.head().and_then(|head| head.peel_to_tree()).ok()
}

/// What staging asks about a path besides the index, worked out once per call.
struct Tracking<'a, 'r> {
	head: Option<&'a Tree<'r>>,
	/// Paths in these trees count as tracked, see [`stage_paths`].
	committed: &'a [Tree<'r>],
	/// A merge stopped on a conflict, see [`unstage_new_ignored`]: nothing is unstaged until it is resolved.
	merging: bool,
}

impl Tracking<'_, '_> {
	fn is_committed(&self, path: &Path) -> bool {
		self.committed.iter().any(|tree| tree.get_path(path).is_ok())
	}

	/// Stage 0 only: a conflicted entry has no stage 0, and keeps being staged as before.
	fn is_staged_as_new(&self, index: &Index, path: &Path) -> bool {
		!self.merging && index.get_path(path, 0).is_some() && !self.head.is_some_and(|tree| tree.get_path(path).is_ok())
	}
}

/// Takes out of the index the ignored files that are staged but were never committed, leaving them on
/// disk. Explicit-path staging used to skip the `.gitignore` check, so such files sit in users' indexes
/// and would be published; `index.add_all` treats them as tracked and keeps them.
///
/// Not while a merge holds conflicts. The merge runs in memory and writes no `MERGE_HEAD`, so its checkout
/// leaves the other branch's files in the index as absent from `HEAD` — committed there, not new. Taken out,
/// such a file is missing from the paths the resolution commits, and the merge commit deletes it.
fn unstage_new_ignored(repo: &Repository, index: &mut Index) -> Result<()> {
	if index.has_conflicts() {
		return Ok(());
	}

	let head = head_tree(repo);

	let added = repo
		.diff_tree_to_index(head.as_ref(), Some(index), None)?
		.deltas()
		.filter(|delta| delta.status() == Delta::Added)
		.filter_map(|delta| delta.new_file().path().map(Path::to_path_buf))
		.collect::<Vec<_>>();

	for path in added {
		if repo.is_path_ignored(&path)? {
			info!(target: TAG, "unstaging new ignored path '{}'", path.display());
			index.remove_path(&path)?;
		}
	}

	Ok(())
}
