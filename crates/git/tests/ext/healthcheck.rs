use crate::ext::walk::*;
use std::fs;
use std::time::{Duration, SystemTime};
use test_utils::git::*;
use test_utils::*;

/// A lock the way a crashed process leaves it: written a while ago.
fn write_lock(path: &std::path::Path, age: Duration) -> Result {
	fs::create_dir_all(path.parent().unwrap())?;
	fs::write(path, "")?;
	fs::File::options().write(true).open(path)?.set_modified(SystemTime::now() - age)?;
	Ok(())
}

#[rstest]
fn healthcheck_clean_repository(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "initial content")?;
	repo.add(file_name)?;
	let (commit_oid, _) = repo.commit_debug()?;

	let bad_objects = repo.healthcheck()?;

	assert_eq!(bad_objects.len(), 0, "healthcheck should be ok");

	let commit = repo.repo().find_commit(commit_oid)?;
	let tree = commit.tree()?;

	assert!(repo.repo().find_object(commit.id(), None).is_ok());
	assert!(repo.repo().find_object(tree.id(), None).is_ok());

	Ok(())
}

#[rstest]
fn healthcheck_removes_index_lock(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "initial content")?;
	repo.add(file_name)?;
	repo.commit_debug()?;

	let lock_path = repo.repo().path().join("index.lock");
	write_lock(&lock_path, Duration::from_secs(60))?;

	gramaxgit::commands::healthcheck(_sandbox.path()).unwrap();

	assert!(!lock_path.exists(), "healthcheck should remove a leftover index.lock");

	Ok(())
}

#[rstest]
fn healthcheck_removes_stash_lock(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "initial content")?;
	repo.add(file_name)?;
	repo.commit_debug()?;

	let lock_path = repo.repo().path().join("refs").join("stash.lock");
	write_lock(&lock_path, Duration::from_secs(60))?;

	gramaxgit::commands::healthcheck(_sandbox.path()).unwrap();

	assert!(!lock_path.exists(), "healthcheck should remove a leftover refs/stash.lock");

	Ok(())
}

#[rstest]
fn healthcheck_keeps_fresh_locks(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "initial content")?;
	repo.add(file_name)?;
	repo.commit_debug()?;

	let index_lock = repo.repo().path().join("index.lock");
	let stash_lock = repo.repo().path().join("refs").join("stash.lock");
	write_lock(&index_lock, Duration::ZERO)?;
	write_lock(&stash_lock, Duration::from_secs(1))?;

	gramaxgit::commands::healthcheck(_sandbox.path()).unwrap();

	assert!(index_lock.exists(), "a lock a live process may hold must stay");
	assert!(stash_lock.exists(), "a lock a live process may hold must stay");

	Ok(())
}

#[rstest]
fn healthcheck_missing_blob(_sandbox: TempDir, #[with(&_sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "content for blob test")?;
	repo.add(file_name)?;
	let (commit_oid, _) = repo.commit_debug()?;

	let commit = repo.repo().find_commit(commit_oid)?;
	let tree = commit.tree()?;
	let blob_entry = tree.get_name(file_name).unwrap();
	let blob_id = blob_entry.id();

	drop(blob_entry);
	drop(tree);
	drop(commit);

	repo.debug_remove_object(&[blob_id])?;
	let bad_objects = repo.healthcheck()?;

	assert!(!bad_objects.is_empty(), "healthcheck should find corrupted objects");

	let found_bad_blob = bad_objects.iter().find(|obj| obj.oid == blob_id);
	assert!(found_bad_blob.is_some(), "blob {blob_id} should be corrupted");

	Ok(())
}

#[rstest]
fn healthcheck_missing_tree(_sandbox: TempDir, #[with(&_sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "content for tree test")?;
	repo.add(file_name)?;
	let (commit_oid, _) = repo.commit_debug()?;

	let commit = repo.repo().find_commit(commit_oid)?;
	let commit_id = commit.id();
	let tree_id = commit.tree_id();

	drop(commit);

	repo.debug_remove_object(&[tree_id])?;
	let bad_objects = repo.healthcheck()?;
	assert!(!bad_objects.is_empty(), "healthcheck should find corrupted objects");

	let found_bad_commit = bad_objects.iter().find(|obj| obj.oid == commit_id);
	assert!(
		found_bad_commit.is_some(),
		"commit {commit_id} should be corrupted; found: {bad_objects:?}"
	);

	Ok(())
}

#[rstest]
fn healthcheck_missing_commit(_sandbox: TempDir, #[with(&_sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "first commit")?;
	repo.add(file_name)?;
	let (first_commit_oid, _) = repo.commit_debug()?;

	fs::write(_sandbox.path().join(file_name), "second commit")?;
	repo.add(file_name)?;
	repo.commit_debug()?;

	repo.debug_remove_object(&[first_commit_oid])?;
	let bad_objects = repo.healthcheck()?;

	assert!(!bad_objects.is_empty(), "healthcheck should find corrupted objects");

	let found_missing_parent = bad_objects.iter().find(|obj| matches!(obj.reason, BadObjectReason::MissingParent { .. }));
	assert!(found_missing_parent.is_some(), "should find object with missing parent");

	Ok(())
}

