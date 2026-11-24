//! Switching branches writes what the two branches disagree about, and nothing else.
//!
//! `checkout_tree` over a whole tree walks the working copy: libgit2 builds the list of actions by
//! iterating it (`checkout.c`, `checkout_get_actions`), and on a browser filesystem that walk is the
//! entire cost — measured at 8,1 s of a 9,3 s branch switch on a catalog of 3458 files, where the
//! two branches differed in one file.
//!
//! These tests pin the outcome, not the walk: a native filesystem answers a stat in microseconds, so
//! a scoped checkout and a full one are indistinguishable from here — both write the same files and
//! leave the same working copy. That is deliberate. The walk is what the browser measurement counts
//! (`git::checkout` 8100 → 19 ms in `command-measure.spec.ts`); what can go wrong *here* is the
//! narrowing itself — a path the switch had to touch and no longer does.

use std::time::SystemTime;

use test_utils::git::*;
use test_utils::*;

fn modified_at(path: &std::path::Path) -> SystemTime {
	fs::metadata(path).unwrap().modified().unwrap()
}

/// The file the branches disagree about is written; the one they agree about is not touched at all.
#[rstest]
fn switching_branches_writes_only_what_differs(sandbox: TempDir, #[with(&sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("shared"), "same on both branches")?;
	fs::write(path.join("differs"), "on master")?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.new_branch("other")?;
	repo.checkout("other", false)?;
	fs::write(path.join("differs"), "on other")?;
	repo.add("differs")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	assert_eq!(fs::read_to_string(path.join("differs"))?, "on master");

	// Taken after the working copy has settled on master, so it belongs to the file as this branch
	// left it. A checkout that rewrites everything moves it; one that writes the diff does not.
	let untouched_before = modified_at(&path.join("shared"));

	repo.checkout("other", false)?;

	assert_eq!(fs::read_to_string(path.join("differs"))?, "on other");
	assert_eq!(
		modified_at(&path.join("shared")),
		untouched_before,
		"a file both branches agree about must not be rewritten"
	);

	Ok(())
}

/// A file only one branch has appears and disappears with it.
#[rstest]
fn switching_branches_adds_and_removes_files(sandbox: TempDir, #[with(&sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("kept"), "on both")?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.new_branch("other")?;
	repo.checkout("other", false)?;
	fs::write(path.join("only-on-other"), "added on the branch")?;
	repo.add("only-on-other")?;
	repo.commit_debug()?;

	assert!(path.join("only-on-other").exists());

	repo.checkout("master", false)?;
	assert!(!path.join("only-on-other").exists(), "a file master never had must be gone");
	assert!(path.join("kept").exists());

	repo.checkout("other", false)?;
	assert_eq!(fs::read_to_string(path.join("only-on-other"))?, "added on the branch");

	Ok(())
}

/// An untracked file is not a branch's business, and a switch leaves it where it is.
#[rstest]
fn switching_branches_keeps_an_untracked_file(sandbox: TempDir, #[with(&sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("file"), "committed")?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.new_branch("other")?;
	fs::write(path.join("untracked"), "never staged")?;

	repo.checkout("other", false)?;

	assert_eq!(fs::read_to_string(path.join("untracked"))?, "never staged");

	Ok(())
}

/// A checkout that has to overwrite a local edit refuses, unless it was told to force.
#[rstest]
fn switching_branches_refuses_over_a_local_edit(sandbox: TempDir, #[with(&sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("file"), "base")?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.new_branch("other")?;
	repo.checkout("other", false)?;
	fs::write(path.join("file"), "on other")?;
	repo.add("file")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(path.join("file"), "edited on master, never committed")?;

	let refusal = repo.checkout("other", false).expect_err("the edit is not this checkout's to discard");

	// A number is not something a user can act on. The file that stands in the way is.
	assert!(refusal.to_string().contains("file"), "the refusal has to name what blocks it: {refusal}");
	assert_eq!(fs::read_to_string(path.join("file"))?, "edited on master, never committed");

	Ok(())
}

/// A forced checkout still leaves nothing behind, including in files both branches agree about.
///
/// Forced is asked for exactly when the working copy must not survive — moving off a branch that no
/// longer exists upstream. Narrowing by pathspec would keep `checkout_get_actions` off every path
/// outside the tree diff, and a local edit in a file both trees share would ride along.
#[rstest]
fn a_forced_switch_discards_a_local_edit_anywhere(sandbox: TempDir, #[with(&sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("shared"), "same on both branches")?;
	fs::write(path.join("differs"), "on master")?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.new_branch("other")?;
	repo.checkout("other", false)?;
	fs::write(path.join("differs"), "on other")?;
	repo.add("differs")?;
	repo.commit_debug()?;

	repo.checkout("master", false)?;
	fs::write(path.join("shared"), "edited on master, outside the tree diff")?;

	repo.checkout("other", true)?;

	assert_eq!(
		fs::read_to_string(path.join("shared"))?,
		"same on both branches",
		"a forced checkout has to discard the edit even where the trees agree"
	);

	Ok(())
}

