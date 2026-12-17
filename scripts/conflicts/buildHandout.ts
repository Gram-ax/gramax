import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
	assertIncomingCoverage,
	BASE_COMMIT,
	BASE_TAG,
	FIXTURE_ARTICLES,
	FIXTURE_AUTHORS,
	FIXTURE_BRANCH,
	FIXTURE_FILES,
	type FixtureArticle,
	INCOMING_COMMITS,
	INCOMING_TAG,
	ROUND2_COMMIT,
	ROUND2_TAG,
	sideAtStep,
	sidePath,
} from "./gramax-conflict-fixture";

type Side = "base" | "mine" | "incoming" | "round2";

const DELIMITER = "GRAMAX_FIXTURE_EOF";

/** Single quotes keep the shell out of it; a quote of its own is the one character they cannot hold. */
const shellQuote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`;

const writeSide = (article: FixtureArticle, side: Side): string => {
	const path = sidePath(article, side);
	if (!path) return "";
	const content = article[side];
	if (content.split("\n").includes(DELIMITER)) throw new Error(`${path} contains the heredoc delimiter`);
	// The heredoc ends its body with a newline of its own, so the content has to arrive with exactly
	// one of its own to strip — a file a byte apart is a different object than the TypeScript fixture
	// pins, and nothing downstream would say which of the two the tester armed.
	if (!content.endsWith("\n") || content.endsWith("\n\n")) {
		throw new Error(`${path} (${side}) must end with exactly one newline`);
	}
	const body = content.slice(0, -1);
	const leaves = path !== article.path && side === "mine" ? [`rm -f "${article.path}"`] : [];
	return [...leaves, `mkdir -p "$(dirname "${path}")"`, `cat > "${path}" <<'${DELIMITER}'`, body, DELIMITER, ""].join(
		"\n",
	);
};

const writeTree = (sideOf: (path: string) => Side): string =>
	[...FIXTURE_ARTICLES, ...FIXTURE_FILES].map((article) => writeSide(article, sideOf(article.path))).join("");

/** One shell function and one commit per step, named after the step so `commit_side` can find both. */
const steps = [
	{ ...BASE_COMMIT, name: "base", sideOf: () => "base" as Side },
	...INCOMING_COMMITS.map((commit, step) => ({
		...commit,
		name: `incoming_${step + 1}`,
		sideOf: sideAtStep(step) as (path: string) => Side,
	})),
	{ ...ROUND2_COMMIT, name: "round2", sideOf: () => "round2" as Side },
];

const writeFunctions = steps
	.map((step) => `write_${step.name}() {\n${writeTree(step.sideOf)}}\n`)
	.join("\n")
	.concat(`\nwrite_mine() {\n${writeTree(() => "mine")}}\n`);

const authorCases = steps
	.map((step) => {
		const author = FIXTURE_AUTHORS[step.author];
		const assignments = [
			`GIT_AUTHOR_NAME=${shellQuote(author.name)}`,
			`GIT_AUTHOR_EMAIL=${shellQuote(author.email)}`,
			`GIT_AUTHOR_DATE=${shellQuote(step.date)}`,
			`MESSAGE=${shellQuote(step.message)}`,
		].join("; ");
		return `\t\t${step.name}) ${assignments} ;;\n`;
	})
	.join("");

const incomingChain = INCOMING_COMMITS.map((_, step) => {
	const parent = step === 0 ? "$BASE_OID" : "$INCOMING_OID";
	return `INCOMING_OID="$(commit_side incoming_${step + 1} "${parent}")"`;
}).join("\n");

const handout = (): string => `#!/usr/bin/env bash
# Собран из scripts/conflicts/buildHandout.ts — правьте фикстуру, а не этот файл.
set -euo pipefail

BRANCH="${FIXTURE_BRANCH}"
BASE_TAG="${BASE_TAG}"
INCOMING_TAG="${INCOMING_TAG}"
ROUND2_TAG="${ROUND2_TAG}"
HOST=""
PROJECT="gramax-conflict-fixture"
CATALOG=""
TOKEN="\${GX_FIXTURE_TOKEN:-\${GITLAB_TOKEN:-}}"
REMOTE=""
FRESH=""

