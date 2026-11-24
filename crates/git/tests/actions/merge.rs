use std::rc::Rc;

use gramaxgit::actions::merge::Merge;
use test_utils::git::*;
use test_utils::*;

#[rstest]
fn fastforward_merge(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let mut commits = vec!["init".to_string()];

	let path = sandbox.path().join("file");
	fs::write(&path, "content")?;
	repo.new_branch("other")?;
	repo.add_all()?;
	let (_, message) = repo.commit_debug()?;
	commits.push(message);
	fs::write(&path, "content222")?;
	repo.add_all()?;
	let (_, message) = repo.commit_debug()?;
	commits.push(message);

	assert!(path.exists());
	repo.checkout("master", false)?;
	assert!(!path.exists());
	repo.merge(MergeOptions::theirs("other"))?;
	assert!(path.exists());
	assert_eq!(fs::read_to_string(path)?, "content222");

	let mut revwalk = repo.repo().revwalk()?;
	revwalk.push_head()?;

	for (oid, commit_msg) in revwalk.zip(commits.iter().rev()) {
		let commit = repo.repo().find_commit(oid?)?;
		assert_eq!(commit.message().unwrap(), *commit_msg)
	}

	Ok(())
}

#[rstest]
fn normal_merge_no_conflicts(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let mut commits = vec!["init".to_string()];

	let path = sandbox.path();
	fs::write(path.join("file1"), "123")?;
	repo.add("file1")?;
	let (_, message) = repo.commit_debug()?;
	commits.push(message);

	repo.new_branch("dev")?;
	fs::write(path.join("file2"), "123")?;
	repo.add("file2")?;
	let (_, message) = repo.commit_debug()?;
	commits.push(message);

	repo.checkout("master", false)?;
	fs::write(path.join("file3"), "file3")?;
	repo.add("file3")?;
	let (_, message) = repo.commit_debug()?;
	commits.push(message);

	repo.merge(MergeOptions::theirs("dev"))?;

	let mut revwalk = repo.repo().revwalk()?;
	revwalk.push_head()?;

	let merge_commit = repo.repo().find_commit(revwalk.next().unwrap()?)?;
	assert_eq!(merge_commit.parent_count(), 2);
	assert!(merge_commit.message().unwrap().starts_with("Merge branch 'dev' into 'master'\n"));

	let commit = repo.repo().find_commit(revwalk.next().unwrap()?)?;
	assert!(commits.iter().any(|c| c == commit.message().unwrap()));

	let commit = repo.repo().find_commit(revwalk.next().unwrap()?)?;
	assert!(commits.iter().any(|c| c == commit.message().unwrap()));

	Ok(())
}

#[rstest]
fn normal_merge_with_conflicts(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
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
	assert_eq!(conflict.ours, conflict.theirs);
	assert_eq!(conflict.theirs, conflict.ancestor);
	assert_eq!(conflict.ancestor, Some(PathBuf::from("file")));

	const EXPECTED: &str = r#"<<<<<<< ours
master
=======
dev
>>>>>>> theirs
d"#;

	assert_eq!(fs::read_to_string(path.join("file"))?, EXPECTED);

	Ok(())
}

#[rstest]
fn merge_with_rename(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();
	let file = Path::new("file");
	let file_2 = Path::new("file-2");

	fs::write(path.join(file), "qwer\nqwer\nqwer\nqwer\n")?;
	repo.add(file)?;
	repo.commit_debug()?;

	repo.new_branch("branch-2")?;
	fs::write(path.join(file_2), "123\nqwer\nqwer\nqwer\nqwer\n")?;
	fs::remove_file(path.join(file))?;
	repo.add_all()?;
	repo.commit_debug()?;

	assert!(!path.join(file).exists());
	assert!(path.join(file_2).exists());

	repo.checkout("master", false)?;

	assert!(path.join(file).exists());
	assert!(!path.join(file_2).exists());

	fs::write(path.join(file), "456\nqwer\nqwer\nqwer\nqwer\n")?;
	repo.add(file)?;
	repo.commit_debug()?;

	let Ok(MergeResult::Conflicts(res)) = repo.merge(MergeOptions::theirs("branch-2")) else {
		panic!("merge conflict was expected")
	};

	let mut res = res.into_iter();
	assert_eq!(res.next().unwrap().ours, Some(PathBuf::from("file")));
	assert_eq!(res.next().unwrap().theirs, Some(PathBuf::from("file-2")));

	assert_eq!(
		fs::read_to_string(path.join(file_2))?,
		"<<<<<<< ours:file\n456\n=======\n123\n>>>>>>> theirs:file-2\nqwer\nqwer\nqwer\nqwer\n"
	);
	assert!(!path.join(file).exists());

	Ok(())
}

