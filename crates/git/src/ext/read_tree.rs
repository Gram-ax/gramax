use std::borrow::Cow;
use std::path::Path;

use git2_lfs::ext::RepoLfsExt;

use serde::Serialize;

use git2::*;

use crate::creds::Creds;
use crate::prelude::*;
use crate::utils::blob;
use crate::Result;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
	pub name: String,
	pub is_dir: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Stat {
	pub size: usize,
	pub is_dir: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LfsPointer {
	pub oid: String,
	pub size: usize,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DirStat {
	pub name: String,
	#[serde(flatten)]
	pub stat: Stat,
}

#[derive(Serialize, Clone, PartialEq, Eq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TreeFileStat {
	pub path: std::path::PathBuf,
	pub size: usize,
}

pub trait RepoSelectTreeScope<'r, C: Creds> {
	fn read_tree_head(&self) -> Result<RepoTreeScope<'_, 'r, C>>;
	fn read_tree_commit(&self, oid: Oid) -> Result<RepoTreeScope<'_, 'r, C>>;
	fn read_tree_reference(&self, reference: &str) -> Result<RepoTreeScope<'_, 'r, C>>;
}

pub trait ReadTree {
	fn exists<P: AsRef<Path>>(&self, path: P) -> Result<bool>;
	fn stat<P: AsRef<Path>>(&self, path: P) -> Result<Stat>;
	/// The LFS pointer the file at `path` is, whether or not its object is local; `None` for any other file.
	fn lfs_pointer<P: AsRef<Path>>(&self, path: P) -> Result<Option<LfsPointer>>;
	fn read_dir_stats<P: AsRef<Path>>(&self, path: P) -> Result<Vec<DirStat>>;
	fn list_files<P: AsRef<Path>>(&self, path: P) -> Result<Vec<TreeFileStat>>;
	fn read_dir<P: AsRef<Path>>(&self, path: P) -> Result<Vec<DirEntry>>;
	fn read_to_vec<P: AsRef<Path>>(&self, path: P) -> Result<Vec<u8>>;
	fn read_to_string<P: AsRef<Path>>(&self, path: P) -> Result<String>;
}

pub struct RepoTreeScope<'t, 'r: 't, C: Creds> {
	repo: &'t Repo<'r, C>,
	tree: Tree<'t>,
}

impl<'t, C: Creds> RepoTreeScope<'t, '_, C> {
	pub fn tree(&self) -> &Tree<'t> {
		&self.tree
	}
}

impl<'r, C: Creds> Repo<'r, C> {
	/// The remote-tracking ref for a branch that has no local ref here, e.g. `refs/remotes/origin/dev`
	/// for `dev`. Tries `origin` first, then every other configured remote.
	fn find_remote_tracking_reference(&self, name: &str) -> Option<Reference<'_>> {
		if let Ok(reference) = self.0.find_reference(&format!("refs/remotes/origin/{name}")) {
			return Some(reference);
		}

		let remotes = self.0.remotes().ok()?;
		remotes
			.iter()
			.flatten()
			.filter(|remote| *remote != "origin")
			.find_map(|remote| self.0.find_reference(&format!("refs/remotes/{remote}/{name}")).ok())
	}
}

impl<'r, C: Creds> RepoSelectTreeScope<'r, C> for Repo<'r, C> {
	fn read_tree_head(&self) -> Result<RepoTreeScope<'_, 'r, C>> {
		Ok(RepoTreeScope {
			repo: self,
			tree: self.0.head()?.peel_to_tree()?,
		})
	}

	fn read_tree_commit(&self, oid: Oid) -> Result<RepoTreeScope<'_, 'r, C>> {
		Ok(RepoTreeScope {
			repo: self,
			tree: self.0.find_commit(oid)?.tree()?,
		})
	}

	fn read_tree_reference(&self, reference: &str) -> Result<RepoTreeScope<'_, 'r, C>> {
		let reference = match reference {
			// A branch listed as a version may exist only as a remote-tracking ref (never checked out
			// here), so fall back to refs/remotes/<remote>/<name> before giving up.
			reference if !reference.starts_with("refs/") => self
				.0
				.find_reference(&format!("refs/heads/{reference}"))
				.or_else(|_| self.0.find_reference(&format!("refs/tags/{reference}")))
				.or_else(|err| self.find_remote_tracking_reference(reference).ok_or(err))?,
			reference => self.0.find_reference(reference)?,
		};

		let reference = match reference.kind() {
			Some(ReferenceType::Symbolic) => reference.resolve()?,
			_ => reference,
		};

		Ok(RepoTreeScope {
			repo: self,
			tree: reference.peel_to_tree()?,
		})
	}
}

impl<C: Creds> ReadTree for RepoTreeScope<'_, '_, C> {
	fn exists<P: AsRef<Path>>(&self, path: P) -> Result<bool> {
		match self.tree.get_path(path.as_ref()) {
			Ok(_) => Ok(true),
			Err(err) if err.code() == ErrorCode::NotFound => Ok(false),
			Err(err) => Err(err.into()),
		}
	}

