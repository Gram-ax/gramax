use gramaxgit::creds::Creds;
use gramaxgit::creds::DummyCreds;
use gramaxgit::prelude::*;

use std::fs;

use test_utils::git::*;
use test_utils::*;

#[rstest]
fn read_content(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add("file")?;
	repo.commit_debug()?;

	let content = repo.read_tree_head()?.read_to_string("file")?;
	assert_eq!(content, "content");
	Ok(())
}

#[rstest]
fn read_content_not_exists(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	let content = repo.read_tree_head()?.read_to_string("file");
	assert!(content.is_err());
	Ok(())
}

#[rstest]
fn read_dir(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::create_dir_all(sandbox.path().join("dir/dir"))?;
	fs::write(sandbox.path().join("dir/file"), "content")?;
	fs::write(sandbox.path().join("dir/dir/file"), "content2")?;
	repo.add_all()?;
	repo.commit_debug()?;

	let dir = repo
		.read_tree_head()?
		.read_dir("dir")?
		.iter()
		.map(|d| d.name.to_string())
		.collect::<Vec<_>>();
	assert_eq!(dir, ["dir", "file"]);
	Ok(())
}

#[rstest]
fn read_dir_not_exists(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	let dir = repo.read_tree_head()?.read_dir("dir");
	assert!(dir.is_err());
	Ok(())
}

#[rstest]
fn read_dir_file(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add_all()?;
	repo.commit_debug()?;

	let dir = repo.read_tree_head()?.read_dir("file");
	assert!(dir.is_err());
	Ok(())
}

#[rstest]
fn read_tag(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add_all()?;
	let (oid, _) = repo.commit_debug()?;
	repo
		.repo()
		.tag("tag", &repo.repo().find_object(oid, None)?, &DummyCreds.signature()?, "commit", true)?;

	fs::remove_file(sandbox.path().join("file"))?;
	repo.add_all()?;
	repo.commit_debug()?;

	assert!(!repo.read_tree_head()?.exists("file")?);
	assert!(repo.read_tree_reference("refs/tags/tag")?.exists("file")?);

	let tag = repo.read_tree_reference("refs/tags/tag")?.read_to_string("file")?;
	assert_eq!(tag, "content");
	Ok(())
}

#[rstest]
fn stat_file(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add("file")?;
	repo.commit_debug()?;

	let stat = repo.read_tree_head()?.stat("file")?;
	assert_eq!(stat.size, 7);
	assert!(!stat.is_dir);
	Ok(())
}

#[rstest]
fn stat_large_file(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), vec![b'x'; 64 * 1024])?;
	repo.add("file")?;
	repo.commit_debug()?;

	let stat = repo.read_tree_head()?.stat("file")?;
	assert_eq!(stat.size, 64 * 1024);
	assert!(!stat.is_dir);
	Ok(())
}

#[rstest]
fn stat_lfs_pointer_reports_object_size(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let pointer = format!(
		"version https://git-lfs.github.com/spec/v1\noid sha256:{}\nsize 36048566\n",
		"a".repeat(64)
	);
	fs::write(sandbox.path().join("file"), pointer)?;
	repo.add("file")?;
	repo.commit_debug()?;

	let stat = repo.read_tree_head()?.stat("file")?;
	assert_eq!(stat.size, 36048566);
	Ok(())
}

#[rstest]
fn stat_dir(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::create_dir(sandbox.path().join("dir"))?;
	fs::write(sandbox.path().join("dir/file"), "content")?;
	repo.add_all()?;
	repo.commit_debug()?;

	let stat = repo.read_tree_head()?.stat("dir")?;
	assert!(stat.is_dir);
	assert_eq!(stat.size, 0);
	Ok(())
}

