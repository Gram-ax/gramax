use test_utils::git::*;
use test_utils::*;

#[rstest]
fn diff_head2workdir(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add_glob(vec!["file"])?;
	repo.commit_debug()?;

	fs::write(sandbox.path().join("file2"), "content2")?;
	fs::write(sandbox.path().join("file"), "qwer")?;

	repo.add_glob(vec!["file", "file2"])?;

	let opts = DiffConfig {
		compare: DiffCompareOptions::Tree2Workdir { tree: None },
		renames: false,
		use_merge_base: false,
		pathspecs: None,
	};

	let diff = repo.diff(opts)?;

	assert!(diff.has_changes);
	assert_eq!(diff.added, 2);
	assert_eq!(diff.deleted, 1);
	assert_eq!(diff.files.len(), 2);

	let file1 = &diff.files[0];
	assert_eq!(file1.path, PathBuf::from("file"));
	assert_eq!(file1.old_path, Some(PathBuf::from("file")));
	assert_eq!(file1.status, StatusEntry::Modified);
	assert_eq!(file1.added, 1);
	assert_eq!(file1.deleted, 1);

	let file2 = &diff.files[1];
	assert_eq!(file2.path, PathBuf::from("file2"));
	assert_eq!(file2.old_path, Some(PathBuf::from("file2")));
	assert_eq!(file2.status, StatusEntry::New);
	assert_eq!(file2.added, 1);
	assert_eq!(file2.deleted, 0);

	Ok(())
}

#[rstest]
fn diff_head2workdir_with_renames(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content\ncontent\ncontent\ncontent")?;
	repo.add("file")?;
	repo.commit_debug()?;

	fs::write(sandbox.path().join("file2"), "content\ncontent\n123\ncontent")?;
	fs::remove_file(sandbox.path().join("file"))?;

	repo.add_glob(vec!["file2", "file"])?; // ! Important to add to index first

	let opts = DiffConfig {
		compare: DiffCompareOptions::Tree2Workdir { tree: None },
		renames: true,
		use_merge_base: false,
		pathspecs: None,
	};
	let diff = repo.diff(opts)?;

	assert!(diff.has_changes);
	assert_eq!(diff.files.len(), 1);
	assert_eq!(diff.files[0].path, PathBuf::from("file2"));
	assert_eq!(diff.files[0].old_path, Some(PathBuf::from("file")));
	assert_eq!(diff.files[0].status, StatusEntry::Rename);

	Ok(())
}

#[rstest]
fn diff_tree2tree(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.new_branch("feature")?;
	repo.checkout("feature", true)?;

	fs::write(sandbox.path().join("file"), "new content")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.checkout("master", true)?;

	let master_commit = repo.repo().head()?.peel_to_commit()?;
	let feature_commit = repo.repo().find_commit(repo.repo().refname_to_id("refs/heads/feature")?)?;

	let opts = DiffConfig {
		compare: DiffCompareOptions::Tree2Tree {
			new: OidInfo::from(&feature_commit.id()),
			old: OidInfo::from(&master_commit.id()),
		},
		renames: false,
		use_merge_base: false,
		pathspecs: None,
	};

	let diff = repo.diff(opts)?;

	assert!(diff.has_changes);
	assert_eq!(diff.added, 1);
	assert_eq!(diff.deleted, 1);
	assert_eq!(diff.files.len(), 1);

	let file = &diff.files[0];
	assert_eq!(file.path, PathBuf::from("file"));
	assert_eq!(file.old_path, Some(PathBuf::from("file")));
	assert_eq!(file.status, StatusEntry::Modified);
	assert_eq!(file.added, 1);
	assert_eq!(file.deleted, 1);

	Ok(())
}

#[rstest]
fn diff_tree2index(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add("file")?;
	repo.commit_debug()?;

	let commit = repo.repo().head()?.peel_to_commit()?;

	fs::write(sandbox.path().join("file"), "modified content")?;
	repo.add("file")?;

	let opts = DiffConfig {
		compare: DiffCompareOptions::Tree2Index {
			tree: Some(OidInfo::from(&commit.id())),
		},
		renames: false,
		use_merge_base: false,
		pathspecs: None,
	};

	let diff = repo.diff(opts)?;

	assert!(diff.has_changes);
	assert_eq!(diff.added, 1);
	assert_eq!(diff.deleted, 1);
	assert_eq!(diff.files.len(), 1);

	let file = &diff.files[0];
	assert_eq!(file.path, PathBuf::from("file"));
	assert_eq!(file.old_path, Some(PathBuf::from("file")));
	assert_eq!(file.status, StatusEntry::Modified);
	assert_eq!(file.added, 1);
	assert_eq!(file.deleted, 1);

	Ok(())
}

