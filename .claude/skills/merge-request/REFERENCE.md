# merge-request — GitLab command reference

Concrete commands for the `merge-request` skill. Project `ics/doc-reader` (id `155`), host `gitlab.ics-it.ru`, API base `$GITLAB_API_URL` (`https://gitlab.ics-it.ru/api/v4`). Writes use whatever token the environment provides (`$GITLAB_TOKEN` — set by `glab`'s login / the CI env). No token prescription — **except replies to comments, which always use the bot token** `GITLAB_CLAUDE_ACCESS_TOKEN` (prefix those calls: `GITLAB_TOKEN=$GITLAB_CLAUDE_ACCESS_TOKEN` / `PRIVATE-TOKEN: $GITLAB_CLAUDE_ACCESS_TOKEN`).

## Create / update MR

Create it ready — a `Draft:` title skips the MR pipeline (only the manual stand jobs remain). Hand over when green (see *Hand over for review*):

`<target>` — a fix (bug, regression, Bugsnag error) goes to the current release branch, the newest `release/<year>.<month>` (`git ls-remote --heads origin 'release/*'`); a feature, US or tech change goes to `develop`; a branch the person named wins. The fix reaches `develop` with the release merge — no second MR.

```sh
glab mr create -s <branch> -b <target> --remove-source-branch -y --title "<title>" --description "$(cat <file>)"
glab mr update <iid> --description "$(cat <file>)"
```

`<title>` is the branch name plus what the MR does — shape and examples in [SKILL.md](SKILL.md) → *Title*.

The installed `glab` has no `--description-from-file` flag (neither on `create` nor `update`) — only `-d`/`--description`. Feed the file through command substitution.

## Hand over for review

Ready + assignee `stanislav` in one call:

```sh
glab mr update <iid> --ready --assignee stanislav
```

The API has no `draft` field (`PUT` with `draft=false` is a 400): the `Draft:` title prefix *is* the flag, and `--ready` edits the title. Over curl that is `-d "title=<title without prefix>" -d "assignee_ids[]=81"`.

Pipeline first — status, then the jobs that are not green:

```sh
glab api "projects/155/merge_requests/<iid>" | jq '.head_pipeline | {id, status, web_url}'
glab api "projects/155/pipelines/<pipeline-id>/jobs?per_page=100" | jq -r '.[] | select(.status != "success") | "\(.id)\t\(.name)\t\(.status)"'
```

## Run AI review

`review-ai` is a manual job in stage `ai`. The author can click Play in GitLab;
an agent runs it when asked. Select the existing **MR pipeline on the current
MR SHA**, not a branch/web pipeline or an earlier commit:

```sh
glab api projects/155/merge_requests/<iid> | jq '{sha, head_pipeline}'
glab api 'projects/155/pipelines/<pipeline-id>/jobs?per_page=100' \
  | jq '.[] | select(.name == "review-ai" or .name == "merge-gate") | {id, name, status}'
glab api -X POST projects/155/jobs/<review-job-id>/play
# Failed/canceled or finished without a verdict: /retry instead of /play.
```

Do not pass manual job/pipeline variables: an overridden run is not trusted.
Wait for the job to finish and upload `review-verdict.json`, then retry the
existing `merge-gate` job (`POST projects/155/jobs/<gate-job-id>/retry`). It has
no dependency on the manual job, so its first run can report pending review.
In live mode merge-bot retries a failed gate when its criteria pass; in shadow
it starts/retries no CI. If the MR SHA moved, use its new pipeline and review.
For `release/*` targets there is no `merge-gate` job.

## Regular (non-inline) comment

For the *Missing description comment* — one MR-level note, not tied to a line:

```sh
glab mr note <iid> -m "$(cat <file>)"
# or via API:
curl -s -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --data-urlencode "body@<file>" \
  "$GITLAB_API_URL/projects/155/merge_requests/<iid>/notes"
```

## Inline comments (code findings)

One thread = one finding, on a specific line. Needs the diff `base_sha`/`start_sha`/`head_sha` from the MR versions endpoint:

```sh
curl -s -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "$GITLAB_API_URL/projects/155/merge_requests/<iid>/versions" | jq '.[0]'

curl -s -X POST -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --data-urlencode "body=<finding text>" \
  --data "position[position_type]=text" \
  --data "position[base_sha]=<base>" \
  --data "position[start_sha]=<start>" \
  --data "position[head_sha]=<head>" \
  --data "position[new_path]=<file>" \
  --data "position[new_line]=<line>" \
  "$GITLAB_API_URL/projects/155/merge_requests/<iid>/discussions"
```

For the GitHub mirror use `gh pr comment` / `gh api` instead.

## Diverged commits (source behind target — minor remark)

```sh
glab api "projects/155/merge_requests/<iid>?include_diverged_commits_count=true" | jq '.diverged_commits_count'
```

## Read an MR

```sh
glab mr view <iid>
glab api "projects/155/merge_requests/<iid>" | jq
```
