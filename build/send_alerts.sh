#!/usr/bin/env bash
# Opens one GitHub issue per alert in the given files ([{title, body}]). It mentions the owner, so GitHub emails it.
# Used by the workflow only (needs GH_TOKEN and GITHUB_REPOSITORY). A failed call is tried 3 times, then a warning.
set -uo pipefail
for f in "$@"; do
  [ -s "$f" ] || continue
  dir=$(mktemp -d)
  node -e '
    const fs = require("fs"), [, f, dir] = process.argv;
    JSON.parse(fs.readFileSync(f, "utf8")).forEach((x, i) => {
      const n = String(i).padStart(4, "0");
      fs.writeFileSync(`${dir}/${n}.md`, x.body + "\n\n@mbzazad-max");
      fs.writeFileSync(`${dir}/${n}.title`, x.title);
    });' "$f" "$dir"
  for t in "$dir"/*.title; do
    [ -e "$t" ] || continue
    for try in 1 2 3; do
      gh issue create --repo "$GITHUB_REPOSITORY" --title "$(cat "$t")" --body-file "${t%.title}.md" && break
      if [ "$try" = 3 ]; then echo "::warning::Could not open the alert issue: $(cat "$t")"; else sleep $((try * 5)); fi
    done
  done
done
exit 0
