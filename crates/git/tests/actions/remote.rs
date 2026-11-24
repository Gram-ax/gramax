use std::rc::Rc;

use test_utils::git::*;
use test_utils::*;

#[rstest]
fn no_remotes(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	assert!(!(repo.has_remotes()?));
	Ok(())
}

#[rstest]
fn add_remote(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	repo.add_remote("origin", "https://someurl.com/")?;
	assert!(repo.has_remotes()?);
	Ok(())
}

#[rstest]
fn add_remote_replace(_sandbox: TempDir, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	repo.add_remote("origin", "https://someurl.com/")?;
	assert!(repo.has_remotes()?);

	repo.add_remote("origin", "https://someurl2.com/")?;
	assert!(repo.has_remotes()?);

	assert_eq!(repo.get_remote()?, Some("https://someurl2.com/".to_string()));
	Ok(())
}

#[rstest]
#[case("https://github.com/pashokitsme/android-intent")]
fn clone(sandbox: TempDir, #[case] url: &str) -> Result {
	use std::cell::RefCell;
	use std::rc::Rc;

	let sideband_calls = Rc::new(RefCell::new(0));
	let transfer_calls = Rc::new(RefCell::new(0));
	let checkout_calls = Rc::new(RefCell::new(0));
	let sideband_calls_clone = Rc::clone(&sideband_calls);
	let transfer_calls_clone = Rc::clone(&transfer_calls);
	let checkout_calls_clone = Rc::clone(&checkout_calls);

	assert!(!sandbox.path().join(".git").join(FILE_LOCK_PATH).exists());

	let path = sandbox.path();

	Repo::clone(
		TestCreds,
		CloneOptions {
			url: url.to_string(),
			to: sandbox.path().to_path_buf(),
			branch: None,
			depth: None,
			is_bare: false,
			allow_non_empty_dir: false,
			cancel_token: 0,
			skip_lfs_pull: false,
		},
		Rc::new(move |progress| {
			assert!(path.join(".git").join(FILE_LOCK_PATH).exists());

			match progress {
				RemoteProgress::Sideband { .. } => {
					*sideband_calls_clone.borrow_mut() += 1;
				}
				RemoteProgress::ChunkedTransfer { .. } => {
					*transfer_calls_clone.borrow_mut() += 1;
				}
				RemoteProgress::Checkout { .. } => {
					*checkout_calls_clone.borrow_mut() += 1;
				}
				RemoteProgress::Push { .. } => {}
				RemoteProgress::Finish { .. } => {}
				RemoteProgress::Lfs { .. } => {}
			}
		}),
	)?;

	assert!(!sandbox.path().join(".git").join(FILE_LOCK_PATH).exists());

	assert!(sandbox.path().join(".git").exists());
	assert!(*sideband_calls.borrow() > 0);
	assert!(*transfer_calls.borrow() > 0);
	assert!(*checkout_calls.borrow() > 0);

	let repo = Repo::open(sandbox.path(), TestCreds)?;

	assert!(!repo.has_remotes()?);
	Ok(())
}

#[rstest]
fn clone_empty(sandbox: TempDir) -> Result {
	let path = sandbox.path();
	git2::Repository::init(path.join("remote"))?;
	Repo::clone(
		TestCreds,
		CloneOptions {
			url: path.join("remote").to_str().unwrap().to_string(),
			to: path.join("clone"),
			branch: None,
			depth: None,
			is_bare: false,
			allow_non_empty_dir: false,
			cancel_token: 0,
			skip_lfs_pull: false,
		},
		Rc::new(|_| {}),
	)?;
	let repo = Repo::open(path.join("clone"), TestCreds).unwrap();
	assert!(repo.repo().branches(Some(BranchType::Local))?.count() == 1);
	assert_eq!(repo.repo().head()?.name().unwrap(), "refs/heads/master");

	drop(sandbox);
	Ok(())
}