#[rstest]
fn read_from_reference(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	repo.new_branch("dev")?;

	fs::write(sandbox.path().join("file"), "content")?;
	repo.add_all()?;
	let (oid, _) = repo.commit_debug()?;

	repo
		.repo()
		.tag("q", &repo.repo().find_object(oid, None)?, &TestCreds.signature()?, "commit", true)?;
	repo.repo().tag_lightweight("w", &repo.repo().find_object(oid, None)?, true)?;

	let branch = repo.read_tree_reference("refs/heads/dev")?;
	assert!(branch.exists("file")?);
	assert_eq!(branch.read_to_string("file")?, "content");

	let tag = repo.read_tree_reference("refs/tags/q")?;
	assert!(tag.exists("file")?);
	assert_eq!(tag.read_to_string("file")?, "content");

	let tag = repo.read_tree_reference("refs/tags/w")?;
	assert!(tag.exists("file")?);
	assert_eq!(tag.read_to_string("file")?, "content");

	let branch = repo.read_tree_reference("refs/heads/master")?;
	assert!(!branch.exists("file")?);

	Ok(())
}

#[rstest]
fn read_from_short_reference(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	repo.new_branch("dev")?;

	fs::write(sandbox.path().join("file"), "content")?;
	repo.add_all()?;
	let (oid, _) = repo.commit_debug()?;

	repo
		.repo()
		.tag("q", &repo.repo().find_object(oid, None)?, &TestCreds.signature()?, "commit", true)?;
	repo.repo().tag_lightweight("w", &repo.repo().find_object(oid, None)?, true)?;

	let branch = repo.read_tree_reference("dev")?;
	assert!(branch.exists("file")?);
	assert_eq!(branch.read_to_string("file")?, "content");

	let tag = repo.read_tree_reference("q")?;
	assert!(tag.exists("file")?);
	assert_eq!(tag.read_to_string("file")?, "content");

	let tag = repo.read_tree_reference("w")?;
	assert!(tag.exists("file")?);
	assert_eq!(tag.read_to_string("file")?, "content");

	let branch = repo.read_tree_reference("master")?;
	assert!(!branch.exists("file")?);

	Ok(())
}

#[rstest]
fn read_dir_stats(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::create_dir_all(sandbox.path().join("dir/dir"))?;
	fs::write(sandbox.path().join("dir/file"), "content")?;
	fs::write(sandbox.path().join("dir/dir/file"), "content2")?;
	repo.add_all()?;
	repo.commit_debug()?;

	let stats = repo.read_tree_head()?.read_dir_stats("dir")?;
	assert_eq!(stats.len(), 2);
	let mut stats = stats.into_iter();
	assert_eq!(stats.next().unwrap().name, "dir");
	assert_eq!(stats.next().unwrap().name, "file");

	Ok(())
}

#[rstest]
fn list_files_returns_recursive_paths_and_resolved_sizes(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::create_dir_all(sandbox.path().join("catalog/nested"))?;
	fs::write(sandbox.path().join("catalog/root.bin"), "root")?;
	fs::write(sandbox.path().join("catalog/nested/file.bin"), "nested")?;
	fs::write(sandbox.path().join("outside.bin"), "outside")?;
	repo.add_all()?;
	repo.commit_debug()?;

	let files = repo.read_tree_head()?.list_files("catalog")?;

	assert_eq!(
		files,
		vec![
			TreeFileStat {
				path: PathBuf::from("nested/file.bin"),
				size: 6,
			},
			TreeFileStat {
				path: PathBuf::from("root.bin"),
				size: 4,
			},
		]
	);
	Ok(())
}

/// A version may name a branch that has no local ref here, so a reference scope has to fall back to the
/// remote-tracking ref instead of failing to resolve.
#[rstest]
fn read_content_from_remote_only_branch(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add("file")?;
	repo.commit_debug()?;

	let commit = repo.repo().head()?.peel_to_commit()?;
	repo.repo().reference("refs/remotes/origin/releases/v2.0", commit.id(), true, "test")?;

	let content = repo.read_tree_reference("releases/v2.0")?.read_to_string("file")?;
	assert_eq!(content, "content");
	Ok(())
}
