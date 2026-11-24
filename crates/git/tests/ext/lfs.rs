#![cfg(not(target_family = "wasm"))]

use std::cell::RefCell;
use std::rc::Rc;
use std::str::FromStr;

use test_utils::git::*;
use test_utils::*;

const OLD_OID: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const NEW_OID: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const VIDEO_OID: &str = "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc";

fn pointer_text(oid: &str, size: usize) -> String {
	format!("version https://git-lfs.github.com/spec/v1\noid sha256:{oid}\nsize {size}\n")
}

fn pointer_of(text: &str) -> git2_lfs::Pointer {
	git2_lfs::Pointer::from_str(text).unwrap()
}

/// Where `repo` keeps the object of `pointer`, with its directory in place.
fn lfs_object_path(repo: &Repo<TestCreds>, pointer: &str) -> PathBuf {
	let path = repo.repo().path().join("lfs/objects").join(pointer_of(pointer).path());
	fs::create_dir_all(path.parent().unwrap()).unwrap();
	path
}

fn test_creds() -> gramaxgit::creds::AccessTokenCreds {
	gramaxgit::creds::AccessTokenCreds::new("test-user", "test@email.com", "", None, None)
}

/// The libgit2 code and class of a failure, as a command hands them to the app.
type GitError = (Option<i32>, Option<u32>);

fn git_error<T>(result: std::result::Result<T, impl Into<gramaxgit::commands::ErrorInfo>>) -> GitError {
	let info: gramaxgit::commands::ErrorInfo = result.err().expect("the call fails").into();
	(info.code, info.class)
}

fn libgit2(code: git2::ErrorCode, class: git2::ErrorClass) -> GitError {
	git_error(Err::<(), _>(gramaxgit::error::Error::from(git2::Error::new(code, class, ""))))
}

/// What a pull fails with in a repository that has no `origin`.
fn no_origin() -> GitError {
	libgit2(git2::ErrorCode::NotFound, git2::ErrorClass::Config)
}

#[rstest]
fn lfs_scoped_pointer_resolution_uses_commit_tree(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let pointer_old = pointer_text(OLD_OID, 9);
	let pointer_new = pointer_text(NEW_OID, 9);

	fs::write(sandbox.path().join("img.bin"), &pointer_old)?;
	fs::write(sandbox.path().join("readme.md"), "plain text")?;
	repo.add_all()?;
	let (old_commit, _) = repo.commit_debug()?;

	fs::write(sandbox.path().join("img.bin"), &pointer_new)?;
	fs::write(sandbox.path().join("added-later.bin"), &pointer_new)?;
	repo.add_all()?;
	repo.commit_debug()?;

	let paths = vec![
		PathBuf::from("img.bin"),
		PathBuf::from("added-later.bin"),
		PathBuf::from("readme.md"),
		PathBuf::from("missing.bin"),
	];

	// added-later.bin is absent in the old tree, readme.md is not a pointer, missing.bin does not
	// exist at all -> only img.bin resolves; the object is not there yet, so a pull is attempted
	// and fails without a remote
	let scope = repo.read_tree_commit(old_commit)?;
	assert!(repo
		.pull_lfs_objects_exact(&paths, PointerSource::Tree(scope.tree()), None, 0.into())
		.is_err());

	// seed exactly the OLD oid: resolution from the working copy would still see the NEW one and pull
	fs::write(lfs_object_path(&repo, &pointer_old), "old-bytes")?;

	repo.pull_lfs_objects_exact(&paths, PointerSource::Tree(scope.tree()), None, 0.into())?;

	let content = repo.read_tree_commit(old_commit)?.read_to_vec("img.bin")?;
	assert_eq!(content, b"old-bytes");

	assert_eq!(fs::read_to_string(sandbox.path().join("img.bin"))?, pointer_new);
	assert_eq!(repo.status(false)?.len(), 0);

	Ok(())
}

