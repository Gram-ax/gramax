use test_utils::git::*;
use test_utils::*;

#[rstest]
pub fn add_delete(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	fs::create_dir(sandbox.path().join("dir"))?;
	fs::write(sandbox.path().join("dir/file2"), "content")?;

	repo.add_glob(vec!["file", "dir/file2"])?;

	let status = repo.status(true)?.short_info()?;
	let mut entries = status.entries().iter();

	assert_eq!(entries.next().unwrap().path, Path::new("dir/file2"));
	assert_eq!(entries.next().unwrap().path, Path::new("file"));

	repo.commit_debug()?;

	fs::write(sandbox.path().join("new-file"), "content")?;
	fs::remove_dir_all(sandbox.path().join("dir"))?;
	repo.add_glob(vec!["file", "new-file", "dir", "not-exists"])?;

	let status = repo.status(true)?.short_info()?;
	let mut entries = status.entries().iter();

	let del_dir = entries.next().unwrap();
	assert_eq!(del_dir.path, Path::new("dir/file2"));
	assert_eq!(del_dir.status, StatusEntry::Delete);

	let new = entries.next().unwrap();
	assert_eq!(new.path, Path::new("new-file"));
	assert_eq!(new.status, StatusEntry::New);

	assert!(entries.next().is_none());

	fs::remove_file(sandbox.path().join("file"))?;
	repo.add_glob(vec!["file"])?;

	let status = repo.status(true)?.short_info()?;
	let mut entries = status.entries().iter();

	assert!(entries.any(|e| e.path.eq(Path::new("file"))));

	Ok(())
}

#[rstest]
pub fn add_resolve_rename(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("file"), "content")?;
	fs::create_dir(sandbox.path().join("dir"))?;
	fs::write(sandbox.path().join("dir/file2"), "content")?;
	fs::write(sandbox.path().join("dir/file"), "content")?;

	repo.add_glob(vec!["file", "dir"])?;

	let status = repo.status(true)?.short_info()?;
	let mut entries = status.entries().iter();

	assert_eq!(entries.next().unwrap().path, Path::new("dir/file"));
	assert_eq!(entries.next().unwrap().path, Path::new("dir/file2"));
	assert_eq!(entries.next().unwrap().path, Path::new("file"));

	repo.commit_debug()?;

	fs::rename(sandbox.path().join("dir"), sandbox.path().join("dir_2"))?;

	repo.add_glob(vec!["dir", "dir_2"])?;

	let status = repo.status(true)?.short_info()?;
	let expect = vec![
		StatusInfoEntry {
			path: PathBuf::from("dir/file"),
			status: StatusEntry::Delete,
			added: 0,
			deleted: 0,
			unresolved_count: None,
		},
		StatusInfoEntry {
			path: PathBuf::from("dir/file2"),
			status: StatusEntry::Delete,
			added: 0,
			deleted: 0,
			unresolved_count: None,
		},
		StatusInfoEntry {
			path: PathBuf::from("dir_2/file"),
			status: StatusEntry::New,
			added: 0,
			deleted: 0,
			unresolved_count: None,
		},
		StatusInfoEntry {
			path: PathBuf::from("dir_2/file2"),
			status: StatusEntry::New,
			added: 0,
			deleted: 0,
			unresolved_count: None,
		},
	];

	for entry in expect {
		assert!(status.entries().contains(&entry));
	}

	Ok(())
}

fn index_snapshot(repo: &Repo<TestCreds>) -> Result<std::collections::HashMap<String, String>> {
	let index = repo.repo().index()?;
	let entries = index
		.iter()
		.map(|entry| (String::from_utf8(entry.path.clone()).unwrap(), format!("{entry:?}")))
		.collect();
	Ok(entries)
}

#[rstest]
pub fn add_force_touches_only_given_paths(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();

	fs::write(root.join(".gitignore"), "ignored\n")?;
	fs::create_dir(root.join("dir"))?;
	for name in ["a", "b", "c"] {
		fs::write(root.join("dir").join(name), "content")?;
	}

	repo.add_all()?;
	repo.commit_debug()?;

	let before = index_snapshot(&repo)?;
	assert_eq!(before.len(), 4);

	for name in ["a", "b", "c"] {
		fs::write(root.join("dir").join(name), "content changed")?;
	}

	repo.add_glob_force(vec!["dir/a", "dir/b"])?;

	let after = index_snapshot(&repo)?;

	assert_ne!(before["dir/a"], after["dir/a"]);
	assert_ne!(before["dir/b"], after["dir/b"]);
	assert_eq!(before["dir/c"], after["dir/c"]);
	assert_eq!(before[".gitignore"], after[".gitignore"]);

	Ok(())
}

