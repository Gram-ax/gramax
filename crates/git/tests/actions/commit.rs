use test_utils::git::*;
use test_utils::*;

#[rstest]
fn commit(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add_glob(vec!["file"])?;
	let (_, message) = repo.commit_debug()?;

	let mut revwalk = repo.repo().revwalk()?;
	revwalk.push_head()?;
	let last_commit = repo.repo().find_commit(revwalk.next().unwrap()?)?;
	last_commit.tree()?.get_path(Path::new("file"))?;
	assert_eq!(last_commit.message().unwrap(), message);

	Ok(())
}

#[rstest]
fn commit_with_parents(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	repo.new_branch("test")?;
	repo.new_branch("test2")?;

	repo.checkout("master", true)?;
	let oid = repo.commit(CommitOptions {
		message: "message".to_string(),
		parent_refs: Some(vec!["test".to_string(), "test2".to_string()]),
		files: None,
	})?;
	assert_eq!(repo.repo().find_commit(oid)?.parent_count(), 2);
	Ok(())
}

/// A merge held open while its conflicts are resolved commits against the revision it merged, named
/// by oid, because the branch it came from can move in the meantime.
#[rstest]
fn commit_with_an_oid_parent(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	repo.new_branch("theirs")?;
	let theirs = repo.repo().revparse_single("theirs")?.peel_to_commit()?.id();
	repo.checkout("master", true)?;
	repo.new_branch("moved-on")?;
	repo.checkout("master", true)?;

	let oid = repo.commit(CommitOptions {
		message: "message".to_string(),
		parent_refs: Some(vec!["master".to_string(), theirs.to_string()]),
		files: None,
	})?;

	let commit = repo.repo().find_commit(oid)?;
	assert_eq!(commit.parent_count(), 2);
	assert_eq!(commit.parent_id(1)?, theirs);
	Ok(())
}

#[rstest]
fn commit_no_modified(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content").unwrap();
	assert!(repo.commit_debug().is_ok());
	Ok(())
}

#[rstest]
fn commit_with_parents_on_remote(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	repos.local.new_branch("test")?;
	repos.local.debug_push()?;

	repos.local.checkout("master", true)?;
	let parents = vec!["master".to_string(), "origin/test".to_string()];
	let oid = repos.local.commit(CommitOptions {
		message: "message".to_string(),
		parent_refs: Some(parents),
		files: None,
	})?;

	assert_eq!(repos.local.repo().find_commit(oid)?.parent_count(), 2);
	Ok(())
}

#[rstest]
fn commit_with_specific_files(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(_sandbox.path().join("file1"), "content1")?;
	fs::write(_sandbox.path().join("file2"), "content2")?;
	fs::write(_sandbox.path().join("file3"), "content3")?;

	repo.add_glob(vec!["*"])?;

	let commit_opts = CommitOptions {
		message: "commit only file1 and file2".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("file1"), PathBuf::from("file2")]),
	};
	let oid = repo.commit(commit_opts)?;

	let commit = repo.repo().find_commit(oid)?;
	let tree = commit.tree()?;
	assert!(tree.get_path(Path::new("file1")).is_ok());
	assert!(tree.get_path(Path::new("file2")).is_ok());
	assert!(tree.get_path(Path::new("file3")).is_err());

	Ok(())
}

#[rstest]
fn commit_with_specific_files_and_check_working_directory(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(_sandbox.path().join("file1"), "content1")?;
	fs::write(_sandbox.path().join("file2"), "content2")?;
	fs::write(_sandbox.path().join("file3"), "content3")?;

	repo.add_glob(vec!["*"])?;

	let commit_opts = CommitOptions {
		message: "commit only file1 and file2".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("file1"), PathBuf::from("file2")]),
	};
	let oid = repo.commit(commit_opts)?;

	let commit = repo.repo().find_commit(oid)?;
	let tree = commit.tree()?;

	tree.get_path(Path::new("file1")).unwrap();
	tree.get_path(Path::new("file2")).unwrap();
	assert!(tree.get_path(Path::new("file3")).is_err());

	let status = repo.repo().statuses(None)?;
	let changed_files = status.iter().map(|s| s.path().unwrap().to_string()).collect::<Vec<_>>();
	assert_eq!(changed_files, vec!["file3"]);

	Ok(())
}