#[rstest]
fn lfs_pull_exact_pulls_again_a_partly_written_object(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let pointer = pointer_text(NEW_OID, 9);
	fs::write(sandbox.path().join("img.bin"), &pointer)?;
	repo.add_all()?;
	repo.commit_debug()?;

	let object_path = lfs_object_path(&repo, &pointer);
	let paths = [PathBuf::from("img.bin")];

	// what an interrupted download of an older git2-lfs left: 4 of the 9 bytes. It is missing, so a
	// pull is attempted, and fails without a remote
	fs::write(&object_path, "new-")?;
	assert_eq!(
		git_error(repo.pull_lfs_objects_exact(&paths, PointerSource::Workdir, None, 0.into())),
		no_origin()
	);

	fs::write(&object_path, "new-bytes")?;
	repo.pull_lfs_objects_exact(&paths, PointerSource::Workdir, None, 0.into())?;

	Ok(())
}

#[rstest]
fn lfs_scoped_pull_command_head_scope_keeps_exact_behavior(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	// HEAD scope resolves the pointer from the working copy, exactly as before
	let pointer = pointer_text(NEW_OID, 9);
	fs::write(sandbox.path().join("img.bin"), &pointer)?;
	repo.add_all()?;
	repo.commit_debug()?;

	let object_path = lfs_object_path(&repo, &pointer);
	fs::write(&object_path, "new-bytes")?;

	drop(repo);

	gramaxgit::commands::pull_lfs_objects(
		sandbox.path(),
		test_creds(),
		gramaxgit::commands::TreeReadScope::Head,
		vec![PathBuf::from("img.bin")],
		false,
		0.into(),
	)
	.unwrap();

	Ok(())
}

#[tokio::test(flavor = "multi_thread")]
#[rstest]
async fn lfs_clone_skip_lfs_pull(sandbox: TempDir) -> Result {
	Repo::clone(
		TestCreds,
		CloneOptions {
			url: "https://github.com/pashokitsme/test-lfs".into(),
			to: sandbox.path().to_path_buf(),
			branch: None,
			depth: None,
			cancel_token: 0,
			allow_non_empty_dir: false,
			is_bare: false,
			skip_lfs_pull: true,
		},
		Rc::new(|_| {}),
	)
	.unwrap();

	let repo = Repo::open(sandbox.path(), TestCreds).unwrap();

	repo.add_remote("origin", "https://github.com/pashokitsme/test-lfs").unwrap();

	let hello_bin = sandbox.path().join("hello.bin");
	assert!(hello_bin.exists());

	let content = fs::read_to_string(&hello_bin).unwrap();
	let git_content = repo.read_tree_head().unwrap().read_to_string("hello.bin").unwrap();
	assert_eq!(content, git_content);

	let pointer = git2_lfs::Pointer::from_str(&content).unwrap();

	let lfs_objects_path = repo.repo().path().join("lfs/objects").join(pointer.path());
	assert!(!lfs_objects_path.exists());

	let statuses = repo.status(false)?;
	assert_eq!(statuses.len(), 0);

	let lfs_callback_hit = RefCell::new(0);

	repo
		.pull_lfs_objects_exact(
			&[PathBuf::from("hello.bin")],
			PointerSource::Workdir,
			Some(Box::new(|progress| {
				info!(?progress);
				*lfs_callback_hit.borrow_mut() += 1;
			})),
			0.into(),
		)
		.unwrap();
	repo.checkout_lfs_paths(&[PathBuf::from("hello.bin")]).unwrap();

	assert!(*lfs_callback_hit.borrow() > 0);

	let statuses = repo.status(false)?;
	assert_eq!(*statuses.short_info().unwrap().entries(), vec![]);

	assert!(lfs_objects_path.exists());

	let lfs_content = fs::read_to_string(&lfs_objects_path).unwrap();
	assert_eq!(std::fs::read_to_string(&hello_bin).unwrap(), lfs_content);

	Ok(())
}