#[rstest]
pub fn add_force_respects_gitignore(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();

	fs::write(root.join(".gitignore"), "ignored\nignored-dir/\n")?;
	fs::write(root.join("file"), "content")?;
	fs::write(root.join("ignored"), "content")?;
	fs::create_dir(root.join("ignored-dir"))?;
	fs::write(root.join("ignored-dir/nested"), "content")?;

	repo.add_all()?;

	let staged = index_snapshot(&repo)?;
	assert!(!staged.contains_key("ignored"));
	assert!(!staged.contains_key("ignored-dir/nested"));

	repo.add_glob_force(vec!["ignored"])?;
	repo.add_glob_force(vec!["ignored-dir"])?;
	repo.add_glob_force(vec!["file", "ignored", "ignored-dir/nested"])?;

	let staged = index_snapshot(&repo)?;
	assert!(staged.contains_key("file"));
	assert!(!staged.contains_key("ignored"));
	assert!(!staged.contains_key("ignored-dir/nested"));

	Ok(())
}

#[rstest]
pub fn add_force_stages_deletions(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();

	fs::write(root.join("file"), "content")?;
	fs::create_dir(root.join("dir"))?;
	fs::write(root.join("dir/nested"), "content")?;

	repo.add_all()?;
	repo.commit_debug()?;

	fs::remove_file(root.join("file"))?;
	fs::remove_dir_all(root.join("dir"))?;

	repo.add_glob_force(vec!["file", "dir", "not-exists"])?;

	let staged = index_snapshot(&repo)?;
	assert!(!staged.contains_key("file"));
	assert!(!staged.contains_key("dir/nested"));

	let status = repo.status(true)?.short_info()?;
	let entries = status.entries();

	assert!(entries.iter().any(|e| e.path == Path::new("file") && e.status == StatusEntry::Delete));
	assert!(entries
		.iter()
		.any(|e| e.path == Path::new("dir/nested") && e.status == StatusEntry::Delete));

	Ok(())
}

/// An ignored file that is already tracked keeps being staged — the second half of the rule.
///
/// `index.add_all` with `IndexAddOption::DEFAULT` skips an ignored path only while git does not know
/// it. Once a file is in the index, later edits to it stage as usual, ignore rule or not; without
/// that half, a tracked file someone later covered with a `.gitignore` line would quietly stop
/// being committed.
#[rstest]
pub fn add_force_stages_an_ignored_file_that_is_already_tracked(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();

	fs::write(root.join("tracked"), "first")?;
	repo.add_glob(vec!["tracked"])?;
	repo.commit_debug()?;

	// The rule arrives after the file is already in the index.
	fs::write(root.join(".gitignore"), "tracked\n")?;
	fs::write(root.join("tracked"), "second")?;

	repo.add_glob_force(vec!["tracked"])?;

	let staged = index_snapshot(&repo)?;
	assert!(staged.contains_key("tracked"));

	let status = repo.status(true)?.short_info()?;
	assert!(status.entries().iter().any(|entry| entry.path == Path::new("tracked")));

	Ok(())
}

/// A symlink whose target is gone is still a file git tracks, and not a deletion.
///
/// The dispatch between "stage this" and "stage a deletion" used to ask `Path::exists`, which
/// follows the link and answers about its target. A link pointing at something removed therefore
/// arrived as a deletion, and `index.remove_all` took the link out of the index while it was still
/// lying in the working copy.
#[cfg(unix)]
#[rstest]
pub fn add_force_keeps_a_symlink_whose_target_is_missing(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();

	std::os::unix::fs::symlink(root.join("nowhere"), root.join("link"))?;
	assert!(!root.join("link").exists(), "the target is missing, so `exists` says no");

	repo.add_glob_force(vec!["link"])?;

	let staged = index_snapshot(&repo)?;
	assert!(staged.contains_key("link"), "the link itself is what git stores");

	Ok(())
}