#[rstest]
fn commit_with_file_deletion(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(_sandbox.path().join("file1"), "content1")?;
	fs::write(_sandbox.path().join("file2"), "content2")?;
	fs::write(_sandbox.path().join("file3"), "content3")?;

	repo.add_glob(vec!["*"])?;

	let commit_opts = CommitOptions {
		message: "initial commit".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("file1"), PathBuf::from("file2"), PathBuf::from("file3")]),
	};
	let oid = repo.commit(commit_opts)?;

	let commit = repo.repo().find_commit(oid)?;
	let tree = commit.tree()?;

	tree.get_path(Path::new("file1")).unwrap();
	tree.get_path(Path::new("file2")).unwrap();
	tree.get_path(Path::new("file3")).unwrap();

	fs::remove_file(_sandbox.path().join("file2"))?;
	repo.add_glob(vec!["*"])?;

	let commit_opts = CommitOptions {
		message: "delete file2".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("file2")]),
	};
	let oid = repo.commit(commit_opts)?;

	let commit = repo.repo().find_commit(oid)?;
	let tree = commit.tree()?;

	assert!(tree.get_path(Path::new("file1")).is_ok());
	assert!(tree.get_path(Path::new("file2")).is_err());
	assert!(tree.get_path(Path::new("file3")).is_ok());

	let status = repo.repo().statuses(None)?;
	let changed_files = status.iter().map(|s| s.path().unwrap().to_string()).collect::<Vec<_>>();
	assert!(changed_files.is_empty());

	Ok(())
}

#[rstest]
fn commit_excludes_ds_store(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(_sandbox.path().join("file1"), "content1")?;
	fs::write(_sandbox.path().join(".DS_Store"), "junk")?;
	fs::create_dir_all(_sandbox.path().join("nested"))?;
	fs::write(_sandbox.path().join("nested/.DS_Store"), "junk")?;

	repo.add_glob(vec!["*"])?;

	let oid = repo.commit(CommitOptions {
		message: "publish everything including trash".to_string(),
		parent_refs: None,
		files: Some(vec![
			PathBuf::from("file1"),
			PathBuf::from(".DS_Store"),
			PathBuf::from("nested/.DS_Store"),
		]),
	})?;

	let tree = repo.repo().find_commit(oid)?.tree()?;
	assert!(tree.get_path(Path::new("file1")).is_ok());
	assert!(tree.get_path(Path::new(".DS_Store")).is_err());
	assert!(tree.get_path(Path::new("nested/.DS_Store")).is_err());

	assert!(repo.status(true)?.is_empty());
	assert!(repo.status(false)?.is_empty());

	Ok(())
}

#[rstest]
fn commit_purges_already_tracked_ds_store(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	// Simulate a `.DS_Store` committed before the trash filter existed, by staging + committing it
	// directly through git2 (bypassing Repo::commit).
	fs::write(_sandbox.path().join("file1"), "content1")?;
	fs::write(_sandbox.path().join(".DS_Store"), "junk")?;
	{
		let git = repo.repo();
		let mut index = git.index()?;
		index.add_path(Path::new("file1"))?;
		index.add_path(Path::new(".DS_Store"))?;
		index.write()?;
		let tree = git.find_tree(index.write_tree()?)?;
		let sig = Signature::now("test-user", "test@email.com")?;
		let parent = git.head()?.peel_to_commit()?;
		git.commit(Some("HEAD"), &sig, &sig, "legacy commit with trash", &tree, &[&parent])?;
	}
	assert!(repo.repo().head()?.peel_to_tree()?.get_path(Path::new(".DS_Store")).is_ok());

	// A later publish must purge the tracked `.DS_Store` (git rm --cached) while keeping other files
	// and persist the cleaned index so `.DS_Store` does not stay pending after publishing.
	fs::write(_sandbox.path().join("file2"), "content2")?;
	repo.add_glob(vec!["*"])?;
	let oid = repo.commit(CommitOptions {
		message: "publish file2".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("file2")]),
	})?;

	let tree = repo.repo().find_commit(oid)?.tree()?;
	assert!(tree.get_path(Path::new("file1")).is_ok());
	assert!(tree.get_path(Path::new("file2")).is_ok());
	assert!(tree.get_path(Path::new(".DS_Store")).is_err());

	// working-tree file stays on disk (rm --cached, not rm)
	assert!(_sandbox.path().join(".DS_Store").exists());
	assert!(repo.repo().index()?.get_path(Path::new(".DS_Store"), 0).is_none());
	assert!(repo.status(true)?.is_empty());
	assert!(repo.status(false)?.is_empty());

	Ok(())
}