#[rstest]
fn lfs_object_file_returns_local_object_and_skips_plain_blobs(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let pointer = pointer_text(NEW_OID, 9);
	fs::write(sandbox.path().join("clip.mp4"), &pointer)?;
	fs::write(sandbox.path().join("readme.md"), "plain text")?;
	fs::write(
		sandbox.path().join("about-lfs.md"),
		format!("{pointer}{}", "this is how a pointer looks\n".repeat(8)),
	)?;
	repo.add_all()?;
	repo.commit_debug()?;

	let object_path = lfs_object_path(&repo, &pointer);
	fs::write(&object_path, "new-bytes")?;

	drop(repo);

	let head = gramaxgit::commands::TreeReadScope::Head;

	let file = gramaxgit::commands::lfs_object_file(sandbox.path(), test_creds(), head.clone(), Path::new("clip.mp4"), 0.into())
		.unwrap()
		.expect("clip.mp4 is an LFS pointer");
	assert_eq!(file.oid, NEW_OID);
	assert_eq!(file.size, 9);
	assert_eq!(fs::canonicalize(&file.path)?, fs::canonicalize(&object_path)?);

	let plain = gramaxgit::commands::lfs_object_file(sandbox.path(), test_creds(), head.clone(), Path::new("readme.md"), 0.into()).unwrap();
	assert!(plain.is_none());

	let longer_than_a_pointer =
		gramaxgit::commands::lfs_object_file(sandbox.path(), test_creds(), head.clone(), Path::new("about-lfs.md"), 0.into()).unwrap();
	assert!(longer_than_a_pointer.is_none());

	let missing = gramaxgit::commands::lfs_object_file(sandbox.path(), test_creds(), head, Path::new("missing.mp4"), 0.into());
	assert_eq!(git_error(missing), libgit2(git2::ErrorCode::NotFound, git2::ErrorClass::Tree));

	Ok(())
}

#[rstest]
fn lfs_object_file_fails_when_absent_object_cannot_be_pulled(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("clip.mp4"), pointer_text(OLD_OID, 9))?;
	repo.add_all()?;
	repo.commit_debug()?;
	drop(repo);

	let result = gramaxgit::commands::lfs_object_file(
		sandbox.path(),
		test_creds(),
		gramaxgit::commands::TreeReadScope::Head,
		Path::new("clip.mp4"),
		0.into(),
	);
	assert_eq!(git_error(result), no_origin());

	Ok(())
}

#[rstest]
fn lfs_object_file_fails_when_the_pull_brings_nothing(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("clip.mp4"), pointer_text(OLD_OID, 9))?;
	repo.add_all()?;
	repo.commit_debug()?;
	// LFS has nowhere to ask with a remote that is not a URL, and the pull is skipped without an error
	repo.repo().remote("origin", "/somewhere/docs.git")?;
	drop(repo);

	let result = gramaxgit::commands::lfs_object_file(
		sandbox.path(),
		test_creds(),
		gramaxgit::commands::TreeReadScope::Head,
		Path::new("clip.mp4"),
		0.into(),
	);
	assert_eq!(git_error(result), libgit2(git2::ErrorCode::NotFound, git2::ErrorClass::Odb));

	Ok(())
}

#[rstest]
fn lfs_object_file_does_not_take_a_partly_pulled_object(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let pointer = pointer_text(NEW_OID, 9);
	fs::write(sandbox.path().join("clip.mp4"), &pointer)?;
	repo.add_all()?;
	repo.commit_debug()?;

	let object_path = lfs_object_path(&repo, &pointer);
	fs::write(&object_path, "new-")?;
	drop(repo);

	let result = gramaxgit::commands::lfs_object_file(
		sandbox.path(),
		test_creds(),
		gramaxgit::commands::TreeReadScope::Head,
		Path::new("clip.mp4"),
		0.into(),
	);
	assert_eq!(git_error(result), no_origin(), "a 4-byte file is not the 9-byte object, so it is pulled");

	Ok(())
}

