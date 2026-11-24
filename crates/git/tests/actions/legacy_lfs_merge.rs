use gramaxgit::git2::{ObjectType, Oid, Repository, Signature};
use test_utils::git::*;
use test_utils::*;

const OLD: &[u8] = b"legacy workbook bytes\0old";
const NEW: &[u8] = b"incoming workbook bytes\0new";

fn commit_files(repo: &Repository, reference: &str, parent: Oid, files: &[(&str, &[u8])]) -> Oid {
	let parent = repo.find_commit(parent).unwrap();
	let tree = parent.tree().unwrap();
	let mut builder = repo.treebuilder(Some(&tree)).unwrap();
	for (path, content) in files {
		builder.insert(path, repo.blob(content).unwrap(), 0o100644).unwrap();
	}
	let tree = repo.find_tree(builder.write().unwrap()).unwrap();
	let signature = Signature::now("test", "test@example.com").unwrap();
	repo.commit(Some(reference), &signature, &signature, "test", &tree, &[&parent]).unwrap()
}

fn legacy_repo(repo: &Repo<TestCreds>, root: &Path, remove_lfs: bool, diverged: bool) -> Oid {
	let git = repo.repo();
	let initial = git.head().unwrap().target().unwrap();
	let base = commit_files(
		git,
		"HEAD",
		initial,
		&[
			(".gitattributes", b"*.bin filter=lfs\n"),
			("book.bin", OLD),
			("article.md", b"original\n"),
		],
	);
	git
		.reset(
			&git.find_object(base, Some(ObjectType::Commit)).unwrap(),
			gramaxgit::git2::ResetType::Hard,
			None,
		)
		.unwrap();
	git.branch("incoming", &git.find_commit(base).unwrap(), false).unwrap();
	let attrs: &[u8] = if remove_lfs { b"" } else { b"*.bin filter=lfs\n" };
	let incoming = commit_files(git, "refs/heads/incoming", base, &[(".gitattributes", attrs), ("book.bin", NEW)]);
	if diverged {
		fs::write(root.join("local.md"), "local commit\n").unwrap();
		repo.add("local.md").unwrap();
		repo.commit_debug().unwrap();
	}
	let mut index = git.index().unwrap();
	let mut entry = index.get_path(Path::new("book.bin"), 0).unwrap();
	// OPFS does not provide a reusable stat cache, so checkout must hash the workdir file.
	entry.file_size = 0;
	entry.mtime = gramaxgit::git2::IndexTime::new(0, 0);
	index.add(&entry).unwrap();
	index.write().unwrap();
	incoming
}

#[rstest]
#[case(false, false)]
#[case(true, false)]
#[case(false, true)]
#[case(true, true)]
fn legacy_lfs_merge_after_discard(
	sandbox: TempDir,
	#[with(&sandbox)] repo: Repo<TestCreds>,
	#[case] remove_lfs: bool,
	#[case] diverged: bool,
) -> Result {
	legacy_repo(&repo, sandbox.path(), remove_lfs, diverged);
	fs::write(sandbox.path().join("article.md"), "local edit\n")?;
	repo.add("article.md")?;
	repo.restore([Path::new("article.md")].into_iter(), true)?;
	repo.restore([Path::new("article.md")].into_iter(), false)?;
	assert!(repo.status(true)?.is_empty());
	let mut repo = repo;
	assert!(repo.stash(None)?.is_none());
	assert!(!repo.merge(MergeOptions::theirs("incoming"))?.has_conflicts());
	assert_eq!(fs::read(sandbox.path().join("book.bin"))?, NEW);
	assert_eq!(fs::read(sandbox.path().join("article.md"))?, b"original\n");
	Ok(())
}

#[rstest]
#[case("book.bin")]
#[case("article.md")]
fn legacy_lfs_merge_preserves_unstaged_edits(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>, #[case] edited: &str) -> Result {
	legacy_repo(&repo, sandbox.path(), true, false);
	let git = repo.repo();
	let head = git.head()?.target().unwrap();
	if edited == "article.md" {
		let incoming = git.find_reference("refs/heads/incoming")?.target().unwrap();
		commit_files(git, "refs/heads/incoming", incoming, &[("article.md", b"remote edit\n")]);
	}
	let mut local = OLD.to_vec();
	*local.last_mut().unwrap() = b'X';
	fs::write(sandbox.path().join(edited), &local)?;
	assert!(repo.status(true)?.is_empty());
	assert!(repo.merge(MergeOptions::theirs("incoming")).is_err());
	assert_eq!(git.head()?.target().unwrap(), head);
	assert_eq!(fs::read(sandbox.path().join(edited))?, local);
	Ok(())
}

#[rstest]
fn legacy_lfs_merge_preserves_staged_workbook(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	legacy_repo(&repo, sandbox.path(), true, false);
	fs::write(sandbox.path().join("book.bin"), "staged local edit\n")?;
	repo.add("book.bin")?;
	let tree_before = repo.repo().index()?.write_tree()?;
	assert!(repo.merge(MergeOptions::theirs("incoming")).is_err());
	assert_eq!(repo.repo().index()?.write_tree()?, tree_before);
	assert_eq!(fs::read(sandbox.path().join("book.bin"))?, b"staged local edit\n");
	Ok(())
}

#[rstest]
fn legacy_lfs_merge_smudges_an_incoming_pointer(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let parent = legacy_repo(&repo, sandbox.path(), false, false);
	let pointer = gramaxgit::lfs::Pointer::from_blob_bytes(NEW).unwrap();
	let mut serialized = Vec::new();
	pointer.write_pointer(&mut serialized).unwrap();
	pointer.write_blob_bytes(&repo.repo().path().join("lfs/objects"), NEW).unwrap();
	let incoming = commit_files(repo.repo(), "refs/heads/incoming", parent, &[("book.bin", &serialized)]);
	assert!(!repo.merge(MergeOptions::theirs("incoming"))?.has_conflicts());
	assert_eq!(fs::read(sandbox.path().join("book.bin"))?, NEW);
	let expected = repo.repo().find_commit(incoming)?.tree()?.get_path(Path::new("book.bin"))?.id();
	assert_eq!(repo.repo().index()?.get_path(Path::new("book.bin"), 0).unwrap().id, expected);
	Ok(())
}

#[cfg(unix)]
#[rstest]
fn legacy_lfs_merge_preserves_a_local_symlink(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	legacy_repo(&repo, sandbox.path(), true, false);
	let path = sandbox.path().join("book.bin");
	fs::write(sandbox.path().join("other.bin"), OLD)?;
	fs::remove_file(&path)?;
	std::os::unix::fs::symlink("other.bin", &path)?;
	assert!(repo.merge(MergeOptions::theirs("incoming")).is_err());
	assert_eq!(fs::read_link(path)?, Path::new("other.bin"));
	Ok(())
}
