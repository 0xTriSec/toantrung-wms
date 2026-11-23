#!/usr/bin/env bash
# Chuan bi VPS Ubuntu 22.04 cho WMS - chay 1 lan bang root, KHONG xoa du lieu.
# Dung: scp script len VPS roi: sudo bash 01-server-prep.sh
set -euo pipefail

APP_DIR="/opt/wms"
DEPLOY_USER="wmsdeploy"

echo "[1/8] Update package + va bao mat..."
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
apt-get install -y ca-certificates curl gnupg lsb-release ufw fail2ban unattended-upgrades

echo "[2/8] Bat unattended-upgrades..."
systemctl enable --now unattended-upgrades || true

echo "[3/8] Cai Docker Engine + Compose plugin (neu chua co)..."
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker
docker compose version

echo "[4/8] Cai Nginx host (neu chua co)..."
if ! command -v nginx >/dev/null 2>&1; then
  apt-get install -y nginx
fi
systemctl enable --now nginx

echo "[5/8] Mui gio Asia/Ho_Chi_Minh..."
timedatectl set-timezone Asia/Ho_Chi_Minh || true

echo "[6/8] Swap cho RAM 2GB (tao 2G neu chua co swap)..."
if ! swapon --show | grep -q .; then
  if [ ! -f /swapfile ]; then
    fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile || true
  grep -q "/swapfile" /etc/fstab || echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi
sysctl -w vm.swappiness=10 >/dev/null || true
grep -q "vm.swappiness" /etc/sysctl.conf || echo "vm.swappiness=10" >> /etc/sysctl.conf

echo "[7/8] Tai khoan trien khai rieng + sudo..."
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "WMS deploy" "$DEPLOY_USER"
  usermod -aG docker,sudo "$DEPLOY_USER"
  mkdir -p "/home/$DEPLOY_USER/.ssh"
  chmod 700 "/home/$DEPLOY_USER/.ssh"
  echo "-> Them SSH public key vao /home/$DEPLOY_USER/.ssh/authorized_keys (600, chown $DEPLOY_USER)"
fi
mkdir -p "$APP_DIR"
chown -R "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR"
chmod 750 "$APP_DIR"

echo "[8/8] UFW: chi mo SSH/HTTP/HTTPS..."
ufw allow OpenSSH >/dev/null || ufw allow 22/tcp >/dev/null || true
ufw allow 80/tcp >/dev/null || true
ufw allow 443/tcp >/dev/null || true
ufw --force enable
ufw status verbose || true

echo "Xong chuan bi may chu:"
free -h; df -h / | tail -1; docker info --format '{{.ServerVersion}}' || true