/// A switch that fails halfway through writing puts back what it already wrote.
///
/// A write can fail after earlier files are already on disk — a browser filesystem answering
/// `I/O error`, a file another program holds. The branch did not change, so neither may the working
/// copy: otherwise every file written before the failure shows up as the user's own edit.
#[rstest]
fn a_switch_that_fails_halfway_restores_what_it_wrote(sandbox: TempDir, #[with(&sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("a1.md"), "on master")?;
	fs::write(path.join("a2.md"), "on master")?;
	repo.add_all()?;
	repo.commit_debug()?;

	// Written after `a1.md` and `a2.md`, and no Linux filesystem accepts a name this long, so the
	// switch fails once the first two files are already on disk.
	let unwritable = "z".repeat(300);
	{
		let raw = repo.repo();
		let head = raw.head()?.peel_to_commit()?;
		let mut tree = raw.treebuilder(Some(&head.tree()?))?;
		tree.insert("a1.md", raw.blob(b"on other")?, 0o100644)?;
		tree.insert("a2.md", raw.blob(b"on other")?, 0o100644)?;
		tree.insert(&unwritable, raw.blob(b"on other")?, 0o100644)?;
		let tree = raw.find_tree(tree.write()?)?;
		let signature = git2::Signature::now("test", "test@test.com")?;
		raw.commit(Some("refs/heads/other"), &signature, &signature, "other", &tree, &[&head])?;
	}

	let failure = repo.checkout("other", false).expect_err("a file that cannot be written fails the switch");
	assert!(failure.to_string().contains(&unwritable), "the failure names the file: {failure}");

	assert_eq!(repo.repo().head()?.shorthand(), Some("master"));
	assert_eq!(fs::read_to_string(path.join("a1.md"))?, "on master");
	assert_eq!(fs::read_to_string(path.join("a2.md"))?, "on master");

	let statuses = repo.repo().statuses(None)?;
	let changed: Vec<_> = statuses.iter().filter_map(|s| s.path().map(str::to_owned)).collect();
	assert!(changed.is_empty(), "a switch that did not happen leaves no changes behind: {changed:?}");

	Ok(())
}

/// Putting back what a failed switch wrote touches those files by name, never as a pattern: a file
/// called `[ab].md` must not drag a local edit in `a.md` back to `HEAD` with it.
#[rstest]
fn restoring_after_a_failed_switch_keeps_a_local_edit_elsewhere(sandbox: TempDir, #[with(&sandbox)] mut repo: Repo<TestCreds>) -> Result {
	let path = sandbox.path();

	fs::write(path.join("[ab].md"), "on master")?;
	fs::write(path.join("a.md"), "on both branches")?;
	repo.add_all()?;
	repo.commit_debug()?;

	let unwritable = "z".repeat(300);
	{
		let raw = repo.repo();
		let head = raw.head()?.peel_to_commit()?;
		let mut tree = raw.treebuilder(Some(&head.tree()?))?;
		tree.insert("[ab].md", raw.blob(b"on other")?, 0o100644)?;
		tree.insert(&unwritable, raw.blob(b"on other")?, 0o100644)?;
		let tree = raw.find_tree(tree.write()?)?;
		let signature = git2::Signature::now("test", "test@test.com")?;
		raw.commit(Some("refs/heads/other"), &signature, &signature, "other", &tree, &[&head])?;
	}

	fs::write(path.join("a.md"), "edited, never committed")?;

	repo.checkout("other", false).expect_err("a file that cannot be written fails the switch");

	assert_eq!(fs::read_to_string(path.join("[ab].md"))?, "on master");
	assert_eq!(fs::read_to_string(path.join("a.md"))?, "edited, never committed");

	Ok(())
}

/// A branch another worktree has on its HEAD is refused before anything is written.
///
/// `set_head` refuses such a branch, but it runs after the working copy is written: the catalog stayed
/// on the branch it was on with the other branch's files left as local edits, and the next publish
/// would have pushed them there.
#[rstest]
fn switching_to_a_branch_checked_out_in_another_worktree_leaves_the_working_copy(
	sandbox: TempDir,
	#[with(&sandbox)] repo: Repo<TestCreds>,
) -> Result {
	let path = sandbox.path();

	fs::write(path.join("file"), "on master")?;
	repo.add_all()?;
	repo.commit_debug()?;

	repo.new_branch("other")?;
	repo.checkout("other", false)?;
	fs::write(path.join("file"), "on other")?;
	repo.add("file")?;
	repo.commit_debug()?;
	repo.checkout("master", false)?;

	let elsewhere = TempDir::new()?;
	let other = repo.repo().find_reference("refs/heads/other")?;
	let mut opts = gramaxgit::git2::WorktreeAddOptions::new();
	opts.reference(Some(&other));
	repo.repo().worktree("elsewhere", &elsewhere.path().join("wt"), Some(&opts))?;

	let refusal = repo.checkout("other", false).expect_err("the branch is another worktree's HEAD");

	assert!(
		matches!(refusal, gramaxgit::error::Error::BranchCheckedOutElsewhere(ref name) if name == "other"),
		"{refusal:?}"
	);
	assert_eq!(fs::read_to_string(path.join("file"))?, "on master");
	assert_eq!(repo.repo().head()?.shorthand(), Some("master"));
	assert!(repo.repo().statuses(None)?.is_empty(), "the working copy must stay clean");

	Ok(())
}
