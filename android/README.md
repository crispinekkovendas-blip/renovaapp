# Guia Renova — app Android

O Guia clínico do Renova como app nativo em Kotlin + Jetpack Compose, em três
abas: **Plantão** (Receitas prontas, Emergência, Drive de prescrições),
**Ortopedia** (o guia próprio da Renova, com a consulta guiada e a nota SOAP) e
**Perguntar** (Super Inteligência, também disponível em toda tela com o contexto
da tela e o escopo Plantão/Ortopedia).

## Como funciona

- **Login**: a mesma conta do site, em `POST /api/app/login` → token de 30 dias,
  renovado a cada sincronização e guardado cifrado (Android Keystore).
- **Guia sem internet**: `GET /api/app/guia` entrega o guia inteiro num pacote
  (src/lib/app-bundle.ts) — marca-texto e histórico de cada trecho já prontos, a
  busca e o que cada revisão mudou. O app guarda o pacote e sincroniza ao abrir
  (304 quando nada mudou). Conta desativada → o app sai e apaga o guia.
- **Busca**: porte em Kotlin do motor do site (src/lib/smart-search.ts). O teste
  `SmartSearchGoldenTest` compara com o motor do site em ~80 consultas — mudou a
  busca lá, rode os testes aqui.
- **Super Inteligência**: pelo servidor (`POST /api/guia/perguntar` com o token);
  a chave do Gemini nunca vai ao aparelho. Citações abrem o trecho no app.
- **Ortopedia**: vem no campo `ortopedia` do pacote com índice de busca próprio
  (tópicos na ordem da consulta, regiões e alarmes da consulta guiada, atalhos do
  primeiro dia, revisões). Tópico com as seções do plantão (na urgência,
  procedimentos passo a passo, no retorno, cirurgia e regulação).
- **Ilustrações dos procedimentos**: cada procedimento traz `image` (o SVG
  animado do site, `/ortho/procedures/<slug>-<k>.svg`). Depois de cada
  sincronização o app baixa os que faltam para `filesDir/sprites`, apaga os que
  saíram da lista e mostra a cópia local sem internet, num WebView sem
  JavaScript e sem rede (`ProcedureCard` › `SpriteView`). O pacote traz
  `ortopedia.spritesVersion`: mudou, o app apaga a pasta e baixa tudo de novo —
  sem APK novo.
- **Mais**: favoritos e recentes, pergunta por voz, enviar/copiar receita
  (WhatsApp), aviso de revisão nova, tema escuro (⋮ › Tema escuro), "O app abre
  em" Plantão ou Ortopedia.

## Build

O GitHub Actions (`.github/workflows/android.yml`) faz tudo a cada push que mexe
no app ou no guia:

1. gera os arquivos de teste a partir do site (`npm run app:fixtures`);
2. roda os testes de unidade e monta o APK assinado (artefato `guia-renova-apk`);
3. liga um emulador (Android 14), roda o app de ponta a ponta contra um servidor
   falso e tira uma foto de cada tela. As fotos e os relatórios de teste
   mostram o guia licenciado, e o repositório é público: sobem **cifrados**
   (artefatos `emulador-cifrado` e `relatorio-testes-unidade-cifrado`, chave
   no segredo `ARTIFACT_KEY`; sem ele, não sobem). Para abrir:
   `node scripts/app/open-artifact.mjs emulador.tar.gz.enc` (a chave vem de
   `ARTIFACT_KEY` ou de `~/.renova-android/artifact-key`).

Para publicar o APK como release: Actions › "Android — Guia Renova" › Run
workflow › marcar "Publicar o APK". Ou: `gh workflow run android.yml -f publish=true --ref memed-fase-0`.

Na máquina (Android Studio ou linha de comando), na raiz do repositório:

```
npm run app:fixtures          # só para os testes
cd android && ./gradlew testDebugUnitTest assembleDebug
```

## Assinatura

A chave fica fora do repositório: `~/.renova-android/renova-guia.jks` (senha no
LEIA-ME.txt da mesma pasta) e nos segredos do GitHub `ANDROID_KEYSTORE_*`.
**Guarde uma cópia** — sem ela, uma versão nova não instala por cima da antiga.

O servidor que o app usa é `BuildConfig.API_BASE_URL` (produção).
