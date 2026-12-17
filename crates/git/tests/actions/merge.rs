use std::rc::Rc;

use gramaxgit::actions::merge::IncomingCommitInfo;
use gramaxgit::actions::merge::Merge;
use gramaxgit::actions::merge::MergeConflictInfo;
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
	let (base_commit, _) = repo.commit_debug()?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(path.join("file"), "dev\nd")?;
	repo.add("file")?;
	let (incoming_commit, _) = repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(path.join("file"), "master\nd")?;
	repo.add("file")?;
	let (mine_commit, _) = repo.commit_debug()?;

	let Ok(MergeResult::Conflicts(conflicts)) = repo.merge(MergeOptions::theirs("dev")) else {
		panic!("conflict was expected")
	};
	let conflict = conflicts.first().unwrap();
	let base = conflict.base.as_ref().unwrap();
	let mine = conflict.mine.as_ref().unwrap();
	let incoming = conflict.incoming.as_ref().unwrap();
	assert_eq!(base.path, PathBuf::from("file"));
	assert_eq!(mine.path, PathBuf::from("file"));
	assert_eq!(incoming.path, PathBuf::from("file"));

	let expected_base_oid = repo.repo().find_commit(base_commit)?.tree()?.get_path(Path::new("file"))?.id();
	let expected_mine_oid = repo.repo().find_commit(mine_commit)?.tree()?.get_path(Path::new("file"))?.id();
	let expected_incoming_oid = repo.repo().find_commit(incoming_commit)?.tree()?.get_path(Path::new("file"))?.id();
	assert_eq!(base.oid, expected_base_oid.to_string());
	assert_eq!(mine.oid, expected_mine_oid.to_string());
	assert_eq!(incoming.oid, expected_incoming_oid.to_string());

	let frozen = repo.repo().path().join("gramax/blobs");
	assert_eq!(fs::read(frozen.join(&base.oid))?, b"init");
	assert_eq!(fs::read(frozen.join(&mine.oid))?, b"master\nd");
	assert_eq!(fs::read(frozen.join(&incoming.oid))?, b"dev\nd");

	let incoming_commit = repo.repo().find_commit(incoming_commit)?;
	let incoming_signature = incoming_commit.author();
	assert_eq!(conflict.incoming_commit.oid, incoming_commit.id().to_string());
	assert_eq!(conflict.incoming_commit.author_name, incoming_signature.name().unwrap());
	assert_eq!(conflict.incoming_commit.author_email, incoming_signature.email().unwrap());
	assert_eq!(conflict.incoming_commit.timestamp, incoming_signature.when().seconds());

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

	assert_eq!(res.len(), 1);
	let conflict = &res[0];
	assert_eq!(conflict.base.as_ref().unwrap().path, PathBuf::from("file"));
	assert_eq!(conflict.mine.as_ref().unwrap().path, PathBuf::from("file"));
	assert_eq!(conflict.incoming.as_ref().unwrap().path, PathBuf::from("file-2"));

	assert_eq!(
		fs::read_to_string(path.join(file_2))?,
		"<<<<<<< ours:file\n456\n=======\n123\n>>>>>>> theirs:file-2\nqwer\nqwer\nqwer\nqwer\n"
	);
	assert!(!path.join(file).exists());
	let index = repo.repo().index()?;
	assert!(index.get_path(file, 0).is_none());
	assert!(index.get_path(file, 1).is_none());
	assert!(index.get_path(file, 2).is_none());
	assert!(index.get_path(file, 3).is_none());

	Ok(())
}

#[rstest]
fn merge_with_mine_rename(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();
	let old_file = Path::new("release.md");
	let new_file = Path::new("release/_index.md");

	fs::write(path.join(old_file), "qwer\nqwer\nqwer\nqwer\n")?;
	repo.add(old_file)?;
	repo.commit_debug()?;

	repo.new_branch("branch-2")?;
	fs::write(path.join(old_file), "123\nqwer\nqwer\nqwer\nqwer\n")?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::create_dir_all(path.join("release"))?;
	fs::write(path.join(new_file), "456\nqwer\nqwer\nqwer\nqwer\n")?;
	fs::remove_file(path.join(old_file))?;
	repo.add_all()?;
	repo.commit_debug()?;

	let Ok(MergeResult::Conflicts(res)) = repo.merge(MergeOptions::theirs("branch-2")) else {
		panic!("merge conflict was expected")
	};

	assert_eq!(res.len(), 1);
	let conflict = &res[0];
	assert_eq!(conflict.base.as_ref().unwrap().path, PathBuf::from("release.md"));
	assert_eq!(conflict.mine.as_ref().unwrap().path, PathBuf::from("release/_index.md"));
	assert_eq!(conflict.incoming.as_ref().unwrap().path, PathBuf::from("release.md"));

	assert_eq!(
		fs::read_to_string(path.join(new_file))?,
		"<<<<<<< ours:release/_index.md\n456\n=======\n123\n>>>>>>> theirs:release.md\nqwer\nqwer\nqwer\nqwer\n"
	);
	assert!(!path.join(old_file).exists());
	let index = repo.repo().index()?;
	assert!(index.get_path(old_file, 0).is_none());
	assert!(index.get_path(old_file, 1).is_none());
	assert!(index.get_path(old_file, 2).is_none());
	assert!(index.get_path(old_file, 3).is_none());

	Ok(())
}