	fn stat<P: AsRef<Path>>(&self, path: P) -> Result<Stat> {
		let entry = self.tree.get_path(path.as_ref())?;

		match entry.kind() {
			Some(ObjectType::Blob) => Ok(Stat {
				is_dir: false,
				size: blob::blob_size(&self.repo.0, entry.id())?,
			}),
			Some(ObjectType::Tree) => Ok(Stat { is_dir: true, size: 0 }),
			_ => Err(
				git2::Error::new(
					ErrorCode::NotFound,
					ErrorClass::Object,
					"requested object not found in ODB or object is not a blob or tree",
				)
				.into(),
			),
		}
	}

	fn lfs_pointer<P: AsRef<Path>>(&self, path: P) -> Result<Option<LfsPointer>> {
		let id = self.tree.get_path(path.as_ref())?.id();
		let pointer = crate::ext::lfs::pointer_of_blob(&self.repo.0, id)?;
		Ok(pointer.map(|pointer| LfsPointer {
			oid: pointer.hex(),
			size: pointer.size(),
		}))
	}

	fn read_dir_stats<P: AsRef<Path>>(&self, path: P) -> Result<Vec<DirStat>> {
		self
			.read_dir(path.as_ref())?
			.into_iter()
			.map(|item| self.stat(path.as_ref().join(&item.name)).map(|stat| DirStat { name: item.name, stat }))
			.collect()
	}

	fn read_dir<P: AsRef<Path>>(&self, path: P) -> Result<Vec<DirEntry>> {
		let tree_object = if path.as_ref().parent().is_none() {
			Some(Cow::Borrowed(&self.tree))
		} else {
			self
				.tree
				.get_path(path.as_ref())?
				.to_object(&self.repo.0)?
				.into_tree()
				.map(Cow::Owned)
				.ok()
		};

		let Some(tree) = tree_object else {
			let err = "tried to list directires of file";
			return Err(git2::Error::new(ErrorCode::Invalid, ErrorClass::Tree, err).into());
		};

		let paths = tree
			.iter()
			.filter(|entry| entry.kind().is_some_and(|k| k == ObjectType::Tree || k == ObjectType::Blob))
			.filter_map(|entry| {
				entry.name().map(|name| DirEntry {
					name: name.to_string(),
					is_dir: entry.kind().is_some_and(|k| k == ObjectType::Tree),
				})
			})
			.collect();
		Ok(paths)
	}

	fn list_files<P: AsRef<Path>>(&self, path: P) -> Result<Vec<TreeFileStat>> {
		let tree = if path.as_ref().as_os_str().is_empty() {
			Cow::Borrowed(&self.tree)
		} else {
			Cow::Owned(self.tree.get_path(path.as_ref())?.to_object(&self.repo.0)?.peel_to_tree()?)
		};
		let mut files = Vec::new();
		self.collect_files(&tree, Path::new(""), &mut files)?;
		files.sort_by(|left, right| left.path.cmp(&right.path));
		Ok(files)
	}

	fn read_to_vec<P: AsRef<Path>>(&self, path: P) -> Result<Vec<u8>> {
		let entry = self.tree.get_path(path.as_ref())?;
		let object = entry.to_object(&self.repo.0)?;
		let blob = match object.as_blob() {
			Some(blob) => blob,
			None => {
				let error_message = format!("the target object {} (at {}) is not a blob", object.id(), path.as_ref().display());
				return Err(git2::Error::new(ErrorCode::Invalid, ErrorClass::Object, error_message).into());
			}
		};

		match self.repo.0.get_lfs_blob_content(blob)? {
			Cow::Borrowed(content) => Ok(content.to_vec()),
			Cow::Owned(content) => Ok(content),
		}
	}

	fn read_to_string<P: AsRef<Path>>(&self, path: P) -> Result<String> {
		let string =
			String::from_utf8(self.read_to_vec(path)?).map_err(|err| git2::Error::new(ErrorCode::Invalid, ErrorClass::Object, err.to_string()))?;
		Ok(string)
	}
}

impl<C: Creds> RepoTreeScope<'_, '_, C> {
	fn collect_files(&self, tree: &Tree<'_>, prefix: &Path, files: &mut Vec<TreeFileStat>) -> Result<()> {
		for entry in tree.iter() {
			let Some(name) = entry.name() else { continue };
			let path = prefix.join(name);
			let object = entry.to_object(&self.repo.0)?;
			match object.kind() {
				Some(ObjectType::Blob) => {
					let size = blob::blob_size(&self.repo.0, entry.id())?;
					files.push(TreeFileStat { path, size });
				}
				Some(ObjectType::Tree) => {
					let subtree = object.into_tree().expect("tree kind must contain a tree");
					self.collect_files(&subtree, &path, files)?;
				}
				_ => {}
			}
		}
		Ok(())
	}
}
