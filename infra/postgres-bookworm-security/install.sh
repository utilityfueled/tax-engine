#!/bin/sh
set -eu
arch=$(dpkg --print-architecture)
case "$arch" in amd64|arm64) ;; *) exit 1 ;; esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
awk -v arch="$arch" '$1 == arch {print} END {if (NR != 14) exit 1}' /updates/packages.tsv > expected.tsv
test "$(wc -l < expected.tsv)" -eq 7
cut -f2 expected.tsv | sort -u > packages
test "$(wc -l < packages)" -eq 7
inventory() {
  dpkg-query -W -f='${Package}\t${Architecture}\t${Version}\t${db:Status-Status}\n' |
    awk 'NR==FNR {updated[$1]=1; next} !($1 in updated)' packages - | LC_ALL=C sort
}
inventory > before
while read -r platform name original fixed package_arch digest snapshot; do
  deb="/updates/packages/$arch/$name.deb"
  test "$(dpkg-query -W -f='${Version}' "$name")" = "$original"
  printf '%s  %s\n' "$digest" "$deb" | sha256sum --strict -c -
  test "$(dpkg-deb -f "$deb" Package)" = "$name"
  test "$(dpkg-deb -f "$deb" Version)" = "$fixed"
  test "$(dpkg-deb -f "$deb" Architecture)" = "$package_arch"
  set -- "$@" "$deb"
done < expected.tsv
DEBIAN_FRONTEND=noninteractive apt-get -y -o Dir::Etc::sourcelist=/dev/null -o Dir::Etc::sourceparts=- --no-install-recommends install "$@"
while read -r platform name original fixed package_arch digest snapshot; do
  test "$(dpkg-query -W -f='${Version} ${db:Status-Status}' "$name")" = "$fixed installed"
done < expected.tsv
inventory > after
cmp before after
test -z "$(dpkg --audit)"