#[rstest]
fn clone_again(sandbox: TempDir) -> Result {
	let path = sandbox.path();

	git2::Repository::init(path)?;

	Repo::clone(
		TestCreds,
		CloneOptions {
			url: "https://github.com/pashokitsme/android-intent".to_string(),
			to: path.to_path_buf(),
			branch: None,
			depth: None,
			is_bare: false,
			allow_non_empty_dir: true,
			cancel_token: 0,
			skip_lfs_pull: false,
		},
		Rc::new(|_| {}),
	)?;

	let repo = Repo::open(path, TestCreds).unwrap();

	assert!(repo.repo().branches(Some(BranchType::Local))?.count() == 1);
	assert_eq!(repo.repo().head()?.name().unwrap(), "refs/heads/master");

	Ok(())
}

#[rstest]
fn push(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	fs::write(repos.local_path.join("file"), "content")?;
	assert!(repos.local_path.join("file").exists());
	assert!(!repos.remote_path.join("file").exists());

	repos.local.repo().remote_delete("origin")?;
	repos.local.add_remote("origin", repos.remote_path.display().to_string())?;

	repos.local.new_branch("test")?;

	repos.local.add_all()?;
	repos.local.commit_debug()?;
	repos.local.debug_push()?;

	repos.remote.checkout("test", false)?;
	let commit = repos.remote.repo().head()?.peel_to_commit()?;

	commit.tree()?.get_path(Path::new("file"))?;
	Ok(())
}

#[rstest]
fn push_reports_the_volume_of_the_whole_push(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	use std::cell::Cell;

	fs::write(repos.local_path.join("file"), random_bytes(1024 * 1024, 7))?;
	repos.local.add_all()?;
	repos.local.commit_debug()?;
	let estimate = repos.local.estimate_push_pack_bytes()?;

	let first_total = Rc::new(Cell::new(None));
	let sink = first_total.clone();
	repos.local.push(
		RemoteOptions::default(),
		Rc::new(move |progress| {
			if let RemoteProgress::Push { total_bytes, .. } = progress {
				sink.set(sink.get().or(Some(total_bytes)));
			}
		}),
	)?;

	assert_eq!(first_total.get(), Some(estimate));

	// A push to a path reports no pack bytes (libgit2's indexer leaves `received_bytes` at 0); the pack
	// it wrote into the remote is what was sent.
	let pack_bytes = fs::read_dir(repos.remote.repo().path().join("objects/pack"))?
		.filter_map(|entry| entry.ok())
		.filter(|entry| entry.path().extension().is_some_and(|extension| extension == "pack"))
		.map(|entry| entry.metadata().map(|metadata| metadata.len() as usize).unwrap_or(0))
		.sum::<usize>();
	assert!(
		pack_bytes.abs_diff(estimate) as f64 <= estimate as f64 * 0.1,
		"pack {pack_bytes}, estimated {estimate}"
	);
	Ok(())
}

#[rstest]
fn push_new_branch_without_local_default_branch(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	repos.local.new_branch("test")?;
	repos.local.repo().find_branch("master", BranchType::Local)?.delete()?;

	fs::write(repos.local_path.join("file"), "content")?;
	repos.local.add_all()?;
	repos.local.commit_debug()?;
	repos.local.debug_push()?;

	assert!(repos.remote.repo().find_branch("test", BranchType::Local).is_ok());
	Ok(())
}

#[rstest]
fn mismatch_history(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	fs::write(repos.remote_path.join("file"), "content")?;
	repos.remote.add_all()?;
	repos.remote.commit_debug()?;

	assert!(repos.local.debug_push().is_err());
	Ok(())
}

#[rstest]
fn fetch(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	fs::write(repos.remote_path.join("file"), "content")?;
	repos.remote.new_branch("test")?;
	repos.remote.add_all()?;
	repos.remote.commit_debug()?;

	assert!(!repos
		.local
		.branches(None)?
		.any(|b| b.unwrap().0.name().unwrap().unwrap() == "origin/test"));
	repos.local.fetch(RemoteOptions::default(), Rc::new(|_| {}))?;
	repos.local.checkout("test", false)?;
	assert_eq!(repos.local.branch_by_head()?.name()?.unwrap(), "test");
	assert!(repos.local.branches(None)?.any(|b| b.unwrap().0.name().unwrap().unwrap() == "test"));
	Ok(())
}