#[rstest]
fn lfs_pointer_reads_a_pointer_without_its_object_and_no_plain_blob(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	fs::write(sandbox.path().join("clip.mp4"), pointer_text(NEW_OID, 9))?;
	fs::write(sandbox.path().join("plain.mp4"), vec![7u8; 4096])?;
	repo.add_all()?;
	repo.commit_debug()?;
	let branch = repo.repo().head()?.shorthand().unwrap().to_string();
	drop(repo);

	let pointer_at = |scope, path: &str| gramaxgit::commands::lfs_pointer(sandbox.path(), scope, Path::new(path));
	let head = gramaxgit::commands::TreeReadScope::Head;
	let by_branch = gramaxgit::commands::TreeReadScope::Reference { reference: branch };

	for scope in [head.clone(), by_branch] {
		let pointer = pointer_at(scope, "clip.mp4").unwrap().expect("clip.mp4 is an LFS pointer");
		assert_eq!(pointer.oid, NEW_OID);
		assert_eq!(pointer.size, 9);
	}
	assert!(pointer_at(head.clone(), "plain.mp4").unwrap().is_none());
	assert_eq!(
		git_error(pointer_at(head, "missing.mp4")),
		libgit2(git2::ErrorCode::NotFound, git2::ErrorClass::Tree)
	);

	Ok(())
}

#[rstest]
fn lfs_eager_pull_leaves_objects_of_skipped_extensions(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	let image = pointer_text(OLD_OID, 9);
	let mp4 = pointer_text(NEW_OID, 9);
	let webm = pointer_text(VIDEO_OID, 9);

	fs::create_dir_all(sandbox.path().join("media"))?;
	fs::write(sandbox.path().join("img.png"), &image)?;
	fs::write(sandbox.path().join("clip.MP4"), &mp4)?;
	fs::write(sandbox.path().join("media/talk.webm"), &webm)?;
	repo.add_all()?;
	repo.commit_debug()?;

	let tree = repo.repo().head()?.peel_to_tree()?;
	let skipped = vec!["mp4".to_string(), "webm".to_string()];

	let eager = repo.find_eager_pull_lfs_objects(&tree, &skipped)?;
	assert_eq!(eager, vec![pointer_of(&image)]);

	// the same object under a name that is not skipped is still needed by that file
	fs::write(sandbox.path().join("clip.bin"), &mp4)?;
	repo.add_all()?;
	repo.commit_debug()?;
	let tree = repo.repo().head()?.peel_to_tree()?;
	let mut eager = repo.find_eager_pull_lfs_objects(&tree, &skipped)?;
	eager.sort_by_key(|pointer| pointer.hex());
	assert_eq!(eager, vec![pointer_of(&image), pointer_of(&mp4)]);

	let mut everything = repo.find_eager_pull_lfs_objects(&tree, &[])?;
	everything.sort_by_key(|pointer| pointer.hex());
	assert_eq!(everything, vec![pointer_of(&image), pointer_of(&mp4), pointer_of(&webm)]);

	Ok(())
}

/// Resets the process-wide list even when the test panics: other tests in this binary pull eagerly.
struct SkippedExtensions;

impl SkippedExtensions {
	fn set(extensions: &[&str]) -> Self {
		gramaxgit::commands::set_eager_lfs_pull_skipped_extensions(extensions.iter().map(|e| e.to_string()).collect());
		Self
	}
}

impl Drop for SkippedExtensions {
	fn drop(&mut self) {
		gramaxgit::commands::set_eager_lfs_pull_skipped_extensions(Vec::new());
	}
}

#[rstest]
fn lfs_tree_pull_skips_video_only_when_its_extension_is_set(sandbox: TempDir, #[with(&sandbox)] repo: Repo<TestCreds>) -> Result {
	// mp4 only: the other tests of this binary pull no .mp4 eagerly, so the global list does not leak into them
	fs::write(sandbox.path().join("clip.mp4"), pointer_text(NEW_OID, 9))?;
	repo.add_all()?;
	repo.commit_debug()?;
	let tree = repo.repo().head()?.peel_to_tree()?;

	// the repo has no remote: a pull that is attempted fails
	assert_eq!(git_error(repo.pull_lfs_objects_by_tree(&tree, None, 0.into())), no_origin());

	let skipped = SkippedExtensions::set(&["mp4"]);
	repo.pull_lfs_objects_by_tree(&tree, None, 0.into())?;
	let exact = repo.pull_lfs_objects_exact(&[PathBuf::from("clip.mp4")], PointerSource::Workdir, None, 0.into());
	assert_eq!(git_error(exact), no_origin());
	drop(skipped);

	assert_eq!(git_error(repo.pull_lfs_objects_by_tree(&tree, None, 0.into())), no_origin());

	Ok(())
}
