use std::path::{Path, PathBuf};

use git2::build::CheckoutBuilder;
use git2::{AttrCheckFlags, CheckoutNotificationType, Error, ErrorClass, ErrorCode, ObjectType, Oid, Repository, Tree};

use crate::Result;
use crate::ext::lfs::pointer_of_blob;

pub(super) fn checkout(repo: &Repository, before: &Tree, after: &Tree, paths: &[PathBuf]) -> Result<()> {
	let mut legacy = Vec::new();
	let mut refused = None;
	let mut opts = CheckoutBuilder::new();
	opts
		.safe()
		.update_index(true)
		.disable_pathspec_match(true)
		.allow_conflicts(true)
		.notify_on(CheckoutNotificationType::CONFLICT)
		.notify(|_, path, _, _, _| {
			let Some(path) = path else { return false };
			if repo.get_attr(path, "filter", AttrCheckFlags::INDEX_ONLY).ok().flatten() == Some("lfs")
				&& unchanged_legacy_lfs(repo, before, path).unwrap_or(false)
			{
				legacy.push(path.to_path_buf());
				true
			} else {
				refused = Some(path.to_path_buf());
				false
			}
		});
	for path in paths {
		opts.path(path);
	}
	let result = repo.checkout_tree(after.as_object(), Some(&mut opts));
	drop(opts);
	if let Some(path) = refused {
		return Err(conflict(&path).into());
	}
	result?;

	if legacy.is_empty() {
		return Ok(());
	}

	// LFS clean converts a legacy ordinary blob into a pointer during safe checkout. Only paths
	// whose bytes and index still match HEAD may bypass that false conflict; all other paths stay safe.
	let mut opts = CheckoutBuilder::new();
	opts.force().update_index(true).disable_pathspec_match(true);
	for path in &legacy {
		if !unchanged_legacy_lfs(repo, before, path)? {
			return Err(conflict(path).into());
		}
		opts.path(path);
	}
	repo.checkout_tree(after.as_object(), Some(&mut opts))?;
	Ok(())
}

fn conflict(path: &Path) -> Error {
	Error::new(
		ErrorCode::Conflict,
		ErrorClass::Checkout,
		format!("local changes prevent checkout: {}", path.display()),
	)
}

fn unchanged_legacy_lfs(repo: &Repository, before: &Tree, path: &Path) -> Result<bool> {
	let Ok(entry) = before.get_path(path) else { return Ok(false) };
	if entry.filemode() != 0o100644 && entry.filemode() != 0o100755 {
		return Ok(false);
	}
	let index = repo.index()?;
	let Some(staged) = index.get_path(path, 0) else { return Ok(false) };
	if index.has_conflicts() || staged.id != entry.id() || staged.mode != entry.filemode() as u32 {
		return Ok(false);
	}
	let (size, _) = repo.odb()?.read_header(entry.id())?;
	if pointer_of_blob(repo, entry.id())?.is_some() {
		return Ok(false);
	}
	let Some(workdir) = repo.workdir() else { return Ok(false) };
	let file = workdir.join(path);
	let Ok(metadata) = std::fs::symlink_metadata(&file) else {
		return Ok(false);
	};
	if !metadata.is_file() || metadata.len() != size as u64 {
		return Ok(false);
	}
	#[cfg(unix)]
	{
		use std::os::unix::fs::PermissionsExt;
		if repo.config()?.get_bool("core.filemode").unwrap_or(true) && (metadata.permissions().mode() & 0o111 != 0) != (entry.filemode() == 0o100755) {
			return Ok(false);
		}
	}
	Ok(Oid::hash_file(ObjectType::Blob, file)? == entry.id())
}