#[rstest]
fn diff_tree2workdir(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add("file")?;
	repo.commit_debug()?;

	let commit = repo.repo().head()?.peel_to_commit()?;

	fs::write(sandbox.path().join("file"), "modified content")?;

	let opts = DiffConfig {
		compare: DiffCompareOptions::Tree2Workdir {
			tree: Some(OidInfo::from(&commit.id())),
		},
		renames: false,
		use_merge_base: false,
		pathspecs: None,
	};

	let diff = repo.diff(opts)?;

	assert!(diff.has_changes);
	assert_eq!(diff.added, 1);
	assert_eq!(diff.deleted, 1);
	assert_eq!(diff.files.len(), 1);

	let file = &diff.files[0];
	assert_eq!(file.path, PathBuf::from("file"));
	assert_eq!(file.old_path, Some(PathBuf::from("file")));
	assert_eq!(file.status, StatusEntry::Modified);
	assert_eq!(file.added, 1);
	assert_eq!(file.deleted, 1);

	Ok(())
}

#[rstest]
fn diff_root_commit_against_empty_tree(sandbox: TempDir) -> Result {
	// `Repo::init` commits whatever is already on disk, so this repository's only commit is a root
	// commit carrying both files — the shape `versionControl/statuses` has to cope with.
	let path = sandbox.path().join("root-repo");
	fs::create_dir(&path)?;
	fs::write(path.join("file"), "content")?;
	fs::write(path.join("file2"), "content2")?;

	let repo = Repo::init(&path, TestCreds)?;

	let root_commit = repo.repo().head()?.peel_to_commit()?;
	assert_eq!(root_commit.parent_count(), 0);

	// A root commit has no parent to diff against, and the callers still need to know what it
	// introduced. Git's well-known empty tree is that missing parent: everything reads as added.
	let opts = DiffConfig {
		compare: DiffCompareOptions::Tree2Tree {
			new: OidInfo::from(&root_commit.id()),
			old: OidInfo("4b825dc642cb6eb9a060e54bf8d69288fbee4904".to_owned()),
		},
		renames: true,
		use_merge_base: false,
		pathspecs: None,
	};

	let diff = repo.diff(opts)?;

	assert!(diff.has_changes);
	assert_eq!(diff.added, 2);
	assert_eq!(diff.deleted, 0);
	assert_eq!(diff.files.len(), 2);
	assert_eq!(diff.files[0].path, PathBuf::from("file"));
	assert_eq!(diff.files[0].status, StatusEntry::New);
	assert_eq!(diff.files[1].path, PathBuf::from("file2"));
	assert_eq!(diff.files[1].status, StatusEntry::New);

	Ok(())
}

#[rstest]
fn diff_tree2tree_reports_lfs_pointer_size(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add("file")?;
	let (old, _) = repo.commit_debug()?;

	let pointer = format!(
		"version https://git-lfs.github.com/spec/v1\noid sha256:{}\nsize 81120063\n",
		"a".repeat(64)
	);
	fs::write(sandbox.path().join("archive.zip"), pointer)?;
	repo.add("archive.zip")?;
	let (new, _) = repo.commit_debug()?;

	let diff = repo.diff(DiffConfig {
		compare: DiffCompareOptions::Tree2Tree {
			new: OidInfo(new.to_string()),
			old: OidInfo(old.to_string()),
		},
		renames: true,
		use_merge_base: false,
		pathspecs: None,
	})?;

	assert_eq!(diff.files.len(), 1);
	assert!(diff.files[0].is_lfs);
	assert_eq!(diff.files[0].size, 81120063);
	Ok(())
}

