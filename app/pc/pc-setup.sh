#!/bin/bash
# The Ubuntu half of the PC setup. pc-setup.ps1 runs this. Safe to run again.
# Usage: pc-setup.sh [--server-key "ssh-ed25519 ..."] [--mac-key "ssh-ed25519 ..."]
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" != 0 ] || { echo "Run this as your normal Ubuntu user, not root."; exit 1; }
SERVER_KEY="" MAC_KEY=""
while [ $# -gt 0 ]; do
  case "$1" in
    --server-key) SERVER_KEY="${2:-}"; shift 2;;
    --mac-key) MAC_KEY="${2:-}"; shift 2;;
    *) echo "Unknown option: $1"; exit 1;;
  esac
done
for k in "$SERVER_KEY" "$MAC_KEY"; do
  case "$k" in ""|ssh-ed25519\ [A-Za-z0-9+/=]*) ;; *) echo "That doesn't look like a public key: $k"; exit 1;; esac
  case "$k" in *$'\n'*) echo "A public key must be one line."; exit 1;; esac
done

echo "== Programs (Ubuntu may ask for your password)"
sudo apt-get update -q
sudo apt-get install -y -q openssh-server python3-venv openmpi-bin

echo "== Receiver and PySCF"
mkdir -p ~/ccq ~/.ssh && chmod 700 ~/.ssh
cp ccq_agent.py ~/ccq/
[ -x ~/ccq/venv/bin/python ] || python3 -m venv ~/ccq/venv
~/ccq/venv/bin/pip install -q pyscf geometric

echo "== SSH on port 2222, keys only"
printf 'Port 2222\nPasswordAuthentication no\n' | sudo tee /etc/ssh/sshd_config.d/ccq.conf >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now ssh.socket
sudo systemctl restart ssh.socket

echo "== mpirun fix, for running ORCA by hand"
grep -qxF 'export HWLOC_COMPONENTS=-gl,-opencl' ~/.bashrc 2>/dev/null || echo 'export HWLOC_COMPONENTS=-gl,-opencl' >> ~/.bashrc

echo "== ORCA"
if [ -x /opt/orca/orca ]; then
  echo "Already installed."
else
  RUN="$(ls -t "${CCQ_DOWNLOADS:-/mnt/c/Users}"/*/Downloads/orca*.run 2>/dev/null | head -1 || true)"
  if [ -n "$RUN" ]; then
    cp "$RUN" /tmp/orca-installer.run
    chmod +x /tmp/orca-installer.run
    sudo /tmp/orca-installer.run -- -p /opt/orca
    rm /tmp/orca-installer.run
  else
    echo "NOT INSTALLED: put the ORCA .run file in your Windows Downloads folder and run this setup again."
  fi
fi

echo "== Keys"
AUTH=~/.ssh/authorized_keys
touch $AUTH && chmod 600 $AUTH
add_key() {  # sender, key. Replaces that sender's earlier key and keeps every other line.
  grep -vF "ccq_agent.py $1\"" $AUTH > $AUTH.new || true
  echo "restrict,command=\"python3 $HOME/ccq/ccq_agent.py $1\" $2" >> $AUTH.new
  chmod 600 $AUTH.new && mv $AUTH.new $AUTH
  echo "The $1 can now send jobs. Its key only works with the queue, but a Python job can run any code as you, so keep it private."
}
[ -z "$SERVER_KEY" ] || add_key server "$SERVER_KEY"
[ -z "$MAC_KEY" ] || add_key mac "$MAC_KEY"
[ -n "$SERVER_KEY$MAC_KEY" ] || echo "No new keys given."

echo "== Check"
SSH_ORIGINAL_COMMAND=ping python3 ~/ccq/ccq_agent.py
