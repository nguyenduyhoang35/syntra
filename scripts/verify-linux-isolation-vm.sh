#!/usr/bin/env bash
# Runs the runtime isolation tests on a real Linux kernel in a Debian 12 VM (lima), as the VM's
# unprivileged user, with no container and no change to the guest's security settings: Debian allows
# unprivileged user namespaces by default, so bubblewrap needs no AppArmor profile there.
#
# Usage: scripts/verify-linux-isolation-vm.sh [vm-name]   (needs limactl on the host)
#
# The VM is created from lima's debian-12 template (the official Debian cloud image) when it does not
# exist, and left running for reuse; remove it with `limactl delete --force <vm-name>`. Inside it:
# bubblewrap and git from the Debian archive; Node.js 24 from nodejs.org, checked against its
# SHASUMS256.txt; the repository copied to ~/w without node_modules, dist and .git; dependencies
# installed with --ignore-scripts. Prints the kernel, distribution, bwrap and Node versions, the
# result of `isolation check --json`, then the isolation tests and the full suite.
set -euo pipefail
VM="${1:-syntra-linux-verify}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
command -v limactl >/dev/null || { echo "limactl is not installed (https://lima-vm.io)" >&2; exit 2; }
if ! limactl list -q 2>/dev/null | grep -qx "$VM"; then
  limactl start --name="$VM" --tty=false template://debian-12
elif [ "$(limactl list "$VM" --format '{{.Status}}')" != Running ]; then
  limactl start "$VM"
fi
# lima mounts the host home directory read-only in the VM, so the repository is read from its path.
limactl shell "$VM" bash -euo pipefail -s -- "$ROOT" <<'GUEST'
SRC="$1"
sudo apt-get update -qq >/dev/null
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq bubblewrap git curl xz-utils >/dev/null
cd ~
ARCH=$(uname -m | sed 's/aarch64/arm64/; s/x86_64/x64/')
SUMS=$(curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt)
TARBALL=$(grep -oE "node-v24\.[0-9]+\.[0-9]+-linux-$ARCH\.tar\.xz" <<<"$SUMS" | head -1)
curl -fsSLO "https://nodejs.org/dist/latest-v24.x/$TARBALL"
grep " $TARBALL\$" <<<"$SUMS" | sha256sum -c -
rm -rf ~/node && mkdir ~/node && tar -C ~/node --strip-components=1 -xJf "$TARBALL"
export PATH="$HOME/node/bin:$PATH"
echo "kernel: $(uname -srm)"; echo "distribution: $(. /etc/os-release; echo "$PRETTY_NAME")"
echo "bwrap: $(bwrap --version)"; echo "node: $(node -v)"; echo "user: $(id -un) uid=$(id -u)"
echo "unprivileged_userns_clone: $(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null || echo n/a)"
rm -rf ~/w && mkdir ~/w
tar -C "$SRC" --exclude=./node_modules --exclude=./dist --exclude=./.git --exclude=./coverage -cf - . | tar -C ~/w -xf -
cd ~/w && git init -q && npm ci --silent --ignore-scripts && npm run build --silent
echo "== isolation check"; rc=0; node bin/cli.js isolation check --json || rc=$?; echo "isolation-check-exit=$rc"
echo "== isolation tests"
npx vitest run tests/unit/isolation tests/security/runtime-isolation.test.ts tests/unit/cli/main.test.ts --reporter=verbose
echo "== full suite"
npx vitest run
GUEST
