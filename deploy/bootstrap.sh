#!/usr/bin/env bash
# Fresh Ubuntu 24.04: docker engine + compose plugin, 2 GB swap. Safe to re-run.
set -euo pipefail
[ "$(id -u)" -eq 0 ] && { echo "run as a normal user with sudo, not root"; exit 1; }

if ! command -v docker >/dev/null; then
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl git openssl
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" |
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
id -nG | grep -qw docker || sudo usermod -aG docker "$USER"

# swap keeps the next.js builds from being OOM-killed
if ! swapon --show | grep -q /swapfile; then
  [ -e /swapfile ] || { sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile; }
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

sudo apt-get install -y unattended-upgrades >/dev/null
echo "done. log out and back in so the docker group applies"
