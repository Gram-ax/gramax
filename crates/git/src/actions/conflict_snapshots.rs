use std::collections::HashMap;
use std::collections::HashSet;
use std::fs;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::AtomicU64;
use std::sync::atomic::Ordering;

use git2::Commit;
use git2::Delta;
use git2::DiffFindOptions;
use git2::IndexConflict;
use git2::IndexEntry;
use git2::ObjectType;
use git2::Repository;
use git2::Sort;
use git2::Tree;
use git2_lfs::ext::RepoLfsExt;

use crate::error::Error;
use crate::error::Result;

use super::merge::ConflictSideInfo;
use super::merge::IncomingCommitInfo;
use super::merge::MergeConflictInfo;

static SNAPSHOT_COUNTER: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Copy)]
pub(crate) enum ConflictSideMapping {
	Merge,
	StashReplay,
}

pub(crate) fn freeze_conflict(
	repo: &Repository,
	conflict: IndexConflict,
	incoming_commit: &Commit,
	mapping: ConflictSideMapping,
) -> Result<MergeConflictInfo> {
	let IndexConflict { ancestor, our, their } = conflict;
	let (mine, incoming) = match mapping {
		ConflictSideMapping::Merge => (our, their),
		ConflictSideMapping::StashReplay => (their, our),
	};

	Ok(MergeConflictInfo {
		base: freeze_side(repo, ancestor)?,
		mine: freeze_side(repo, mine)?,
		incoming: freeze_side(repo, incoming)?,
		incoming_commit: IncomingCommitInfo::from_commit(incoming_commit)?,
		incoming_change: None,
	})
}

/// The path a conflict is about: the incoming side names it, unless the incoming side is its removal.
fn conflict_path(conflict: &MergeConflictInfo) -> Option<&PathBuf> {
	[&conflict.incoming, &conflict.mine, &conflict.base]
		.into_iter()
		.flatten()
		.map(|side| &side.path)
		.next()
}

/// Which of `wanted` this commit changed, by the blob a path points at here against its first parent.
///
/// A tree diff would answer the same question for the whole commit; a pull that was not synced for a
/// while is a long range, and the walk below cannot stop early when no commit names a conflicted
/// path, so a diff of every commit in it is a cost that grows with the history rather than the work.
fn touched_paths(commit: &Commit, wanted: &HashSet<PathBuf>) -> Result<HashSet<PathBuf>> {
	let tree = commit.tree()?;
	let parent_tree = commit.parents().next().map(|parent| parent.tree()).transpose()?;

	let blob_at = |tree: Option<&git2::Tree>, path: &PathBuf| tree.and_then(|tree| tree.get_path(path).ok()).map(|entry| entry.id());

	Ok(
		wanted
			.iter()
			.filter(|path| blob_at(Some(&tree), path) != blob_at(parent_tree.as_ref(), path))
			.cloned()
			.collect(),
	)
}

/// Names each conflict after the commit that changed its own file.
///
/// A pull brings a range, not a commit: with several commits in it, the tip is whoever pushed last,
/// and putting that name beside work somebody else wrote is worse than saying nothing. One walk from
/// the tip, newest first, ending as soon as every path has an answer.
pub(crate) fn attach_incoming_changes(repo: &Repository, tip: &Commit, base: Option<git2::Oid>, conflicts: &mut [MergeConflictInfo]) -> Result<()> {
	let mut pending: HashMap<PathBuf, Vec<usize>> = HashMap::new();
	for (index, conflict) in conflicts.iter().enumerate() {
		if let Some(path) = conflict_path(conflict) {
			pending.entry(path.clone()).or_default().push(index);
		}
	}
	if pending.is_empty() {
		return Ok(());
	}

	let mut walk = repo.revwalk()?;
	walk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME)?;
	walk.push(tip.id())?;
	if let Some(base) = base {
		walk.hide(base)?;
	}

	for oid in walk {
		let commit = repo.find_commit(oid?)?;
		let wanted: HashSet<PathBuf> = pending.keys().cloned().collect();
		for path in touched_paths(&commit, &wanted)? {
			let Some(indices) = pending.remove(&path) else { continue };
			let info = IncomingCommitInfo::from_commit(&commit)?;
			for index in indices {
				conflicts[index].incoming_change = Some(info.clone());
			}
		}
		if pending.is_empty() {
			break;
		}
	}

	Ok(())
}

/// Takes my side from the untracked files a stash carried, where the conflict has none.
///
/// Those files are not part of the stash's tree, so the merge never saw them; restoring them then
/// writes mine over the incoming file and the conflict is left with nothing for me to keep.
pub(crate) fn attach_untracked_mine(repo: &Repository, stash_commit: &Commit, conflicts: &mut [MergeConflictInfo]) -> Result<()> {
	if stash_commit.parent_count() < 3 {
		return Ok(());
	}
	let untracked = stash_commit.parent(2)?.tree()?;

	for conflict in conflicts.iter_mut().filter(|conflict| conflict.mine.is_none()) {
		let Some(path) = conflict_path(conflict).cloned() else { continue };
		let Ok(entry) = untracked.get_path(&path) else { continue };
		if entry.kind() != Some(ObjectType::Blob) {
			continue;
		}
		conflict.mine = Some(freeze_at(repo, path, entry.id())?);
	}

	Ok(())
}

