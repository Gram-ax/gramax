use std::collections::HashMap;
use std::path::Path;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::atomic::Ordering;

use gramaxfs::backend::close_delimiter;
use gramaxfs::backend::open_delimiter_len;
use gramaxfs::backend::Fs;
use gramaxfs::error::IoError;
use gramaxfs::DirStat;
use serde::Serialize;

use crate::error::Result;
use crate::scan::utils::empty_object;
use crate::scan::utils::find_docroot;
use crate::scan::utils::read_docroot_props;
use crate::scan::utils::yaml_to_json_or_empty;
use crate::scan::workspace::ScanOpts;

#[derive(Serialize, Debug, Clone)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum NodeDto {
	#[serde(rename_all = "camelCase")]
	Article {
		rel_path: PathBuf,
		#[serde(skip_serializing_if = "serde_json::Value::is_null")]
		front_matter: serde_json::Value,
		parse_error: Option<String>,
		/// The file's signature at the scan, taken before anything reads it: see `FileInfo::signature`.
		#[serde(skip_serializing_if = "Option::is_none")]
		signature: Option<String>,
		/// The file still has the signature it was read at in `ScanOpts::known_signatures`: it was not read.
		#[serde(skip_serializing_if = "std::ops::Not::not")]
		unchanged: bool,
		comments_file: Option<FileMarkDto>,
	},
	#[serde(rename_all = "camelCase")]
	Category {
		rel_path: PathBuf,
		directory: PathBuf,
		has_index: bool,
		#[serde(skip_serializing_if = "serde_json::Value::is_null")]
		front_matter: serde_json::Value,
		/// Why the index's frontmatter could not be read; `front_matter` is then empty.
		parse_error: Option<String>,
		/// The index's signature at the scan.
		#[serde(skip_serializing_if = "Option::is_none")]
		signature: Option<String>,
		#[serde(skip_serializing_if = "std::ops::Not::not")]
		unchanged: bool,
		comments_file: Option<FileMarkDto>,
		children: Vec<NodeDto>,
	},
}

/// A file the listing of a folder found beside an article, `null` when there is none: its comments, as
/// `<name>.comments.yaml`. Told from the listing the scan makes anyway, so knowing it reads nothing.
#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileMarkDto {
	#[serde(skip_serializing_if = "Option::is_none")]
	pub signature: Option<String>,
}

const COMMENTS_SUFFIX: &str = ".comments.yaml";

/// Comments files of one folder, by the stem of the article they belong to.
type CommentsFiles = HashMap<String, FileMarkDto>;

fn comments_file_of(comments: &CommentsFiles, article_name: &str) -> Option<FileMarkDto> {
	let stem = Path::new(article_name).file_stem()?.to_str()?;
	comments.get(stem).cloned()
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CatalogTreeDto {
	pub docroot_rel: Option<PathBuf>,
	pub catalog_props: serde_json::Value,
	pub children: Vec<NodeDto>,
	pub complete: bool,
}

pub struct CatalogScanner<'p> {
	fp: &'p dyn Fs,
	path: &'p Path,
	docroot_rel: Option<PathBuf>,
	opts: &'p ScanOpts,
	had_read_error: AtomicBool,
}

impl<'p> CatalogScanner<'p> {
	pub fn new(fp: &'p dyn Fs, path: &'p Path, docroot_rel: Option<&'p Path>, opts: &'p ScanOpts) -> Self {
		// The hint comes from the workspace's last scan: another branch may have moved or removed the doc root since.
		let hint_holds = |rel: &Path| !matches!(fp.exists(&path.join(rel)), Ok(false));
		let (docroot_rel, complete) = match docroot_rel {
			Some(p) if hint_holds(p) => (Some(p.to_path_buf()), true),
			_ => {
				let (docroot, complete) = find_docroot(fp, path, opts);
				let relative = docroot.and_then(|p| p.strip_prefix(path).ok().map(Path::to_path_buf));
				(relative, complete)
			}
		};
		Self {
			fp,
			path,
			docroot_rel,
			opts,
			had_read_error: AtomicBool::new(!complete),
		}
	}