#[rstest]
fn has_merge_conflicts_no_conflicts(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("file"), "init")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(path.join("file_dev"), "dev only")?;
	repo.add("file_dev")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(path.join("file_master"), "master only")?;
	repo.add("file_master")?;
	repo.commit_debug()?;

	let conflicts = repo.has_merge_conflicts("dev")?;
	assert!(conflicts.is_empty());

	Ok(())
}

#[rstest]
fn has_merge_conflicts_with_conflicts(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("file"), "init")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(path.join("file"), "dev content")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(path.join("file"), "master content")?;
	repo.add("file")?;
	repo.commit_debug()?;

	let conflicts = repo.has_merge_conflicts("dev")?;
	assert_eq!(conflicts, vec![PathBuf::from("file")]);

	Ok(())
}

#[rstest]
fn has_merge_conflicts_multiple_files(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("a"), "init")?;
	fs::write(path.join("b"), "init")?;
	repo.add("a")?;
	repo.add("b")?;
	repo.commit_debug()?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(path.join("a"), "dev-a")?;
	fs::write(path.join("b"), "dev-b")?;
	repo.add("a")?;
	repo.add("b")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(path.join("a"), "master-a")?;
	fs::write(path.join("b"), "master-b")?;
	repo.add("a")?;
	repo.add("b")?;
	repo.commit_debug()?;

	let mut conflicts = repo.has_merge_conflicts("dev")?;
	conflicts.sort();
	assert_eq!(conflicts, vec![PathBuf::from("a"), PathBuf::from("b")]);

	Ok(())
}

#[rstest]
fn has_merge_conflicts_with_remote_branch(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	// Create initial commit in remote and clone it
	fs::write(repos.remote_path.join("file"), "init")?;
	repos.remote.add_all()?;
	repos.remote.commit_debug()?;

	repos.local.repo().remote_delete("origin")?;
	repos.local.add_remote("origin", repos.remote_path.display().to_string())?;
	repos.local.fetch(RemoteOptions::default(), Rc::new(|_| {}))?;
	repos.local.checkout("master", false)?;

	// Make change in "file" in remote
	fs::write(repos.remote_path.join("file"), "remote content")?;
	repos.remote.add_all()?;
	repos.remote.commit_debug()?;

	// Make conflicting change in the same file (not committed) in local
	fs::write(repos.local_path.join("file"), "local content")?;
	repos.local.add_all()?;
	repos.local.commit_debug()?;

	// Fetch to update local remote-branch
	repos.local.fetch(RemoteOptions::default(), Rc::new(|_| {}))?;

	let conflicts = repos.local.has_merge_conflicts("origin/master")?;
	assert_eq!(conflicts, vec![PathBuf::from("file")]);

	Ok(())
}

