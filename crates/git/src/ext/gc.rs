use std::cell::RefCell;
use std::collections::HashSet;
use std::fmt::Display;
use std::fs::{File, OpenOptions};
use std::io::{self, ErrorKind, Read};
use std::path::{Path, PathBuf};

use git2::*;
use itertools::intersperse;
use itertools::Itertools;

use crate::creds::Creds;
use crate::error::OrUtf8Err;
use crate::error::Result;
use crate::ext::walk::*;
use crate::file_lock::{FileLock, FileLockError};
use crate::prelude::*;
use crate::time_now;

const TAG: &str = "git:gc";
const MAX_AUTOMATIC_PACK_FILES: usize = 1_000;
const MAX_PACKS_PER_MERGE: usize = 32;
const MAX_OBJECTS_PER_MERGE: usize = 10_000;
const MAX_PACK_BYTES_PER_MERGE: u64 = 32 * 1024 * 1024;
const MAX_OBJECT_BYTES_PER_MERGE: usize = 64 * 1024 * 1024;
const MIDX_OWNER: &[u8] = b"gramax pack merge lock v1\n";

pub trait Gc {
	fn gc(&self, opts: GcOptions) -> Result<()>;
	fn lfs_prune(&self) -> Result<usize>;
	fn last_gc(&self) -> Result<Option<GcLog>>;
}

#[derive(serde::Deserialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GcOptions {
	pub loose_objects_limit: Option<usize>,
	pub pack_files_limit: Option<usize>,
	/// Only merges pack files over `pack_files_limit`: no walk over the history and no healthcheck, whose cost
	/// a repository pulled on a timer cannot pay every time.
	#[serde(default)]
	pub packs_only: bool,
}

#[derive(Debug)]
pub struct HealthcheckError {
	pub inner: Option<git2::Error>,
	pub bad_objects: Option<Vec<BadObject>>,
	pub prev_log: Option<GcLog>,
}

impl std::error::Error for HealthcheckError {
	fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
		self.inner.as_ref().map(|e| e as &dyn std::error::Error)
	}
}

#[derive(Clone, Debug)]
pub struct GcLog {
	pub timestamp_sec: u64,
	pub log: Option<String>,
}

impl Display for GcLog {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		let datetime = chrono::DateTime::from_timestamp(self.timestamp_sec as i64, 0).unwrap_or_default();
		writeln!(f, "timestamp: {}", datetime.format("%H:%M:%S %d.%m.%Y"))?;

		if let Some(log) = &self.log {
			write!(f, "\n{log}")?;
		}

		Ok(())
	}
}

impl Display for HealthcheckError {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		if let Some(inner) = &self.inner {
			writeln!(f, "{inner}")?;
		}

		if let Some(bad_objects) = &self.bad_objects {
			let uniq = bad_objects.iter().unique_by(|o| o.oid).collect::<Vec<_>>();
			let has_duplicates = uniq.len() != bad_objects.len();

			writeln!(f, "found {} bad objects:", uniq.len())?;

			for bad_object in &uniq {
				writeln!(f, "- {bad_object}\n")?;
			}

			if has_duplicates {
				let duplicates = bad_objects.iter().duplicates_by(|o| o.oid).collect::<Vec<_>>();
				writeln!(f, "and {} duplicate bad objects:", duplicates.len())?;
				for bad_object in duplicates {
					writeln!(f, "- {bad_object}\n")?;
				}
			}
		}

		if let Some(prev_log) = &self.prev_log {
			writeln!(f, "previous gc log:\n{prev_log}")?;
		}
		Ok(())
	}
}

