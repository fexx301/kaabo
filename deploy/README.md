# Deploying Kaabo (Testnet) on Google Cloud + DuckDNS

This runs Kaabo on a single GCP Compute Engine `e2-micro` VM (eligible for GCP's Always Free tier in `us-central1`, `us-east1`, or `us-west1`) behind **Caddy**, which automatically provisions and renews HTTPS certificates for **`kaabo.duckdns.org`**.

## 1. Reserve a static IP and create the VM

Run locally with `gcloud`:

```sh
export ZONE=us-central1-a
export REGION=us-central1

# Reserve a static IPv4 address for DuckDNS
gcloud compute addresses create kaabo-ip --region="$REGION"
KAABO_IP=$(gcloud compute addresses describe kaabo-ip --region="$REGION" --format='value(address)')
echo "Point kaabo.duckdns.org to: $KAABO_IP"

# Create the Always-Free e2-micro VM (Debian 12, 30 GB standard disk)
gcloud compute instances create kaabo-vm \
  --zone="$ZONE" \
  --machine-type=e2-micro \
  --image-family=debian-12 \
  --image-project=debian-cloud \
  --boot-disk-size=30GB \
  --boot-disk-type=pd-standard \
  --address="$KAABO_IP" \
  --tags=http-server,https-server

# Ensure ports 80 and 443 are open (safe if these rules already exist)
gcloud compute firewall-rules create allow-kaabo-http \
  --allow=tcp:80 --target-tags=http-server 2>/dev/null || true
gcloud compute firewall-rules create allow-kaabo-https \
  --allow=tcp:443,udp:443 --target-tags=https-server 2>/dev/null || true
```

## 2. Point DuckDNS at the static IP

In [duckdns.org](https://www.duckdns.org), set **`kaabo.duckdns.org`** to the `$KAABO_IP` printed above (or run):

```sh
curl "https://www.duckdns.org/update?domains=kaabo&token=YOUR_DUCKDNS_TOKEN&ip=$KAABO_IP"
```

Verify DNS resolves to `$KAABO_IP` before starting Caddy so TLS issuance succeeds on the first try:

```sh
dig +short kaabo.duckdns.org
```

## 3. Bootstrap Docker and start Kaabo on the VM

SSH into the VM:

```sh
gcloud compute ssh kaabo-vm --zone=us-central1-a
```

Inside the VM:

```sh
# Add 1 GB swap so Docker builds never OOM on e2-micro's 1 GB RAM
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Install Docker Engine + Compose plugin and git
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
newgrp docker

# Clone Kaabo and launch Testnet + Caddy HTTPS
git clone https://github.com/fexx301/kaabo.git
cd kaabo
docker compose -f deploy/compose.yaml up -d --build
```

## 4. Verify

Wait ~20–30 seconds for Friendbot funding + Caddy TLS issuance, then check:

```sh
curl -i https://kaabo.duckdns.org/healthz
```

Expected response:

```json
{"ok":true,"network":"testnet","demo":true,"channels":10}
```

Inspect logs anytime:

```sh
docker compose -f deploy/compose.yaml logs -f
```

## Updating after new commits

```sh
cd ~/kaabo
git pull
docker compose -f deploy/compose.yaml up -d --build
```
