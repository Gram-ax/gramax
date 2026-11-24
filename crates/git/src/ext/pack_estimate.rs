use std::collections::HashSet;
use std::path::Path;

use git2::*;

use crate::creds::Creds;
use crate::prelude::Repo;
use crate::Result;

const TAG: &str = "git:pack-estimate";

impl<C: Creds> Repo<'_, C> {
	/// Bytes the pack of a push of HEAD to `origin` will take, known before libgit2 builds it.
	///
	/// Sums the blobs reachable from HEAD and from no `refs/remotes/origin/*`, the set libgit2 sends.
	/// Trees and commits are small and left out. Only the paths each commit changes are read.
	pub fn estimate_push_pack_bytes(&self) -> Result<usize> {
		let repo = self.repo();
		let odb = repo.odb()?;
		let objects_dir = repo.path().join("objects");

		let mut revwalk = repo.revwalk()?;
		revwalk.push_head()?;
		revwalk.hide_glob("refs/remotes/origin/*")?;

		let mut blobs = HashSet::new();
		let mut commits = 0;

		for oid in revwalk {
			let commit = repo.find_commit(oid?)?;
			blobs.extend(new_blobs(repo, &commit)?);
			commits += 1;
		}

		let bytes: usize = blobs.iter().map(|oid| stored_size(&odb, &objects_dir, *oid)).sum();

		info!(target: TAG, commits, blobs = blobs.len(), bytes, "estimated push pack");
		Ok(bytes)
	}
}

/// Blobs at the paths `commit` changed that none of its parents holds: a moved file is not new, and
/// neither is what a merge takes from the other branch.
fn new_blobs(repo: &Repository, commit: &Commit) -> Result<Vec<Oid>> {
	let first_parent_tree = commit.parent(0).ok().map(|parent| parent.tree()).transpose()?;
	let diff = repo.diff_tree_to_tree(first_parent_tree.as_ref(), Some(&commit.tree()?), None)?;
	let in_first_parent = diff.deltas().map(|delta| delta.old_file().id()).collect::<HashSet<_>>();
	let other_parents = commit
		.parents()
		.skip(1)
		.map(|parent| parent.tree())
		.collect::<std::result::Result<Vec<_>, _>>()?;

	let in_other_parent = |path: &Path, oid: Oid| other_parents.iter().any(|tree| tree.get_path(path).is_ok_and(|entry| entry.id() == oid));

	let blobs = diff
		.deltas()
		.map(|delta| delta.new_file())
		.filter(|file| !file.id().is_zero() && file.mode() != FileMode::Commit && !in_first_parent.contains(&file.id()))
		.filter(|file| !file.path().is_some_and(|path| in_other_parent(path, file.id())))
		.map(|file| file.id())
		.collect();

	Ok(blobs)
}

/// A loose object's file is zlib-compressed already, as its entry in the pack will be. A packed object
/// gives only its inflated size, which overstates text and deltas.
fn stored_size(odb: &Odb, objects_dir: &Path, oid: Oid) -> usize {
	let hex = oid.to_string();
	let (dir, file) = hex.split_at(2);

	match std::fs::metadata(objects_dir.join(dir).join(file)) {
		Ok(metadata) => metadata.len() as usize,
		Err(_) => odb.read_header(oid).map(|(size, _)| size).unwrap_or(0),
	}
}
