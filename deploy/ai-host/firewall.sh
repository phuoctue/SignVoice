#!/usr/bin/env bash
set -euo pipefail
[[ $EUID -eq 0 ]] || exit 1
# Preserve Oracle's existing SSH and established-connection rules; do not flush.
if ! iptables -C INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT 2>/dev/null; then
    iptables -I INPUT 1 -p tcp -m multiport --dports 80,443 -j ACCEPT
fi
interface=$(ip -4 route show default | awk 'NR==1 {print $5}')
[[ -n $interface ]] || exit 1
if ! iptables -S SIGNVOICE_AI >/dev/null 2>&1; then iptables -N SIGNVOICE_AI; fi
add() { iptables -C SIGNVOICE_AI "$@" 2>/dev/null || iptables -A SIGNVOICE_AI "$@"; }
add -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN
add -p tcp -m conntrack --ctorigdstport 80 -j RETURN
add -p tcp -m conntrack --ctorigdstport 443 -j RETURN
add -j DROP
if ! iptables -C DOCKER-USER -i "$interface" -j SIGNVOICE_AI 2>/dev/null; then
    iptables -I DOCKER-USER 1 -i "$interface" -j SIGNVOICE_AI
fi
netfilter-persistent save
