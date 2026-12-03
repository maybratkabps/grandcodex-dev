#!/usr/bin/env bash
# Penghubung agar perintah lama tetap jalan: ./jalankan-wifi.sh — skrip aslinya ada di scripts/jalankan-wifi.sh
exec bash "$(dirname "${BASH_SOURCE[0]}")/scripts/jalankan-wifi.sh" "$@"