#[rstest]
fn does_not_coalesce_rename_chain_and_preserves_target_at_old_path(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();
	let a_base = "Article A line 1\nArticle A line 2\nArticle A line 3\nArticle A line 4\nArticle A line 5\n";
	let c_base = "Article C line 1\nArticle C line 2\nArticle C line 3\nArticle C line 4\nArticle C line 5\n";
	fs::write(path.join("a.md"), a_base)?;
	fs::write(path.join("c.md"), c_base)?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.new_branch("incoming")?;
	repo.checkout("incoming", false)?;
	fs::remove_file(path.join("c.md"))?;
	fs::write(path.join("a.md"), format!("{c_base}Article C moved to a\n"))?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::remove_file(path.join("a.md"))?;
	fs::write(path.join("b.md"), format!("{a_base}Article A moved to b\n"))?;
	repo.add_all()?;
	repo.commit_debug()?;

	let result = repo.merge(MergeOptions::theirs("incoming"))?;
	let MergeResult::Conflicts(conflicts) = result else {
		panic!("expected conflicts for rename chain");
	};

	let coalesced_b = conflicts
		.iter()
		.find(|c| c.mine.as_ref().is_some_and(|s| s.path == Path::new("b.md")) && c.incoming.as_ref().is_some_and(|s| s.path == Path::new("a.md")));
	assert!(coalesced_b.is_none());
	assert!(conflicts.iter().any(|c| c.incoming.as_ref().is_some_and(|s| s.path == Path::new("a.md"))));
	let index = repo.repo().index()?;
	assert!(index.get_path(Path::new("a.md"), 3).is_some());

	Ok(())
}

#[rstest]
fn conflict_snapshot_failure_precedes_checkout(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();
	fs::write(path.join("file"), "base")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(path.join("file"), "incoming")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(path.join("file"), "mine")?;
	repo.add("file")?;
	repo.commit_debug()?;
	fs::write(repo.repo().path().join("gramax"), "blocks the snapshot directory")?;

	assert!(repo.merge(MergeOptions::theirs("dev")).is_err());
	assert_eq!(fs::read_to_string(path.join("file"))?, "mine");

	Ok(())
}

