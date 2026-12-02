import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { SectionTitle } from "@/components/ui";

export const metadata = { title: "Ajuda e novidades" };

/** Link e rótulo andam juntos: um passo tem os dois ou nenhum. */
type Step = { title: string; body: string } & ({ href: string; cta: string } | { href?: never; cta?: never });

const STEPS: readonly Step[] = [
  {
    title: "Atender um paciente",
    body: "No Início, clique em “Atender” no paciente da vez: a consulta entra em atendimento e a ficha abre no registro. Salve o atendimento, emita a receita se precisar e clique em “Concluir atendimento” — a consulta fecha, a cobrança vai para o Financeiro e você volta ao Início, no próximo paciente. Sem consulta marcada, busque o paciente (Ctrl+K), abra a ficha e use “Registrar novo atendimento”.",
    href: "/dashboard",
    cta: "Ir para o Início",
  },
  {
    title: "Emitir atestado, encaminhamento, laudo ou orientações",
    body: "Na ficha, escolha o tipo na fileira de pílulas. Monte um ou mais documentos, revise e clique em “Emitir e enviar”: o paciente recebe uma mensagem só, com o link do portal e um código de autenticidade por documento.",
  },
  {
    title: "Receita digital",
    body: "A receita continua na Memed, assinada digitalmente. O botão “Prescrição digital” abre o módulo dentro da ficha; a receita emitida aparece na lista de Documentos.",
  },
  {
    title: "Modelos e protocolos",
    body: "Textos prontos com campos que se preenchem sozinhos. Um protocolo guarda vários documentos de uma vez (atestado + encaminhamento + orientações, por exemplo). Salve pelo compositor (“Salvar como protocolo”) ou em Receituário › Modelos.",
    href: "/configuracoes/modelos",
    cta: "Modelos",
  },
  {
    title: "Portal do paciente",
    body: "Cada paciente tem um link pessoal (botão “Portal” na ficha) com a próxima consulta, confirmar/cancelar, documentos, recibos e pedidos de remarcação, renovação e pré-consulta. Com o código de acesso ligado em Configurações, o portal pede os 4 últimos dígitos do celular.",
  },
  {
    title: "App Android do Guia clínico",
    body: "O guia no celular, sem internet, com a Super Inteligência e o “Escutar o paciente”. Baixe o APK mais novo pelo botão abaixo — ou busque “App Android” com Ctrl+K (no computador, aponte a câmera do celular para o QR) — e entre com a mesma conta do site.",
    href: "/guia/app",
    cta: "App Android",
  },
  {
    title: "Conferir um documento",
    body: "Quem recebe um atestado impresso confere o código em /validar (também pelo QR da folha). Aparece só que o documento existe, para quem, por quem e quando — nunca o conteúdo.",
    href: "/validar",
    cta: "Abrir /validar",
  },
];