impl<C: Creds> Gc for Repo<'_, C> {
	fn gc(&self, opts: GcOptions) -> Result<()> {
		if opts.packs_only {
			return self.merge_small_packs(opts.pack_files_limit.unwrap_or(0));
		}

		let last_gc = self.last_gc()?;

		if let Some(ref last_gc) = last_gc {
			info!(target: TAG, "last gc {last_gc}");
		}

		let gc_res = self.gc_inner(opts);

		let bad_objects = self.healthcheck()?;
		self.write_gc_log(&gc_res, &bad_objects)?;
		self.handle_gc_result(gc_res, bad_objects, last_gc)
	}

	fn lfs_prune(&self) -> Result<usize> {
		let lfs_dir = self.0.path().join("lfs/objects");
		let all_lfs_files = match Self::walk_lfs_dir(&lfs_dir) {
			Some((_, _, files)) => files,
			None => return Ok(0),
		};

		let reachable = self.collect_reachable_lfs_hashes()?;

		let prunable: Vec<_> = all_lfs_files.into_iter().filter(|(hash, _)| !reachable.contains(hash.as_str())).collect();

		let count = prunable.len();
		info!(target: TAG, "lfs prune: removing {count} unreachable LFS objects");

		let mut shard_dirs: HashSet<std::path::PathBuf> = HashSet::new();

		for (hash, _) in &prunable {
			let mid_dir = lfs_dir.join(&hash[..2]).join(&hash[2..4]);
			let path = mid_dir.join(hash);
			if path.exists() {
				if let Err(e) = std::fs::remove_file(&path) {
					error!(target: TAG, "failed to remove LFS object {hash}: {e}");
					continue;
				}
			}
			shard_dirs.insert(mid_dir);
		}

		for mid_dir in &shard_dirs {
			if std::fs::read_dir(mid_dir).ok().and_then(|mut e| e.next()).is_none() {
				if let Err(e) = std::fs::remove_dir(mid_dir) {
					error!(target: TAG, "failed to remove empty LFS mid dir {}: {}", mid_dir.display(), e);
					continue;
				}
			}

			if let Some(prefix_dir) = mid_dir.parent() {
				if std::fs::read_dir(prefix_dir).ok().and_then(|mut e| e.next()).is_none() {
					if let Err(e) = std::fs::remove_dir(prefix_dir) {
						error!(target: TAG, "failed to remove empty LFS prefix dir {}: {}", prefix_dir.display(), e);
					}
				}
			}
		}

		Ok(count)
	}

	fn last_gc(&self) -> Result<Option<GcLog>> {
		let log_path = self.0.path().join("gramax/gc.log");
		let log = match std::fs::read_to_string(&log_path) {
			Ok(log) => log,
			Err(err) => {
				debug!(target: TAG, ?log_path, "last gc log not found: {err}");
				return Ok(None);
			}
		};

		let mut lines = log.lines();
		let timestamp_sec = lines.next().and_then(|l| l.trim().parse::<u64>().ok());
		let log = intersperse(lines, "\n").collect::<String>().trim().to_string();

		let gc_log = timestamp_sec.map(|timestamp_sec| GcLog {
			timestamp_sec,
			log: if log.is_empty() { None } else { Some(log) },
		});

		Ok(gc_log)
	}
}