#[rstest]
fn open_and_init_ignore_ds_store_on_every_platform(sandbox: TempDir) -> Result {
	let init_dir = sandbox.path().join("init");
	fs::create_dir_all(init_dir.join("nested"))?;
	fs::write(init_dir.join("article.md"), "hello")?;
	fs::write(init_dir.join(".DS_Store"), "junk")?;
	fs::write(init_dir.join("nested/.DS_Store"), "junk")?;

	let init_repo = Repo::init(&init_dir, TestCreds)?;
	{
		let init_tree = init_repo.repo().head()?.peel_to_tree()?;
		assert!(init_tree.get_path(Path::new("article.md")).is_ok());
		assert!(init_tree.get_path(Path::new(".DS_Store")).is_err());
		assert!(init_tree.get_path(Path::new("nested/.DS_Store")).is_err());
		assert!(init_repo.status(false)?.is_empty());
	}

	// Simulate an older clone or non-macOS repo without `.git/info/exclude`.
	let exclude_path = init_repo.repo().path().join("info/exclude");
	fs::write(&exclude_path, "")?;
	drop(init_repo);

	let reopened = Repo::open(&init_dir, TestCreds)?;
	let exclude = fs::read_to_string(&exclude_path)?;
	assert!(exclude.lines().any(|line| line == "**/.DS_Store"));
	reopened.add_all()?;
	assert!(reopened.status(true)?.is_empty());
	assert!(reopened.status(false)?.is_empty());
	assert_eq!(reopened.count_changed_files("")?.changed, 0);

	// Bare repositories must not get an `info/exclude` written by `Repo::open`.
	let bare_dir = sandbox.path().join("bare.git");
	git2::Repository::init_bare(&bare_dir)?;
	let bare_exclude = bare_dir.join("info/exclude");
	if bare_exclude.exists() {
		fs::remove_file(&bare_exclude)?;
	}
	let _bare = Repo::open(&bare_dir, TestCreds)?;
	assert!(!bare_exclude.exists());

	Ok(())
}

#[rstest]
fn commit_whole_index_writes_purged_ds_store_index_to_disk(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file1"), "content1")?;
	fs::write(sandbox.path().join(".DS_Store"), "junk")?;

	{
		let mut index = repo.repo().index()?;
		index.add_path(Path::new("file1"))?;
		index.add_path(Path::new(".DS_Store"))?;
		index.write()?;
	}

	repo.commit(CommitOptions {
		message: "publish all".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("file1"), PathBuf::from(".DS_Store")]),
	})?;

	assert!(repo.repo().index()?.get_path(Path::new(".DS_Store"), 0).is_none());
	assert!(repo.status(true)?.is_empty());
	assert!(repo.status(false)?.is_empty());

	Ok(())
}

/// WasmFS does not move a file's mtime on write. A commit of named files resets the index to HEAD first,
/// and libgit2 keeps the cached stat of every entry whose id did not change: a same-size edit that kept
/// its mtime then looks untouched to `add_all`, and the commit carries the old content.
#[rstest]
fn commit_with_specific_files_takes_an_edit_that_kept_size_and_mtime(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	// ctime moves on this filesystem and cannot be put back; the WasmFS case has nothing to trust in it.
	repo.repo().config()?.set_bool("core.trustctime", false)?;

	let path = sandbox.path().join("file");
	// Older than the index about to be written, so libgit2 does not treat the entry as racily clean.
	let mtime = std::time::SystemTime::now() - std::time::Duration::from_secs(10);

	fs::write(&path, "aaaa")?;
	fs::File::options().write(true).open(&path)?.set_modified(mtime)?;
	repo.add_glob(vec!["file"])?;
	repo.commit_debug()?;

	fs::write(&path, "bbbb")?;
	fs::File::options().write(true).open(&path)?.set_modified(mtime)?;

	let oid = repo.commit(CommitOptions {
		message: "service commit".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("file")]),
	})?;

	let tree = repo.repo().find_commit(oid)?.tree()?;
	let blob = repo.repo().find_blob(tree.get_path(Path::new("file"))?.id())?;
	assert_eq!(std::str::from_utf8(blob.content()).unwrap(), "bbbb");

	Ok(())
}