const NEWS: readonly { date: string; items: readonly string[] }[] = [
  {
    date: "1º de dezembro de 2026",
    items: [
      "Receita de Controle Especial com o título exato que a farmácia exige (RDC 1.000/2025): antes saía “Receituário de Controle Especial”, e a farmácia deve recusar um título diferente. Vale também ao baixar ou imprimir de novo uma receita já emitida.",
      "Cada medicamento sai no papel que a lei pede, pela lista da ANVISA e não só pela tarja: antibiótico e antifúngico (e semaglutida, liraglutida, tirzepatida) vão numa “Receita sujeita à retenção”, em duas vias e separada da Receita de Controle Especial — antes amoxicilina e sertralina podiam sair no mesmo papel. Isotretinoína, acitretina e talidomida pedem o talão numerado da vigilância sanitária e, como a tarja preta, não saem aqui; o aviso diz qual talão.",
      "Receita de Controle Especial com no máximo 3 medicamentos por papel: o quarto abre outra receita sozinho.",
      "Anabolizante (testosterona, oxandrolona, nandrolona…): o item pede o CID-10 da doença, e a receita sai com o CID e o CPF do médico, como manda a Lei 9.965/2000. Precisa do CPF do médico (Configurações → Profissionais → Dados para prescrição digital) e do telefone da clínica.",
      "Sem CRM, nada sai: documento de profissional sem conselho, número e UF não é emitido, e receita não sai sem o endereço do consultório (Lei 5.991/1973) — a farmácia recusaria. A revisão do compositor mostra o que falta e trava o “Emitir”. O CRM se preenche em Configurações → Profissionais → Dados para prescrição digital (conselho, número e UF); o endereço, em Configurações → Dados da clínica.",
      "Todo receituário traz a idade (na data da receita) e o sexo do paciente, que a receita de antibiótico exige.",
      "Cadastro do paciente com o endereço completo (rua, número, bairro), que sai na Receita de Controle Especial. Nela o CPF aparece como “CPF ou passaporte”; sem ele, a linha sai em branco para escrever à mão (ou “não possui”). O endereço precisa da atualização do banco de 01/12/2026: até ela rodar, a tela avisa que ele não foi gravado.",
      "Receituário: medicamento com a dose em branco (“Tomar ___ gotas…”) não vai mais para a receita. O item fica marcado “dose em branco (___)” e “Pronto”, “Enviar” e “Continuar” só liberam depois de trocar o ___ pela dose. No controle especial, a quantidade a dispensar também passa a ser obrigatória.",
      "Ao emitir, o servidor confere a receita de novo: item incompleto, tarja preta (que vai na Notificação de Receita, não no receituário) ou simples e controle especial no mesmo papel voltam para o compositor com a explicação, em vez de sair.",
      "Receita de Controle Especial, no PDF e na impressão, no modelo da RDC 1.000/2025: a quantidade sai também por extenso (“30 (trinta) comprimidos”, “1 (uma) caixa”); abaixo do paciente, o endereço completo dele (do cadastro; sem ele, linha para escrever) e a identificação do emitente — médico, CRM, endereço e telefone da clínica; no pé de cada via, o quadro “Identificação do comprador” com os campos do modelo oficial (nome, CPF ou passaporte, endereço, cidade, UF, telefone), que a farmácia preenche. Os dados do produto dispensado e da farmácia ficam no verso, por conta dela. Vale também ao baixar ou imprimir de novo uma receita já emitida.",
      "PDF de documento revogado: sai com “REVOGADO” na diagonal e uma faixa com a data e o motivo em toda página — antes saía limpo, igual a um documento válido. Na ficha, o botão passa a dizer “PDF (revogado)”.",
      "Rascunhos: emitir não deixa mais para trás um rascunho da receita que acabou de sair (um salvamento automático que viajava na hora da emissão o recriava, e ele podia ser continuado e emitido de novo). Se a emissão voltar com erro, o salvamento automático continua valendo.",
      "Protocolos guardam só o que serve a qualquer paciente: tipo, modelo, título, dias, destino, medicamentos e o motivo da lista no atestado. História clínica, conduta, CID, acompanhante, horários e motivo escrito à mão ficam de fora — também ao aplicar um protocolo salvo antes desta mudança.",
      "“Duplicar” mantém a folha escolhida e a receita bilíngue, e refaz o texto da receita a partir da lista de medicamentos. Receita que não sairia como está (dose em branco, controle especial sem quantidade…) não é duplicada: use “Renovar” na ficha para abrir, corrigir e emitir.",
      "Sem agendamento duplo: dois agendamentos para o mesmo profissional e horário feitos ao mesmo tempo (a recepção na agenda e um paciente pelo site, por exemplo) não entram mais os dois — o segundo recebe “horário ocupado”. Vale para a agenda, o agendamento online e a API.",
      "“← Voltar” numa consulta cancelada ou com falta só a devolve à agenda se o horário ainda estiver livre. Se outro paciente já foi marcado nele, aparece o aviso para marcar um novo horário.",
      "Botões de status da agenda conferem o que está gravado antes de mudar: numa agenda aberta há horas, “Faltou” ou “Cancelar” numa consulta que o médico já concluiu e cobrou não passam mais por cima. Aparece “Esta consulta mudou em outra tela” e a agenda se atualiza.",
      "Concluir uma consulta e lançar a cobrança acontecem juntos: ou as duas coisas ficam gravadas, ou nenhuma. Concluir na ficha e na agenda ao mesmo tempo não lança mais duas cobranças. Ao reabrir (“← Voltar” ou “Desfazer”), a cobrança pendente sai junto com o status.",
      "Agendamento online: a consulta só entra na ficha de um paciente já cadastrado quando o nome digitado também é o dele (“Maria Silva” encontra “Maria da Silva Souza”). Quem marca para o filho, a mãe ou outra pessoa com o mesmo celular ganha uma ficha nova, com uma observação para a recepção conferir — antes a consulta caía na ficha do dono do telefone e o nome digitado se perdia.",
      "Prontuário: enquanto o banco não recebe a atualização dos sinais vitais e do CID (migração 2026-10-19), o que for digitado nesses campos é guardado como texto — os sinais vitais na primeira linha do exame físico, o CID no fim da hipótese diagnóstica — e um aviso explica. Antes eles sumiam sem aviso.",
      "Anexos: o limite real é 4 MB. Fotos maiores (as de celular costumam ter 5 a 9 MB) são reduzidas na hora do envio, com o texto do exame legível; antes, tudo acima de 4,5 MB voltava com “Falha ao enviar (413)”. PDF acima de 4 MB recebe a explicação de como diminuir.",
    ],
  },
  {
    date: "30 de novembro de 2026",
    items: [
      "Tema Clássico: o visual de vidro e relevo dos primeiros iPhones — fundo listrado, barra de título azul-acinzentada brilhante, a seção escolhida do menu em azul, botões com brilho e, no celular, a barra de abas preta. Escolha em Minha conta (clique no seu nome, no pé do menu; no celular, em Mais), ao lado de claro, escuro e Marte. Vale só para o aparelho em que foi escolhido; as folhas dos documentos e os PDFs continuam iguais.",
    ],
  },
  {
    date: "29 de novembro de 2026",
    items: [
      "Receituário: “Renovar” voltou a funcionar. A receita renovada entra com os mesmos medicamentos, separada de novo em simples e controle especial, e já com o texto pronto — antes a emissão parava em “um dos documentos ficou sem texto”. Protocolo que tem receituário também.",
      "“Editar” um receituário em “Nesta emissão” abre a lista de medicamentos dele; “Salvar alterações” troca a receita no mesmo lugar, em vez de somar uma segunda ao lado (antes as duas saíam, a da dose antiga e a da nova).",
      "Continuar um rascunho e depois apertar F5 (ou voltar no navegador) não dobra mais os documentos da emissão.",
      "PDF da receita: nome comprido de medicamento (amoxicilina + clavulanato, por exemplo) quebra em mais de uma linha em vez de passar por cima da quantidade e sair do papel. O nome do paciente sai inteiro — quando é longo, ganha uma linha só dele —, nunca cortado com reticências.",
      "Imprimir (e “Imprimir todos”) um Receituário de Controle Especial sai em duas folhas, “1ª via — Farmácia (retenção)” e “2ª via — Paciente”, como já saía no PDF. A receita bilíngue também imprime o espanhol e a declaração de uso pessoal. No portal do paciente, igual.",
      "Guia de ortopedia, 4ª revisão: a dipirona em gotas das crianças (Fraturas na criança, Supracondiliana, Pronação dolorosa) passa a contar 20 gotas por mL (1 gota = 25 mg) — de 1 gota a cada 2 kg até 0,8 gota/kg, no máximo 40 gotas (1 g) por dose e 4 g por dia. O texto dizia 25 gotas por mL, e “1 gota/kg” passava da faixa de mg/kg escrita ao lado. Antes, agora e motivo em Ortopedia › Revisões.",
      "Entre de novo uma vez: depois desta atualização, todos precisam digitar e-mail e senha. A sessão vale 7 dias e agora é conferida no servidor a cada tela — desativar um usuário ou trocar a senha dele encerra na hora as sessões abertas em qualquer aparelho. Quem troca a própria senha continua logado no aparelho em que trocou.",
      "Login com freio: 5 senhas erradas para o mesmo e-mail em 15 minutos travam aquele e-mail por 15 minutos (como já era no app). Senha nova precisa de pelo menos 8 caracteres; as senhas atuais continuam valendo.",
      "Prontuário: registrar atendimento e editar antecedentes é de quem atende. O profissional registra sempre em nome próprio; o administrador escolhe o profissional. A recepção continua vendo a ficha, enviando anexos e imprimindo o que já foi emitido; excluir anexo passou a ser do profissional ou do administrador.",
      "“Ver o PDF real” no compositor: só para quem emite, sempre em nome de quem vai assinar, e com “PRÉVIA — SEM VALIDADE” em toda página. O documento de verdade sai ao emitir, como sempre.",
      "Portal do paciente com código de acesso: 5 códigos errados fecham o portal daquele paciente por 15 minutos. Remarcar, avaliar, pré-consulta, pedir renovação, ligar os avisos no celular e “adicionar à agenda” também passam a pedir o código.",
      "Faturamento em CSV (Financeiro › Convênios): só administrador e recepção baixam. Texto que começa com “=”, “+”, “-” ou “@” sai como texto no Excel, nunca como fórmula.",
      "Chave de API nova (Configurações › API) aparece na tela por 2 minutos, sem passar pelo endereço da página — antes ela ficava no histórico do navegador.",
      "Segurança: toda tela do sistema confere o login por conta própria, e o servidor recusa qualquer página da clínica sem uma sessão válida antes de montá-la. Uma revisão completa achou telas (lista de pacientes, agenda, Financeiro, relatórios) que confiavam só na moldura do sistema para isso.",
      "Super Inteligência: perguntas que só diferem em “com” e “sem” (dor torácica com ou sem supra de ST), na unidade (mg ou mL, kg ou mg) ou no prazo deixaram de dividir a mesma resposta guardada. As respostas guardadas antes disso deixam de ser usadas: cada pergunta é respondida de novo na primeira vez.",
      "Valores com ponto decimal: “250.50” no preço da consulta ou num pagamento agora vale R$ 250,50 (antes virava R$ 25.050,00). “1.250” continua sendo mil duzentos e cinquenta.",
    ],
  },
  {
    date: "16 de novembro de 2026",
    items: [
      "O tema saiu do menu: agora se escolhe em Minha conta (clique no seu nome, no pé do menu; no celular, em Mais) — claro, escuro e Marte aparecem lado a lado, cada um com uma miniatura. O administrador também encontra a escolha em Configurações › Aparência. Continua valendo só para o aparelho em que foi feita.",
      "Menu que cabe na tela: em telas baixas (notebook pequeno ou zoom do Windows) o pé do menu — a conta e o “Sair” — ficava fora da tela, sem como chegar nele. Agora o menu aperta para caber e, se ainda faltar espaço, a lista de seções rola; a ajuda, a conta e o “Sair” ficam sempre à vista.",
    ],
  },
  {
    date: "15 de novembro de 2026",
    items: [
      "Atendimento guiado: “Atender” (no Início e na agenda de hoje) coloca a consulta em atendimento e abre a ficha já no registro. No alto da ficha aparecem os três passos — Registrar, Receita e documentos, Concluir. “Concluir atendimento” fecha a consulta, lança a cobrança no Financeiro e volta ao Início, no próximo paciente; “Agendar retorno” abre o agendamento com o paciente e a data prevista. No registro, o profissional já vem escolhido.",
      "Avisos iguais em todas as telas: toda ação responde no mesmo canto (no alto à direita; no celular, logo abaixo da barra) — “Atendimento salvo”, “Agendamento criado”, “Pagamento recebido”… Onde dá para voltar atrás há um “Desfazer”: concluir atendimento, receber pagamento, remover da lista de espera, marcar retorno como tratado e excluir anexo (que não pergunta mais antes de excluir).",
      "Menu mais curto: “Personalize seus modelos” virou a aba Modelos do Receituário; Financeiro, Relatórios e Configurações ficam num bloco “Gestão”; o Simulador do WhatsApp e o App Android saíram das abas (chegue por Ctrl+K, pelo botão em WhatsApp ou pela Ajuda); “Novidades” e “Ajuda” viraram um botão só.",
      "WhatsApp e Guia clínico mostram a tela de carregamento na hora do clique, em vez de ficarem parados até o conteúdo chegar.",
    ],
  },
  {
    date: "12 de novembro de 2026",
    items: [
      "Tema Marte: além do claro e do escuro, o botão de tema do menu agora liga um terceiro visual — fundo preto, títulos em caixa alta e, no Início, um desenho que sugere Marte atrás do paciente da vez, em letras grandes. São três desenhos, um por dia: as curvas de relevo do Olympus Mons, o planeta em cartaz com suas duas luas e as dunas ao pôr do sol. As folhas dos documentos e os PDFs continuam brancos.",
      "Receituário: a tarja de cada medicamento passa a ser decidida por forma. A dipirona em gotas e o ibuprofeno em cápsula voltam a aparecer como venda livre; antes herdavam a tarja da ampola ou do comprimido de mesma concentração.",
      "Receituário: 191 apresentações tinham a concentração lida errada — a nistatina de 100.000 UI/mL aparecia como 100 UI/mL e o carbonato de cálcio de 1.250 mg como 1,250 mg. Agora aparecem como 100000 UI/mL e 1250 mg. Receitas já emitidas não mudam.",
    ],
  },
  {
    date: "9 de novembro de 2026",
    items: [
      "Início mais direto: no alto aparece o paciente da vez, com o botão Atender, e a agenda de hoje vem logo abaixo.",
      "Busca em todas as telas: Ctrl+K (ou a lupa no alto) encontra pacientes por nome, CPF ou celular e abre ações como Nova receita e Novo agendamento.",
    ],
  },
  {
    date: "8 de novembro de 2026",
    items: [
      "O sistema agora se chama Shinmed: nome e letra da marca no login, no menu, no portal do paciente, nos ícones, nos PDFs e no app Android (a partir da próxima versão). O endereço do site, os logins e os códigos RNV dos documentos já emitidos continuam os mesmos.",
    ],
  },
  {
    date: "4 de novembro de 2026",
    items: [
      "Ortopedia: os 37 procedimentos do guia ganharam ilustrações próprias — redução, tala, gesso, bloqueio, punção, infiltração — desenhadas passo a passo na paleta do Shinmed, com o ponto de entrada da agulha, as setas da manobra e as medidas. Aparecem no tópico (site e app Android, onde ficam guardadas para abrir sem internet) e no PDF de estudo.",
      "As ilustrações agora se mexem: a agulha entra e o êmbolo desce, a tala monta camada por camada (algodão, gesso, atadura), a manobra de redução acontece (tração, rotação, o polegar que empurra), os passos acendem na ordem. Um ciclo de 6 segundos, sempre repetindo; quem pede menos movimento no aparelho vê o desenho parado, que é o procedimento completo. No PDF fica o quadro final.",
    ],
  },
  {
    date: "2 de novembro de 2026",
    items: [
      "A caixinha de cada medicamento agora traz o nome comercial impresso, como numa embalagem de farmácia: Rivotril, Zoloft, Novalgina… cada marca com a sua cor (sempre a mesma), um selinho com a forma (comprimido, cápsula, gotas, seringa…) e, embaixo, a faixa da tarja — vermelha, vermelha tracejada quando a receita fica retida, preta, ou nenhuma na venda livre. Nome comprido quebra em duas ou três linhas. Vale para todas as marcas da lista da ANVISA, na busca, nos mais receitados, na lista da receita, na tela do medicamento e em Receituário › Mais receitados. Sem marca (genérico, fórmula manipulada, item digitado), a caixa mostra o desenho grande da forma. Passar o mouse mostra marca, forma e tarja.",
    ],
  },
  {
    date: "1º de novembro de 2026",
    items: [
      "Nomes comerciais e a caixinha de cada medicamento. A busca do receituário mostra, em cada resultado, as marcas à venda daquele princípio ativo na mesma dose e forma (dipirona 500 mg/mL em gotas: Novalgina, Anador, Dipimed…), tiradas da lista da ANVISA sem os genéricos; buscar pela marca traz o princípio ativo com todas as outras marcas. Ao lado de cada medicamento — na busca, nos seus mais receitados, na lista da receita, na tela do medicamento e em Receituário › Mais receitados — uma caixinha desenhada mostra a forma (comprimido, cápsula, gotas, seringa, bisnaga, spray, pilão da fórmula manipulada…) com a faixa da tarja embaixo, vermelha ou preta, como na caixa de verdade. A receita impressa continua saindo pelo princípio ativo.",
      "Um botão principal por tela: embaixo, à direita, sempre no mesmo lugar. Na receita e no documento de texto ele é “Continuar” (inclui na emissão e segue); no medicamento, “Pronto” (volta à receita); na revisão, “Emitir e enviar”. Escolher o tipo, o modelo ou um medicamento da busca já avança sozinho. Os botões “Incluir”, “Limpar” e “Enviar para a receita” dos cartões saíram, “Salvar como protocolo” ficou recolhido embaixo da receita, e o rascunho continua sendo guardado pelo “×” do alto.",
      "Montar ficou em telas menores. Receituário: a receita é uma lista (um cartão por medicamento, com tarja, posologia e quantidade) com “+ Adicionar medicamento”; a busca, os mais receitados, as receitas prontas e a fórmula manipulada ficam numa tela só; escolher um medicamento abre a tela dele (posologia, quantidade, via, uso contínuo) e “Enviar para a receita” volta à lista. Atestado, encaminhamento, laudo e orientações: primeiro a tela do modelo (o tipo de atestado, os modelos e “Padrão”), depois a de preencher, com “Modelo: … · Trocar”. No celular, “Ver a folha” abre a folha inteira numa tela, de onde também se inclui na emissão; no computador ela continua ao lado.",
      "Emitir documentos virou telas do app, não mais um pop-up: 1) O que vai emitir — um cartão grande por tipo (Receituário, Atestado, Encaminhamento, Laudo, Orientações, Receita digital), com Perfil, Histórico e Modelos do paciente embaixo; 2) Montar — os modelos, o editor e a folha (ao lado no computador, aba Prévia no celular); “Incluir na emissão” leva à tela seguinte; 3) Nesta emissão — o que vai sair, para reordenar, editar, remover ou “+ Adicionar outro documento”; 4) Revisar e emitir. Toda tela tem a seta de voltar no alto, e o voltar do celular também anda entre elas; o “×” fecha guardando o rascunho. Vindo do Receituário, fechar volta para o Receituário. A barra de etapas no alto mostra onde você está.",
    ],
  },
  {
    date: "29 de outubro de 2026",
    items: [
      "Receituário (nova seção no menu, para médico e admin): receitar sem passar pela ficha, em quatro telas. Nova receita — busque o paciente (ou escolha entre os atendidos por último), veja a alergia e a data da última receita e clique em “Nova receita” ou “Renovar última”: o compositor abre por cima, já no receituário; ao lado, os rascunhos em andamento, as últimas receitas e quantas saíram hoje e no mês. Histórico — todas as suas receitas (as da clínica para o admin) com busca por paciente, CPF ou código RNV, por medicamento, período, papel (simples ou controle especial) e revogadas, e em cada uma Ver, PDF e Renovar. Renovações — quem toma remédio de uso contínuo e quando a última receita deixa de valer (controle especial: 30 dias; simples: 180 dias, como lembrete), com “Renovar” e “Avisar no WhatsApp” com a mensagem pronta. Mais receitados — o que você mais prescreve, para quantos pacientes e com quais posologias, por período; cada remédio abre o histórico filtrado. No celular, “Receitas” entrou na barra de baixo (o WhatsApp foi para “Mais”).",
      "Atendimento pelo WhatsApp (nova seção WhatsApp, para médico e admin): quem escreve para o número da clínica recebe as boas-vindas e o pedido de consentimento (LGPD); o robô faz a triagem — conversada pelo Gemini ou, sem ele, um questionário fixo —, devolve o resumo para o paciente conferir e corrigir, e gera a cobrança pela ASAAS (Pix, cartão ou boleto). Quando o pagamento entra, o atendimento aparece em “Pagas — aguardando o médico”, já lançado no Financeiro. O médico inicia a consulta e conversa com o paciente pela própria tela; no fim, “Gerar resumo da consulta” sugere queixa, anamnese, conduta, prescrição, alergias e retorno — tudo editável — e “Salvar no prontuário” cria o atendimento e soma alergias e medicamentos ao cadastro. Sinais de alarme (dor no peito, falta de ar, AVC, ideação suicida…) param a triagem e orientam o SAMU 192. “Atendente” pausa o robô. O Simulador testa o fluxo inteiro sem a Meta; Configurar mostra as chaves que faltam, os webhooks e os textos do robô. Depende da migração 2026-10-29-whatsapp.sql.",
    ],
  },
  {
    date: "28 de outubro de 2026",
    items: [
      "Guia de ortopedia, 3ª revisão — você é o ortopedista: o guia foi reescrito para quem assume a vaga de ortopedia no SUS e é, ali, o ortopedista de plantão e de ambulatório. Os 45 trechos que diziam “encaminhe ao ortopedista” passaram a dizer o que ele faz e o que sai da mão dele (cirurgia ou centro terciário pela regulação, e com que urgência); cada tópico ganhou “Na urgência”, “No retorno” e “Cirurgia e regulação”, e os procedimentos passo a passo (redução de ombro, cotovelo, quadril, dedo e patela; Colles; tala e gesso; bloqueios e sedação; punção e infiltração; protocolo funcional do Aquiles; cinta pélvica; tração). Entraram 18 tópicos: Regulação no SUS, Anestesia local e bloqueios, Punção e infiltração; Fratura exposta, Síndrome compartimental, Diáfises (fêmur, tíbia, úmero), Luxações de quadril, joelho e tornozelo, Fraturas do tornozelo, Úmero proximal, Patela e aparelho extensor, Pelve no idoso; Luxação de cotovelo e cabeça do rádio, Metacarpo e falanges, Dedo luxado e tendões, Ferimentos da mão e unha; Fraturas na criança, Supracondiliana, Pronação dolorosa. A consulta guiada ganhou a região “Trauma grave” e os tópicos novos; a Super Inteligência sabe que quem pergunta é o ortopedista. Tudo com antes, agora e motivo em Ortopedia › Revisões. No app Android, baixe o APK novo em Guia clínico › App Android.",
      "Guia clínico em duas áreas: Plantão e Ortopedia. O Plantão reúne as três seções de sempre — Receitas prontas, Emergência (o antigo “Plantão e emergência”, com o mesmo endereço) e Drive de prescrições — com a busca única no alto; a Ortopedia continua com índice, busca e revisões próprios. No alto das duas áreas, “Guia clínico abre em: Plantão | Ortopedia” escolhe onde o guia abre neste navegador. A Super Inteligência ganhou o escopo da pergunta — Tudo, Plantão ou Ortopedia —, começa na área da página (a Ortopedia agora também tem a caixa de pergunta) e pode ser trocado antes de perguntar. No app Android, a barra ficou com três abas — Plantão (busca e seções), Ortopedia e Perguntar —, o escopo aparece na aba Perguntar e no botão “Perguntar” de toda tela, e Sobre › “O app abre em” escolhe a área de abertura. Baixe o APK novo em Guia clínico › App Android.",
      "Super Inteligência lê a ortopedia: o Guia de ortopedia virou a quarta fonte da pergunta ao guia — perguntas sobre dor musculoesquelética, trauma de membro, coluna, exame ortopédico, imobilização ou atestado por lesão agora respondem com o guia de ortopedia, citando e abrindo o tópico. No app Android, a pergunta leva junto a tela em que o médico está.",
      "App Android (Guia Shinmed): nova aba Ortopedia com busca por como o paciente fala, manobra, remédio ou CID; cada tópico na ordem da consulta; “Atender agora”, a consulta guiada em cinco passos com a nota SOAP para copiar; “O que mudou” com antes, agora e motivo; e o botão “Perguntar” em toda tela, que abre a Super Inteligência sabendo em que tela você está. Baixe o APK novo em Guia clínico › App Android.",
    ],
  },
  {
    date: "27 de outubro de 2026",
    items: [
      "Ortopedia › 2ª revisão: o guia inteiro foi relido e 8 trechos mudaram — a receita do tramadol (sai em receita de controle especial em duas vias, não na notificação A), o cuidado do anti-inflamatório na gestação (evitar a partir de 20 semanas), o corticoide na ciática e no ombro congelado (agora com os esquemas dos ensaios citados), o ibuprofeno da criança em gotas por kg e o CID da fratura vertebral. Cada mudança está em Ortopedia › Revisões com o texto de antes, o de agora e o motivo, para marcar Concordo ou Discordo; o tópico avisa quando foi tocado. O resto do guia foi conferido e ficou como estava.",
    ],
  },
  {
    date: "25 de outubro de 2026",
    items: [
      "Ortopedia › Atender agora (consulta guiada): para quem nunca atendeu ortopedia, a consulta em cinco passos — onde dói (nove regiões), o alarme da região em 30 segundos (com trauma ou sem), a condição que combina (resumo e como o paciente fala), o roteiro com as perguntas e as manobras para marcar positivo ou negativo, a conduta e a receita para escolher, e no fim a nota SOAP pronta para copiar e colar no atendimento. Sinal de alarme marcado acende o aviso de encaminhar no mesmo dia. Cada tópico do guia tem o botão “Atender com este roteiro”. O que foi marcado fica na aba até “Nova consulta”.",
    ],
  },
  {
    date: "21 de outubro de 2026",
    items: [
      "Guia clínico › Ortopedia: um guia de ortopedia ambulatorial para o clínico que assume a vaga de ortopedia — 36 condições em 8 capítulos (coluna, ombro, cotovelo-punho-mão, quadril, joelho, tornozelo-pé, articulação aguda), cada uma na ordem da consulta: o que perguntar, as manobras do exame e o que significa cada uma, os sinais de alarme, como escrever o pedido de raio-X, a conduta, a receita, a imobilização, quando encaminhar e quantos dias de atestado. Cinco páginas de base para o primeiro dia: o que não espera (vai ao pronto-socorro), como pedir o raio-X, analgesia em escada, imobilizações e atestado. Busca própria por como o paciente fala (“torceu o pé”), manobra (“Lachman”), remédio ou CID. Texto da Shinmed, revisão 1, ainda sem revisão por ortopedista — está escrito na página.",
    ],
  },
  {
    date: "19 de outubro de 2026",
    items: [
      "Fórmulas manipuladas no receituário: “+ Fórmula manipulada” monta a composição (componentes com dose, base q.s.p., quanto manipular) e escolhe receituário simples ou de controle especial; “Fórmulas prontas” traz um ponto de partida (vitamina D, B12, melatonina, minoxidil, finasterida, ureia…) que ainda precisa de revisão médica. Salve as suas como receita pronta. O alerta de alergia confere cada componente.",
      "Receita bilíngue (português e espanhol), para o paciente comprar fora do país — no Paraguai, por exemplo — e trazer o medicamento: na revisão da emissão, rótulos e posologia saem também em espanhol, com a declaração de uso pessoal na quantidade do tratamento.",
      "Canetas de GLP-1 (semaglutida, liraglutida, tirzepatida…): saem sempre no receituário de controle especial, em duas vias, como a Anvisa exige desde 2025 — antes, algumas concentrações saíam em uma via só porque a tabela da CMED ainda não traz a retenção em todas.",
      "Receituário: as frases prontas falam a forma do medicamento — escolheu cápsula, a frase diz “1 cápsula”; gotas, injetável, pomada e colírio têm frases próprias — e agora se somam: cada toque acrescenta a frase depois da anterior, e tocar de novo tira. A busca separa as formas (dipirona em comprimido, em gotas ou injetável) e a Quantidade sugere o total do tratamento na unidade certa (“21 cápsulas”) ou completa o número digitado (“30” → “30 comprimidos”).",
      "Modelo da folha: na revisão da emissão, escolha um modelo pronto ou personalize a folha — cor, logotipo, cabeçalho centralizado, tamanho da letra, medicamentos em blocos ou em lista, linhas extras no cabeçalho e no rodapé — vendo a folha mudar ao lado. Salve como modelo seu (ou da clínica, no administrador). O documento guarda o modelo com que saiu.",
      "Busca da tela inicial: ao digitar o nome (com ou sem acento), o CPF ou o celular, a lista de pacientes aparece na hora; escolher um abre o prontuário.",
      "Prontuário mais completo: seção Antecedentes (patológicos pessoais, cirurgias e internações, familiares, hábitos, gineco-obstétricos e vacinas) com atalhos para o mais comum; as doenças crônicas aparecem numa faixa no alto da ficha. O atendimento ganhou sinais vitais (PA, FC, FR, temperatura, saturação, peso, altura, glicemia) com IMC e alertas calculados na hora, e o CID-10 com busca no catálogo.",
      "Conectar ao Claude (MCP): com uma chave de Configurações › API pública, o Claude busca pacientes, lê o prontuário e a agenda e, quando você pede, cria e atualiza cadastros e registra atendimentos — cada alteração volta com o antes e o depois, e antes de criar ele procura CPF e celular iguais para não duplicar.",
    ],
  },
  {
    date: "7 de outubro de 2026",
    items: [
      "App Android: a escuta do paciente ficou estável em conversas longas (não fecha mais o app no meio da consulta) e para sozinha quando o app vai para o fundo. Se o app fechar sozinho, na próxima abertura ele oferece mandar o relatório do erro para o suporte.",
      "Super Inteligência: quando a pergunta descreve queixas sem dizer a condição, a resposta começa pelas hipóteses — até três condições do guia, cada uma com o porquê (quais queixas a sustentam), o que perguntar ou examinar para confirmar e os sinais de alarme — e só depois a conduta, a receita e os medicamentos, com as fontes.",
      "App Android, “Escutar o paciente”: cada hipótese mostra primeiro o porquê (as queixas que o paciente relatou), o que perguntar para confirmar e os sinais de alarme; a receita com os medicamentos vem depois, no mesmo cartão. A escuta funciona sem o pacote de voz offline e, se o celular não colaborar, oferece o ditado do Google. Vocabulário de queixas revisto e ampliado pelo Claude, condição por condição.",
      "O app Android fica sempre no site: Guia clínico › App Android tem o botão para baixar a versão mais nova, as duas anteriores, o passo a passo de instalação e, no computador, um QR para abrir a página no celular.",
    ],
  },
  {
    date: "6 de outubro de 2026",
    items: [
      "Vocabulário do Guia clínico ampliado: cada condição ganhou dezenas de queixas do jeito que o paciente conta — coloquial e regional, na fala da mãe de uma criança ou de um idoso —, com localização, irradiação, o que piora e o que melhora, sinais associados. A Super Inteligência e o “Escutar o paciente” do app acham a condição a partir dessas palavras (a busca por palavra do site continua com os nomes e sintomas escritos à mão). Gerado com IA a partir do guia; serve só para achar, não é texto do guia.",
      "App Android: “Escutar o paciente”. O celular ouve a queixa (ou o médico digita) e mostra as condições do guia que combinam, com as queixas que casaram e os itens de Receitas, Plantão e Drive. Apoio à decisão, não diagnóstico; nada é gravado e o texto fica só na tela — à Super Inteligência vai só a lista de queixas, se o médico quiser.",
    ],
  },
  {
    date: "2 de outubro de 2026",
    items: [
      "App Android do Guia clínico (Guia Shinmed): entre com a mesma conta do site e o guia inteiro — receitas prontas, plantão e Drive — fica no celular e abre sem internet. A busca é a mesma do site (nome popular, sintoma vago, CID); a Super Inteligência responde com a fonte de cada trecho e aceita pergunta por voz. Favoritos, abertos por último, enviar ou copiar a receita para o WhatsApp, aviso quando chega revisão nova do guia e modo escuro. Instalação por link (APK).",
      "Uma busca só no Guia clínico: a caixa no alto das três abas procura nas receitas prontas, no plantão e no Drive ao mesmo tempo. Os resultados vêm numa lista só, cada um com a fonte (Receita pronta, Plantão ou Drive) e a linha que explica por que apareceu; na mesma relevância, a aba aberta vem antes, e os chips filtram por fonte. A receita abre ali mesmo; o tópico do plantão e a entrada do Drive abrem a página deles, e voltar devolve os resultados. Em qualquer aba a mesma barra também pergunta à Super Inteligência. Trocar de aba ficou mais leve: o guia chega uma vez só.",
      "A Super Inteligência agora responde com as três abas do guia: além do plantão, as receitas prontas e o Drive de prescrições. Ela diz de qual fonte vem cada conduta, usa a que combina com o cenário (pronto-socorro ou consultório), mostra as duas quando diferem e lembra que a receita pronta é ponto de partida para adulto sem comorbidade. Cada fonte abre no lugar certo — o tópico do plantão, a receita aberta nas Receitas prontas ou a condição no Drive. A caixa de pergunta está no alto das três abas.",
      "A busca das três abas e a Super Inteligência entendem nome popular, grafia comum e sintoma vago: cada condição ganhou outros nomes (enxaqueca = migrânea, “migranha”, hemicrania; cobreiro = herpes-zóster; pano branco = pitiríase versicolor; chumbinho = organofosforado) e os sintomas como o paciente conta (“dor de cabeça latejante com enjoo”, “ardência pra fazer xixi”, “coceira que piora à noite”). Na lista de resultados aparece o nome ou o sintoma que casou.",
      "Os avisos “⚠ conferir” e os avisos do histórico aparecem com o texto inteiro, sem cortar na primeira frase.",
      "Histórico no próprio texto do guia: o que a revisão mudou vem com marca-texto amarelo e, logo embaixo, um carrossel na cor complementar que começa no original — a linha do PDF do guia de plantão, o card do e-book Drive de Prescrições (reproduzido com autorização da autora) ou a receita como foi publicada — e segue 1ª mudança, 2ª mudança e assim por diante. Cada mudança mostra só o trecho trocado (o antigo riscado, o novo em verde); o porquê fica a um toque.",
      "No plantão, aviso pendente aparece como “⚠ conferir” no topo do carrossel do trecho, sempre visível; o toque leva direto ao aviso.",
      "Correção: a receita pronta de anemia por falta de ferro, publicada na 4ª revisão, saía por engano com 1 comprimido em dias alternados. Agora sai como estava registrado: 2 comprimidos juntos (80 mg de ferro) 1 vez ao dia, 180 comprimidos.",
      "Guia clínico mais limpo: mesmo cabeçalho nas três abas; Receitas prontas por grupo, em linhas compactas (condição, CID e remédios) que abrem a receita e a orientação ao paciente; o Drive mostra os remédios de cada condição; o Plantão ganhou chips por capítulo. Com texto na busca, ela cobre a aba inteira.",
      "No alto de cada aba, “Revisões · ver mais” resume o que cada revisão mudou, item por item. A página Revisões — com motivo, antes e agora, Concordo/Discordo e “Copiar discordâncias” — saiu das abas e abre por ali.",
    ],
  },
  {
    date: "1º de outubro de 2026",
    items: [
      "4ª revisão do Guia clínico, revendo tudo de novo — inclusive as revisões anteriores. Plantão: 136 trechos corrigidos, 96 avisos “Conferir” e 8 avisos retirados, em 93 tópicos (ex.: soro antiveneno em 3, 6 ou 12 ampolas pelo PCDT 2025, irradiação de hemocomponente para qualquer grau de parentesco, amoxicilina + clavulanato da criança conforme a suspensão, nitroprussiato na dose máxima por no máximo 10 minutos).",
      "Receitas prontas na 4ª revisão: 30 receitas ficaram marcadas com ✎. Em 9 mudou a própria receita (ex.: pielonefrite com ceftriaxona antes do ciprofloxacino, anemia com 80 mg de ferro por dia, dispepsia só com omeprazol, dengue sem o paracetamol junto da dipirona); 7 passaram a ter outra orientação ao paciente; as outras 14 receberam a correção de uma orientação que compartilham. Orientações novas: início de antidepressivo, crise de asma, sarna e piolho, urticária, herpes genital e infecção nos rins. Corrigidas: antibiótico, IST, dengue e pressão alta (que agora avisa sobre gravidez).",
      "Drive de prescrições na 4ª revisão: 19 mudanças em 18 entradas (ex.: CID que só existia na versão americana, losartana e captopril vetados na gestante, teto da prednisolona por idade na asma da criança, dipirona não abaixo de 3 meses ou 5 kg, fenitoína no máximo 50 mg/min).",
      "Em Revisões, cada mudança tem “Concordo” e “Discordo” (fica salvo neste aparelho), e “Copiar discordâncias” monta a mensagem para mandar à equipe. Quando uma revisão corrige a anterior, o selo mostra a sequência inteira, e o aviso trocado ou retirado aparece com o motivo.",
      "Nova aba Guia clínico › Revisões: tudo o que cada revisão mudou nas Receitas prontas, no Plantão e no Drive, com o que era antes, o que ficou e o motivo, filtrável por revisão e por aba. A versão em uso é sempre a mais nova; a anterior fica registrada para o médico conferir e decidir.",
      "3ª revisão do Guia clínico: 48 mudanças no Plantão (38 correções e 10 avisos em 32 tópicos — ex.: dipirona injetável no máximo 5 g/dia, penicilina pediátrica na leptospirose, prasugrel 60 mg = 6 comprimidos de 10 mg, potássio < 3,5 na cetoacidose, cápsulas onde o guia dizia comprimido). Também 3 receitas prontas (pneumonia com amoxicilina 1 g de 8/8 h, entorse só com gel, onicomicose com a quantidade certa) e 2 entradas do Drive. A revisão também conferiu as correções anteriores e refez uma delas (paracetamol + cafeína na gestação).",
      "Cada trecho corrigido mais de uma vez mostra o histórico inteiro no selo; cada receita mostra “Como era / Como ficou” linha a linha.",
      "Nova aba no Guia clínico: Drive de prescrições. São 90 condições de consultório revistas uma a uma pelas diretrizes atuais (34 refeitas, 45 ajustadas, 11 mantidas). Cada uma traz a receita pronta para copiar, a dose de criança, os cuidados, o que mudou em relação ao Drive original e a fonte.",
      "Receitas prontas revisadas de novo: 23 receitas mudaram e ganharam o selo “✎ Revisada em 01/10”, que mostra o que mudou agora e o que tinha mudado na publicação (30/09). Exemplos: sinusite com amoxicilina na 1ª linha, crise de asma com budesonida + formoterol, gota com a dose de ataque baixa da colchicina e herpes labial com valaciclovir de 1 dia. Há também uma receita nova para candidíase na gestante.",
      "Plantão e emergência com 2ª revisão: mais 34 trechos corrigidos e 43 avisos “Conferir” (ex.: ipratrópio 20 mcg por jato, terlipressina 2 mg de 4/4 h, ondansetrona 4 mg/2 mL, faixa de adrenalina em BIC por diluição, exemplo da morfina em BIC). Cada selo diz se a correção é da publicação (✓ 30/09) ou de agora (✎ 01/10).",
      "Super Inteligência com memória: uma pergunta que já foi feita — mesmo escrita de outro jeito — volta na hora e sem custo, com a data em que foi respondida e o botão “Perguntar de novo”. Só reaproveita quando as palavras clínicas e os números são os mesmos: “criança” × “adulto” ou “20 kg” × “30 kg” sempre vão à IA.",
      "Perguntar ao guia (Plantão e emergência): escreva a dúvida em texto livre — “dose de adrenalina na anafilaxia em criança de 20 kg?” — e a IA (Gemini) acha os trechos pelo sentido e pela palavra e responde só com o texto do guia, citando o trecho de cada informação (toque no número para abrir o tópico). Se o guia não traz a resposta, ela diz que não traz. Aceita perguntas de seguimento. Não digite dados do paciente.",
      "Busca inteligente no Guia clínico (Receitas prontas e Plantão): entende erro de digitação (“anafilacia”, “sepce”), sigla e apelido (IAM, AVC, IOT, “nora”, “pressão alta”, “dor de cabeça”), nome comercial (Novalgina, Rivotril, Lasix) e abreviação (“ped”, “intox”). Enquanto você digita, o resto da palavra aparece em cinza: Tab completa.",
      "Os resultados vêm em ordem de relevância, com o trecho que casou destacado; ↑ ↓ e Enter abrem sem tirar a mão do teclado. Sem nada parecido, aparece “Você quis dizer…”.",
      "A busca aprende com você: o que você acabou abrindo depois de uma busca (e das tentativas antes dela) passa a vir primeiro nas próximas. Buscas recentes aparecem ao tocar no campo. Fica só neste aparelho.",
      "Plantão e emergência no celular: os cartões do índice não passam mais da tela.",
    ],
  },
  {
    date: "30 de setembro de 2026",
    items: [
      "Guia clínico › Plantão e emergência: o Guia de Prescrições da Emergência (2ª edição) inteiro, reproduzido com autorização dos autores, para consultar no hospital — 122 tópicos, de arritmias e sepse a intubação, intoxicações e acidentes com animais, com diluições e doses pediátricas. A revisão corrigiu 58 trechos (dose, diluição, digitação), cada um marcado com “Corrigido” e o texto original, e marcou 18 para conferência.",
      "Novo na barra lateral: Guia clínico. As receitas prontas por condição para consultar sem abrir uma ficha — busca por condição, medicamento ou CID, filtro por grupo, o que sai no papel e a orientação ao paciente que acompanha.",
      "27 receitas prontas novas, agora 72:pielonefrite, cólica renal, tricomoníase, herpes genital (primeiro episódio e recorrência), doença inflamatória pélvica, orquiepididimite, sífilis tardia, sangramento menstrual aumentado, pneumonia com comorbidade, DPOC, otite externa, diarreia aguda, H. pylori, crise hemorroidária, gota (início do alopurinol), furúnculo, pitiríase versicolor, dermatite seborreica, onicomicose, larva migrans, oxiuríase, próstata aumentada, osteoporose, varizes, dengue e enjoo de viagem.",
      "Posologias prontas para mais 10 apresentações, entre elas valaciclovir, ácido mefenâmico, racecadotrila, Saccharomyces boulardii, sais de reidratação oral, diosmina + hesperidina, pomada para hemorroidas, alendronato, gotas otológicas de ciprofloxacino + hidrocortisona e tiabendazol pomada.",
      "Seis orientações novas ao paciente, com sinais de alerta: dengue, infecção urinária, cólica renal, hemorroidas, conjuntivite e IST (com parcerias e exames). Para usar, clique em “Instalar modelos prontos” em Configurações › Modelos: entram só as que faltam, sem mexer nas que você editou.",
    ],
  },
  {
    date: "29 de setembro de 2026",
    items: [
      "Os tipos de documento ficam numa barra estreita à esquerda, como a do YouTube: ícone e nome, sempre à vista enquanto você rola. Passe o mouse em cima e ela abre por cima da tela, com o nome inteiro e o que é cada tipo; tire o mouse e ela recolhe. No celular, a mesma fileira de lado.",
      "Os modelos viraram quadradinhos, 6 por fileira, com o nome curto (sem repetir o tipo). A aba “Mais usados” mostra primeiro os que mais saíram nos seus documentos; “Todos” mostra a lista inteira, com os protocolos.",
      "Receituário, um medicamento por vez: escolha na busca, ajuste no cartão e clique em “Enviar para a receita” — o cartão fecha e o medicamento fica na folha. Para mudar, clique nele na folha ou na linha “Na receita”.",
      "A folha do receituário agora também monta a receita: arraste um medicamento da busca, dos “mais receitados” ou das receitas prontas direto para a folha.",
      "Clique num medicamento na folha para achar o cartão dele no editor; passe o mouse para subir, descer, editar ou tirar ali mesmo, ou arraste para mudar a ordem.",
      "Ao incluir um medicamento, a prévia vai sozinha para o papel em que ele sai (simples ou Controle Especial) e ele pisca. “Ver na folha” em cada cartão faz o caminho de volta.",
      "No computador, a prévia mostra a folha inteira, e a faixa com as páginas numeradas fica sempre à vista embaixo. Clique na porcentagem para ajustar à largura e de novo para voltar à folha inteira.",
    ],
  },
  {
    date: "28 de setembro de 2026",
    items: [
      "“Emitir documento” abre como pop-up por cima da ficha: fica claro onde a tarefa começa e termina. Fechar (×, Esc ou clique fora) guarda tudo como rascunho.",
      "Rascunhos na aba Documentos da ficha, com data, hora e quem montou: “Continuar” reabre exatamente como ficou; “Excluir” pede confirmação. Emitir apaga o rascunho.",
      "Documentos emitidos com filtro por tipo e ordem (mais recentes, mais antigos, por tipo).",
      "Ficha do paciente mais simples: nome e contato no alto, “Novo atendimento” e “Emitir documento”, e abas — Resumo, Atendimentos, Documentos e Mais. O resto está no menu “···”.",
      "Receituário com posologia a um clique: ao buscar um medicamento comum (mais de 200 apresentações), a dose usual de adulto da bula aparece logo abaixo. Um clique e ele entra na receita com posologia, quantidade e via.",
      "“Receitas prontas” por condição: 45 pontos de partida (resfriado, sinusite, cistite, lombalgia, escabiose, hipertensão…), com busca por nome ou CID. Tudo entra na lista para você revisar e ajustar.",
      "“Seus mais receitados”: o que você já receitou volta como atalho, com a sua posologia, e aparece como “Como você já receitou” na lista de posologias.",
      "A posologia já vem escolhida ao adicionar o medicamento: toque no cartão para trocar por outra pronta, ou em “Editar” para escrever a sua.",
      "Prévia como no Canva: uma página por vez, com as miniaturas numeradas embaixo (clique para ir até ela), setas e ← → do teclado, zoom com a porcentagem e “Tela cheia”, com a opção de ver todas as páginas lado a lado. O Controle Especial aparece com as duas vias.",
      "Quase 600 posologias prontas: cada medicamento tem de 2 a 5 opções (5, 7, 10 ou 14 dias; se dor ou horário fixo; pela manhã ou à noite; dose inicial ou de manutenção).",
      "Prévia do receituário corrigida: mostra cada papel que vai sair de verdade (simples e Controle Especial separados, com as vias), avisa quando um medicamento de tarja preta não sai ali e não corta mais a lista.",
      "Perfil, Histórico, Modelos e Ajuda saíram da coluna da direita e viraram uma linha discreta no alto: a prévia da folha ficou maior e legível.",
    ],
  },
  {
    date: "25 de setembro de 2026",
    items: [
      "A barra lateral escondida ganhou uma lingueta com o ícone de menu no canto esquerdo: é só passar o mouse nela.",
      "Novo atalho na barra lateral: “Personalize seus modelos”, direto para os seus modelos e protocolos (profissional e administrador).",
    ],
  },
  {
    date: "24 de setembro de 2026",
    items: [
      "No computador, a barra lateral fica escondida e o conteúdo usa a tela toda: encoste o mouse na borda esquerda para abri-la. No tablet ela continua fixa.",
      "Todo pop-up fecha com um clique fora, com Esc ou no “×” do canto, e todo aviso tem “×”; os de sucesso somem sozinhos.",
    ],
  },
  {
    date: "23 de setembro de 2026",
    items: [
      "O app agora funciona no celular: abas embaixo, ao alcance do polegar, e “Mais” para o resto. Tabelas viram cartões e as folhas A4 cabem na tela.",
      "No compositor, a prévia da folha aparece ao lado do texto enquanto você digita, e “Ver o PDF real” mostra o arquivo sem emitir nada.",
      "Modelos, documentos da pilha e medicamentos podem ser arrastados; no celular, toque para aplicar e use as setas para reordenar.",
      "Busca de CID-10 com todos os códigos oficiais, por código ou por nome.",
      "Trocar de aba ficou mais rápido: voltar a uma tela aberta há pouco é instantâneo.",
      "Agenda do dia: consultas antes das 7h ou depois das 19h aparecem na primeira ou na última linha, como na semana.",
      "Documento médico é emitido, revogado e duplicado pelo profissional (sempre em nome próprio) ou pelo administrador; a recepção imprime e envia.",
      "Profissionais agora acessam Modelos para criar os próprios modelos e protocolos.",
      "Site da clínica e agendamento online de cara nova: três passos, só com os dias que têm horário livre.",
    ],
  },
  {
    date: "17 de setembro de 2026",
    items: [
      "Receita digital: o paciente agora recebe o código de 4 dígitos que a farmácia pede, junto com o link da receita.",
      "Médico que já tem conta na Memed passa a prescrever normalmente — antes ficava travado no primeiro acesso.",
      "“Sincronizar receitas” liga cada receita ao paciente certo e recupera os links que faltavam.",
      "Visual novo do app do médico: barra lateral clara, uma fonte só, roxo e rosa. Início vira “Começar a atender”.",
      "Na ficha, as pílulas de documento levam direto ao compositor.",
    ],
  },
  {
    date: "16 de setembro de 2026",
    items: [
      "“Emitir documentos”: um compositor só para atestado, encaminhamento, laudo e orientações, com revisão, tela de sucesso e “Imprimir todos”.",
      "Central lateral no compositor: Perfil, Histórico (Reenviar e Renovar) e Modelos, com protocolos de vários documentos.",
      "Atestado com motivo pronto e consentimento do CID; encaminhamento com especialidade, história clínica e conduta.",
      "Nome social do paciente; assinatura digitalizada + carimbo e RQE por profissional.",
    ],
  },
  {
    date: "9 de setembro de 2026",
    items: [
      "Documentos com código de autenticidade e validação pública em /validar.",
      "Alergias e medicamentos em uso no cadastro, enviados à Memed; pedido de renovação de receita pelo portal.",
      "Retorno em N dias, lista de Retornos e lembrete automático; código de acesso no portal.",
    ],
  },
  {
    date: "8 de setembro de 2026",
    items: [
      "Portal do paciente com remarcação, avaliação, pré-consulta e arquivo de calendário.",
      "App instalável no celular do paciente com lembretes por notificação.",
    ],
  },
];