impl<C: Creds> Repo<'_, C> {
	pub fn collect_unreachable_objects(&self, loose_objects: &HashSet<Oid>) -> Result<HashSet<Oid>> {
		let visited_objects = RefCell::new(HashSet::new());

		let opts = WalkOptions {
			on_walk: &mut |oid| {
				visited_objects.borrow_mut().insert(oid);
				Ok(())
			},
			should_skip_object: &mut |oid| visited_objects.borrow().contains(&oid),
			on_bad_object: &mut |_| {},
			skip_revwalk: false,
		};

		self.walk(opts)?;

		Ok(loose_objects.difference(&visited_objects.into_inner()).cloned().collect())
	}

	pub fn collect_loose_objects(&self) -> Result<HashSet<Oid>> {
		let objects_dir = self.0.path().join("objects");
		let exclude = ["pack", "info"];

		let subdirs = std::fs::read_dir(&objects_dir)?
			.filter_map(|readdir| readdir.ok())
			.filter(|entry| entry.file_type().is_ok_and(|t| t.is_dir()) && entry.file_name().to_str().is_some_and(|name| !exclude.contains(&name)))
			.collect::<Vec<_>>();

		let count = subdirs
			.iter()
			.flat_map(|entry| {
				let subdir_path = entry.path();
				match std::fs::read_dir(subdir_path) {
					Ok(entries) => entries
						.filter_map(|readdir| readdir.ok())
						.filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
						.map(|e| e.path())
						.collect::<Vec<_>>(),
					Err(_) => Vec::new(),
				}
			})
			.filter_map(|path| {
				let file_name = path.file_name()?.to_str()?;
				let prefix = path.parent()?.file_name()?.to_str()?;
				let oid_str = format!("{prefix}{file_name}");

				Oid::from_str(&oid_str)
					.inspect_err(|e| {
						error!(
							target: TAG,
							"failed to parse oid: {}; raw: {}; path: {}", e, oid_str, path.display()
						);
					})
					.ok()
			})
			.collect::<HashSet<_>>();

		Ok(count)
	}

	pub fn debug_remove_object(&mut self, objects: &[Oid]) -> Result<()> {
		let mut set = HashSet::new();
		for oid in objects {
			set.insert(*oid);
		}
		self.remove_objects(&set)?;
		self.reopen()?;
		Ok(())
	}

	pub fn remove_objects(&self, objects: &HashSet<Oid>) -> Result<()> {
		info!(target: TAG, "removing {} objects", objects.len());

		let objects_path = self.0.path().join("objects");
		let mut prefixes = HashSet::new();

		objects
			.iter()
			.map(|oid| {
				let oid_str = oid.to_string();
				let (prefix, file_name) = oid_str.split_at(2);
				prefixes.insert(prefix.to_string());
				let path = objects_path.join(prefix).join(file_name);
				trace!(target: TAG, "removing object: {}", path.display());
				std::fs::remove_file(&path).map_err(|e| format!("failed to remove object {} (at {}): {}", oid, path.display(), e))
			})
			.filter_map(|r| r.err())
			.for_each(|error| error!(target: TAG, "{error}"));

		prefixes
			.iter()
			.map(|prefix| objects_path.join(prefix))
			.filter(|prefix| std::fs::read_dir(prefix).ok().and_then(|mut e| e.next()).is_none())
			.map(|prefix| std::fs::remove_dir(&prefix).map_err(|e| format!("failed to remove empty dir {}: {}", prefix.display(), e)))
			.filter_map(|r| r.err())
			.for_each(|error| {
				error!(target: TAG, "{error}");
			});

		let odb = self.0.odb()?;
		odb.refresh()?;

		Ok(())
	}

	fn gc_inner(&self, opts: GcOptions) -> Result<HashSet<Oid>> {
		let start = time_now();
		let loose_objects = self.collect_loose_objects()?;
		let time_loose_objects = time_now() - start;

		let start = time_now();
		let unreachable_objects = self.collect_unreachable_objects(&loose_objects)?;
		let time_unreachable_objects = time_now() - start;

		if !unreachable_objects.is_empty() {
			info!(
				target: TAG,
				"found {count} unreachable loose objects in {time:?} (counting took {time_loose:?}){limit}",
				count = unreachable_objects.len(),
				time = time_unreachable_objects,
				time_loose = time_loose_objects,
				limit = opts.loose_objects_limit.as_ref().map_or("".to_string(), |limit| format!("; limit set to {limit}"))
			);

			self.remove_lfs_objects(&unreachable_objects)?;
			self.remove_objects(&unreachable_objects)?;
		} else {
			info!(
				target: TAG, "no unreachable loose objects found in {time_unreachable_objects:?} (counting took {time_loose_objects:?})"
			);
		}

		if let Some(limit) = opts.loose_objects_limit {
			let loose_objects = self.collect_loose_objects()?;

			if loose_objects.len() > limit {
				info!(target: TAG, "loose objects limit ({} > {} limit) reached; packing...", loose_objects.len(), limit);
				self.repack(&loose_objects)?;
			}
		}

		Ok(unreachable_objects)
	}

	/// A fetch adds a pack and nothing merges them, while each open repository pays memory and file handles for each
	/// pack. The largest one stays as it is: rewriting it would take the most memory and win the least.
	fn merge_small_packs(&self, limit: usize) -> Result<()> {
		let pack_dir = self.0.commondir().join("objects/pack");
		let _guard = lock_pack_merge(&pack_dir.join("gramax-midx-guard"))?;
		let marker_path = pack_dir.join("gramax-midx-owner");
		let midx_lock_path = pack_dir.join("multi-pack-index.lock");
		let chain_dir = pack_dir.join("multi-pack-index.d");
		let chain_lock_path = chain_dir.join("multi-pack-index-chain.lock");
		for path in [&midx_lock_path, &chain_lock_path] {
			recover_midx_lock(path)?;
		}

		let mut packs = list_packs(&pack_dir)?;
		if packs.len() > MAX_AUTOMATIC_PACK_FILES {
			warn!(target: TAG, pack_limit = MAX_AUTOMATIC_PACK_FILES, "skipping automatic pack merge for a repository that needs offline compaction");
			return Ok(());
		}
		if packs.len() <= limit {
			return Ok(());
		}
		for path in [&midx_lock_path, &chain_lock_path] {
			if path.try_exists()? {
				return Err(FileLockError::WouldBlock(path.display().to_string()).into());
			}
		}

		packs.sort_unstable_by_key(|(_, size)| *size);
		packs.pop();

		let odb = self.0.odb()?;
		let mut selected = Vec::new();
		let mut objects = HashSet::new();
		let mut pack_bytes_left = MAX_PACK_BYTES_PER_MERGE;
		let mut objects_left = MAX_OBJECTS_PER_MERGE;
		let mut object_bytes_left = MAX_OBJECT_BYTES_PER_MERGE;
		for (pack, size) in packs.into_iter().take(MAX_PACKS_PER_MERGE) {
			if size > pack_bytes_left || objects_left == 0 {
				break;
			}
			let Some(oids) = read_pack_index(&pack.with_extension("idx"), objects_left)? else {
				continue;
			};
			objects_left -= oids.len();
			let new_objects = oids.into_iter().filter(|oid| !objects.contains(oid)).collect::<Vec<_>>();
			let mut object_bytes = 0usize;
			for oid in &new_objects {
				let (size, _) = odb.read_header(*oid)?;
				object_bytes = object_bytes.saturating_add(size);
				if object_bytes > object_bytes_left {
					break;
				}
			}
			if object_bytes > object_bytes_left {
				continue;
			}

			pack_bytes_left -= size;
			object_bytes_left -= object_bytes;
			objects.extend(new_objects);
			selected.push(pack);
		}
		if selected.len() < 2 || objects.is_empty() {
			return Ok(());
		}

		let mut packbuilder = self.0.packbuilder()?;
		packbuilder.set_threads(2);
		for oid in &objects {
			packbuilder.insert_object(*oid, None)?;
		}

		packbuilder.write(&pack_dir, 0o644)?;
		let merged_name = packbuilder.name().or_utf8_err()?;
		let merged_pack = pack_dir.join(format!("pack-{merged_name}.pack"));

		std::fs::write(&marker_path, MIDX_OWNER)?;
		std::fs::create_dir_all(&chain_dir)?;
		{
			let _midx_lock = lock_midx(&marker_path, midx_lock_path)?;
			let _chain_lock = lock_midx(&marker_path, chain_lock_path)?;

			// Invalidate both index layouts before removing packs. Per-pack indexes remain usable.
			remove_if_present(&pack_dir.join("multi-pack-index"))?;
			remove_if_present(&chain_dir.join("multi-pack-index-chain"))?;
			odb.refresh()?;
			for pack in selected.iter().filter(|pack| **pack != merged_pack) {
				remove_pack(pack);
			}
		}
		odb.refresh()?;

		info!(target: TAG, "merged {} packs into {merged_name}: {} objects", selected.len(), objects.len());
		Ok(())
	}

	fn repack(&self, objects: &HashSet<Oid>) -> Result<()> {
		let start = time_now();
		self.ensure_objects_dir_exists()?;
		let mut packbuilder = self.0.packbuilder()?;
		packbuilder.set_threads(6);

		for oid in objects {
			packbuilder.insert_object(*oid, None)?;
		}

		let packs_dir = self.0.path().join("objects/pack/");
		packbuilder.write(&packs_dir, 0o644)?;

		self.remove_objects(objects)?;
		let time_repack = time_now() - start;

		let pack_name = packbuilder.name().or_utf8_err()?;
		let pack_dir = self.0.path().join("objects/pack");
		std::fs::create_dir_all(&pack_dir)?;
		let packfile_path = pack_dir.join(pack_name).with_extension("pack");

		info!(target: TAG, "repacked {} objects in {:?}; packfile: {}", packbuilder.written(), time_repack, packfile_path.display());
		Ok(())
	}

	fn remove_lfs_objects(&self, objects: &HashSet<Oid>) -> Result<()> {
		for oid in objects {
			let Ok(object) = self.0.find_blob(*oid) else {
				warn!(target: TAG, "remove lfs objects: failed to find blob {oid}; skipping");
				continue;
			};

			let Some(pointer) = git2_lfs::Pointer::from_str_short(object.content()) else {
				continue;
			};

			let path = self.0.path().join("lfs/objects").join(pointer.path());
			if path.exists() {
				std::fs::remove_file(&path)?;
			}
		}

		Ok(())
	}

	fn write_gc_log(&self, gc_res: &Result<HashSet<Oid>>, bad_objects: &[BadObject]) -> Result<()> {
		use std::io::Write;

		let log_dir_path = self.0.path().join("gramax");
		std::fs::create_dir_all(&log_dir_path)?;

		let log_path = log_dir_path.join("gc.log");
		let mut file = std::fs::File::create(log_path)?;
		file.write_all(format!("{}\n", crate::time_now().as_secs()).as_bytes())?;
		file.write_all(bad_objects.iter().map(|o| format!("{o}\n")).collect::<Vec<_>>().join("\n").as_bytes())?;

		if let Ok(removed_objects) = gc_res {
			file.write_all(format!("\nremoved objects: {}\n", removed_objects.len()).as_bytes())?;
			for oid in removed_objects {
				writeln!(file, "{oid}")?;
			}
		}
		Ok(())
	}

	fn handle_gc_result(&self, gc_res: Result<HashSet<Oid>>, bad_objects: Vec<BadObject>, last_gc: Option<GcLog>) -> Result<()> {
		if gc_res.is_err() || !bad_objects.is_empty() {
			let inner = gc_res.err().into_iter().find_map(|e| match e {
				crate::error::Error::Git(e) => Some(e),
				_ => None,
			});

			let err = HealthcheckError {
				inner,
				bad_objects: if bad_objects.is_empty() { None } else { Some(bad_objects) },
				prev_log: last_gc,
			};

			return Err(crate::error::Error::Healthcheck(err));
		}

		Ok(())
	}
}