pub(crate) fn coalesce_one_sided_renames(
	repo: &Repository,
	ancestor: &Tree,
	mine_tree: &Tree,
	incoming_tree: &Tree,
	conflicts: &mut Vec<MergeConflictInfo>,
) -> Result<Vec<PathBuf>> {
	let collect_renames = |side: &Tree| -> Result<HashMap<PathBuf, PathBuf>> {
		let mut diff = repo.diff_tree_to_tree(Some(ancestor), Some(side), None)?;
		diff.find_similar(Some(
			DiffFindOptions::new().renames(true).renames_from_rewrites(true).break_rewrites(true),
		))?;
		let mut renames = HashMap::new();
		for delta in diff.deltas().filter(|delta| delta.status() == Delta::Renamed) {
			if let (Some(old_path), Some(new_path)) = (delta.old_file().path(), delta.new_file().path()) {
				renames.insert(old_path.to_path_buf(), new_path.to_path_buf());
			}
		}
		Ok(renames)
	};

	let mine_renames = collect_renames(mine_tree)?;
	let incoming_renames = collect_renames(incoming_tree)?;
	let mine_rename_targets: HashSet<&PathBuf> = mine_renames.values().collect();
	let incoming_rename_targets: HashSet<&PathBuf> = incoming_renames.values().collect();
	let mut retired_old_paths = Vec::new();
	let mut drop_indices = HashSet::new();
	let mut replacements: HashMap<usize, MergeConflictInfo> = HashMap::new();

	for (old_path, new_path) in &incoming_renames {
		if mine_renames.contains_key(old_path)
			|| mine_rename_targets.contains(old_path)
			|| mine_tree.get_path(old_path).is_err()
			|| mine_tree.get_path(new_path).is_ok()
		{
			continue;
		}
		let at_old = conflicts.iter().enumerate().find(|(i, c)| {
			!drop_indices.contains(i)
				&& !replacements.contains_key(i)
				&& c.base.as_ref().is_some_and(|s| &s.path == old_path)
				&& c.mine.as_ref().is_some_and(|s| &s.path == old_path)
				&& c.incoming.is_none()
		});
		let at_new = conflicts.iter().enumerate().find(|(i, c)| {
			!drop_indices.contains(i)
				&& !replacements.contains_key(i)
				&& c.base.is_none()
				&& c.mine.is_none()
				&& c.incoming.as_ref().is_some_and(|s| &s.path == new_path)
		});
		if let (Some((old_idx, old_c)), Some((new_idx, new_c))) = (at_old, at_new) {
			replacements.insert(
				new_idx,
				MergeConflictInfo {
					base: old_c.base.clone(),
					mine: old_c.mine.clone(),
					incoming: new_c.incoming.clone(),
					incoming_commit: new_c.incoming_commit.clone(),
					incoming_change: new_c.incoming_change.clone().or_else(|| old_c.incoming_change.clone()),
				},
			);
			drop_indices.insert(old_idx);
			retired_old_paths.push(old_path.clone());
		}
	}

	for (old_path, new_path) in &mine_renames {
		if incoming_renames.contains_key(old_path)
			|| incoming_rename_targets.contains(old_path)
			|| incoming_tree.get_path(old_path).is_err()
			|| incoming_tree.get_path(new_path).is_ok()
		{
			continue;
		}
		let at_old = conflicts.iter().enumerate().find(|(i, c)| {
			!drop_indices.contains(i)
				&& !replacements.contains_key(i)
				&& c.base.as_ref().is_some_and(|s| &s.path == old_path)
				&& c.mine.is_none()
				&& c.incoming.as_ref().is_some_and(|s| &s.path == old_path)
		});
		let at_new = conflicts.iter().enumerate().find(|(i, c)| {
			!drop_indices.contains(i)
				&& !replacements.contains_key(i)
				&& c.base.is_none()
				&& c.mine.as_ref().is_some_and(|s| &s.path == new_path)
				&& c.incoming.is_none()
		});
		if let (Some((old_idx, old_c)), Some((new_idx, new_c))) = (at_old, at_new) {
			replacements.insert(
				new_idx,
				MergeConflictInfo {
					base: old_c.base.clone(),
					mine: new_c.mine.clone(),
					incoming: old_c.incoming.clone(),
					incoming_commit: old_c.incoming_commit.clone(),
					incoming_change: old_c.incoming_change.clone().or_else(|| new_c.incoming_change.clone()),
				},
			);
			drop_indices.insert(old_idx);
			retired_old_paths.push(old_path.clone());
		}
	}

	if !drop_indices.is_empty() {
		let taken = std::mem::take(conflicts);
		for (i, item) in taken.into_iter().enumerate() {
			if drop_indices.contains(&i) {
				continue;
			}
			conflicts.push(replacements.remove(&i).unwrap_or(item));
		}
	}

	Ok(retired_old_paths)
}

