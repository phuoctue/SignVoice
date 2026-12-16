#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
[[ $(uname -m) == aarch64 ]] || { echo 'Requires Ubuntu aarch64.' >&2; exit 1; }
# shellcheck source=/dev/null
. /etc/os-release
[[ $ID == ubuntu && ( $VERSION_ID == 22.04 || $VERSION_ID == 24.04 ) ]] || exit 1
repo=${1:?Usage: bootstrap.sh https://github.com/owner/repo.git REF [hostname]}
ref=${2:?Pass a reviewed, published commit SHA}
hostname=${3:-}
[[ $repo =~ ^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || exit 1
[[ $ref =~ ^[A-Za-z0-9][A-Za-z0-9_./-]{0,199}$ ]] || exit 1
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git openssl iptables iptables-persistent
install -m 0755 -d /etc/apt/keyrings
curl --fail --silent --show-error --location https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
printf '%s\n' "deb [arch=arm64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
if [[ -z $hostname ]]; then
    public_ip=$(curl --fail --silent --show-error --max-time 15 https://api.ipify.org)
    python3 -c 'import ipaddress,sys; assert ipaddress.IPv4Address(sys.argv[1]).is_global' "$public_ip"
    hostname=${public_ip//./-}.sslip.io
fi
[[ $hostname =~ ^[A-Za-z0-9][A-Za-z0-9.-]+[A-Za-z0-9]$ ]] || exit 1
install -d -m 0700 /etc/signvoice-ai
config=/etc/signvoice-ai/host.env
if [[ ! -e $config ]]; then
    token=$(openssl rand -hex 32)
    printf 'AI_HOSTNAME=%s\nAI_UPSTREAM_TOKEN=%s\nAI_WORD_GESTURESIGN=1\n' "$hostname" "$token" > "$config"
    unset token
fi
chmod 0600 "$config"
install -d /opt/signvoice-ai
checkout=/opt/signvoice-ai/source
if [[ ! -d $checkout/.git ]]; then
    git clone --depth 1 --no-checkout -- "$repo" "$checkout"
else
    # A new --no-checkout clone has no populated index yet. Existing sources
    # must be clean before fetching or replacing their checkout.
    git -C "$checkout" diff --quiet
    git -C "$checkout" diff --cached --quiet
fi
[[ $(git -C "$checkout" remote get-url origin) == "$repo" ]] || exit 1
git -C "$checkout" fetch --depth 1 origin "$ref"
git -C "$checkout" checkout --detach FETCH_HEAD
bash "$checkout/deploy/ai-host/firewall.sh"
bash "$checkout/deploy/ai-host/update.sh" "$ref"
printf 'Started AI host. Check https://%s/health. Secret is only in %s.\n' "$hostname" "$config"