	pub fn scan(&self) -> Result<CatalogTreeDto> {
		let _otel = gramaxfs::suppress_orphan_telemetry();
		let catalog_props = match self.docroot_rel.as_ref() {
			Some(rel) => {
				let (props, complete) = read_docroot_props(self.fp, Some(&self.path.join(rel)));
				if !complete {
					self.had_read_error.store(true, Ordering::Relaxed);
				}
				props
			}
			None => empty_object(),
		};
		let children = self.walk_root();

		Ok(CatalogTreeDto {
			docroot_rel: self.docroot_rel.clone(),
			catalog_props,
			children,
			complete: !self.had_read_error.load(Ordering::Relaxed),
		})
	}

	fn walk_root(&self) -> Vec<NodeDto> {
		let root_dir = self.root_dir();
		let (_index_entry, articles, subdirs, comments) = self.split_dir_entries(&root_dir);
		self.collect_children(&root_dir, &articles, &subdirs, &comments)
	}

	fn root_dir(&self) -> PathBuf {
		match self.docroot_rel.as_ref() {
			Some(rel) => self
				.path
				.join(rel)
				.parent()
				.map(Path::to_path_buf)
				.unwrap_or_else(|| self.path.to_path_buf()),
			None => self.path.to_path_buf(),
		}
	}

	fn walk_dir(&self, dir: &Path) -> Option<NodeDto> {
		let (index_entry, articles, subdirs, comments) = self.split_dir_entries(dir);
		let children = self.collect_children(dir, &articles, &subdirs, &comments);

		let has_index = index_entry.is_some();
		if !has_index && children.is_empty() {
			return None;
		}

		let directory = rel(self.path, dir);
		let rel_path = match index_entry.as_ref() {
			Some(e) => rel(self.path, &dir.join(&e.name)),
			None => directory.clone(),
		};
		let signature = index_entry.as_ref().and_then(|e| e.stat.signature());
		let unchanged = self.is_unchanged(&rel_path, signature);

		let (front_matter, parse_error) = match index_entry.as_ref() {
			_ if unchanged => (serde_json::Value::Null, None),
			Some(e) => self.read_index_frontmatter(&dir.join(&e.name)),
			None => (empty_object(), None),
		};

		Some(NodeDto::Category {
			rel_path,
			directory,
			has_index,
			front_matter,
			parse_error,
			signature: signature.map(str::to_owned),
			unchanged,
			comments_file: index_entry.as_ref().and_then(|e| comments_file_of(&comments, &e.name)),
			children,
		})
	}

	/// A file the scan may not read stays so on the next scan: a retry only doubles the work, and the tree without the
	/// file is as complete as a scan can make it. A failure that may pass leaves the scan incomplete.
	fn note_read_error(&self, error: &IoError) {
		if !matches!(error, IoError::PermissionDenied { .. }) {
			self.had_read_error.store(true, Ordering::Relaxed);
		}
	}

	fn split_dir_entries(&self, dir: &Path) -> (Option<DirStat>, Vec<DirStat>, Vec<DirStat>, CommentsFiles) {
		let entries = self.fp.read_dir_stats(dir).unwrap_or_else(|error| {
			self.note_read_error(&error);
			Vec::new()
		});

		let mut articles: Vec<DirStat> = Vec::new();
		let mut subdirs: Vec<DirStat> = Vec::new();
		let mut index_entry: Option<DirStat> = None;
		let mut index_priority: usize = usize::MAX;
		let mut comments = CommentsFiles::new();

		for entry in entries {
			if self.opts.is_excluded(&entry.name) {
				continue;
			}
			if self.opts.docroot_filenames.iter().any(|n| n == &entry.name) {
				continue;
			}
			if entry.stat.is_file() {
				if let Some(p) = self.opts.category_index_filename.iter().position(|n| n == &entry.name) {
					if p < index_priority {
						index_priority = p;
						index_entry = Some(entry);
					}
					continue;
				}
				if is_markdown(&entry.name) {
					articles.push(entry);
				} else if let Some(stem) = entry.name.strip_suffix(COMMENTS_SUFFIX) {
					comments.insert(stem.to_owned(), FileMarkDto { signature: entry.stat.signature().map(str::to_owned) });
				}
				continue;
			}
			if entry.stat.is_dir() {
				subdirs.push(entry);
			}
		}

		articles.sort_by(|a, b| a.name.cmp(&b.name));
		subdirs.sort_by(|a, b| a.name.cmp(&b.name));

		(index_entry, articles, subdirs, comments)
	}

