#!/usr/bin/env node
// Abre um artefato cifrado do CI (android/ci/seal-artifact.sh): fotos do
// emulador e relatórios de teste, que mostram o guia licenciado e por isso
// não sobem abertos no repositório público.
//
// Uso: node scripts/app/open-artifact.mjs <arquivo.tar.gz.enc> [pasta-de-saída]
// Chave: ARTIFACT_KEY do ambiente, senão ~/.renova-android/artifact-key (a
// mesma do segredo ARTIFACT_KEY do GitHub). A chave nunca é impressa.
//
// Formato: o do `openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256`
// ("Salted__" + sal de 8 bytes + dados; chave e IV saem do PBKDF2-SHA256).

import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ITERATIONS = 200_000;

export function openSealed(data, password) {
  if (data.subarray(0, 8).toString("latin1") !== "Salted__") throw new Error("não é um artefato cifrado pelo CI");
  const salt = data.subarray(8, 16);
  const derived = crypto.pbkdf2Sync(password, salt, ITERATIONS, 48, "sha256");
  const decipher = crypto.createDecipheriv("aes-256-cbc", derived.subarray(0, 32), derived.subarray(32, 48));
  return Buffer.concat([decipher.update(data.subarray(16)), decipher.final()]);
}

function artifactKey() {
  const fromEnv = process.env.ARTIFACT_KEY?.trim();
  if (fromEnv) return fromEnv;
  const file = join(homedir(), ".renova-android", "artifact-key");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  throw new Error(`sem chave: defina ARTIFACT_KEY ou crie ${file}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, outArg] = process.argv.slice(2);
  if (!input) {
    console.error("uso: node scripts/app/open-artifact.mjs <arquivo.tar.gz.enc> [pasta-de-saída]");
    process.exit(2);
  }
  let plain;
  try {
    plain = openSealed(readFileSync(input), artifactKey());
  } catch (error) {
    console.error(`não abriu: ${error instanceof Error ? error.message : error} (chave errada ou arquivo corrompido?)`);
    process.exit(1);
  }
  const out = resolve(outArg ?? join(dirname(input), basename(input).replace(/\.tar\.gz\.enc$/, "")));
  mkdirSync(out, { recursive: true });
  const tarball = join(out, "conteudo.tar.gz");
  writeFileSync(tarball, plain);
  execFileSync("tar", ["-xzf", "conteudo.tar.gz"], { cwd: out, stdio: "inherit" });
  console.log(`aberto em ${out}`);
}
