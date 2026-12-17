use std::collections::HashMap;

/// At most one watcher per window: a reloaded page forgets its watcher id, so its next watch replaces it.
pub(crate) struct WatcherRegistry<H> {
	entries: HashMap<u64, Entry<H>>,
}

pub(crate) struct Entry<H> {
	pub window: String,
	pub handle: H,
}

impl<H> Default for WatcherRegistry<H> {
	fn default() -> Self {
		Self { entries: HashMap::new() }
	}
}

impl<H> WatcherRegistry<H> {
	/// Registers watcher `id` of `window` and hands back the ones it replaces, for the caller to stop.
	pub fn insert(&mut self, id: u64, window: &str, handle: H) -> Vec<H> {
		let replaced = self.remove_window(window);
		self.entries.insert(
			id,
			Entry {
				window: window.to_string(),
				handle,
			},
		);
		replaced
	}

	pub fn remove(&mut self, id: u64) -> Option<H> {
		self.entries.remove(&id).map(|e| e.handle)
	}

	/// Takes out every watcher of `window`, e.g. once the window is destroyed.
	pub fn remove_window(&mut self, window: &str) -> Vec<H> {
		let ids: Vec<u64> = self.entries.iter().filter(|(_, e)| e.window == window).map(|(id, _)| *id).collect();
		ids.into_iter().filter_map(|id| self.remove(id)).collect()
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn watchers_of_two_windows_coexist() {
		let mut reg = WatcherRegistry::default();
		assert!(reg.insert(1, "main", "a").is_empty());
		assert!(reg.insert(2, "second", "b").is_empty());

		assert_eq!(reg.remove(1), Some("a"));
		assert_eq!(reg.remove(2), Some("b"));
	}

	#[test]
	fn a_new_watch_replaces_the_watcher_its_window_left_running() {
		let mut reg = WatcherRegistry::default();
		reg.insert(1, "main", "before-reload");
		reg.insert(2, "second", "other");

		assert_eq!(reg.insert(3, "main", "after-reload"), vec!["before-reload"]);
		assert_eq!(reg.remove(1), None);
		assert_eq!(reg.remove(2), Some("other"));
	}

	#[test]
	fn a_destroyed_window_takes_only_its_own_watchers() {
		let mut reg = WatcherRegistry::default();
		reg.insert(1, "main", "a");
		reg.insert(2, "second", "b");

		assert_eq!(reg.remove_window("second"), vec!["b"]);
		assert!(reg.remove_window("second").is_empty());
		assert_eq!(reg.remove(1), Some("a"));
	}
}