pub(crate) fn retire_old_rename_paths(repo: &Repository, retired: &[PathBuf]) -> Result<()> {
	if retired.is_empty() {
		return Ok(());
	}
	if let Some(workdir) = repo.workdir() {
		for old_path in retired {
			let full = workdir.join(old_path);
			match fs::remove_file(&full) {
				Ok(()) => {}
				Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
				Err(err) => return Err(err.into()),
			}
		}
	}
	let mut index = repo.index()?;
	for old_path in retired {
		match index.conflict_remove(old_path) {
			Ok(()) => {}
			Err(err) if err.code() == git2::ErrorCode::NotFound => {}
			Err(err) => return Err(err.into()),
		}
		match index.remove_path(old_path) {
			Ok(()) => {}
			Err(err) if err.code() == git2::ErrorCode::NotFound => {}
			Err(err) => return Err(err.into()),
		}
	}
	index.write()?;
	Ok(())
}

/// Takes the base of a file both sides moved from the path it was moved away from.
///
/// The ancestor holds the file only under its old name, so the conflict at the new one comes without
/// a base, and nothing can say which side changed what. Only when both sides left the old path: a side
/// that kept it added an unrelated file at the new one, and that file has no base.
pub(crate) fn attach_moved_bases(repo: &Repository, ancestor: &Tree, sides: &[&Tree], conflicts: &mut [MergeConflictInfo]) -> Result<()> {
	let wanted: HashSet<PathBuf> = conflicts
		.iter()
		.filter(|conflict| conflict.base.is_none() && conflict.mine.is_some() && conflict.incoming.is_some())
		.filter_map(conflict_path)
		.cloned()
		.collect();
	if wanted.is_empty() {
		return Ok(());
	}

	let mut sources: HashMap<PathBuf, (PathBuf, git2::Oid)> = HashMap::new();
	for side in sides {
		let mut diff = repo.diff_tree_to_tree(Some(ancestor), Some(side), None)?;
		diff.find_similar(Some(DiffFindOptions::new().renames(true)))?;
		for delta in diff.deltas().filter(|delta| delta.status() == Delta::Renamed) {
			let (Some(new_path), Some(old_path)) = (delta.new_file().path(), delta.old_file().path()) else {
				continue;
			};
			if wanted.contains(new_path) && sides.iter().all(|tree| tree.get_path(old_path).is_err()) {
				sources
					.entry(new_path.to_path_buf())
					.or_insert((old_path.to_path_buf(), delta.old_file().id()));
			}
		}
	}

	for conflict in conflicts.iter_mut().filter(|conflict| conflict.base.is_none()) {
		let Some((old_path, oid)) = conflict_path(conflict).and_then(|path| sources.get(path)).cloned() else {
			continue;
		};
		conflict.base = Some(freeze_at(repo, old_path, oid)?);
	}

	Ok(())
}

fn freeze_side(repo: &Repository, entry: Option<IndexEntry>) -> Result<Option<ConflictSideInfo>> {
	let Some(entry) = entry else {
		return Ok(None);
	};
	let path = PathBuf::from(String::from_utf8(entry.path).map_err(|_| Error::Utf8)?);
	Ok(Some(freeze_at(repo, path, entry.id)?))
}

fn freeze_at(repo: &Repository, path: PathBuf, oid: git2::Oid) -> Result<ConflictSideInfo> {
	freeze_blob(repo, oid)?;
	Ok(ConflictSideInfo { path, oid: oid.to_string() })
}

/// The side as the reader would see it in the working copy: an LFS pointer is smudged, because
/// resolving a conflict writes this file back and a pointer written over an image destroys it.
fn freeze_blob(repo: &Repository, oid: git2::Oid) -> Result<()> {
	let blob = repo.find_blob(oid)?;
	let directory = repo.path().join("gramax/blobs");
	fs::create_dir_all(&directory)?;
	let destination = directory.join(oid.to_string());
	if destination.exists() {
		return Ok(());
	}

	let content = repo.get_lfs_blob_content(&blob)?.into_owned();
	let nonce = SNAPSHOT_COUNTER.fetch_add(1, Ordering::Relaxed);
	let temporary = directory.join(format!(".{}.{}.{}.tmp", oid, std::process::id(), nonce));
	let write_result = (|| -> std::io::Result<()> {
		let mut file = OpenOptions::new().create_new(true).write(true).open(&temporary)?;
		file.write_all(&content)?;
		file.flush()?;
		file.sync_all()?;
		// Closed before the rename: the web filesystem refuses to rename a file that is still open,
		// and answers with an I/O error that reads like a broken disk rather than a held handle.
		drop(file);
		fs::rename(&temporary, &destination)
	})();

	if let Err(error) = write_result {
		let _ = fs::remove_file(&temporary);
		if destination.exists() {
			return Ok(());
		}
		return Err(error.into());
	}

	Ok(())
}
