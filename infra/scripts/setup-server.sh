#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu server, run as root (docs/operations/DEPLOYMENT.md).
# Log in with an SSH key before running it: password login is switched off.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run as root"; exit 1; }
[ -s /root/.ssh/authorized_keys ] || { echo "No SSH key found in /root/.ssh/authorized_keys. Add yours first, or you would be locked out."; exit 1; }
if ss -Hltn 'sport = :80 or sport = :443' | grep -q .; then
  echo "Something already uses port 80 or 443 (another website?). This script is for an empty server; see \"Shared server\" in DEPLOYMENT.md. In use by:"; ss -ltnp 'sport = :80 or sport = :443'; exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ufw fail2ban unattended-upgrades ca-certificates curl openssl age rclone rsync

# Docker, from Docker's own repository
# shellcheck source=/dev/null
. /etc/os-release
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# The user that runs the app. The docker group is as powerful as root, so guard its key.
id deploy > /dev/null 2>&1 || adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
install -m 600 -o deploy -g deploy /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
install -d -o deploy -g deploy /srv/brandloomia

# SSH keys only. Root keeps key login, for maintenance.
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/00-brandloomia.conf
sshd -t && systemctl restart ssh

ufw default deny incoming
for port in $(sshd -T | awk '$1 == "port" { print $2 }') 80 443; do ufw allow "$port/tcp"; done
ufw allow 443/udp
ufw --force enable

# Breathing room for a small server
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
echo "Done. Keep this window open and check that 'ssh deploy@<server>' works in a new one."