usage() {
	cat <<'USAGE'
Использование:
  gramax-conflict-fixture.sh --catalog <папка> --host <gitlab> [--token <токен>] [--project <имя>] [--fresh]

  --catalog   куда положить каталог; папка должна лежать внутри рабочего пространства Gramax
  --host      хост GitLab (обязателен без --remote)
  --token     токен GitLab с правами api (или переменная GX_FIXTURE_TOKEN)
  --fresh     удалить папку каталога и склонировать заново
USAGE
}

while [ $# -gt 0 ]; do
	case "$1" in
		--catalog) CATALOG="\${2:-}"; shift 2 ;;
		--token) TOKEN="\${2:-}"; shift 2 ;;
		--host) HOST="\${2:-}"; shift 2 ;;
		--project) PROJECT="\${2:-}"; shift 2 ;;
		--remote) REMOTE="\${2:-}"; shift 2 ;;
		--fresh) FRESH="1"; shift ;;
		-h|--help) usage; exit 0 ;;
		*) echo "Неизвестный параметр: $1" >&2; usage; exit 1 ;;
	esac
done

[ -n "$CATALOG" ] || { echo "Укажите --catalog: куда положить каталог" >&2; exit 1; }
case "$CATALOG" in /*) ;; *) echo "--catalog должен быть абсолютным путём" >&2; exit 1 ;; esac
command -v git >/dev/null || { echo "Нужен git" >&2; exit 1; }

api() {
	curl --silent --show-error --fail-with-body --header "private-token: $TOKEN" "$@"
}

if [ -z "$REMOTE" ]; then
	[ -n "$HOST" ] || { echo "Укажите --host (хост GitLab) или --remote" >&2; exit 1; }
	command -v curl >/dev/null || { echo "Нужен curl" >&2; exit 1; }
	[ -n "$TOKEN" ] || { echo "Нужен токен GitLab ($HOST) с правами api: --token или GX_FIXTURE_TOKEN" >&2; exit 1; }
	USERNAME="$(api "https://$HOST/api/v4/user" | sed -n 's/.*"username":"\\([^"]*\\)".*/\\1/p')"
	[ -n "$USERNAME" ] || { echo "Токен не отвечает за пользователя — проверьте его" >&2; exit 1; }
	ENCODED="$(printf '%s' "$USERNAME%2F$PROJECT")"
	PROJECT_JSON="$(api "https://$HOST/api/v4/projects/$ENCODED" 2>/dev/null || true)"
	case "$PROJECT_JSON" in
		*http_url_to_repo*) ;;
		*) PROJECT_JSON="$(api --request POST --header 'content-type: application/json' \\
			--data "{\\"name\\":\\"$PROJECT\\",\\"visibility\\":\\"private\\"}" "https://$HOST/api/v4/projects")" ;;
	esac
	REMOTE="$(printf '%s' "$PROJECT_JSON" | sed -n 's/.*"http_url_to_repo":"\\([^"]*\\)".*/\\1/p')"
	[ -n "$REMOTE" ] || { echo "GitLab не отдал адрес репозитория" >&2; exit 1; }
fi

AUTHORIZED="$REMOTE"
case "$REMOTE" in
	https://*) [ -n "$TOKEN" ] && AUTHORIZED="https://oauth2:$TOKEN@\${REMOTE#https://}" ;;
esac

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
git init --quiet "$WORK/objects"
cd "$WORK/objects"

commit_side() {
	find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
	"write_$1"
	git add --all
	tree="$(git write-tree)"
	case "$1" in
${authorCases}	esac
	export GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_AUTHOR_DATE
	export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME"
	export GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
	export GIT_COMMITTER_DATE="$GIT_AUTHOR_DATE"
	if [ -n "\${2:-}" ]; then
		git commit-tree "$tree" -p "$2" -m "$MESSAGE"
	else
		git commit-tree "$tree" -m "$MESSAGE"
	fi
}

${writeFunctions}
BASE_OID="$(commit_side base)"
${incomingChain}
ROUND2_OID="$(commit_side round2 "$INCOMING_OID")"

git update-ref "refs/tags/$BASE_TAG" "$BASE_OID"
git update-ref "refs/tags/$INCOMING_TAG" "$INCOMING_OID"
git update-ref "refs/tags/$ROUND2_TAG" "$ROUND2_OID"
git update-ref "refs/heads/$BRANCH" "$BASE_OID"

# The tags go up without --force. One that already points at these objects is a no-op, and one that
# points somewhere else was written by a different build of the fixture: overwriting it would leave
# two catalogs claiming to be the same pinned version. Move the version in the fixture instead.
git push --quiet "$AUTHORIZED" \\
	"refs/tags/$BASE_TAG" \\
	"refs/tags/$INCOMING_TAG" \\
	"refs/tags/$ROUND2_TAG" || {
	echo "Теги этой версии фикстуры уже заняты другими объектами. Поднимите версию в фикстуре." >&2
	exit 1
}

git push --quiet --force "$AUTHORIZED" "refs/heads/$BRANCH:refs/heads/$BRANCH"

cd /
[ -n "$FRESH" ] && rm -rf "$CATALOG"

if [ -e "$CATALOG" ]; then
	if [ ! -d "$CATALOG/.git" ]; then
		[ -z "$(ls -A "$CATALOG" 2>/dev/null)" ] || {
			echo "В $CATALOG уже что-то лежит. Укажите папку для каталога — её создаст скрипт." >&2
			exit 1
		}
	else
		CURRENT="$(git -C "$CATALOG" remote get-url origin 2>/dev/null || true)"
		case "$CURRENT" in
			*"\${REMOTE##*/}") ;;
			*) echo "$CATALOG — это чужой репозиторий ($CURRENT), а не каталог фикстуры." >&2; exit 1 ;;
		esac
	fi
