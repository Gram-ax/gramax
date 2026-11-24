use std::cell::RefCell;
use std::rc::Rc;

use crate::remote_progress::RemoteProgress;
use crate::remote_progress::RemoteProgressCallback;

/// Sideband lines older than this are dropped so an error message stays readable
/// when the server is chatty (object counting, delta resolving, ...).
const MAX_LINES: usize = 64;

/// Collects the `remote:` sideband lines a server prints during push/fetch.
///
/// libgit2 reports a rejected push only by its bare status
/// (`failed to push; refname: refs/heads/main; status: pre-receive hook declined`),
/// while the hook's actual explanation arrives separately over the sideband channel.
/// This buffer captures those lines so they can be appended to the error.
#[derive(Default, Clone)]
pub struct RemoteMessages(Rc<RefCell<Vec<String>>>);

impl RemoteMessages {
	pub fn new() -> Self {
		Self::default()
	}

	/// Wraps `on_progress`: every `Sideband` event is recorded, then forwarded unchanged.
	pub fn capture<'c>(&self, on_progress: RemoteProgressCallback<'c>) -> RemoteProgressCallback<'c> {
		let lines = Rc::clone(&self.0);
		Rc::new(move |progress| {
			if let RemoteProgress::Sideband { remote_text, .. } = &progress {
				let mut lines = lines.borrow_mut();
				if lines.len() == MAX_LINES {
					lines.remove(0);
				}
				lines.push(remote_text.clone());
			}
			on_progress(progress);
		})
	}

	/// Appends the collected remote lines to `err` as `<original message>\n\n<remote lines>`.
	/// Code and class are preserved; when nothing was received `err` is returned as is.
	pub fn attach(&self, err: git2::Error) -> git2::Error {
		let lines = self.0.borrow();
		if lines.is_empty() {
			return err;
		}
		git2::Error::new(err.code(), err.class(), format!("{}\n\n{}", err.message(), lines.join("\n")))
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use git2::ErrorClass;
	use git2::ErrorCode;
	use std::cell::Cell;

	fn push_declined() -> git2::Error {
		git2::Error::new(
			ErrorCode::Invalid,
			ErrorClass::Net,
			"failed to push; refname: refs/heads/main; status: pre-receive hook declined",
		)
	}

	#[test]
	fn attach_without_messages_returns_error_unchanged() {
		let messages = RemoteMessages::new();
		let err = messages.attach(push_declined());
		assert_eq!(err.code(), ErrorCode::Invalid);
		assert_eq!(err.class(), ErrorClass::Net);
		assert_eq!(err.message(), push_declined().message());
	}

	#[test]
	fn attach_appends_remote_lines_and_keeps_code_and_class() {
		let messages = RemoteMessages::new();
		let forwarded = Rc::new(Cell::new(0));
		let forwarded_clone = Rc::clone(&forwarded);
		let on_progress = messages.capture(Rc::new(move |_| forwarded_clone.set(forwarded_clone.get() + 1)));

		on_progress(RemoteProgress::Sideband {
			id: 0,
			remote_text: "GL-HOOK-ERR: branch is protected".into(),
		});
		on_progress(RemoteProgress::Finish { id: 0, is_cancelled: false });
		on_progress(RemoteProgress::Sideband {
			id: 0,
			remote_text: "ask a maintainer".into(),
		});

		assert_eq!(forwarded.get(), 3);

		let err = messages.attach(push_declined());
		assert_eq!(err.code(), ErrorCode::Invalid);
		assert_eq!(err.class(), ErrorClass::Net);
		assert_eq!(
			err.message(),
			"failed to push; refname: refs/heads/main; status: pre-receive hook declined\n\nGL-HOOK-ERR: branch is protected\nask a maintainer"
		);
	}

	#[test]
	fn capture_keeps_only_last_lines() {
		let messages = RemoteMessages::new();
		let on_progress = messages.capture(Rc::new(|_| {}));
		for i in 0..(MAX_LINES + 10) {
			on_progress(RemoteProgress::Sideband {
				id: 0,
				remote_text: format!("line {i}"),
			});
		}
		let err = messages.attach(push_declined());
		let remote: Vec<&str> = err.message().split("\n\n").nth(1).unwrap().lines().collect();
		assert_eq!(remote.len(), MAX_LINES);
		assert_eq!(remote.first(), Some(&"line 10"));
		assert_eq!(remote.last(), Some(&format!("line {}", MAX_LINES + 9).as_str()));
	}
}