fn set_upstream(repos: &Repos, branch: &str, upstream: Option<&str>) -> Result {
	repos.local.repo().find_branch(branch, BranchType::Local)?.set_upstream(upstream)?;
	Ok(())
}

fn commit_on_remote(repos: &Repos, branch: &str) -> Result {
	repos.remote.checkout(branch, false)?;
	fs::write(repos.remote_path.join("file"), format!("committed on {branch}"))?;
	repos.remote.add_all()?;
	repos.remote.commit_debug()?;
	Ok(())
}

#[rstest]
fn fetch_stops_tracking_another_branch(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	repos.local.new_branch("feature")?;
	repos.local.debug_push()?;
	// what `git checkout -b feature origin/master` leaves behind
	set_upstream(&repos, "feature", Some("origin/master"))?;
	commit_on_remote(&repos, "master")?;

	repos.local.fetch(RemoteOptions::default(), Rc::new(|_| {}))?;

	let feature = repos.local.branch_by_head()?.short_info()?;
	assert_eq!(feature.remote_name, Some("feature".into()));
	assert_eq!(repos.local.count_changed_files("file")?.pull, 0);
	Ok(())
}

#[rstest]
fn fetch_tracks_branch_of_same_name_when_upstream_is_missing(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	repos.local.new_branch("feature")?;
	repos.local.debug_push()?;
	set_upstream(&repos, "feature", None)?;
	commit_on_remote(&repos, "feature")?;

	repos.local.fetch(RemoteOptions::default(), Rc::new(|_| {}))?;

	let feature = repos.local.branch_by_head()?.short_info()?;
	assert_eq!(feature.remote_name, Some("feature".into()));
	assert_eq!(repos.local.count_changed_files("file")?.pull, 1);
	Ok(())
}

#[rstest]
fn fetch_drops_upstream_to_another_branch_when_own_is_not_on_remote(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	repos.local.new_branch("feature")?;
	set_upstream(&repos, "feature", Some("origin/master"))?;
	commit_on_remote(&repos, "master")?;

	repos.local.fetch(RemoteOptions::default(), Rc::new(|_| {}))?;

	let feature = repos.local.branch_by_head()?.short_info()?;
	assert_eq!(feature.remote_name, None);
	assert_eq!(repos.local.count_changed_files("file")?.pull, 0);
	Ok(())
}

#[rstest]
fn push_tracks_created_branch_even_if_upstream_was_another(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	repos.local.new_branch("feature")?;
	set_upstream(&repos, "feature", Some("origin/master"))?;

	repos.local.debug_push()?;

	let feature = repos.local.branch_by_head()?.short_info()?;
	assert_eq!(feature.remote_name, Some("feature".into()));
	Ok(())
}

#[rstest]
#[case("https://github.com/pashokitsme/android-intent")]
fn auto_add_remote_postfix(_sandbox: TempDir, #[case] url: &str, #[with(&_sandbox)] repo: Repo<TestCreds>) -> Result {
	repo.add_remote("origin", url)?;
	repo.fetch(RemoteOptions::default(), Rc::new(|_| {}))?;
	assert!(repo.has_remotes()?);
	assert_eq!(repo.get_remote()?, Some(format!("{url}.git")));

	Ok(())
}

fn fetch_forced(path: &Path) -> std::result::Result<(), gramaxgit::commands::ErrorInfo> {
	let creds = gramaxgit::creds::AccessTokenCreds::new("test", "test@test.com", "token", None, None);
	gramaxgit::commands::fetch(path, creds, RemoteOptions::default().force(), false)
}

#[rstest]
fn forced_fetch_keeps_checked_out_local_only_branch(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	repos.local.new_branch("codex/local-only")?;
	fs::write(repos.local_path.join("file"), "not pushed")?;
	repos.local.add_all()?;
	let (unpushed, _) = repos.local.commit_debug()?;

	fetch_forced(&repos.local_path).unwrap();

	let local = Repo::open(&repos.local_path, TestCreds)?;
	let head = local.repo().head()?;
	assert_eq!(head.name(), Some("refs/heads/codex/local-only"));
	assert_eq!(head.target(), Some(unpushed));
	assert!(local.repo().find_reference("refs/remotes/origin/master").is_ok());
	Ok(())
}