	#[cfg(not(target_family = "wasm"))]
	fn collect_children(
		&self,
		dir: &Path,
		articles: &[DirStat],
		subdirs: &[DirStat],
		comments: &CommentsFiles,
	) -> Vec<NodeDto> {
		use rayon::prelude::*;

		let articles_task = || -> Vec<NodeDto> {
			articles
				.par_iter()
				.filter_map(|e| {
					let _otel = gramaxfs::suppress_orphan_telemetry();
					self.read_article(&dir.join(&e.name), e.stat.signature(), comments_file_of(comments, &e.name))
				})
				.collect()
		};

		let subdirs_task = || -> Vec<NodeDto> {
			subdirs
				.par_iter()
				.filter_map(|e| {
					let _otel = gramaxfs::suppress_orphan_telemetry();
					self.walk_dir(&dir.join(&e.name))
				})
				.collect()
		};

		let (article_results, subdir_results) = rayon::join(articles_task, subdirs_task);

		let mut children: Vec<NodeDto> = Vec::with_capacity(article_results.len() + subdir_results.len());
		children.extend(article_results);
		children.extend(subdir_results);
		children
	}

	#[cfg(target_family = "wasm")]
	fn collect_children(
		&self,
		dir: &Path,
		articles: &[DirStat],
		subdirs: &[DirStat],
		comments: &CommentsFiles,
	) -> Vec<NodeDto> {
		let mut children: Vec<NodeDto> = Vec::with_capacity(articles.len() + subdirs.len());
		children.extend(
			articles
				.iter()
				.filter_map(|e| self.read_article(&dir.join(&e.name), e.stat.signature(), comments_file_of(comments, &e.name))),
		);
		children.extend(subdirs.iter().filter_map(|e| self.walk_dir(&dir.join(&e.name))));
		children
	}

	/// A section's own properties, and why they could not be read — a section is an article with
	/// children, and an unreadable `_index.md` costs it the same title and order.
	fn read_index_frontmatter(&self, path: &Path) -> (serde_json::Value, Option<String>) {
		let bytes = match self.fp.read_frontmatter(path) {
			Ok(b) => b,
			Err(error) => {
				self.note_read_error(&error);
				return (empty_object(), None);
			}
		};
		parse_frontmatter(&bytes)
	}

	fn is_unchanged(&self, rel_path: &Path, signature: Option<&str>) -> bool {
		signature.is_some_and(|signature| self.opts.known_signatures.get(rel_path).is_some_and(|known| known == signature))
	}

	fn read_article(&self, path: &Path, signature: Option<&str>, comments_file: Option<FileMarkDto>) -> Option<NodeDto> {
		let rel_path = rel(self.path, path);
		if self.is_unchanged(&rel_path, signature) {
			return Some(NodeDto::Article {
				rel_path,
				front_matter: serde_json::Value::Null,
				parse_error: None,
				signature: signature.map(str::to_owned),
				unchanged: true,
				comments_file,
			});
		}
		let bytes = self
			.fp
			.read_frontmatter(path)
			.map_err(|error| self.note_read_error(&error))
			.ok()?;
		let (front_matter, parse_error) = parse_frontmatter(&bytes);

		Some(NodeDto::Article {
			rel_path,
			front_matter,
			parse_error,
			signature: signature.map(str::to_owned),
			unchanged: false,
			comments_file,
		})
	}
}

fn rel(base: &Path, path: &Path) -> PathBuf {
	path.strip_prefix(base).map(|p| p.to_path_buf()).unwrap_or_else(|_| path.to_path_buf())
}

fn is_markdown(name: &str) -> bool {
	name.ends_with(".md") || name.ends_with(".markdown")
}

/// Parses bytes of a frontmatter region as returned by `Fs::read_frontmatter`.
/// Returns `({}, None)` for empty/missing frontmatter and `({}, Some(err))` for malformed YAML
/// or unterminated fences. Tolerates trailing whitespace on `---` delimiter lines (gray-matter parity).
fn parse_frontmatter(bytes: &[u8]) -> (serde_json::Value, Option<String>) {
	let Some(open) = open_delimiter_len(bytes) else {
		return (empty_object(), None);
	};
	let Some((yaml_end, _)) = close_delimiter(&bytes[open..]) else {
		return (empty_object(), Some("unterminated frontmatter".into()));
	};
	match yaml_to_json_or_empty(&bytes[open..open + yaml_end]) {
		Ok(v) => (v, None),
		Err(e) => (empty_object(), Some(e.to_string())),
	}
}