#[rstest]
fn existing_conflict_snapshot_is_never_overwritten(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();
	fs::write(path.join("file"), "base")?;
	repo.add("file")?;
	let (base_commit, _) = repo.commit_debug()?;
	let base_oid = repo.repo().find_commit(base_commit)?.tree()?.get_path(Path::new("file"))?.id();
	let frozen = repo.repo().path().join("gramax/blobs");
	fs::create_dir_all(&frozen)?;
	fs::write(frozen.join(base_oid.to_string()), "already frozen")?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(path.join("file"), "incoming")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(path.join("file"), "mine")?;
	repo.add("file")?;
	repo.commit_debug()?;

	assert!(matches!(repo.merge(MergeOptions::theirs("dev"))?, MergeResult::Conflicts(_)));
	assert_eq!(fs::read(frozen.join(base_oid.to_string()))?, b"already frozen");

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

/// Commits what is staged under a chosen name, which `commit_debug` cannot do: it signs everything
/// with the one test identity, and this is about telling several of them apart.
fn commit_as(repo: &Repo<TestCreds>, name: &str, email: &str, message: &str) -> Result<git2::Oid> {
	let raw = repo.repo();
	let signature = git2::Signature::now(name, email)?;
	let tree = raw.find_tree(raw.index()?.write_tree()?)?;
	let parent = raw.head()?.peel_to_commit()?;
	Ok(raw.commit(Some("HEAD"), &signature, &signature, message, &tree, &[&parent])?)
}

/// A pull brings a range, not a commit. Naming its tip beside every conflict puts whoever pushed
/// last next to work somebody else wrote, which is the one thing the label is there to answer.
#[rstest]
fn every_conflict_names_the_commit_that_changed_its_own_file(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();
	fs::write(path.join("one"), "init")?;
	fs::write(path.join("two"), "init")?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(path.join("one"), "theirs one")?;
	repo.add_all()?;
	let anna = commit_as(&repo, "Anna Orlova", "anna@example.org", "one, by anna")?;
	fs::write(path.join("two"), "theirs two")?;
	repo.add_all()?;
	let boris = commit_as(&repo, "Boris Koltsov", "boris@example.org", "two, by boris")?;

	repo.checkout("master", false)?;
	fs::write(path.join("one"), "mine one")?;
	fs::write(path.join("two"), "mine two")?;
	repo.add_all()?;
	repo.commit_debug()?;

	let Ok(MergeResult::Conflicts(conflicts)) = repo.merge(MergeOptions::theirs("dev")) else {
		panic!("conflict was expected")
	};
	let at = |name: &str| {
		conflicts
			.iter()
			.find(|conflict| conflict.incoming.as_ref().unwrap().path == PathBuf::from(name))
			.unwrap()
	};

	// The tip still says what was merged — the operation is keyed by it.
	assert_eq!(at("one").incoming_commit.oid, boris.to_string());
	assert_eq!(at("two").incoming_commit.oid, boris.to_string());

	// Absent is absent, not `null`: the manifest reader refuses a record it cannot read, and takes
	// every other conflict in the file down with it.

	// The name beside each conflict is whoever actually wrote it.
	let change = |name: &str| at(name).incoming_change.as_ref().unwrap();
	assert_eq!(change("one").oid, anna.to_string());
	assert_eq!(change("one").author_name, "Anna Orlova");
	assert_eq!(change("one").author_email, "anna@example.org");
	assert_eq!(change("two").oid, boris.to_string());
	assert_eq!(change("two").author_name, "Boris Koltsov");

	Ok(())
}

/// Absent is absent, not `null`: the manifest reader refuses a record it cannot read and throws away
/// every other conflict in the file with it.
#[rstest]
fn a_conflict_nobody_in_the_range_wrote_leaves_the_field_out() {
	let info = MergeConflictInfo {
		base: None,
		mine: None,
		incoming: None,
		incoming_commit: IncomingCommitInfo {
			oid: "tip".to_string(),
			author_name: "Whoever Pushed Last".to_string(),
			author_email: "last@example.org".to_string(),
			timestamp: 0,
		},
		incoming_change: None,
	};

	let json = serde_json::to_value(&info).unwrap();

	assert!(!json.as_object().unwrap().contains_key("incomingChange"));
}

/// Resolving a conflict writes the frozen side back into the working copy, so a side frozen as an LFS
/// pointer would replace the reader's image with 130 bytes of text.
#[rstest]
#[cfg(not(target_family = "wasm"))]
fn conflict_freezes_the_object_an_lfs_pointer_stands_for(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	use std::str::FromStr;

	let pointer = |oid: &str| format!("version https://git-lfs.github.com/spec/v1\noid sha256:{oid}\nsize 9\n");
	let mine_pointer = pointer("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
	let incoming_pointer = pointer("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");

	let path = sandbox.path();
	fs::write(path.join(".gitattributes"), "*.bin filter=lfs diff=lfs merge=lfs -text\n")?;
	fs::write(
		path.join("img.bin"),
		pointer("cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"),
	)?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.new_branch("dev")?;
	repo.checkout("dev", false)?;
	fs::write(path.join("img.bin"), &incoming_pointer)?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(path.join("img.bin"), &mine_pointer)?;
	repo.add_all()?;
	repo.commit_debug()?;

	for (text, bytes) in [(&mine_pointer, b"mine-byte"), (&incoming_pointer, b"inco-byte")] {
		let object = git2_lfs::Pointer::from_str(text).unwrap();
		let object_path = repo.repo().path().join("lfs/objects").join(object.path());
		fs::create_dir_all(object_path.parent().unwrap())?;
		fs::write(&object_path, bytes)?;
	}

	let Ok(MergeResult::Conflicts(conflicts)) = repo.merge(MergeOptions::theirs("dev")) else {
		panic!("conflict was expected")
	};
	let conflict = conflicts
		.iter()
		.find(|conflict| conflict.mine.as_ref().map(|side| side.path.as_path()) == Some(Path::new("img.bin")))
		.unwrap();
	let frozen = repo.repo().path().join("gramax/blobs");

	assert_eq!(fs::read(frozen.join(&conflict.mine.as_ref().unwrap().oid))?, b"mine-byte");
	assert_eq!(fs::read(frozen.join(&conflict.incoming.as_ref().unwrap().oid))?, b"inco-byte");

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
