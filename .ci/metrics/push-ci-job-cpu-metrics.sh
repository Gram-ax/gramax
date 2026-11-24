#!/usr/bin/env bash

# How much of the CPU a job asked for it actually used, read from the container's own cgroup.
#
#   push-ci-job-cpu-metrics.sh mark <phase>   start a named phase (call from `script`)
#   push-ci-job-cpu-metrics.sh                report: print to the job log, push to Pushgateway
#
# The counters are cumulative since the container started, so one read in `after_script` covers
# the whole job. A job is not one load though — installing dependencies and uploading a cache
# barely touch the CPU, a test run does — so a job may `mark` where a phase begins and the report
# then splits the numbers by phase. Best-effort like the duration hook: it never fails a job.

set +e
# A phase mark runs inside `script`, where a non-zero exit would fail the job it only measures.
trap 'exit 0' EXIT

log() {
	printf '%s\n' "ci-cpu-metrics: $*"
}

finish_successfully() {
	exit 0
}

cgroup_mount="${CI_CGROUP_ROOT:-/sys/fs/cgroup}"
own_cgroup="${CI_PROC_CGROUP:-/proc/self/cgroup}"
marks_file="${CI_CPU_MARKS_FILE:-/tmp/ci-job-cpu-marks}"

stat_field() {
	awk -v key="$2" '$1 == key { print $2; found = 1 } END { if (!found) print 0 }' "$1" 2>/dev/null
}

first_readable() {
	for candidate in "$@"; do
		if [ -r "$candidate" ]; then
			printf '%s' "$candidate"
			return 0
		fi
	done
	return 1
}

# Path of this process's cgroup for a controller ("" for v2), as the kernel reports it.
own_cgroup_path() {
	awk -F: -v controller="$1" '
		controller == "" ? $1 == "0" : index("," $2 ",", "," controller ",") { print $3; exit }
	' "$own_cgroup" 2>/dev/null
}

# The runner's pods are privileged, so the mount is the node's whole tree and its root holds the
# node's counters, not the job's. The job's own directory is the one the kernel names for this
# process — or, when the process sits in a child of the container's cgroup, the nearest parent
# that carries a CPU limit. With a cgroup namespace that path is "/" and the mount is already it.
find_cgroup_v2() {
	dir="$cgroup_mount$(own_cgroup_path "")"
	while [ "${#dir}" -ge "${#cgroup_mount}" ]; do
		if [ -r "$dir/cpu.max" ]; then
			printf '%s' "${dir%/}"
			return 0
		fi
		dir="${dir%/*}"
	done
	return 1
}

# v1 mounts every controller apart; a container usually sees its own subtree there already.
find_cgroup_v1() {
	for mount in "$cgroup_mount/$1" "$cgroup_mount/$2"; do
		[ -d "$mount" ] || continue
		nested="$mount$(own_cgroup_path "$3")"
		if [ -d "$nested" ]; then
			printf '%s' "${nested%/}"
		else
			printf '%s' "$mount"
		fi
		return 0
	done
	return 1
}

if [ -r "$cgroup_mount/cgroup.controllers" ]; then
	cgroup_root="$(find_cgroup_v2)"
	cpu_v1=""
	memory_v1=""
else
	cgroup_root=""
	cpu_v1="$(find_cgroup_v1 "cpu,cpuacct" "cpuacct" "cpuacct")"
	memory_v1="$(find_cgroup_v1 "memory" "memory" "memory")"
fi

# Prints "usage_usec nr_periods nr_throttled throttled_usec" for cgroup v2 or v1.
read_cpu() {
	if [ -n "$cgroup_root" ]; then
		stat="$cgroup_root/cpu.stat"
		printf '%s %s %s %s\n' "$(stat_field "$stat" usage_usec)" "$(stat_field "$stat" nr_periods)" \
			"$(stat_field "$stat" nr_throttled)" "$(stat_field "$stat" throttled_usec)"
		return 0
	fi

	[ -n "$cpu_v1" ] || return 1
	usage="$(first_readable "$cpu_v1/cpuacct.usage")" || return 1
	stat="$(first_readable "$cpu_v1/cpu.stat")" || return 1
	# v1 counts in nanoseconds.
	printf '%s %s %s %s\n' "$(($(cat "$usage") / 1000))" "$(stat_field "$stat" nr_periods)" \
		"$(stat_field "$stat" nr_throttled)" "$(($(stat_field "$stat" throttled_time) / 1000))"
}