fi

if [ ! -d "$CATALOG/.git" ]; then
	mkdir -p "$(dirname "$CATALOG")"
	git clone --quiet --no-local --branch "$BRANCH" "$AUTHORIZED" "$CATALOG"
fi

cd "$CATALOG"
git remote set-url origin "$AUTHORIZED"
git fetch --quiet --no-tags origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH" "+refs/tags/$BASE_TAG:refs/tags/$BASE_TAG"
git reset --quiet --hard "$BASE_OID"
git checkout --quiet -B "$BRANCH" "$BASE_OID"
git clean --quiet -fd
git stash clear >/dev/null 2>&1 || true
rm -rf "$(git rev-parse --absolute-git-dir)/gramax"

write_mine

git -C "$WORK/objects" update-ref "refs/heads/$BRANCH" "$INCOMING_OID"
git -C "$WORK/objects" push --quiet --force "$AUTHORIZED" "refs/heads/$BRANCH:refs/heads/$BRANCH"
git fetch --quiet --no-tags origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH"
git remote set-url origin "$REMOTE"

cat <<INSTRUCTIONS

Каталог с конфликтом готов.

  Папка:       $CATALOG
  Репозиторий: $REMOTE

Дальше в Gramax:
  1. Откройте рабочее пространство — папку, внутри которой лежит каталог.
  2. Откройте каталог и нажмите «Синхронизировать».
  3. Придут изменения из хранилища, и статьи встанут в конфликт.

Повторить с начала — запустите ту же команду ещё раз.

INSTRUCTIONS
`;

const build = async (target: string) => {
	assertIncomingCoverage();
	const path = resolve(target);
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, handout(), { mode: 0o755 });
	return path;
};

export default build;

if (require.main === module) {
	void build(process.argv[2] ?? "out/gramax-conflict-fixture.sh").then((path) => process.stdout.write(`${path}\n`));
}