#[rstest]
fn has_merge_conflicts_remote_no_conflicts(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	fs::write(repos.remote_path.join("file"), "init")?;
	repos.remote.add_all()?;
	repos.remote.commit_debug()?;

	repos.local.repo().remote_delete("origin")?;
	repos.local.add_remote("origin", repos.remote_path.display().to_string())?;
	repos.local.fetch(RemoteOptions::default(), Rc::new(|_| {}))?;
	repos.local.checkout("master", false)?;

	// Remote adds new file
	fs::write(repos.remote_path.join("remote_file"), "remote only")?;
	repos.remote.add_all()?;
	repos.remote.commit_debug()?;

	// Local adds another file - no conflicts
	fs::write(repos.local_path.join("local_file"), "local only")?;
	repos.local.add_all()?;
	repos.local.commit_debug()?;

	repos.local.fetch(RemoteOptions::default(), Rc::new(|_| {}))?;

	let conflicts = repos.local.has_merge_conflicts("origin/master")?;
	assert!(conflicts.is_empty());

	Ok(())
}

#[rstest]
fn has_merge_conflicts_with_staged_changes(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("file"), "init")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(path.join("file"), "dev content")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	// staged but not committed change that conflicts with dev
	fs::write(path.join("file"), "master staged content")?;
	repo.add("file")?;

	let conflicts = repo.has_merge_conflicts("dev")?;
	assert_eq!(conflicts, vec![PathBuf::from("file")]);

	Ok(())
}

/// A merge of `dev` stopped on a conflict, where `dev` also committed a file `.gitignore` matches: earlier versions
/// staged explicit paths without asking `.gitignore`, so such files are on remotes.
fn conflict_with_an_ignored_file_from_dev(root: &Path, repo: &Repo<TestCreds>) -> Result {
	fs::write(root.join(".gitignore"), "*.log\n")?;
	fs::write(root.join("file"), "init")?;
	repo.add(".gitignore")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(root.join("file"), "dev\nd")?;
	fs::write(root.join("published.log"), "committed on dev")?;
	repo.add("file")?;
	repo.add("published.log")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(root.join("file"), "master\nd")?;
	repo.add("file")?;
	repo.commit_debug()?;

	let Ok(MergeResult::Conflicts(_)) = repo.merge(MergeOptions::theirs("dev")) else {
		panic!("conflict was expected")
	};
	Ok(())
}

/// What `GitMergeConflictResolver` does: the resolution is written and staged, and the commit names every path the
/// index changed against `HEAD`.
fn resolve_merge_conflict(root: &Path, repo: &Repo<TestCreds>) -> Result<bool> {
	fs::write(root.join("file"), "resolved")?;
	repo.add_glob_force(vec!["file"])?;

	let head = repo.repo().head()?.peel_to_tree()?;
	let index = repo.repo().index()?;
	let changed = repo
		.repo()
		.diff_tree_to_index(Some(&head), Some(&index), None)?
		.deltas()
		.filter_map(|delta| delta.new_file().path().or(delta.old_file().path()).map(Path::to_path_buf))
		.collect::<Vec<_>>();

	let merge = repo.commit(CommitOptions {
		message: "merge".to_string(),
		parent_refs: Some(vec!["master".to_string(), "dev".to_string()]),
		files: Some(changed),
	})?;
	Ok(repo.repo().find_commit(merge)?.tree()?.get_path(Path::new("published.log")).is_ok())
}

#[rstest]
fn resolving_a_merge_keeps_an_ignored_file_the_other_branch_committed(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	conflict_with_an_ignored_file_from_dev(sandbox.path(), &repo)?;

	assert!(
		resolve_merge_conflict(sandbox.path(), &repo)?,
		"the merge deleted a file dev had committed"
	);
	Ok(())
}

// `versionControl/statuses` stages the whole working copy on every read, conflict or not.
#[rstest]
fn staging_everything_during_a_merge_conflict_keeps_an_ignored_file_the_other_branch_committed(
	sandbox: TempDir,
	#[with(&sandbox)] repo: Repo<TestCreds>,
) -> Result {
	conflict_with_an_ignored_file_from_dev(sandbox.path(), &repo)?;

	repo.add_all()?;

	assert!(repo.repo().index()?.get_path(Path::new("published.log"), 0).is_some());
	assert!(
		resolve_merge_conflict(sandbox.path(), &repo)?,
		"the merge deleted a file dev had committed"
	);
	Ok(())
}