fn list_packs(pack_dir: &std::path::Path) -> Result<Vec<(std::path::PathBuf, u64)>> {
	let mut packs = Vec::new();
	for entry in std::fs::read_dir(pack_dir)?.filter_map(|entry| entry.ok()) {
		let path = entry.path();
		if path.extension().is_some_and(|ext| ext == "pack") && !path.with_extension("keep").exists() && path.with_extension("idx").is_file() {
			packs.push((path, entry.metadata()?.len()));
			if packs.len() > MAX_AUTOMATIC_PACK_FILES {
				break;
			}
		}
	}
	Ok(packs)
}

/// The object names of a version 2 pack index: a header, a 256-entry fanout whose last entry is the object count, names.
fn read_pack_index(path: &Path, max_objects: usize) -> Result<Option<Vec<Oid>>> {
	const NAMES_OFFSET: usize = 8 + 256 * 4;
	const OID_SIZE: usize = 20;

	let mut file = std::fs::File::open(path)?;
	let mut header = [0; NAMES_OFFSET];
	file.read_exact(&mut header)?;
	if !header.starts_with(b"\xfftOc\0\0\0\x02") {
		return Err(git2::Error::from_str(&format!("unsupported pack index {}", path.display())).into());
	}
	let count = u32::from_be_bytes(header[NAMES_OFFSET - 4..].try_into().unwrap()) as usize;
	if count > max_objects {
		return Ok(None);
	}

	let mut names = vec![0; count * OID_SIZE];
	file.read_exact(&mut names)?;
	let oids = names.chunks_exact(OID_SIZE).map(Oid::from_bytes).collect::<std::result::Result<_, _>>()?;
	Ok(Some(oids))
}

