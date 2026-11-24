use git2::DiffOptions;
use git2::Oid;
use git2::Repository;
use git2_lfs::Pointer;

use crate::Result;

/// The LFS spec caps a pointer file at this size, so a larger blob is never one.
const LFS_POINTER_MAX_SIZE: usize = 1024;

/// A larger blob is marked binary from its header and never unpacked by a diff, so its lines are not counted.
pub(crate) const DIFF_MAX_BLOB_SIZE: i64 = 2 * 1024 * 1024;

pub fn blob_size(repo: &Repository, oid: Oid) -> Result<usize> {
	let (size, _) = repo.odb()?.read_header(oid)?;
	Ok(lfs_pointer_of_size(repo, oid, size)?.map_or(size, |pointer| pointer.size()))
}

pub fn lfs_pointer(repo: &Repository, oid: Oid) -> Result<Option<Pointer>> {
	let (size, _) = repo.odb()?.read_header(oid)?;
	lfs_pointer_of_size(repo, oid, size)
}

pub fn diff_options() -> DiffOptions {
	let mut opts = DiffOptions::new();
	opts.max_size(DIFF_MAX_BLOB_SIZE);
	opts
}

fn lfs_pointer_of_size(repo: &Repository, oid: Oid, size: usize) -> Result<Option<Pointer>> {
	if size > LFS_POINTER_MAX_SIZE {
		return Ok(None);
	}
	let blob = repo.find_blob(oid)?;
	Ok(Pointer::from_str_short(blob.content()))
}
