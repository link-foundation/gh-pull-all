"""Compare full Git trees and measure the CI files shared with the JS template."""
from pathlib import Path
from subprocess import check_output, run
import sys

template = Path(sys.argv[1])
base, implementation = sys.argv[2:]
out = Path("dev/log/issues/58/pulls/59")


def tree(root, revision):
    entries = check_output(["git", "ls-tree", "-rz", revision], cwd=root)
    result = {}
    for entry in entries.decode().split("\0"):
        if entry:
            metadata, path = entry.split("\t", 1)
            result[path] = metadata.split()[-1]
    return result


upstream = tree(template, "HEAD")
main = tree(".", base)
updated = tree(".", implementation)
paths = sorted(upstream.keys() | main.keys() | updated.keys())
ci_files = {p for p in paths if p.startswith((".github/", "scripts/", ".husky/", ".githooks/", ".changeset/config."))}
ci_files.update({"package.json", "package-lock.json", "bunfig.toml", ".oxlintrc.json", ".secretlintrc.json", ".prettierrc.json", "eslint.config.js"})
with (out / "comparison.tsv").open("w") as report:
    print("Path", "Template", "Main", "Implementation", "Comparison with main", "CI", sep="\t", file=report)
    for path in paths:
        if path not in main:
            verdict = "template only" if path in upstream else "added"
        elif path not in upstream:
            verdict = "local only"
        else:
            verdict = "same" if main[path] == upstream[path] else "different"
        print(path, upstream.get(path, "-"), main.get(path, "-"), updated.get(path, "-"),
              verdict, "yes" if path in ci_files else "-", sep="\t", file=report)

# Compare the actual contents of each shared CI path in clean checkouts.
with (out / "ci-diffstat.tsv").open("w") as report:
    print("Path", "Added vs template", "Removed vs template", sep="\t", file=report)
    for path in sorted(ci_files):
        for root, files in [(template, upstream), (Path("."), updated)]:
            if path in files:
                blob = check_output(["git", "hash-object", path], cwd=root, text=True).strip()
                if blob != files[path]:
                    raise ValueError(f"Working file differs from selected revision: {root / path}")
        diff = run(["git", "diff", "--no-index", "--numstat", "--",
                    template / path if path in upstream else "/dev/null",
                    path if path in updated else "/dev/null"], capture_output=True, text=True)
        if diff.returncode > 1:
            raise ValueError(diff.stderr)
        counts = diff.stdout.split("\t", 2)[:2] if diff.stdout else ["0", "0"]
        print(path, *counts, sep="\t", file=report)
print(len(upstream), len(main), len(updated), len(paths), len(ci_files))