# The limit the kernel enforces, in cores; falls back to what the job asked the runner for.
read_cpu_limit() {
	quota=""
	period=""
	if [ -n "$cgroup_root" ]; then
		read -r quota period <"$cgroup_root/cpu.max"
	elif [ -r "$cpu_v1/cpu.cfs_quota_us" ]; then
		quota="$(cat "$cpu_v1/cpu.cfs_quota_us")"
		period="$(cat "$cpu_v1/cpu.cfs_period_us" 2>/dev/null)"
	fi

	case "$quota" in
		"" | max | -1 | *[!0-9]*) printf '%s' "${KUBERNETES_CPU_LIMIT:-0}" ;;
		*) awk -v quota="$quota" -v period="${period:-100000}" 'BEGIN { printf "%.2f", quota / period }' ;;
	esac
}

read_memory_peak() {
	peak="$(first_readable "$cgroup_root/memory.peak" "$memory_v1/memory.max_usage_in_bytes")" || return 1
	cat "$peak"
}

cpu_now="$(read_cpu)"
if [ -z "$cpu_now" ]; then
	log "no CPU counters for this container's cgroup under $cgroup_mount; skipping"
	finish_successfully
fi
now="$(date +%s)"

if [ "${1:-}" = "mark" ]; then
	phase="$(printf '%s' "${2:-phase}" | tr -c 'A-Za-z0-9_-' '_')"
	printf '%s %s %s\n' "$phase" "$now" "$cpu_now" >>"$marks_file"
	finish_successfully
fi

# The counters start with the container, not with the job: CI_JOB_STARTED_AT also counts the time
# the pod sat in Pending, which would make every job that queued look idle.
started_at="${CI_CONTAINER_STARTED_AT:-$(stat -c %Y /proc/1 2>/dev/null)}"
case "$started_at" in
	"" | *[!0-9]*)
		log "cannot tell when the container started; skipping"
		finish_successfully
		;;
esac

limit="$(read_cpu_limit)"
request="${KUBERNETES_CPU_REQUEST:-0}"

# One line per point in time: where a phase starts and what the counters read there. The stretch
# before the first mark is `setup`; a job without marks is reported as a single `total`.
points="$(
	if [ -s "$marks_file" ]; then
		printf 'setup %s 0 0 0 0\n' "$started_at"
		cat "$marks_file"
	fi
	printf 'end %s %s\n' "$now" "$cpu_now"
)"

# Columns: phase seconds cores utilization throttled_ratio throttled_seconds
phases="$(
	printf '%s\n' "$points" | awk -v limit="$limit" -v started_at="$started_at" '
		function row(name, seconds, usage, periods, throttled, throttled_usec) {
			if (seconds <= 0) return
			cores = usage / 1000000 / seconds
			printf "%s %d %.3f %.3f %.3f %.1f\n", name, seconds, cores, \
				(limit > 0 ? cores / limit : 0), (periods > 0 ? throttled / periods : 0), throttled_usec / 1000000
		}
		NR > 1 { row(name, $2 - at, $3 - usage, $4 - periods, $5 - throttled, $6 - throttled_usec) }
		{ name = $1; at = $2; usage = $3; periods = $4; throttled = $5; throttled_usec = $6 }
		END { row("total", at - started_at, usage, periods, throttled, throttled_usec) }
	'
)"

if [ -z "$phases" ]; then
	log "nothing measured; skipping"
	finish_successfully
fi

# More cores than the node has means the counters belong to something bigger than this container.
node_cpus="$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 0)"
if printf '%s\n' "$phases" | awk -v cpus="$node_cpus" '$3 > cpus && cpus > 0 { found = 1 } END { exit !found }'; then
	log "counters under ${cgroup_root:-$cpu_v1} are not this container's; skipping"
	finish_successfully
fi

log "request=${request} limit=${limit} cores"
printf '%s\n' "$phases" | while read -r name seconds cores utilization throttled_ratio throttled_seconds; do
	log "$(awk -v name="$name" -v seconds="$seconds" -v cores="$cores" -v utilization="$utilization" \
		-v throttled_ratio="$throttled_ratio" -v throttled_seconds="$throttled_seconds" 'BEGIN {
			printf "phase=%s duration=%ds cpu=%.2f cores (%d%% of limit) throttled=%d%% of periods, %ds", \
				name, seconds, cores, utilization * 100, throttled_ratio * 100, throttled_seconds
		}')"
