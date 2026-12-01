# Renova — Gestão de clínicas

Alternativa leve ao Amplimed: agenda, pacientes, prontuário eletrônico e financeiro.

**Produção:** https://renovaapp.vercel.app (Vercel `renovaapp` + Supabase Postgres `renova`, região São Paulo)

## Rodando

Pré-requisito: Node.js 20+.

```bash
npm install
npm run dev
```

Abra http://localhost:3000 e entre com:

- **E-mail:** `admin@renova.app`
- **Senha:** a senha inicial é aleatória e aparece uma vez no log do servidor, na primeira vez que o banco é criado.

> Troque a senha criando seu próprio usuário admin em **Configurações** e desativando o usuário inicial.

## Conteúdo privado

O código é público; o conteúdo clínico não. Os guias licenciados (Plantão e emergência, Drive de Prescrições — reproduzidos com autorização dos autores somente dentro do app) e o trabalho da clínica (receitas prontas, posologias, histórico das revisões, vocabulário de queixas) ficam no Supabase, tabela `private_files` (`migrations/2026-10-07-conteudo-privado.sql`). A lista dos arquivos está em `scripts/content/files.json`, e os mesmos caminhos estão no `.gitignore`.

```bash
npm run content:pull     # baixa do banco (roda sozinho antes de todo build)
npm run content:push     # envia o que mudou (depois de editar o guia; guia:embed já envia)
npm run content:status   # compara disco e banco (igual, NÃO ENVIADO, banco + novo, CONFLITO)
```

Nenhum lado apaga edição do outro: `.content-sync.json` (fora do git) guarda a última versão em comum de cada arquivo. O pull mantém no disco uma edição ainda não enviada (e avisa); o push recusa quando o banco tem versão mais nova que o disco. Em conflito, nada muda até você escolher: `npm run content:pull -- --force` (o banco vence) ou `npm run content:push -- --force` (o disco vence). A versão sobrescrita fica em `.content-backup/<data-hora>/`.

O banco vem de `CONTENT_DATABASE_URL` ou `DATABASE_URL`. Sem acesso a ele, o projeto não compila.

## Módulos

| Módulo | O que faz |
| --- | --- |
| **Agenda** | Grade diária por profissional, checagem de conflito, fluxo de status, confirmação por WhatsApp (wa.me), teleconsulta (sala Jitsi por consulta) e lista de espera. |
| **Agendamento online** | Portal público em `/agendar` (profissional → dia → horário → dados), baseado nos horários configurados; cria paciente automaticamente por telefone. |
| **Pacientes** | Cadastro com CPF, convênio, contato; busca por nome/CPF/telefone. |
| **Prontuário** | Atendimentos SOAP + receita; impressão de receituário e atestado (A4, cabeçalho da clínica); resumo do histórico por IA (opcional, requer `ANTHROPIC_API_KEY`). |
| **Receituário** | Seção própria (`/receituario`, médico e admin) em volta do compositor de documentos: **Nova receita** (escolher o paciente, ver alergia e última receita, abrir o compositor já no receituário ou renovar a última; rascunhos e últimas receitas ao lado), **Histórico** (busca por paciente/CPF/código RNV, medicamento, período, papel e revogadas), **Renovações** (uso contínuo: controle especial 30 dias, simples 180 como lembrete; Renovar e aviso por wa.me) e **Mais receitados** (posologias usuais por período). Lógica pura em `src/lib/receituario.ts`. |
| **WhatsApp** | Triagem e teleconsulta pelo número da clínica (WhatsApp Cloud API oficial da Meta): consentimento LGPD, triagem pelo Gemini (só com a chave do plano pago confirmada em Configurar; sem ela, questionário fixo), resumo para o paciente conferir, cobrança ASAAS (Pix, cartão, boleto) lançada no Financeiro, conversa do médico pela tela e resumo da consulta (Gemini) salvo no prontuário depois de revisado. Sinais de alarme param a triagem e orientam o SAMU 192. Simulador para testar sem a Meta. Código em `src/lib/whatsapp/`; depende de `migrations/2026-10-29-whatsapp.sql`. |
| **Financeiro** | Lançamentos por mês, baixa de pagamento, cobrança automática ao concluir consulta; faturamento por convênio com exportação CSV. |
| **Relatórios** | Produção por profissional, taxa de falta, receita por convênio, origem dos agendamentos. |
| **Configurações** | Dados da clínica, profissionais, usuários, horários de atendimento e chaves da API. Somente admin. |
| **API pública** | REST em `/api/v1/*` (patients, appointments, professionals) com chave `Bearer rnv_…` gerada em Configurações → API. |
| **Guia clínico** | Duas áreas: **Plantão** (Receitas prontas, Emergência, Drive de prescrições — conteúdo licenciado, fora do git) e **Ortopedia** (guia próprio da Renova em `src/lib/ortho-guide/`: 54 tópicos na ordem da consulta, 37 procedimentos passo a passo com ilustração própria animada (SVG com CSS, ciclo de 6 s: a agulha entra, a tala monta camada por camada, a manobra acontece) — gerador em `scripts/ortho-guide/sprites/`, saída em `public/ortho/procedures/` —, consulta guiada com nota SOAP, revisões com antes/agora/motivo). Busca única e Super Inteligência (Gemini, RAG) com escopo por área. |
| **App Android** | O Guia clínico como app nativo (`android/`, Kotlin + Compose): guia inteiro sem internet (as ilustrações animadas dos procedimentos são baixadas uma vez e guardadas no aparelho; mostradas num WebView sem JavaScript), busca igual à do site, Super Inteligência em toda tela. APK assinado pelo GitHub Actions e distribuído em Guia clínico › App Android. |