/// The LFS case needs no filesystem quirk: the file does not change at all, only `.gitattributes` does.
/// Its cached stat still matches, so `add_all` never runs it through the new filter.
#[rstest]
fn commit_with_specific_files_stores_a_file_that_became_lfs_as_a_pointer(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path().join("img.bin");
	// Older than the index about to be written, as a file long in the catalog is.
	let mtime = std::time::SystemTime::now() - std::time::Duration::from_secs(10);
	fs::write(&path, [0u8, 1, 2, 3, 255, 254, 253, 252])?;
	fs::File::options().write(true).open(&path)?.set_modified(mtime)?;
	repo.add_glob(vec!["img.bin"])?;
	repo.commit_debug()?;

	fs::write(sandbox.path().join(".gitattributes"), "*.bin filter=lfs diff=lfs merge=lfs -text\n")?;

	let oid = repo.commit(CommitOptions {
		message: "service commit".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from(".gitattributes"), PathBuf::from("img.bin")]),
	})?;
	let tree = repo.repo().find_commit(oid)?.tree()?;
	let blob = repo.repo().find_blob(tree.get_path(Path::new("img.bin"))?.id())?;
	assert!(
		blob.content().starts_with(b"version https://git-lfs.github.com/spec/v1"),
		"img.bin was committed as {} raw bytes",
		blob.content().len()
	);
	Ok(())
}

/// Git keeps a symlink as a link, not as the files behind it: a named path that is a link to a folder
/// goes into the commit as one entry.
#[cfg(unix)]
#[rstest]
fn commit_with_specific_files_keeps_a_symlink_to_a_folder_as_a_link(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::create_dir(sandbox.path().join("sub"))?;
	fs::write(sandbox.path().join("sub/a.md"), "a")?;
	std::os::unix::fs::symlink("sub", sandbox.path().join("link"))?;

	let oid = repo.commit(CommitOptions {
		message: "commit the link".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("link")]),
	})?;

	let tree = repo.repo().find_commit(oid)?.tree()?;
	assert_eq!(tree.get_path(Path::new("link"))?.filemode(), 0o120000);
	assert!(tree.get_path(Path::new("link/a.md")).is_err());

	Ok(())
}

#[rstest]
fn commit_with_specific_files_leaves_out_an_ignored_file_no_parent_has(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();
	fs::write(root.join(".gitignore"), "*.log\n")?;
	repo.add(".gitignore")?;
	repo.commit_debug()?;

	fs::write(root.join("file"), "content")?;
	fs::write(root.join("local.log"), "never committed")?;
	repo.add("local.log")?; // staged without asking .gitignore, as earlier versions did

	let oid = repo.commit(CommitOptions {
		message: "message".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("file"), PathBuf::from("local.log")]),
	})?;

	let tree = repo.repo().find_commit(oid)?.tree()?;
	assert!(tree.get_path(Path::new("file")).is_ok());
	assert!(tree.get_path(Path::new("local.log")).is_err());
	Ok(())
}

/// A sync leaves the conflict it took into an article unmerged until the article is answered. A file
/// published past it must not stage the conflicted one with its markers: the next stash is built from
/// the index, and a conflict it no longer sees comes back wrapped around the reader's later edits.
#[rstest]
fn committing_past_a_conflict_leaves_it_unmerged(sandbox: TempDir, #[with(&sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();
	fs::write(path.join("conflicted"), "base\n")?;
	fs::write(path.join("clean"), "one\n")?;
	repo.add_all()?;
	repo.commit_debug()?;

	fs::write(path.join("conflicted"), "mine\n")?;
	repo.add("conflicted")?;
	let oid = repo.stash(None)?.unwrap();
	fs::write(path.join("conflicted"), "theirs\n")?;
	repo.add("conflicted")?;
	repo.commit_debug()?;
	assert!(matches!(repo.stash_apply(oid)?, MergeResult::Conflicts(_)));

	fs::write(path.join("clean"), "two\n")?;
	repo.commit(CommitOptions {
		message: "past the conflict".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("clean")]),
	})?;

	let head = repo.repo().head()?.peel_to_tree()?;
	let blob = |name: &str| -> Result<String> {
		let entry = head.get_path(Path::new(name))?;
		Ok(String::from_utf8(repo.repo().find_blob(entry.id())?.content().to_vec()).unwrap())
	};
	assert_eq!(blob("clean")?, "two\n");
	assert_eq!(blob("conflicted")?, "theirs\n");
	assert!(repo.repo().index()?.conflict_get(Path::new("conflicted")).is_ok());

	// Answered and published, it is the commit's now: putting the old conflict back would show it again.
	fs::write(path.join("conflicted"), "settled\n")?;
	repo.commit(CommitOptions {
		message: "the answer".to_string(),
		parent_refs: None,
		files: Some(vec![PathBuf::from("conflicted")]),
	})?;
	assert!(!repo.repo().index()?.has_conflicts());
	Ok(())
}