/// Paths Gramax stages after it writes, moves or deletes a file go through `add_glob` one by one, not
/// through `index.add_all`, so they used to bypass `.gitignore` and land in the publish list.
#[rstest]
pub fn add_respects_gitignore(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();

	fs::write(root.join(".gitignore"), "*.png\n")?;
	fs::write(root.join("a.png"), "content")?;
	fs::write(root.join("a.md"), "content")?;
	fs::create_dir(root.join("dir"))?;
	fs::write(root.join("dir/b.png"), "content")?;
	fs::create_dir(root.join("img"))?;
	fs::write(root.join("img/c.png"), "content")?;
	fs::write(root.join("img/c.md"), "content")?;

	repo.add_glob(vec!["a.png", "a.md", "dir/b.png", "img"])?;

	let staged = index_snapshot(&repo)?;
	assert!(staged.contains_key("a.md"));
	assert!(staged.contains_key("img/c.md"));
	assert!(!staged.contains_key("a.png"));
	assert!(!staged.contains_key("dir/b.png"));
	assert!(!staged.contains_key("img/c.png"));

	Ok(())
}

fn stage_bypassing_gitignore(repo: &Repo<TestCreds>, path: &str) -> Result {
	let mut index = repo.repo().index()?;
	index.add_path(Path::new(path))?;
	index.write()?;
	Ok(())
}

/// An index that already holds ignored files the old `add_glob` staged sheds them on the next add,
/// whichever way the path arrives; the files themselves stay on disk, and an ignored file that is
/// committed keeps being staged.
#[rstest]
pub fn add_unstages_new_ignored_files(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();

	fs::write(root.join("tracked.png"), "first")?;
	repo.add_glob(vec!["tracked.png"])?;
	repo.commit_debug()?;

	fs::write(root.join(".gitignore"), "*.png\n")?;
	fs::write(root.join("tracked.png"), "second")?;
	fs::create_dir(root.join("dir"))?;
	for path in ["by-path.png", "dir/by-force.png", "by-dot.png"] {
		fs::write(root.join(path), "content")?;
		stage_bypassing_gitignore(&repo, path)?;
	}

	repo.add_glob(vec!["by-path.png", "tracked.png"])?;
	repo.add_glob_force(vec!["dir"])?;

	let staged = index_snapshot(&repo)?;
	assert!(!staged.contains_key("by-path.png"));
	assert!(!staged.contains_key("dir/by-force.png"));
	assert!(staged.contains_key("by-dot.png"));
	assert!(staged.contains_key("tracked.png"));

	repo.add_glob(vec!["."])?;

	let staged = index_snapshot(&repo)?;
	assert!(!staged.contains_key("by-dot.png"));
	assert!(staged.contains_key("tracked.png"));

	fs::write(root.join("by-dot-force.png"), "content")?;
	stage_bypassing_gitignore(&repo, "by-dot-force.png")?;

	repo.add_glob_force(vec!["."])?;

	let staged = index_snapshot(&repo)?;
	assert!(!staged.contains_key("by-dot-force.png"));
	assert!(staged.contains_key("tracked.png"));
	assert!(staged.contains_key(".gitignore"));

	for path in ["by-path.png", "dir/by-force.png", "by-dot.png", "by-dot-force.png"] {
		assert!(root.join(path).exists(), "{path} must stay on disk");
	}

	let status = repo.status(true)?.short_info()?;
	assert!(status
		.entries()
		.iter()
		.all(|entry| entry.path.extension() != Some("png".as_ref()) || entry.path == Path::new("tracked.png")));

	Ok(())
}

/// «й» written as «и» + U+0306 (NFD) — the form macOS hands over for files that came through
/// Finder or a browser, and the form `std::fs::read_dir` returns on APFS, which keeps names as given.
const NAME_NFD: &str = "\u{0438}\u{0306}.docx";
/// The same «й» as one code point (NFC).
const NAME_NFC: &str = "\u{0439}.docx";

/// With `core.precomposeunicode` on (libgit2 sets it at init/clone on macOS), libgit2 composes the
/// names it reads from the working copy into NFC — but only in the workdir iterator
/// (`git_fs_path_diriter_next`, under `GIT_USE_ICONV`), not in `git_index_add_bypath`. A path that
/// reaches `add_path` decomposed is stored decomposed, so the commit carries NFD while every Mac
/// that checks it out then reads the file back as NFC: the NFD entry shows as deleted and the NFC
/// name as new. Core git composes such paths before staging, so the index must hold NFC here.
#[rstest]
pub fn add_composes_decomposed_names_when_precomposeunicode(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let root = sandbox.path();
	repo.repo().config()?.set_bool("core.precomposeunicode", true)?;

	fs::create_dir(root.join("dir"))?;
	fs::write(root.join("dir").join(NAME_NFD), "content")?;
	fs::write(root.join(NAME_NFD), "content")?;

	repo.add_glob(vec![PathBuf::from("dir"), PathBuf::from(NAME_NFD)])?;

	let staged = index_snapshot(&repo)?;
	let mut paths = staged.keys().cloned().collect::<Vec<_>>();
	paths.sort();

	assert_eq!(paths, vec![format!("dir/{NAME_NFC}"), NAME_NFC.to_string()], "index must hold NFC names");

	Ok(())
}