#[rstest]
fn diff_tree2tree_lists_large_file_without_counting_its_lines(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	repo.add("file")?;
	let (old, _) = repo.commit_debug()?;

	fs::write(sandbox.path().join("large"), "line\n".repeat(1024 * 1024))?;
	fs::write(sandbox.path().join("file"), "content\nmore")?;
	repo.add_glob(vec!["large", "file"])?;
	let (new, _) = repo.commit_debug()?;

	let diff = repo.diff(DiffConfig {
		compare: DiffCompareOptions::Tree2Tree {
			new: OidInfo(new.to_string()),
			old: OidInfo(old.to_string()),
		},
		renames: true,
		use_merge_base: false,
		pathspecs: None,
	})?;

	assert_eq!(diff.files.len(), 2);
	let large = diff.files.iter().find(|f| f.path.as_path() == std::path::Path::new("large")).unwrap();
	assert_eq!(large.status, StatusEntry::New);
	assert_eq!(large.added, 0);
	assert!(!large.is_lfs);
	assert_eq!(diff.added, 2);
	assert_eq!(diff.deleted, 1);
	Ok(())
}

#[rstest]
fn diff_large_video_renames_use_only_object_ids(
	sandbox: TempDir,
	#[with(&sandbox)] repo: Repo<TestCreds>,
	#[values("index", "tree", "workdir")] comparison: &str,
	#[values(false, true)] use_merge_base: bool,
) -> Result {
	let large = b"video frame\n".repeat(300_000);
	fs::write(sandbox.path().join("old-video.mp4"), &large)?;
	fs::write(sandbox.path().join("unchanged-video.mp4"), b"other video frame\n".repeat(200_000))?;
	fs::write(
		sandbox.path().join("old-[article].md"),
		"first line\nsecond line\nthird line\nfourth line\n",
	)?;
	repo.add_glob(vec!["*"])?;
	let (old, _) = repo.commit_debug()?;

	let mut changed = large.clone();
	changed.extend_from_slice(b"another frame\n");
	fs::write(sandbox.path().join("new-video.mp4"), changed)?;
	fs::remove_file(sandbox.path().join("old-video.mp4"))?;
	fs::rename(sandbox.path().join("unchanged-video.mp4"), sandbox.path().join("moved-video.mp4"))?;
	fs::write(
		sandbox.path().join("new-[article].md"),
		"first line\nsecond line\nthird line\nchanged line\n",
	)?;
	fs::remove_file(sandbox.path().join("old-[article].md"))?;
	repo.add_glob(vec!["*"])?;

	let tree = Some(OidInfo(old.to_string()));
	let compare = match comparison {
		"index" => DiffCompareOptions::Tree2Index { tree },
		"workdir" => DiffCompareOptions::Tree2Workdir { tree },
		"tree" => {
			let (new, _) = repo.commit_debug()?;
			DiffCompareOptions::Tree2Tree {
				old: OidInfo(old.to_string()),
				new: OidInfo(new.to_string()),
			}
		}
		_ => unreachable!(),
	};
	let diff = repo.diff(DiffConfig {
		compare,
		renames: true,
		use_merge_base,
		pathspecs: None,
	})?;

	let find = |path: &str| diff.files.iter().find(|file| file.path == PathBuf::from(path)).unwrap();
	assert_eq!(find("new-video.mp4").status, StatusEntry::New);
	assert_eq!(find("old-video.mp4").status, StatusEntry::Delete);
	assert_eq!(find("moved-video.mp4").status, StatusEntry::Rename);
	assert_eq!(find("moved-video.mp4").old_path, Some(PathBuf::from("unchanged-video.mp4")));
	assert_eq!(find("new-[article].md").status, StatusEntry::Rename);
	assert_eq!(find("new-[article].md").old_path, Some(PathBuf::from("old-[article].md")));
	assert_eq!(find("new-[article].md").added, 1);
	assert_eq!(find("new-[article].md").deleted, 1);
	assert_eq!(diff.files.len(), 4);
	Ok(())
}

#[rstest]
fn diff_unstaged_same_size_edit_does_not_require_a_stored_blob(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("article.md"), "first line\nsecond line\nthird line\nfourth line\n")?;
	repo.add("article.md")?;
	repo.commit_debug()?;
	fs::write(sandbox.path().join("article.md"), "first line\nsecond line\nthird line\nedited line\n")?;
	let diff = repo.diff(DiffConfig {
		compare: DiffCompareOptions::Tree2Workdir { tree: None },
		renames: true,
		use_merge_base: false,
		pathspecs: None,
	})?;
	assert_eq!(diff.files.len(), 1);
	assert_eq!(diff.files[0].status, StatusEntry::Modified);
	assert_eq!(diff.files[0].added, 1);
	assert_eq!(diff.files[0].deleted, 1);
	Ok(())
}

