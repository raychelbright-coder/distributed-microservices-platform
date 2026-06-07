# CO3404 Distributed Systems — Option 3 (2:1) Deployment Guide

## Architecture Overview

Three Azure VMs, all in the same VNet:

| VM    | Containers                  | Private IP   |
|-------|-----------------------------|--------------|
| VM1   | joke, db (MySQL), etl        | e.g. 10.0.0.4 |
| VM2   | submit, rabbitmq            | e.g. 10.0.0.5 |
| VM3   | kong (API gateway)          | 10.0.0.10    |

All client traffic enters via Kong on VM3 → forwarded to VM1 or VM2 over Azure private network.

---

## Step 1 — Create VM1 and VM2 via Azure Portal

1. Create a resource group: `co3404-rg`
2. Create VM1 (Standard_B2s — runs 3 containers):
   - Ubuntu 18.04, username: `azureuser`
   - Note its **private IP** (e.g. 10.0.0.4)
3. Create VM2 (Standard_B1s):
   - Ubuntu 18.04, username: `azureuser`
   - Note its **private IP** (e.g. 10.0.0.5)
4. Install Docker on both VMs:
   ```bash
   sudo apt-get update && sudo apt-get install -y docker.io docker-compose
   sudo systemctl enable docker && sudo systemctl start docker
   sudo usermod -aG docker azureuser
   ```

---

## Step 2 — Create Kong VM3 via Terraform

```bash
cd terraform/
terraform init
terraform plan
terraform apply
```

Note the `kong_public_ip` output — this is your single access point.

---

## Step 3 — Configure IP addresses

Edit `submit-service/.env`:
```
JOKE_SERVICE_URL=http://<VM1_PRIVATE_IP>:3000
```

Edit `kong/kong.yaml` — replace both placeholders:
```
JOKE_VM_PRIVATE_IP   → your VM1 private IP
SUBMIT_VM_PRIVATE_IP → your VM2 private IP
```

Edit `etl-service/.env` — the ETL runs on VM1 and connects to RabbitMQ on VM2:
```
RABBITMQ_URL=amqp://guest:guest@<VM2_PRIVATE_IP>:5672
```

---

## Step 4 — Generate TLS certificate on Kong VM

SSH into VM3, then:
```bash
bash generate-cert.sh
```
Or use mkcert for a browser-trusted certificate (recommended for demo — no security warnings).

---

## Step 5 — Deploy to VM1

```bash
# Copy files to VM1
scp -r joke-service etl-service database docker-compose.vm1.yml azureuser@<VM1_PUBLIC_IP>:~/

# SSH in and start
ssh azureuser@<VM1_PUBLIC_IP>
docker-compose -f docker-compose.vm1.yml up -d --build
docker-compose -f docker-compose.vm1.yml ps   # verify all running
```

---

## Step 6 — Deploy to VM2

```bash
scp -r submit-service docker-compose.vm2.yml azureuser@<VM2_PUBLIC_IP>:~/
ssh azureuser@<VM2_PUBLIC_IP>
docker-compose -f docker-compose.vm2.yml up -d --build
```

---

## Step 7 — Deploy to VM3 (Kong)

```bash
scp -r kong docker-compose.vm3.yml azureuser@<VM3_PUBLIC_IP>:~/
ssh azureuser@<VM3_PUBLIC_IP>
docker-compose -f docker-compose.vm3.yml up -d
```

---

## Step 8 — Test

| URL                              | Expected result                  |
|----------------------------------|----------------------------------|
| `https://<KONG_IP>/joke/general` | Random general joke (JSON)        |
| `https://<KONG_IP>/types`        | List of joke types               |
| `https://<KONG_IP>/submit`       | Submit UI                        |
| `https://<KONG_IP>/docs`         | OpenAPI Swagger UI               |
| `http://<VM2_IP>:15672`          | RabbitMQ management console      |

---

## Testing Resilience (for video demo)

```bash
# On VM1 — stop joke container, show submit still works
docker stop joke
# Submit a joke → it queues in RabbitMQ
# Types on submit UI should fall back to file cache

# Restart joke — ETL reconnects, processes queued messages
docker start joke
```

---

## Demonstrating Persistent Volume

```bash
# On VM1
docker-compose -f docker-compose.vm1.yml down   # stops and removes containers
docker-compose -f docker-compose.vm1.yml up -d  # recreates containers
# Data in MySQL should still be present — volume persists
```

---

## Rate Limiting Demo (for video)

Hit the joke endpoint more than 10 times in a minute:
```bash
for i in {1..12}; do curl -k https://<KONG_IP>/joke/general; echo; done
# After 10 requests, Kong returns 429 Too Many Requests
```
