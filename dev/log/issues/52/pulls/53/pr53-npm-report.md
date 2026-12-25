With npm 11.21.3 on Linux a harmless bin normalization reports that the executable was removed. It also happened with 11.19.1 in [this run](https://github.com/link-foundation/gh-pull-all/actions/runs/42170956541). Registry metadata for gh-pull-all@1.6.1 retained the bin.

Reproduce in an empty temporary directory without publishing anything.

```sh
printf '%s\n' '{"name":"example-normalized-bin","version":"1.0.0","bin":{"example-normalized-bin":"./cli.mjs"}}' > package.json
printf '%s\n' '#!/usr/bin/env node' > cli.mjs
npm publish --dry-run --ignore-scripts
npm pkg fix
npm pkg get bin
```

The warning says the script name cli.mjs was "invalid and removed", but the bin now points to cli.mjs. Workaround — use cli.mjs without ./ from the start. In lib/normalize.js where binTarget differs from pkg.bin[binKey], the next assignment keeps the normalized target. Report "normalized bin target to …" there and reserve removal messages for actual deletions. A regression test should check both the changes array and the retained entry.
