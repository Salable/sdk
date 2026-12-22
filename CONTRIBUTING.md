# Contributing

The PR and release workflows run on Node.js 24.

## API versions

`versions.json` lists the API versions this package ships. The PR and release workflows build exactly what it lists:

```json
{
  "about": "...",
  "fields": { "version": "...", "spec": "...", "status": "...", "sunset": "..." },
  "versions": [
    { "version": "v1", "spec": "https://salable.app/openapi.yaml", "status": "deprecated", "sunset": "2027-06-30" },
    { "version": "v2", "spec": "https://salable.app/openapi.v2.yaml", "status": "active" }
  ]
}
```

`about` and `fields` are documentation: they describe each property and when to change it, and the scripts ignore them. Only `versions` is read.

| Field | Meaning |
|-------|---------|
| `version` | `v` and a number. It is the value sent on the `version` header. `v1` is the plain client, `new Salable(...)`. Any other version is a factory on it: `v2` gives `Salable.v2(...)`. |
| `spec` | URL of that version's OpenAPI description, or a path relative to the repository root. |
| `status` | `active` or `deprecated`. At least one entry must be active. |
| `sunset` | Optional `YYYY-MM-DD`. Quoted in the deprecation notice. |

To change what is published, edit this file and let the workflows run. No other file needs to change to add or deprecate a version.

`new Salable(...)` is `v1` permanently. Do not repoint it at a newer version: a package upgrade would then change which API version existing code calls, with no compile error where the shapes happen to match.

| Change | Edit | Commit type |
|--------|------|-------------|
| Add a version | Add an entry | `feat:` |
| Deprecate a version | Set `status` to `deprecated`, and `sunset` if there is a date | `feat:` |
| Remove a version | Delete the entry | `feat!:` |

Removing a version also means moving the README examples off it. Once `v1` is removed there is no `new Salable(...)`; `Salable` remains as the home of the `Salable.v2(...)` entry points.

## Generated client

`src/sdk/` is not committed, and git ignores it. Do not edit those files. `scripts/generate.sh` rebuilds the whole directory from `versions.json`:

- `src/sdk/`: the Kiota client for `v1`. It stays at this path so imports such as `@salable/sdk/dist/sdk/models` keep working.
- `src/sdk/v2/`, `src/sdk/v3/`, and so on: one Kiota client per later version.
- `src/sdk/index.ts`: the `Salable` client for `v1`, the `Salable.v2(...)` entry points and `SalableV2` client classes for later versions, and `apiVersions`.

Everything the versions share (authentication and the `version` header) is hand-written in `src/client.ts` and does not name a version. Changes that should survive regeneration belong there. Changes to the API surface belong in the published spec; the SDK generates from it unmodified.

The specs are not committed either. `generate.sh` downloads each one into `specs/` on every run. It needs [Kiota](https://github.com/microsoft/kiota) 1.40, `jq`, and `curl`:

```bash
npm ci
npm run generate:sdk
npm test
```

## Checks

`npm test` builds the package with Rollup, which type-checks it, then runs the tests in `test/` against the built output. The tests check every built version without naming any: each has an entry point and sends its own `version` header.

The PR workflow generates a client for each version in `versions.json` with Kiota 1.40.0, tests, and checks the package contents.

## Commits and versions

Use conventional commits. `feat` and `fix` drive minor and patch releases. A breaking change uses `feat!:` or a `BREAKING CHANGE:` footer.

A push to `main` or `beta` runs the Release SDK workflow. The Salable API pipeline dispatches it when the published spec changes, and you can also run it by hand from the Actions tab. Every run downloads the spec for each version in `versions.json` once, runs the pull request checks on every supported Node.js version against those specs, then generates, tests, and releases from the same files. A dispatched run adds an empty `fix: openapi spec updated` commit so a patch version is cut.

## Publishing

semantic-release publishes `@salable/sdk` to npm, tags the release, and writes `CHANGELOG.md`. `beta` is the prerelease line.