/** "Precisando de ajuda?" e "Novidades" da barra lateral, numa página só. */
export default async function AjudaPage() {
  await requireSession();
  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-5 sm:mb-6">
        <h1 className="text-2xl font-extrabold tracking-tight text-pine-950 sm:text-[28px]">Precisando de ajuda?</h1>
        <p className="mt-1 text-sm text-pine-900/60">O caminho das coisas que você faz todo dia, e o que mudou nas últimas versões.</p>
      </header>

      <section className="space-y-3">
        {STEPS.map((step) => (
          <article key={step.title} className="card p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold text-pine-950">{step.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-pine-900/70">{step.body}</p>
            {step.href ? (
              // No celular o link ganha altura de alvo de toque (44px) sem mudar o texto.
              <Link
                href={step.href}
                className="mt-1 inline-flex min-h-11 items-center text-xs font-bold text-pine-600 hover:underline sm:mt-3 sm:min-h-0"
              >
                {step.cta} →
              </Link>
            ) : null}
          </article>
        ))}
      </section>

      <section id="novidades" className="mt-8 scroll-mt-20 sm:mt-10">
        <SectionTitle>Novidades</SectionTitle>
        <div className="card divide-y divide-pine-900/5">
          {NEWS.map((entry) => (
            <div key={entry.date} className="px-4 py-4 sm:px-5">
              <p className="text-xs font-bold text-pine-600">{entry.date}</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-pine-900/75">
                {entry.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