done

memory_peak="$(read_memory_peak)"
if [ -n "$memory_peak" ]; then
	log "memory peak=$(awk -v bytes="$memory_peak" 'BEGIN { printf "%.2f", bytes / 1073741824 }')Gi (request=${KUBERNETES_MEMORY_REQUEST:-unset})"
fi

if [ -z "${PUSHGATEWAY_URL:-}" ]; then
	finish_successfully
fi

if ! command -v curl >/dev/null 2>&1 || ! command -v base64 >/dev/null 2>&1; then
	log "curl or base64 is not available; skipping metrics push"
	finish_successfully
fi

urlsafe_base64() {
	printf '%s' "$1" | base64 | tr -d '\n' | tr '+/' '-_' | sed 's/=*$//'
}

metric_label_escape() {
	printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g; s/\n/\\n/g'
}

project="${CI_PROJECT_PATH:-${CI_PROJECT_NAME:-unknown}}"
ref="${CI_COMMIT_REF_NAME:-unknown}"
job_name="${CI_JOB_NAME:-unknown}"
labels="project=\"$(metric_label_escape "$project")\",ref=\"$(metric_label_escape "$ref")\",job_name=\"$(metric_label_escape "$job_name")\""

# Prints one sample per phase for the given column of $phases.
phase_samples() {
	printf '%s\n' "$phases" | awk -v metric="$1" -v column="$2" -v labels="$labels" \
		'{ printf "%s{%s,phase=\"%s\"} %s\n", metric, labels, $1, $column }'
}

metrics="$(
	cat <<EOF
# HELP gitlab_ci_job_cpu_request_cores CPU the job asked the scheduler for.
# TYPE gitlab_ci_job_cpu_request_cores gauge
gitlab_ci_job_cpu_request_cores{$labels} ${request:-0}
# HELP gitlab_ci_job_cpu_limit_cores CPU limit the job ran under.
# TYPE gitlab_ci_job_cpu_limit_cores gauge
gitlab_ci_job_cpu_limit_cores{$labels} ${limit:-0}
# HELP gitlab_ci_job_phase_duration_seconds How long a phase of the job ran.
# TYPE gitlab_ci_job_phase_duration_seconds gauge
$(phase_samples gitlab_ci_job_phase_duration_seconds 2)
# HELP gitlab_ci_job_cpu_usage_cores Average CPU a phase of the job used, in cores.
# TYPE gitlab_ci_job_cpu_usage_cores gauge
$(phase_samples gitlab_ci_job_cpu_usage_cores 3)
# HELP gitlab_ci_job_cpu_utilization_ratio Average CPU used in a phase as a share of the limit.
# TYPE gitlab_ci_job_cpu_utilization_ratio gauge
$(phase_samples gitlab_ci_job_cpu_utilization_ratio 4)
# HELP gitlab_ci_job_cpu_throttled_ratio Share of scheduler periods in which the phase was throttled.
# TYPE gitlab_ci_job_cpu_throttled_ratio gauge
$(phase_samples gitlab_ci_job_cpu_throttled_ratio 5)
EOF
)"
if [ -n "$memory_peak" ]; then
	metrics="$metrics
# HELP gitlab_ci_job_memory_peak_bytes Peak memory of the job container.
# TYPE gitlab_ci_job_memory_peak_bytes gauge
gitlab_ci_job_memory_peak_bytes{$labels} $memory_peak"
fi

push_url="${PUSHGATEWAY_URL%/}/metrics/job/gitlab_ci_job_cpu/project@base64/$(urlsafe_base64 "$project")/ref@base64/$(urlsafe_base64 "$ref")/job_name@base64/$(urlsafe_base64 "$job_name")"

curl_args=(-fsS --max-time "${PUSHGATEWAY_TIMEOUT_SECONDS:-10}" --data-binary @-)
if [ -n "${PUSHGATEWAY_USERNAME:-}" ] || [ -n "${PUSHGATEWAY_PASSWORD:-}" ]; then
	curl_args=(-u "${PUSHGATEWAY_USERNAME:-}:${PUSHGATEWAY_PASSWORD:-}" "${curl_args[@]}")
fi

if ! printf '%s\n' "$metrics" | curl "${curl_args[@]}" "$push_url" >/dev/null 2>&1; then
	log "failed to push metrics to Pushgateway; ignoring"
fi

finish_successfully