#[rstest]
fn diff_submodule_changes_do_not_require_its_commit_in_the_catalog(
	sandbox: TempDir,
	#[with(&sandbox)] repo: Repo<TestCreds>,
	#[values(false, true)] added: bool,
) -> Result {
	fs::write(sandbox.path().join("article.md"), "content")?;
	repo.add("article.md")?;
	repo.commit_debug()?;
	let mut index = repo.repo().index()?;
	let mut entry = index.get_path(std::path::Path::new("article.md"), 0).unwrap();
	entry.path = b"submodule".to_vec();
	entry.mode = 0o160000;
	entry.id = git2::Oid::from_str("1111111111111111111111111111111111111111")?;
	index.add(&entry)?;
	index.write()?;
	if !added {
		let tree = repo.repo().find_tree(index.write_tree()?)?;
		let parent = repo.repo().head()?.peel_to_commit()?;
		let signature = git2::Signature::now("Test", "test@example.com")?;
		repo
			.repo()
			.commit(Some("HEAD"), &signature, &signature, "Add a submodule.", &tree, &[&parent])?;
		index.remove_path(std::path::Path::new("submodule"))?;
		index.write()?;
	}
	let diff = repo.diff(DiffConfig {
		compare: DiffCompareOptions::Tree2Index { tree: None },
		renames: true,
		use_merge_base: false,
		pathspecs: None,
	})?;
	assert_eq!(diff.files.len(), 1);
	assert_eq!(diff.files[0].path, PathBuf::from("submodule"));
	assert_eq!(diff.files[0].status, if added { StatusEntry::New } else { StatusEntry::Delete });
	Ok(())
}

#[rstest]
fn diff_file_replaced_by_a_directory_does_not_compare_large_descendants(
	sandbox: TempDir,
	#[with(&sandbox)] repo: Repo<TestCreds>,
	#[values("delete", "rename", "nested-rename")] action: &str,
) -> Result {
	let nested = action == "nested-rename";
	let moved_path = if nested { "renamed.md/article.md" } else { "renamed.md" };
	let article = b"video frame\n".repeat(100_000);
	fs::write(sandbox.path().join("article"), &article)?;
	if nested {
		fs::write(sandbox.path().join("renamed.md"), "another article\n")?;
	}
	repo.add("article")?;
	repo.commit_debug()?;
	fs::remove_file(sandbox.path().join("article"))?;
	fs::create_dir(sandbox.path().join("article"))?;
	fs::write(sandbox.path().join("article/video.mp4"), b"video frame\n".repeat(300_000))?;
	if nested {
		fs::remove_file(sandbox.path().join("renamed.md"))?;
		fs::create_dir(sandbox.path().join("renamed.md"))?;
	}
	if action != "delete" {
		fs::write(sandbox.path().join(moved_path), article)?;
	}
	repo.add_glob(vec!["*"])?;
	let diff = repo.diff(DiffConfig {
		compare: DiffCompareOptions::Tree2Index { tree: None },
		renames: true,
		use_merge_base: false,
		pathspecs: None,
	})?;
	assert_eq!(diff.files.len(), if nested { 3 } else { 2 });
	let video = diff.files.iter().find(|file| file.path == PathBuf::from("article/video.mp4")).unwrap();
	assert_eq!(video.status, StatusEntry::New);
	if action != "delete" {
		let renamed = diff.files.iter().find(|file| file.path == PathBuf::from(moved_path)).unwrap();
		assert_eq!(renamed.status, StatusEntry::Rename);
		assert_eq!(renamed.old_path, Some(PathBuf::from("article")));
	} else {
		let deleted = diff.files.iter().find(|file| file.path == PathBuf::from("article")).unwrap();
		assert_eq!(deleted.status, StatusEntry::Delete);
	}
	if nested {
		let deleted = diff.files.iter().find(|file| file.path == PathBuf::from("renamed.md")).unwrap();
		assert_eq!(deleted.status, StatusEntry::Delete);
	}
	Ok(())
}