#[rstest]
pub fn add_glob_force_composes_decomposed_names_when_precomposeunicode(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	repo.repo().config()?.set_bool("core.precomposeunicode", true)?;
	fs::write(sandbox.path().join(NAME_NFD), "content")?;

	repo.add_glob_force(vec![PathBuf::from(NAME_NFD)])?;

	assert_eq!(index_snapshot(&repo)?.into_keys().collect::<Vec<_>>(), vec![NAME_NFC.to_string()]);

	Ok(())
}

/// A catalog committed before the fix holds the decomposed name: staging the file again leaves one entry,
/// the composed one, not both.
#[rstest]
pub fn add_replaces_a_decomposed_entry_already_in_the_index(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	repo.repo().config()?.set_bool("core.precomposeunicode", false)?;
	fs::write(sandbox.path().join(NAME_NFD), "content")?;
	repo.add_glob(vec![PathBuf::from(NAME_NFD)])?;
	repo.commit_debug()?;

	repo.repo().config()?.set_bool("core.precomposeunicode", true)?;
	fs::write(sandbox.path().join(NAME_NFD), "changed")?;
	repo.add_glob(vec![PathBuf::from(NAME_NFD)])?;

	assert_eq!(index_snapshot(&repo)?.into_keys().collect::<Vec<_>>(), vec![NAME_NFC.to_string()]);

	Ok(())
}

/// Without the flag (Linux and Windows clones) names are staged as given, as before.
#[rstest]
pub fn add_keeps_decomposed_names_without_precomposeunicode(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	repo.repo().config()?.set_bool("core.precomposeunicode", false)?;
	fs::write(sandbox.path().join(NAME_NFD), "content")?;

	repo.add_glob(vec![PathBuf::from(NAME_NFD)])?;

	assert_eq!(index_snapshot(&repo)?.into_keys().collect::<Vec<_>>(), vec![NAME_NFD.to_string()]);

	Ok(())
}

/// An open workbook keeps its Office owner file (`~$Book.xlsx`) beside it, and on Windows the file is locked: reading it
/// fails. Staging the whole catalog used to read it and abort, so no change was staged and publishing failed (GitHub
/// issue 1090). The owner file is never staged; the workbook and the article are.
#[rstest]
pub fn add_all_skips_office_owner_files(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("article.md"), "content")?;
	repo.add_glob(vec!["."])?;
	repo.commit_debug()?;

	fs::write(sandbox.path().join("article.md"), "changed")?;
	fs::write(sandbox.path().join("Book.xlsx"), "workbook")?;
	let owner = sandbox.path().join("~$Book.xlsx");
	fs::write(&owner, "owner")?;
	#[cfg(unix)]
	{
		use std::os::unix::fs::PermissionsExt;
		// The lock Excel holds on Windows, as a read that fails.
		fs::set_permissions(&owner, fs::Permissions::from_mode(0o000))?;
	}

	repo.add_glob(vec!["."])?;

	let status = repo.status(true)?.short_info()?;
	let mut staged = status.entries().iter().map(|entry| entry.path.clone()).collect::<Vec<_>>();
	staged.sort();
	assert_eq!(staged, vec![PathBuf::from("Book.xlsx"), PathBuf::from("article.md")]);

	Ok(())
}

/// An owner file committed before it was skipped (one Office could read, as on a Mac) still leaves the index once
/// Office removes it: only a file on disk is skipped, never its deletion.
#[rstest]
pub fn add_all_stages_the_deletion_of_a_committed_office_owner_file(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("~$Book.xlsx"), "owner")?;
	let mut index = repo.repo().index()?;
	index.add_path(Path::new("~$Book.xlsx"))?;
	index.write()?;
	repo.commit_debug()?;

	fs::remove_file(sandbox.path().join("~$Book.xlsx"))?;
	repo.add_glob(vec!["."])?;

	let status = repo.status(true)?.short_info()?;
	let staged = status
		.entries()
		.iter()
		.map(|entry| (entry.path.clone(), entry.status.clone()))
		.collect::<Vec<_>>();
	assert_eq!(staged, vec![(PathBuf::from("~$Book.xlsx"), StatusEntry::Delete)]);

	Ok(())
}