// The kernel releases the guard when the process dies, including on SIGKILL.
fn lock_pack_merge(path: &Path) -> io::Result<File> {
	let file = OpenOptions::new().read(true).write(true).create(true).truncate(false).open(path)?;
	file.try_lock().map_err(io::Error::from)?;
	Ok(file)
}

fn recover_midx_lock(path: &Path) -> Result<()> {
	let file = match File::open(path) {
		Ok(file) => file,
		Err(err) if err.kind() == ErrorKind::NotFound => return Ok(()),
		Err(err) => return Err(err.into()),
	};
	let mut marker = Vec::new();
	file.take(MIDX_OWNER.len() as u64 + 1).read_to_end(&mut marker)?;
	if marker == MIDX_OWNER {
		remove_if_present(path)?;
	}
	Ok(())
}

// A hard link publishes the owner marker atomically, so a crash cannot leave an empty Git lock.
fn lock_midx(marker_path: &Path, path: PathBuf) -> Result<FileLock> {
	std::fs::hard_link(marker_path, &path)?;
	Ok(FileLock::Lock { path })
}

fn remove_if_present(path: &Path) -> std::io::Result<()> {
	match std::fs::remove_file(path) {
		Err(err) if err.kind() == ErrorKind::NotFound => Ok(()),
		result => result,
	}
}

/// The index goes first: a pack without one is invisible to readers, an index without its pack is an error for them.
fn remove_pack(pack: &std::path::Path) {
	for ext in ["idx", "pack", "rev", "bitmap", "mtimes"] {
		let path = pack.with_extension(ext);
		if let Err(err) = remove_if_present(&path) {
			error!(target: TAG, "failed to remove {}: {err}", path.display());
			return;
		}
	}
}