#[rstest]
fn healthcheck_missing_head(_sandbox: TempDir, #[with(&_sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "content")?;
	repo.add(file_name)?;
	let (commit_oid, _) = repo.commit_debug()?;

	repo.debug_remove_object(&[commit_oid])?;

	let bad_objects = repo.healthcheck()?;

	let found_missing_head = bad_objects.iter().find(|obj| matches!(obj.reason, BadObjectReason::MissingHead));
	assert!(found_missing_head.is_some(), "should find object with missing head");

	Ok(())
}

#[rstest]
fn healthcheck_multiple_corruptions(_sandbox: TempDir, #[with(&_sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let file1_name = "file1.txt";
	let file2_name = "file2.txt";

	fs::write(_sandbox.path().join(file1_name), "content 1")?;
	fs::write(_sandbox.path().join(file2_name), "content 2")?;
	repo.add_all()?;
	let (commit_oid, _) = repo.commit_debug()?;

	let commit = repo.repo().find_commit(commit_oid)?;
	let tree = commit.tree()?;
	let blob1_entry = tree.get_name(file1_name).unwrap();
	let blob2_entry = tree.get_name(file2_name).unwrap();
	let blob1_id = blob1_entry.id();
	let blob2_id = blob2_entry.id();

	drop(blob1_entry);
	drop(blob2_entry);
	drop(tree);
	drop(commit);

	repo.debug_remove_object(&[blob1_id, blob2_id])?;

	let bad_objects = repo.healthcheck()?;

	assert!(bad_objects.len() >= 2, "should find 2 corrupted objects but found: {}", bad_objects.len());

	let found_blob1 = bad_objects.iter().any(|obj| obj.oid == blob1_id);
	let found_blob2 = bad_objects.iter().any(|obj| obj.oid == blob2_id);

	assert!(found_blob1 || found_blob2, "should find >0 corrupted blobs");

	Ok(())
}

#[rstest]
fn healthcheck_with_refs_and_index(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "initial")?;
	repo.add(file_name)?;
	repo.commit_debug()?;

	repo.new_branch("test_branch")?;
	repo.checkout("test_branch", true)?;

	fs::write(_sandbox.path().join(file_name), "modified but not committed")?;
	repo.add(file_name)?;

	fs::write(_sandbox.path().join(file_name), "committed in branch")?;
	repo.add(file_name)?;
	repo.commit_debug()?;

	let bad_objects = repo.healthcheck()?;
	assert_eq!(bad_objects.len(), 0, "healthy repository with branches should not have problems");

	repo.checkout("master", true)?;

	let bad_objects = repo.healthcheck()?;
	assert_eq!(
		bad_objects.len(),
		0,
		"healthy repository after switching branches should not have problems"
	);

	Ok(())
}

#[rstest]
fn healthcheck_error_context(_sandbox: TempDir, #[with(&_sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "content for context test")?;
	repo.add(file_name)?;
	let (commit_oid, _) = repo.commit_debug()?;

	let commit = repo.repo().find_commit(commit_oid)?;
	let tree = commit.tree()?;
	let blob_entry = tree.get_name(file_name).unwrap();
	let blob_id = blob_entry.id();

	drop(blob_entry);
	drop(tree);
	drop(commit);

	repo.debug_remove_object(&[blob_id])?;
	let bad_objects = repo.healthcheck()?;

	assert!(!bad_objects.is_empty());
	let bad_object = &bad_objects[0];

	match bad_object.ctx.stage {
		WalkStage::Revwalk | WalkStage::AnyRef | WalkStage::Index => {}
		WalkStage::Ref(_) => {}
	}

	assert!(!bad_object.raw_err.is_empty(), "Should have error information");

	Ok(())
}

#[rstest]
fn healthcheck_bare_repository(_sandbox: TempDir, #[with(&_sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let file_name = "test_file.txt";

	fs::write(_sandbox.path().join(file_name), "initial content")?;
	repo.add(file_name)?;
	let mut submodule = repo
		.repo()
		.submodule("https://github.com/Gram-ax/git2-lfs.git", Path::new("git2-lfs.git"), true)?;
	submodule.clone(None)?;
	submodule.add_finalize()?;
	drop(submodule);

	assert_eq!(repo.repo().submodules()?.len(), 1);
	repo.commit_debug()?;

	assert!(!repo.repo().is_bare());
	repo.repo().config().unwrap().set_bool("core.bare", true).unwrap();
	repo.reopen()?;
	assert!(repo.repo().is_bare());

	let bad_objects = repo.healthcheck()?;

	assert_eq!(bad_objects.len(), 0, "healthcheck should be ok for bare repository");

	Ok(())
}