## Stack

- Next.js 15 (App Router, Server Components + Server Actions — nenhum JS de cliente além da navegação)
- Tailwind CSS v4
- Postgres (Supabase, projeto `renova` / ref `nqpkhfhlgydqidmuoakp`) via postgres.js — conexão pelo pooler como papel `renova_app`; RLS bloqueia a API REST pública
- Sessão via cookie HMAC assinado — `SESSION_SECRET` (env) em produção, `data/secret.key` no dev local

## Ambiente

- `DATABASE_URL` — string de conexão do pooler (em `.env.local` para dev e nas envs do projeto Vercel)
- `SESSION_SECRET` — só produção
- `GEMINI_API_KEY` — Super Inteligência do Guia clínico e, no WhatsApp, triagem/resumo (só com a confirmação de plano pago em WhatsApp › Configurar)
- WhatsApp (Meta Cloud API): `WHATSAPP_TOKEN` (token permanente de usuário do sistema), `WHATSAPP_APP_SECRET`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`; opcional `WHATSAPP_GRAPH_VERSION` (padrão `v24.0`). Webhook na Meta: `https://renovaapp.vercel.app/api/whatsapp/webhook` (campo `messages`)
- ASAAS: `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`, `ASAAS_ENV` (vazio = sandbox, `producao` = real); opcional `ASAAS_BASE_URL`. Webhook na ASAAS: `https://renovaapp.vercel.app/api/asaas/webhook`
- WhatsApp › Configurar mostra quais dessas faltam (só os nomes, nunca os valores)
- ⚠️ Ao adicionar envs pelo PowerShell, use `vercel env add NOME production --value "..."` — piping (`"..." | vercel env add`) injeta um BOM UTF-8 que corrompe o valor.

## Deploy

A produção é promovida à mão (branch de produção `producao`, nunca recebe push):

```bash
npm run content:push               # PRIMEIRO, se mexeu em conteúdo privado (guia, doses, vetores)
npm test && npm run build          # verificação local (o build baixa o conteúdo do banco)
npx vercel deploy --yes            # preview
npx vercel promote <url> --yes     # produção
gh workflow run android.yml -f publish=true --ref memed-fase-0   # APK novo (o CI faz commit em android-releases/; promover de novo)
```
