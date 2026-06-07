# CO3404 Option 3 — Terraform configuration for Kong API Gateway VM
# This creates the Kong VM and places it in the same VNet as VM1 and VM2
# Run: terraform init → terraform plan → terraform apply

terraform {
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 3.0"
    }
  }
}

provider "azurerm" {
  features {}
}

# --- Variables ---
variable "resource_group_name" {
  default = "co3404-rg"
  description = "Name of the existing resource group containing VM1 and VM2"
}

variable "location" {
  default = "uksouth"
}

variable "vnet_name" {
  default = "co3404-vnet"
  description = "Existing VNet that VM1 and VM2 are already in"
}

variable "subnet_name" {
  default = "default"
}

variable "admin_username" {
  default = "azureuser"
}

variable "admin_password" {
  default     = "P@ssword1234!"
  sensitive   = true
  description = "Change this to a strong password before applying"
}

# --- Reference existing resource group and VNet ---
data "azurerm_resource_group" "rg" {
  name = var.resource_group_name
}

data "azurerm_virtual_network" "vnet" {
  name                = var.vnet_name
  resource_group_name = var.resource_group_name
}

data "azurerm_subnet" "subnet" {
  name                 = var.subnet_name
  virtual_network_name = var.vnet_name
  resource_group_name  = var.resource_group_name
}

# --- Public IP for Kong VM ---
resource "azurerm_public_ip" "kong_pip" {
  name                = "kong-pip"
  location            = var.location
  resource_group_name = var.resource_group_name
  allocation_method   = "Static"
  sku                 = "Basic"
}

# --- Network Security Group: allow HTTP, HTTPS, SSH ---
resource "azurerm_network_security_group" "kong_nsg" {
  name                = "kong-nsg"
  location            = var.location
  resource_group_name = var.resource_group_name

  security_rule {
    name                       = "allow-ssh"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "22"
    source_address_prefix      = "*"
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "allow-http"
    priority                   = 110
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "80"
    source_address_prefix      = "*"
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "allow-https"
    priority                   = 120
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "443"
    source_address_prefix      = "*"
    destination_address_prefix = "*"
  }
}

# --- Network Interface for Kong VM ---
resource "azurerm_network_interface" "kong_nic" {
  name                = "kong-nic"
  location            = var.location
  resource_group_name = var.resource_group_name

  ip_configuration {
    name                          = "kong-ip-config"
    subnet_id                     = data.azurerm_subnet.subnet.id
    private_ip_address_allocation = "Static"
    private_ip_address            = "10.0.0.10"   # Fixed private IP — easier for inter-VM comms
    public_ip_address_id          = azurerm_public_ip.kong_pip.id
  }
}

resource "azurerm_network_interface_security_group_association" "kong_nsg_assoc" {
  network_interface_id      = azurerm_network_interface.kong_nic.id
  network_security_group_id = azurerm_network_security_group.kong_nsg.id
}

# --- Kong VM (B1s — free tier eligible) ---
resource "azurerm_linux_virtual_machine" "kong_vm" {
  name                = "kong-vm"
  location            = var.location
  resource_group_name = var.resource_group_name
  size                = "Standard_B1s"
  admin_username      = var.admin_username
  admin_password      = var.admin_password

  disable_password_authentication = false

  network_interface_ids = [
    azurerm_network_interface.kong_nic.id
  ]

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = "Standard_LRS"
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "UbuntuServer"
    sku       = "18.04-LTS"
    version   = "latest"
  }

  # Cloud-init: installs Docker and Docker Compose on first boot
  custom_data = base64encode(<<-EOT
    #!/bin/bash
    apt-get update -y
    apt-get install -y docker.io docker-compose
    systemctl enable docker
    systemctl start docker
    usermod -aG docker ${var.admin_username}
    echo "Docker installed and ready"
  EOT
  )
}

# --- Outputs ---
output "kong_public_ip" {
  value       = azurerm_public_ip.kong_pip.ip_address
  description = "Public IP of the Kong VM — use this for HTTPS access"
}

output "kong_private_ip" {
  value       = azurerm_network_interface.kong_nic.private_ip_address
  description = "Private IP of Kong VM within the Azure VNet"
}
