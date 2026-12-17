use std::path::Path;
use std::path::PathBuf;

use git2::*;

use crate::actions::add::skip_unstageable;
use crate::actions::add::stage_paths;
use crate::creds::*;
use crate::error::OrUtf8Err;
use crate::error::Result;
use crate::prelude::Status;
use crate::repo::Repo;

const TAG: &str = "git:commit";

#[derive(serde::Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CommitOptions {
	pub message: String,
	pub parent_refs: Option<Vec<String>>,
	pub files: Option<Vec<PathBuf>>,
}

pub trait Commits<C: ActualCreds> {
	fn commit(&self, opts: CommitOptions) -> Result<Oid>;
	fn commit_debug(&self) -> Result<(Oid, String)>;
}

impl<C: ActualCreds> Commits<C> for Repo<'_, C> {
	fn commit(&self, opts: CommitOptions) -> Result<Oid> {
		info!(
			target: TAG,
			"commit {} ({}): {:?}",
			if let Some(ref parent_refs) = opts.parent_refs { parent_refs.join(", ") } else { "on HEAD".to_string() },
			opts.files.as_ref().map(|f| format!("{} files", f.len())).unwrap_or("whole index".to_string()),
			opts.message
		);

		let signature = self.creds().signature()?;

		let parents = self.parent_branches_to_commits(opts.parent_refs)?;
		let tree = self.index_create_tree(opts.files, &parents)?;
		let parents = parents.iter().collect::<Vec<_>>();

		let oid = self
			.0
			.commit(Some("HEAD"), &signature, &signature, opts.message.as_str(), &tree, &parents)?;

		Ok(oid)
	}

	fn commit_debug(&self) -> Result<(Oid, String)> {
		use std::sync::atomic::AtomicUsize;
		use std::sync::atomic::Ordering;

		use crate::prelude::Branch;

		static COUNTER: AtomicUsize = AtomicUsize::new(0);

		let counter = COUNTER.fetch_add(1, Ordering::Relaxed);
		let branch = self.branch_by_head()?;
		let branch = branch.name()?.or_utf8_err()?;

		let message = format!("debug commit on {branch}: {counter}");
		let oid = self.commit(CommitOptions {
			message: message.clone(),
			parent_refs: None,
			files: None,
		})?;

		Ok((oid, message))
	}
}

