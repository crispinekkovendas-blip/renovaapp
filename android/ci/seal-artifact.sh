#!/usr/bin/env bash
# Cifra fotos e relatórios do CI antes de virarem artefato do GitHub.
#
# O repositório é público: qualquer pessoa baixa os artefatos de um run. As
# fotos do emulador e os relatórios de teste mostram o guia licenciado, então
# só sobem cifrados (AES-256, chave no segredo ARTIFACT_KEY). Sem o segredo,
# nada sobe. Para abrir no computador: node scripts/app/open-artifact.mjs <arquivo>.
#
# Uso (da raiz do repositório): bash android/ci/seal-artifact.sh <nome> <caminho>...
# Saída: sealed/<nome>.tar.gz.enc
set -euo pipefail

name="$1"
shift
mkdir -p sealed

if [ -z "${ARTIFACT_KEY:-}" ]; then
  echo "::notice::Sem o segredo ARTIFACT_KEY: '$name' não é publicado (o repositório é público e as telas mostram o guia licenciado)."
  exit 0
fi

paths=()
for p in "$@"; do
  if [ -e "$p" ]; then paths+=("$p"); fi
done
if [ "${#paths[@]}" -eq 0 ]; then
  echo "Nada para '$name'."
  exit 0
fi

tar -czf - "${paths[@]}" |
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt -pass env:ARTIFACT_KEY -out "sealed/$name.tar.gz.enc"
echo "sealed/$name.tar.gz.enc ($(wc -c < "sealed/$name.tar.gz.enc") bytes)"
