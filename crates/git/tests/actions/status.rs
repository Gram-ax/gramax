use test_utils::git::*;
use test_utils::*;

#[rstest]
fn status(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file1"), "123")?;
	repo.add("file1")?;
	repo.commit_debug()?;

	let file_deleted_path = fs::read_dir(sandbox.path())?.next().unwrap().unwrap().path();
	let file_deleted_name = file_deleted_path.strip_prefix(sandbox.path()).unwrap();
	repo.add_all()?;
	fs::write(sandbox.path().join("new_file"), "123")?;
	fs::remove_file(&file_deleted_path)?;
	fs::create_dir(sandbox.path().join("dir"))?;

	let status = repo.status(false)?.short_info()?;

	assert_eq!(
		status.entries().iter().find(|e| e.path == Path::new("new_file")).map(|e| e.status),
		Some(StatusEntry::New)
	);
	assert_eq!(
		status.entries().iter().find(|e| e.path == file_deleted_name).map(|e| e.status),
		Some(StatusEntry::Delete)
	);

	let status_file = repo.status_file("new_file")?;
	assert_eq!(status_file, StatusEntry::New);

	Ok(())
}

#[rstest]
fn status_with_conflicts(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();
	fs::write(path.join("file"), "init")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(path.join("file"), "dev\nd")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(path.join("file"), "master\nd")?;
	repo.add("file")?;
	repo.commit_debug()?;

	let Ok(MergeResult::Conflicts(conflicts)) = repo.merge(MergeOptions::theirs("dev")) else {
		panic!("conflict was expected")
	};
	let conflict = conflicts.first().unwrap();
	assert_eq!(conflict.base.as_ref().unwrap().path, PathBuf::from("file"));
	assert_eq!(conflict.mine.as_ref().unwrap().path, PathBuf::from("file"));
	assert_eq!(conflict.incoming.as_ref().unwrap().path, PathBuf::from("file"));

	const EXPECTED: &str = r#"<<<<<<< ours
master
=======
dev
>>>>>>> theirs
d"#;

	assert_eq!(fs::read_to_string(path.join("file"))?, EXPECTED);

	let conflicts = repo.conflicts()?;
	assert_eq!(conflicts.len(), 1);
	assert_eq!(
		String::from_utf8(conflicts.first().unwrap().our.as_ref().unwrap().path.clone()).unwrap(),
		"file"
	);

	repo.add_all()?;

	let conflicts = repo.conflicts()?;
	assert_eq!(conflicts.len(), 1);
	assert_eq!(
		String::from_utf8(conflicts.first().unwrap().our.as_ref().unwrap().path.clone()).unwrap(),
		"file"
	);

	Ok(())
}

/// A pointwise question must answer the same thing the full workdir status answers by
/// including — or omitting — the entry, in every state the path can be in.
#[rstest]
fn status_file_matches_full_status(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();
	let target = Path::new("target");

	let deleted_by_full_status = |repo: &Repo<TestCreds>| -> Result<bool> {
		let status = repo.status(false)?.short_info()?;
		Ok(status.entries().iter().any(|e| e.path == target && e.status == StatusEntry::Delete))
	};
	let deleted_by_status_file = |repo: &Repo<TestCreds>| -> Result<bool> { Ok(repo.status_file(target)? == StatusEntry::Delete) };

	// no such path at all
	fs::write(root.join("other"), "content")?;
	repo.add_all()?;
	repo.commit_debug()?;
	assert!(!deleted_by_full_status(&repo)?);
	assert!(!deleted_by_status_file(&repo)?);

	// path is there
	fs::write(root.join(target), "content")?;
	repo.add_all()?;
	repo.commit_debug()?;
	assert!(!deleted_by_full_status(&repo)?);
	assert!(!deleted_by_status_file(&repo)?);

	// deleted in the index, still on disk
	repo.repo().index()?.remove_path(target)?;
	repo.repo().index()?.write()?;
	assert_eq!(deleted_by_full_status(&repo)?, deleted_by_status_file(&repo)?);

	// deleted in the working copy
	repo.add_all()?;
	repo.commit_debug()?;
	fs::write(root.join(target), "content")?;
	repo.add_all()?;
	repo.commit_debug()?;
	fs::remove_file(root.join(target))?;
	assert!(deleted_by_full_status(&repo)?);
	assert!(deleted_by_status_file(&repo)?);

	Ok(())
}

#[rstest]
fn status_info_combines_index_and_workdir_once(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();
	fs::write(root.join("article.md"), "original\n")?;
	repo.add_all()?;
	repo.commit_debug()?;

	fs::write(root.join("article.md"), "staged\n")?;
	repo.add("article.md")?;
	fs::write(root.join("article.md"), "workdir\n")?;

	let status = repo.status_info(false, true, false)?;
	let entries = status.entries();

	assert_eq!(entries.len(), 1);
	assert_eq!(entries[0].path, Path::new("article.md"));
	assert_eq!(entries[0].status, StatusEntry::Unknown);
	// HEAD → workdir is one line replaced, however many times it was staged on the way.
	assert_eq!(entries[0].added, 1);
	assert_eq!(entries[0].deleted, 1);

	let index_status = repo.status_info(true, true, false)?;
	let index_entries = index_status.entries();

	assert_eq!(index_entries.len(), 1);
	assert_eq!(index_entries[0].path, Path::new("article.md"));
	assert_eq!(index_entries[0].status, StatusEntry::Modified);
	assert_eq!(index_entries[0].added, 1);
	assert_eq!(index_entries[0].deleted, 1);
	Ok(())
}

#[rstest]
fn status_info_includes_unresolved_article_conflicts_when_requested(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();
	for path in ["conflict.md", "resolved.md"] {
		fs::write(root.join(path), "original\n")?;
	}
	repo.add_all()?;
	repo.commit_debug()?;
	fs::write(root.join("resolved.md"), "changed\n")?;

	let manifest_dir = repo.repo().path().join("gramax");
	fs::create_dir_all(&manifest_dir)?;
	fs::write(
		manifest_dir.join("conflicts.json"),
		serde_json::json!({
			"files": {
				"conflict.md": { "unresolvedCount": 2 },
				"resolved.md": { "unresolvedCount": 0 }
			},
			"operations": {},
			"version": 1
		})
		.to_string(),
	)?;

	let status = repo.status_info(false, false, true)?;
	let conflict = status.entries().iter().find(|entry| entry.path == Path::new("conflict.md")).unwrap();
	let resolved = status.entries().iter().find(|entry| entry.path == Path::new("resolved.md")).unwrap();
	let serialized = serde_json::to_value(&status).unwrap();
	let serialized_conflict = serialized
		.as_array()
		.and_then(|entries| entries.iter().find(|entry| entry["path"] == "conflict.md"))
		.unwrap();

	assert_eq!(conflict.status, StatusEntry::Conflict);
	assert_eq!(serialized_conflict["unresolvedCount"], 2);
	assert_ne!(resolved.status, StatusEntry::Conflict);
	Ok(())
}