impl<C: Creds> Repo<'_, C> {
	fn index_create_tree(&self, files: Option<Vec<PathBuf>>, parents: &[git2::Commit]) -> Result<Tree<'_>> {
		let mut index = self.0.index()?;

		let Some(files) = files else {
			info!(target: TAG, "using index that already present");
			let workdir = self.0.workdir().ok_or(crate::error::Error::NoWorkdir)?;
			index.add_all(["."].iter(), IndexAddOption::DEFAULT, Some(&mut skip_unstageable(workdir)))?;
			purge_trash_from_index(&mut index)?;
			index.write()?;
			return Ok(self.0.find_tree(index.write_tree()?)?);
		};

		match self.0.head()?.peel_to_tree() {
			Ok(head_tree) => {
				let statuses = self.status(true)?;

				let paths = statuses
					.iter()
					.filter_map(|s| s.path().map(|s| s.to_string()))
					.filter(|path| !is_trash(path))
					.collect::<Vec<_>>();

				let files = files.iter().filter(|path| !is_trash(path)).collect::<Vec<_>>();
				let is_whole_index = paths.len() == files.len();
				// The reset below drops what only the index knew. A merge that stopped on a conflict holds the
				// other branch's files there, and an ignored one would read as untracked and be left out of the
				// merge commit — deleting it for everyone. Its parents say it was committed.
				let parent_trees = parents.iter().map(|parent| parent.tree()).collect::<std::result::Result<Vec<_>, _>>()?;

				// Unmerged entries are a conflict a sync left in an article, and the reset below drops them: they
				// are put back as they were, never staged with their markers. The next stash is built from them.
				let conflicts = index
					.conflicts()?
					.collect::<std::result::Result<Vec<_>, _>>()?
					.into_iter()
					.filter(|conflict| conflict_paths(conflict).is_some_and(|path| !is_trash(&path) && !files.iter().any(|file| file.as_path() == path)))
					.collect::<Vec<_>>();
				let conflicted = conflicts.iter().flat_map(conflict_paths).collect::<Vec<_>>();

				info!(target: TAG, "reset index & add specified files: {files:?}");
				index.read_tree(&head_tree)?;
				purge_trash_from_index(&mut index)?;
				// Not `add_all`: `read_tree` keeps the cached stat of every entry HEAD did not change, and
				// `add_all` trusts it, so an edit that kept size and mtime (WasmFS does not move mtime) or a
				// file `.gitattributes` has just put under LFS would be committed as HEAD has it.
				stage_paths(self.repo(), &mut index, &files, &parent_trees)?;
				let tree = self.0.find_tree(index.write_tree_to(&self.0)?)?;

				if !is_whole_index {
					info!(target: TAG, "add all previous files back");
					// The named files are already staged from the pass above; hashing them again doubles the IO.
					let rest = paths
						.iter()
						.filter(|path| !files.iter().any(|file| file.as_path() == Path::new(path)))
						.filter(|path| !conflicted.iter().any(|conflict| conflict.as_path() == Path::new(path)))
						.collect::<Vec<_>>();
					stage_paths(self.repo(), &mut index, &rest, &parent_trees)?;
				}

				if !conflicts.is_empty() {
					for path in &conflicted {
						index.remove_path(path)?;
					}
					for entry in conflicts
						.iter()
						.flat_map(|conflict| [&conflict.ancestor, &conflict.our, &conflict.their])
						.flatten()
					{
						index.add(entry)?;
					}
				}

				index.write()?;

				Ok(tree)
			}
			Err(_) => {
				warn!(target: TAG, "HEAD has no commit; cannot reset index, so using the index that already present");
				purge_trash_from_index(&mut index)?;
				index.write()?;
				Ok(self.0.find_tree(index.write_tree_to(&self.0)?)?)
			}
		}
	}

	fn parent_branches_to_commits(&self, shortnames: Option<Vec<String>>) -> Result<Vec<git2::Commit<'_>>> {
		let mut commits = Vec::with_capacity(shortnames.as_ref().map_or(1, |shortnames| shortnames.len()));

		let Some(shortnames) = shortnames else {
			return Ok(vec![self.0.head()?.peel_to_commit()?]);
		};

		for shortname in shortnames {
			// A parent may be named by oid: a merge held open while its conflicts are resolved has to
			// commit against the revision it actually merged, and the branch it came from can move
			// meanwhile.
			let commit = self
				.0
				.find_branch(&shortname, BranchType::Local)
				.or_else(|_| self.0.find_branch(&shortname, BranchType::Remote))
				.and_then(|branch| branch.get().peel_to_commit())
				.or_else(|_| self.0.revparse_single(&shortname).and_then(|object| object.peel_to_commit()))?;

			commits.push(commit);
		}
		Ok(commits)
	}
}

/// OS-generated junk that must never enter a published commit, matched by file name in any directory.
const TRASH_NAMES: [&str; 1] = [".DS_Store"];

fn is_trash<P: AsRef<Path>>(path: P) -> bool {
	path
		.as_ref()
		.file_name()
		.and_then(|name| name.to_str())
		.map(|name| TRASH_NAMES.contains(&name))
		.unwrap_or(false)
}

/// Removes already-tracked trash files (e.g. `.DS_Store`) from the index without touching the working
/// tree — same semantics as `git rm --cached`. Keeps stale junk from lingering in future commits even
/// when it was committed before the exclude/filter existed.
fn purge_trash_from_index(index: &mut Index) -> Result<()> {
	let trash = index
		.iter()
		.filter_map(|entry| std::str::from_utf8(&entry.path).ok().map(PathBuf::from))
		.filter(|path| is_trash(path))
		.collect::<Vec<_>>();

	for path in &trash {
		info!(target: TAG, "purging tracked trash from index: {path:?}");
		index.remove_path(path)?;
	}

	Ok(())
}

fn conflict_paths(conflict: &IndexConflict) -> Option<PathBuf> {
	[&conflict.ancestor, &conflict.our, &conflict.their]
		.into_iter()
		.flatten()
		.next()
		.and_then(|entry| String::from_utf8(entry.path.clone()).ok())
		.map(PathBuf::from)
}
