//! A scan that reuses a stored tree for the files whose signature is unchanged gives the same tree as a scan that
//! reads every file, whatever was done to the catalog in between. The reuse is filled in the way
//! `CatalogTreeSnapshot.restoreUnchanged` does it.
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::path::PathBuf;
use std::time::Duration;

use gramaxcore::scan::catalog::CatalogScanner;
use gramaxcore::scan::catalog::CatalogTreeDto;
use gramaxcore::scan::catalog::NodeDto;
use gramaxcore::scan::workspace::ScanOpts;
use gramaxfs::backend::DiskFs;

const SETTLE: Duration = Duration::from_millis(30);

fn opts() -> ScanOpts {
	ScanOpts {
		exclude_dirs: vec![".git".into()],
		category_index_filename: vec!["_index.md".into()],
		docroot_filenames: vec![".doc-root.yaml".into()],
		docroot_search_depth: 5,
		..ScanOpts::default()
	}
}

/// xorshift64*: the same edits for the same seed, without a dependency.
struct Rng(u64);

impl Rng {
	fn next(&mut self) -> u64 {
		self.0 ^= self.0 >> 12;
		self.0 ^= self.0 << 25;
		self.0 ^= self.0 >> 27;
		self.0.wrapping_mul(0x2545_f491_4f6c_dd1d)
	}

	fn below(&mut self, n: usize) -> usize {
		(self.next() % n as u64) as usize
	}
}

struct Catalog {
	root: PathBuf,
	counter: usize,
}

impl Catalog {
	fn rel(&self, abs: &Path) -> String {
		abs.strip_prefix(&self.root).unwrap().to_string_lossy().into_owned()
	}

	fn files(&self, suffix: &str) -> Vec<PathBuf> {
		fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
			for entry in fs::read_dir(dir).unwrap().flatten() {
				let path = entry.path();
				if path.is_dir() {
					out.push(path.clone());
					walk(&path, out);
				} else {
					out.push(path);
				}
			}
		}
		let mut all = Vec::new();
		walk(&self.root.join("cat"), &mut all);
		all.retain(|p| p.to_string_lossy().ends_with(suffix) && (suffix != "/" || p.is_dir()));
		all.sort();
		all
	}

	fn dirs(&self) -> Vec<PathBuf> {
		let mut dirs = vec![self.root.join("cat")];
		dirs.extend(self.files("").into_iter().filter(|p| p.is_dir()));
		dirs
	}

	/// Frontmatter of a fixed length: a rewrite keeps the size, so only the change time tells it.
	fn body(&mut self) -> String {
		self.counter += 1;
		format!("---\ntitle: t{:06}\norder: {}\n---\ntext\n", self.counter, self.counter % 7)
	}

	fn edit(&mut self, rng: &mut Rng) -> String {
		let articles = self.files(".md");
		let dirs = self.dirs();
		match rng.below(10) {
			0 | 1 if !articles.is_empty() => {
				let path = &articles[rng.below(articles.len())];
				let body = self.body();
				fs::write(path, body).unwrap();
				format!("rewrite {}", self.rel(path))
			}
			2 if !articles.is_empty() => {
				// Rewritten, with the old modification time put back: `rsync -t` and `cp -p` do that.
				let path = &articles[rng.below(articles.len())];
				let modified = fs::metadata(path).unwrap().modified().unwrap();
				let body = self.body();
				fs::write(path, body).unwrap();
				fs::File::options().write(true).open(path).unwrap().set_modified(modified).unwrap();
				format!("rewrite keeping mtime {}", self.rel(path))
			}
			3 if !articles.is_empty() => {
				let path = &articles[rng.below(articles.len())];
				fs::write(path, "---\ntitle: [broken\n---\n").unwrap();
				format!("break {}", self.rel(path))
			}
			4 if articles.len() > 1 => {
				let path = &articles[rng.below(articles.len())];
				fs::remove_file(path).unwrap();
				format!("remove {}", self.rel(path))
			}
			5 if articles.len() > 1 => {
				// Another file of the same size takes its place: a new inode.
				let from = articles[rng.below(articles.len())].clone();
				let to = articles[rng.below(articles.len())].clone();
				if from == to {
					return "nothing".into();
				}
				fs::rename(&from, &to).unwrap();
				format!("move {} over {}", self.rel(&from), self.rel(&to))
			}
			6 => {
				let dir = dirs[rng.below(dirs.len())].clone();
				let name = format!("d{}", self.counter);
				fs::create_dir(dir.join(&name)).unwrap();
				let body = self.body();
				fs::write(dir.join(&name).join("_index.md"), body).unwrap();
				format!("add section {}/{name}", self.rel(&dir))
			}
			7 if dirs.len() > 1 => {
				let dir = &dirs[1 + rng.below(dirs.len() - 1)];
				fs::remove_dir_all(dir).unwrap();
				format!("remove section {}", self.rel(dir))
			}
			_ => {
				let dir = dirs[rng.below(dirs.len())].clone();
				let name = format!("a{}.md", self.counter);
				let body = self.body();
				fs::write(dir.join(&name), body).unwrap();
				format!("add {}/{name}", self.rel(&dir))
			}
		}
	}
}

