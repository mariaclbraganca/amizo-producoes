#!/bin/sh
# Envia o servidor (google/) para o Apps Script e atualiza a MESMA implantação: a URL /exec não muda.
cd "$(dirname "$0")/../google" || exit 1
C="../ferramentas/node/node.exe ../ferramentas/cloudflare/node_modules/@google/clasp/build/src/index.js"
../ferramentas/node/node.exe teste/simular.js | tail -1 | grep -q " 0 errados" || { echo "[parado] testes falharam"; exit 1; }
$C push -f && $C redeploy AKfycbyrugn7UjgtsBKIqLkHg8wPzco9eTu5LRH8ig2kDmNWyQRtVIk5tqxniOefO-ttW2-f --description "${1:-atualização}"