#[rstest]
fn forced_fetch_keeps_unpushed_commits_of_pushed_branch(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	repos.local.new_branch("feature")?;
	repos.local.debug_push()?;
	fs::write(repos.local_path.join("file"), "not pushed")?;
	repos.local.add_all()?;
	let (unpushed, _) = repos.local.commit_debug()?;

	fetch_forced(&repos.local_path).unwrap();

	let local = Repo::open(&repos.local_path, TestCreds)?;
	assert_eq!(local.repo().head()?.target(), Some(unpushed));
	Ok(())
}

#[rstest]
fn forced_fetch_mirrors_remote_branches_into_bare_repository(sandbox: TempDir) -> Result {
	let remote_path = sandbox.path().join("remote");
	let bare_path = sandbox.path().join("bare");
	fs::create_dir(&remote_path)?;

	let remote = Repo::init(&remote_path, TestCreds)?;
	Repo::clone(
		TestCreds,
		CloneOptions {
			url: remote_path.to_string_lossy().to_string(),
			to: bare_path.clone(),
			branch: Some("master".to_string()),
			is_bare: true,
			depth: None,
			allow_non_empty_dir: false,
			cancel_token: 0,
			skip_lfs_pull: false,
		},
		Rc::new(|_| {}),
	)?;

	fs::write(remote_path.join("file"), "content")?;
	remote.add_all()?;
	let (tip, _) = remote.commit_debug()?;

	fetch_forced(&bare_path).unwrap();

	let bare = Repo::open(&bare_path, TestCreds)?;
	assert_eq!(bare.repo().find_reference("refs/heads/master")?.target(), Some(tip));
	Ok(())
}

/// A lock the way a fetch cut off halfway leaves it: written a while ago.
fn write_lock(path: &Path, age: std::time::Duration) -> Result {
	fs::create_dir_all(path.parent().unwrap())?;
	fs::write(path, "")?;
	fs::File::options()
		.write(true)
		.open(path)?
		.set_modified(std::time::SystemTime::now() - age)?;
	Ok(())
}

fn fetch_locked(path: &Path) -> std::result::Result<(), gramaxgit::commands::ErrorInfo> {
	let creds = gramaxgit::creds::AccessTokenCreds::new("test", "test@test.com", "token", None, None);
	gramaxgit::commands::fetch(path, creds, RemoteOptions::default(), true)
}

#[rstest]
fn fetch_removes_ref_lock_left_by_interrupted_fetch(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	repos.remote.new_branch("no-guide")?;
	fs::write(repos.remote_path.join("file"), "on no-guide")?;
	repos.remote.add_all()?;
	repos.remote.commit_debug()?;

	let git_dir = repos.local_path.join(".git");
	let ref_lock = git_dir.join("refs").join("remotes").join("origin").join("no-guide.lock");
	let fetch_head_lock = git_dir.join("FETCH_HEAD.lock");
	// Older than any live ref write, younger than the ten seconds healthcheck waits for an index lock.
	write_lock(&ref_lock, std::time::Duration::from_secs(5))?;
	write_lock(&fetch_head_lock, std::time::Duration::from_secs(5))?;

	fetch_locked(&repos.local_path).unwrap();

	assert!(!ref_lock.exists());
	assert!(!fetch_head_lock.exists());
	let local = Repo::open(&repos.local_path, TestCreds)?;
	assert!(local.repo().find_reference("refs/remotes/origin/no-guide").is_ok());
	Ok(())
}

#[rstest]
fn fetch_keeps_ref_lock_a_live_process_may_hold(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	repos.remote.new_branch("no-guide")?;
	fs::write(repos.remote_path.join("file"), "on no-guide")?;
	repos.remote.add_all()?;
	repos.remote.commit_debug()?;

	let ref_lock = repos
		.local_path
		.join(".git")
		.join("refs")
		.join("remotes")
		.join("origin")
		.join("no-guide.lock");
	write_lock(&ref_lock, std::time::Duration::ZERO)?;

	assert!(fetch_locked(&repos.local_path).is_err());
	assert!(ref_lock.exists(), "a lock a live process may hold must stay");
	Ok(())
}