fn signatures(nodes: &[NodeDto], out: &mut HashMap<PathBuf, String>) {
	for node in nodes {
		let (rel_path, signature) = match node {
			NodeDto::Article { rel_path, signature, .. } => (rel_path, signature),
			NodeDto::Category { rel_path, signature, children, .. } => {
				signatures(children, out);
				(rel_path, signature)
			}
		};
		if let Some(signature) = signature {
			out.insert(rel_path.clone(), signature.clone());
		}
	}
}

fn frontmatters(nodes: &[NodeDto], out: &mut HashMap<PathBuf, (serde_json::Value, Option<String>)>) {
	for node in nodes {
		match node {
			NodeDto::Article { rel_path, front_matter, parse_error, .. } => {
				out.insert(rel_path.clone(), (front_matter.clone(), parse_error.clone()));
			}
			NodeDto::Category { rel_path, front_matter, parse_error, children, .. } => {
				out.insert(rel_path.clone(), (front_matter.clone(), parse_error.clone()));
				frontmatters(children, out);
			}
		}
	}
}

/// Fills the nodes the scan did not read from the stored tree, and counts them.
fn restore(nodes: &mut [NodeDto], stored: &HashMap<PathBuf, (serde_json::Value, Option<String>)>) -> usize {
	let mut reused = 0;
	for node in nodes {
		let (rel_path, front_matter, parse_error, unchanged) = match node {
			NodeDto::Article { rel_path, front_matter, parse_error, unchanged, .. } => (rel_path, front_matter, parse_error, unchanged),
			NodeDto::Category { rel_path, front_matter, parse_error, unchanged, children, .. } => {
				reused += restore(children, stored);
				(rel_path, front_matter, parse_error, unchanged)
			}
		};
		if *unchanged {
			let (before, error) = stored.get(rel_path).expect("an unchanged node is one the stored tree has");
			*front_matter = before.clone();
			*parse_error = error.clone();
			*unchanged = false;
			reused += 1;
		}
	}
	reused
}

/// The tree without signatures: a file can settle between two scans of the test and gain one.
fn content(tree: &CatalogTreeDto) -> serde_json::Value {
	fn strip(value: &mut serde_json::Value) {
		match value {
			serde_json::Value::Object(map) => {
				map.remove("signature");
				map.values_mut().for_each(strip);
			}
			serde_json::Value::Array(items) => items.iter_mut().for_each(strip),
			_ => {}
		}
	}
	let mut value = serde_json::to_value(tree).unwrap();
	strip(&mut value);
	value
}

fn scan(fs: &DiskFs, opts: &ScanOpts) -> CatalogTreeDto {
	CatalogScanner::new(fs, Path::new("cat"), None, opts).scan().unwrap()
}

#[test]
fn a_scan_with_the_stored_tree_is_the_scan_of_the_files() {
	gramaxfs::settle_signatures_after(SETTLE);
	let mut reused = 0;
	let mut read = 0;
	for seed in [1u64, 7, 42, 2024] {
		let tmp = tempfile::tempdir().unwrap();
		let root = tmp.path().to_path_buf();
		let mut catalog = Catalog { root: root.clone(), counter: 0 };
		fs::create_dir_all(root.join("cat/s1/s2")).unwrap();
		fs::write(root.join("cat/.doc-root.yaml"), "title: Catalog\n").unwrap();
		for (i, rel) in ["a.md", "b.md", "s1/_index.md", "s1/c.md", "s1/s2/d.md", "s1/s2/e.md"].iter().enumerate() {
			let body = catalog.body();
			fs::write(root.join("cat").join(rel), format!("{body}{i}")).unwrap();
		}
		let disk = DiskFs::new(root.clone());
		let mut rng = Rng(seed);
		std::thread::sleep(SETTLE + Duration::from_millis(20));
		let mut stored = scan(&disk, &opts());

		for round in 0..30 {
			let mut log = Vec::new();
			for _ in 0..1 + rng.below(3) {
				log.push(catalog.edit(&mut rng));
			}
			std::thread::sleep(SETTLE + Duration::from_millis(20));
			// Some edits land right before the scan: their files have no signature yet and are read.
			if rng.below(3) == 0 {
				log.push(format!("{} (unsettled)", catalog.edit(&mut rng)));
			}

			let mut with_known = opts();
			signatures(&stored.children, &mut with_known.known_signatures);
			let mut snapshot = scan(&disk, &with_known);
			let mut before = HashMap::new();
			frontmatters(&stored.children, &mut before);
			let round_reused = restore(&mut snapshot.children, &before);
			let fresh = scan(&disk, &opts());

			assert_eq!(
				content(&snapshot),
				content(&fresh),
				"seed {seed}, round {round}, after: {log:?}"
			);
			reused += round_reused;
			read += catalog.files(".md").len() - round_reused;
			stored = snapshot;
		}
	}
	// The check means something only if the stored tree was used, and the files were read where they changed.
	assert!(reused > 200 && read > 100, "reused {reused}, read {read}");
}
