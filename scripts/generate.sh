#!/usr/bin/env bash
# Build one Kiota client per API version listed in versions.json, plus the entry
# points that select them. v1 is the plain client, new Salable(...), generated into
# src/sdk. Every later version is a factory on it, Salable.v2(...), generated into
# src/sdk/v2. That mapping is permanent: Salable never moves to a newer version, and
# the v1 files stay at the paths callers already import from. See CONTRIBUTING.md.
#
# Each entry's spec is a URL or a path relative to the repository root. To build a
# version from another spec without editing the map, set SALABLE_SPEC_<VERSION>,
# for example SALABLE_SPEC_V1=./openapi.yaml.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

kiota="${KIOTA:-kiota}"
map="versions.json"

# versions.json documents its own fields under "about" and "fields". Only the
# "versions" list is read.
list="$(mktemp)"
trap 'rm -f "$list"' EXIT
jq '.versions' "$map" > "$list"
out="src/sdk"
entry="$out/index.ts"

jq -e '
  type == "array" and length > 0
  and all(.[];
    (.version | type == "string" and test("^v[0-9]+$"))
    and (.spec | type == "string" and length > 0)
    and (.status == "active" or .status == "deprecated")
    and ((.sunset // "2000-01-01") | type == "string" and test("^[0-9]{4}-[0-9]{2}-[0-9]{2}$")))
  and ([.[].version] | length == (unique | length))
  and any(.[]; .status == "active")
' "$list" > /dev/null || {
  echo "generate: \"versions\" in $map must be a non-empty list of {version: \"vN\", spec, status: active|deprecated, sunset?: YYYY-MM-DD} with unique versions and at least one active" >&2
  exit 1
}

rm -rf "$out" specs
mkdir -p "$out" specs

newest_active="$(jq -r '[.[] | select(.status == "active") | .version] | sort_by(ltrimstr("v") | tonumber) | last' "$list")"

plain="v1"
has_plain=false
plain_deprecated=""
imports=""
factories=""
classes=""
names=""

while IFS=$'\t' read -r version spec status sunset; do
  upper="V${version#v}"
  override="SALABLE_SPEC_${upper}"
  spec="${!override:-$spec}"

  if [[ "$spec" =~ ^https?:// ]]; then
    curl -fsSL "$spec" -o "specs/$version.yaml"
    spec="specs/$version.yaml"
  fi
  [[ -f "$spec" ]] || { echo "generate: spec for $version not found at $spec" >&2; exit 1; }

  # v1 is generated first, so cleaning its directory cannot remove a later version's.
  target="$out/$version"
  module="./$version/salable"
  if [[ "$version" == "$plain" ]]; then
    target="$out"
    module="./salable"
  fi

  "$kiota" generate \
    --openapi "$spec" \
    --output "$target" \
    --language typescript \
    --class-name Salable \
    --clean-output \
    --log-level error

  deprecated=""
  if [[ "$status" == "deprecated" ]]; then
    message="Salable API $version is deprecated"
    [[ -n "$sunset" ]] && message+=" and stops working after $sunset"
    message+=". Use Salable.${newest_active}."
    deprecated=$'\n'"   * @deprecated $message"
  fi

  names+="${names:+, }\"$version\""
  imports+="import {createSalable as create$upper} from \"$module\";"$'\n'

  if [[ "$version" == "$plain" ]]; then
    has_plain=true
    plain_deprecated="$deprecated"
    continue
  fi

  factories+="
  /**
   * Returns a client for Salable API $version. Its request builders and models are the $version
   * shapes, and every request sends \`version: $version\`.$deprecated
   */
  static $version(apiKeyOrOptions: string | SalableOptions): Salable$upper {
    return new Salable$upper(apiKeyOrOptions);
  }
"
  classes+="
/** Client for Salable API $version. Create one with \`Salable.$version(...)\`. */
export class Salable$upper extends SalableBase {
  /** Root request builder for Salable API $version. */
  public readonly api: ReturnType<typeof create$upper>[\"api\"];

  constructor(apiKeyOrOptions: string | SalableOptions) {
    super(apiKeyOrOptions, \"$version\");
    this.api = this.connect(create$upper).api;
  }
}
"
done < <(jq -r 'sort_by(.version | ltrimstr("v") | tonumber) | .[] | [.version, .spec, .status, (.sunset // "")] | join("\t")' "$list")

if $has_plain; then
  salable="/**
 * Official Node.js client for the Salable API. \`new Salable('your-api-key')\` is the $plain client:
 * its request builders and models are the $plain shapes, and every request sends \`version: $plain\`.
 * Later API versions are separate clients created from here, for example \`Salable.v2(...)\`.
 */
export class Salable extends SalableBase {
  /** API versions this package was built with, oldest first. */
  static readonly apiVersions: readonly string[] = apiVersions;

  /** Root request builder for Salable API $plain. */
  public readonly api: ReturnType<typeof createV1>[\"api\"];

  /**
   * Returns a client for Salable API $plain.$plain_deprecated
   */
  constructor(apiKeyOrOptions: string | SalableOptions) {
    super(apiKeyOrOptions, \"$plain\");
    this.api = this.connect(createV1).api;
  }
$factories}"
else
  salable="/**
 * Entry points for the Salable API clients, for example \`Salable.v2(...)\`.
 * API $plain has been removed from this package, so there is no \`new Salable(...)\`.
 */
export class Salable {
  /** API versions this package was built with, oldest first. */
  static readonly apiVersions: readonly string[] = apiVersions;

  private constructor() {}
$factories}"
fi

cat > "$entry" <<TS
// Written by scripts/generate.sh from versions.json. Do not edit.
import {SalableBase, type SalableOptions} from "../client";
$imports
/** API versions this package was built with, oldest first. */
export const apiVersions: readonly string[] = [$names];

$salable
$classes
TS
