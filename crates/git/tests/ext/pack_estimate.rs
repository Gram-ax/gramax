use test_utils::git::*;
use test_utils::*;

const MB: usize = 1024 * 1024;

fn loose_object_size(repo: &Repo<TestCreds>, path: &str) -> Result<usize> {
	let oid = repo.repo().head()?.peel_to_tree()?.get_path(Path::new(path))?.id().to_string();
	let (dir, file) = oid.split_at(2);
	Ok(fs::metadata(repo.repo().path().join("objects").join(dir).join(file))?.len() as usize)
}

fn assert_within_10_percent(estimate: usize, expected: usize) {
	let diff = estimate.abs_diff(expected) as f64;
	assert!(diff <= expected as f64 * 0.1, "estimate {estimate} is off {expected} by more than 10%");
}

#[rstest]
fn commit_without_new_blobs_is_estimated_at_zero(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	fs::write(repos.local_path.join("file"), random_bytes(MB, 2))?;
	repos.local.add_all()?;
	repos.local.commit_debug()?;
	repos.local.debug_push()?;

	fs::create_dir(repos.local_path.join("moved"))?;
	fs::rename(repos.local_path.join("file"), repos.local_path.join("moved/file"))?;
	repos.local.add_glob(vec!["file", "moved/file"])?;
	repos.local.commit_debug()?;

	assert_eq!(repos.local.estimate_push_pack_bytes()?, 0);
	Ok(())
}

#[rstest]
fn new_branch_without_tracking_ref_counts_only_its_own_commits(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	fs::write(repos.local_path.join("pushed"), random_bytes(MB / 2, 3))?;
	repos.local.add_all()?;
	repos.local.commit_debug()?;
	repos.local.debug_push()?;

	repos.local.new_branch("feature")?;
	fs::write(repos.local_path.join("file"), random_bytes(MB, 4))?;
	repos.local.add_all()?;
	repos.local.commit_debug()?;

	assert!(repos.local.repo().find_reference("refs/remotes/origin/feature").is_err());
	assert_within_10_percent(repos.local.estimate_push_pack_bytes()?, loose_object_size(&repos.local, "file")?);
	Ok(())
}

#[rstest]
fn merge_does_not_count_what_the_remote_already_has(_sandbox: TempDir, #[with(&_sandbox)] repos: Repos) -> Result {
	fs::write(repos.remote_path.join("from-remote"), random_bytes(MB, 5))?;
	repos.remote.add_all()?;
	repos.remote.commit_debug()?;

	fs::write(repos.local_path.join("local"), random_bytes(16 * 1024, 6))?;
	repos.local.add_all()?;
	repos.local.commit_debug()?;
	repos.local.fetch(RemoteOptions::default(), std::rc::Rc::new(|_| {}))?;

	let repo = repos.local.repo();
	let ours = repo.head()?.peel_to_commit()?;
	let theirs = repo.find_reference("refs/remotes/origin/master")?.peel_to_commit()?;
	let tree = repo.find_tree(repo.merge_commits(&ours, &theirs, None)?.write_tree_to(repo)?)?;
	let signature = TestCreds.signature()?;
	repo.commit(Some("HEAD"), &signature, &signature, "merge", &tree, &[&ours, &theirs])?;

	assert_eq!(repos.local.estimate_push_pack_bytes()?, loose_object_size(&repos.local, "local")?);
	Ok(())
}
