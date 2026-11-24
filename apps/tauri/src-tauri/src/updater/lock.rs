use std::path::Path;

use crate::updater::versions_differ;

/// `.updating` in the app data dir: written before the install on exit, removed once the install is known to be done.
#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdatingLock {
	pub from: semver::Version,
	pub to: semver::Version,
	/// The install of `to` failed and was reported: that version waits for the user's click.
	#[serde(default)]
	pub failed: bool,
}

#[derive(Debug, PartialEq)]
pub enum LockRead {
	Missing,
	Corrupt,
	Found(UpdatingLock),
}

#[derive(Debug, PartialEq)]
pub enum LaunchAction {
	None,
	/// The install went through, or the lock is unreadable: nothing to remember.
	Clear,
	/// The install did not happen: tell the user and keep the version from being installed quietly again.
	Report(UpdatingLock),
}

impl UpdatingLock {
	pub fn new(from: semver::Version, to: semver::Version) -> Self {
		Self { from, to, failed: false }
	}

	pub fn read(path: &Path) -> LockRead {
		let Ok(content) = std::fs::read_to_string(path) else {
			return if path.exists() { LockRead::Corrupt } else { LockRead::Missing };
		};
		serde_json::from_str(&content).map_or(LockRead::Corrupt, LockRead::Found)
	}

	pub fn write(&self, path: &Path) -> std::io::Result<()> {
		std::fs::write(path, serde_json::to_vec(self)?)
	}

	pub fn remove(path: &Path) -> std::io::Result<()> {
		match std::fs::remove_file(path) {
			Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
			result => result,
		}
	}
}

impl LockRead {
	/// The version whose install failed, if any; it is not installed quietly again.
	pub fn failed_version(self) -> Option<semver::Version> {
		match self {
			LockRead::Found(lock) if lock.failed => Some(lock.to),
			_ => None,
		}
	}

	/// An install on exit of `to` is allowed only once: a lock left by an earlier exit means it did not go through.
	pub fn allows_install_of(&self, to: &semver::Version) -> bool {
		!matches!(self, LockRead::Found(lock) if lock.to == *to)
	}
}

pub fn launch_action(read: LockRead, current: &semver::Version) -> LaunchAction {
	let lock = match read {
		LockRead::Missing => return LaunchAction::None,
		LockRead::Corrupt => return LaunchAction::Clear,
		LockRead::Found(lock) => lock,
	};

	if !versions_differ(current.clone(), lock.to.clone()) || *current != lock.from {
		return LaunchAction::Clear;
	}

	if lock.failed {
		return LaunchAction::None;
	}

	LaunchAction::Report(UpdatingLock { failed: true, ..lock })
}

#[cfg(test)]
mod tests {
	use super::*;

	fn version(v: &str) -> semver::Version {
		v.parse().unwrap()
	}

	fn lock() -> UpdatingLock {
		UpdatingLock::new(version("2026.9.3"), version("2026.9.4"))
	}

	fn failed(lock: UpdatingLock) -> UpdatingLock {
		UpdatingLock { failed: true, ..lock }
	}

	fn act(read: LockRead, current: &str) -> LaunchAction {
		launch_action(read, &version(current))
	}

	#[test]
	fn no_lock_means_nothing_to_do() {
		assert_eq!(act(LockRead::Missing, "2026.9.3"), LaunchAction::None);
	}

	#[test]
	fn the_new_version_running_clears_the_lock() {
		assert_eq!(act(LockRead::Found(lock()), "2026.9.4"), LaunchAction::Clear);
		assert_eq!(act(LockRead::Found(failed(lock())), "2026.9.4"), LaunchAction::Clear);
	}

	#[test]
	fn a_platform_tag_in_the_running_version_still_matches_the_target() {
		let lock = UpdatingLock {
			to: version("2026.10.10-250"),
			from: version("2026.10.9-win.249"),
			..lock()
		};
		assert_eq!(act(LockRead::Found(lock), "2026.10.10-win.250"), LaunchAction::Clear);
	}

	#[test]
	fn a_version_neither_old_nor_new_clears_the_lock() {
		assert_eq!(act(LockRead::Found(lock()), "2026.10.0"), LaunchAction::Clear);
	}

	#[test]
	fn an_unreadable_lock_is_cleared() {
		assert_eq!(act(LockRead::Corrupt, "2026.9.3"), LaunchAction::Clear);
	}

	#[test]
	fn the_old_version_running_reports_the_failed_install() {
		assert_eq!(act(LockRead::Found(lock()), "2026.9.3"), LaunchAction::Report(failed(lock())));
	}

	#[test]
	fn a_reported_failure_is_reported_once() {
		assert_eq!(act(LockRead::Found(failed(lock())), "2026.9.3"), LaunchAction::None);
	}

	#[test]
	fn a_failed_version_is_remembered() {
		assert_eq!(LockRead::Found(failed(lock())).failed_version(), Some(version("2026.9.4")));
		assert_eq!(LockRead::Found(lock()).failed_version(), None);
		assert_eq!(LockRead::Missing.failed_version(), None);
	}

	#[test]
	fn a_version_is_installed_on_exit_once() {
		assert!(LockRead::Missing.allows_install_of(&version("2026.9.4")));
		assert!(LockRead::Corrupt.allows_install_of(&version("2026.9.4")));
		assert!(!LockRead::Found(lock()).allows_install_of(&version("2026.9.4")));
		assert!(LockRead::Found(lock()).allows_install_of(&version("2026.9.5")));
	}

	#[test]
	fn a_failed_exit_install_is_reported_by_the_next_launch_and_not_retried() {
		let after_exit = lock();
		assert!(!LockRead::Found(after_exit.clone()).allows_install_of(&version("2026.9.4")));
		assert_eq!(
			act(LockRead::Found(after_exit.clone()), "2026.9.3"),
			LaunchAction::Report(failed(after_exit))
		);
	}

	#[test]
	fn the_lock_survives_a_round_trip_through_the_file() {
		let dir = std::env::temp_dir().join(format!("gramax-updating-lock-{}", std::process::id()));
		std::fs::create_dir_all(&dir).unwrap();
		let path = dir.join(".updating");

		lock().write(&path).unwrap();
		assert_eq!(UpdatingLock::read(&path), LockRead::Found(lock()));

		std::fs::write(&path, "{").unwrap();
		assert_eq!(UpdatingLock::read(&path), LockRead::Corrupt);

		UpdatingLock::remove(&path).unwrap();
		UpdatingLock::remove(&path).unwrap();
		assert_eq!(UpdatingLock::read(&path), LockRead::Missing);
		std::fs::remove_dir_all(dir).unwrap();
	}
}
