import { PRIVACY_PATH } from "@/lib/utils/routes";

import type { LegalContact } from "./config";
import type { LegalDocument } from "./types";
import { PRIVACY_VERSION } from "./versions";

/**
 * Privacy Policy (pt-BR). Everything it states about the data has to match what
 * the app does: the registration form collects the fields in "Quais dados
 * tratamos", and the pet page publishes them as "O que fica público" says.
 * Change this text together with `PRIVACY_VERSION`.
 *
 * Written against the LGPD (Lei 13.709/2018): art. 9 (what must be told to the
 * data subject), art. 7 and 8 (legal bases, consent), art. 18 (rights),
 * art. 33 (transfers abroad), art. 41 (contact of the controller).
 */
export function privacyDocument(contact: LegalContact): LegalDocument {
  const controller = contact.entityName ?? "o ViewPet";
  const controllerWithDocument = contact.document ? `${controller} (${contact.document})` : controller;

  return {
    path: PRIVACY_PATH,
    title: "Política de Privacidade",
    version: PRIVACY_VERSION,
    intro:
      "Esta política explica quais dados pessoais o ViewPet trata, para quê, com quem os compartilha e quais são os seus direitos, conforme a Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018).",
    sections: [
      {
        id: "quem-trata",
        title: "Quem trata os seus dados",
        paragraphs: [
          "O ViewPet liga uma plaquinha com QR Code, presa à coleira do pet, a uma página pública com as informações do pet e os contatos do tutor. Quem encontra o pet escaneia o QR Code e fala com o tutor.",
          `O controlador dos dados pessoais, isto é, quem decide como eles são tratados, é ${controllerWithDocument}.`,
          ...(contact.email
            ? [`Canal para exercer seus direitos e tirar dúvidas sobre privacidade: ${contact.email}.`]
            : []),
          ...(contact.officerName
            ? [`Encarregado pelo tratamento de dados pessoais (art. 41 da LGPD): ${contact.officerName}.`]
            : []),
        ],
      },
      {
        id: "dados",
        title: "Quais dados tratamos",
        items: [
          "Dados do pet: nome, foto, data de nascimento, sexo, raça e, se você preencher, alergias e um texto livre sobre o pet.",
          "Dados dos tutores (até dois por pet): nome, até três números de celular por tutor com as formas de contato que você aceita (chamada, WhatsApp ou Telegram), o e-mail (obrigatório para o tutor principal) e, se você preencher, perfis em redes sociais (Instagram, X, Facebook, TikTok).",
          "Confirmação do e-mail: para confirmar que o e-mail do tutor principal é seu, enviamos um código a ele. Guardamos só versões embaralhadas (hash com chave secreta) do código, pelo prazo de validade dele, e do e-mail e do endereço IP de quem pediu, para limitar quantos códigos podem ser pedidos.",
          "O registro do seu aceite: a data e a hora do cadastro e as versões dos Termos de Uso e desta política que você viu.",
          "Dados técnicos: um cookie de 60 segundos (veja a seção Cookies) e os registros de acesso (endereço IP, data e hora, navegador) que o provedor de hospedagem mantém para segurança e funcionamento.",
          "Dados de uso do site: as páginas visitadas, métricas de desempenho e o registro técnico das requisições ao servidor, como rota, resposta e tempo (veja a seção Medição de uso do site). O endereço dessas páginas é registrado sem o código do pet e sem o que vem depois do “?”, com exceção dos parâmetros de campanha (utm_).",
        ],
        closing: [
          "Não pedimos dados pessoais sensíveis (art. 5º, II, da LGPD) nem documentos. No campo de texto livre e na foto, evite informações sobre saúde, religião, opinião política ou documentos de pessoas, e fotos em que apareçam pessoas, sobretudo crianças.",
        ],
      },
      {
        id: "finalidades",
        title: "Para que usamos os dados e em que base legal",
        items: [
          "Criar e manter a página pública do pet, para que quem o encontre consiga falar com o tutor. Bases legais: execução do serviço que você pediu (art. 7º, V) e o seu consentimento para publicar os dados de contato (art. 7º, I).",
          "Enviar o código que confirma o seu e-mail, antes de publicar e antes de reaproveitar ou atualizar o contato que você já usa em outro pet. Base legal: execução do serviço que você pediu (art. 7º, V).",
          "Impedir que o formulário seja usado para enviar mensagens indesejadas, limitando os pedidos de código por e-mail e por endereço IP. Base legal: legítimo interesse (art. 7º, IX).",
          "Guardar a prova do seu aceite, porque cabe a nós demonstrar que o consentimento foi dado (art. 8º, §2º). Bases legais: cumprimento de obrigação legal e exercício regular de direitos (art. 7º, II e VI).",
          "Manter o serviço seguro e funcionando, por exemplo com registros de acesso e prevenção de abuso. Bases legais: legítimo interesse (art. 7º, IX) e, quando houver, obrigação legal (art. 7º, II).",
          "Saber quantas pessoas visitam o site e se ele carrega rápido, com estatísticas agregadas (veja Medição de uso do site). Base legal: legítimo interesse (art. 7º, IX).",
        ],
        closing: [
          "Não vendemos os dados, não os usamos para publicidade nem para montar perfis, e não os usamos para outra finalidade sem avisar você antes (art. 6º, I e II, e art. 8º, §6º).",
        ],
      },
      {
        id: "publico",
        title: "O que fica público",
        items: [
          "A página do pet é pública: qualquer pessoa com o QR Code ou o link a abre, sem cadastro. Tudo o que você preenche aparece nela, inclusive os dados dos tutores. O código de confirmação não aparece.",
          "Se você cadastrar outro pet com o mesmo e-mail confirmado, o contato do tutor principal passa a ser um só para esses pets: o nome, os celulares e as redes sociais informados no cadastro mais recente substituem os que aparecem nas outras páginas. Quando isso muda alguma página, a tela avisa e pede a sua confirmação antes.",
          "Na tela, os números de celular aparecem parcialmente ocultos, mas os botões de ligar e de abrir o WhatsApp ou o Telegram usam o número completo. Na prática, quem abre a página consegue o número inteiro.",
          "A página não é indexada por buscadores. As prévias de link (WhatsApp, Telegram, redes sociais) mostram só o nome e a foto do pet, nunca os contatos.",
        ],
        closing: [
          "Depois que alguém vê ou copia uma informação pública, não temos como apagá-la do aparelho ou dos arquivos de quem a copiou. Publique só o que você aceita que seja visto.",
        ],
      },
      {
        id: "outras-pessoas",
        title: "Dados de outras pessoas",
        paragraphs: [
          "Se você cadastra um segundo tutor, está informando dados de outra pessoa. Faça isso só com a autorização dela, que você declara ter ao marcar a caixa de autorização no cadastro.",
          "Essa pessoa tem os mesmos direitos que você (veja Seus direitos) e pode pedir pelo canal desta política a correção ou a remoção do próprio contato.",
        ],
      },
      {
        id: "compartilhamento",
        title: "Com quem compartilhamos",
        items: [
          "Provedores que operam o serviço em nosso nome (operadores): hospedagem e entrega do site, medição de uso do site, banco de dados, armazenamento das fotos e envio de e-mail. Eles só podem usar os dados para prestar esses serviços.",
          "O e-mail com o código de confirmação é enviado pela Resend (resend.com), empresa dos Estados Unidos. Ela recebe o endereço de e-mail e a mensagem com o código, e mantém registros do envio. Não recebe os dados do pet nem os outros dados dos tutores.",
          "Qualquer pessoa que abra a página, no que ela mostra, como descrito em O que fica público.",
          "Autoridades, quando a lei ou uma ordem judicial exigir.",
        ],
        closing: [
          "O WhatsApp, o Telegram e a operadora de telefonia só entram quando alguém toca num dos botões de contato. A partir daí, a conversa segue as regras desses serviços, não as nossas.",
        ],
      },
      {
        id: "exterior",
        title: "Transferência para fora do Brasil",
        paragraphs: [
          "Alguns dos provedores podem guardar ou processar dados em servidores fora do Brasil, como a Resend, que envia o e-mail de confirmação a partir dos Estados Unidos. Quando isso acontece, a transferência segue o art. 33 da LGPD, com as garantias que ele prevê.",
        ],
      },
      {
        id: "cookies",
        title: "Cookies",
        paragraphs: [
          "O ViewPet define um único cookie, chamado qr_scan. Ele dura 60 segundos e só indica que a visita veio de um QR Code escaneado. Não identifica você e não serve a publicidade nem a estatística. Por ser necessário ao funcionamento, não depende de consentimento.",
          "Não definimos cookies de análise nem de publicidade. A medição de uso do site (próxima seção) não depende de cookies nossos, e a Vercel informa que não usa cookies de terceiros nela.",
        ],
      },
      {
        id: "medicao",
        title: "Medição de uso do site",
        paragraphs: [
          "Para saber quantas pessoas visitam o ViewPet e se as páginas carregam rápido, usamos o Vercel Web Analytics e o Vercel Speed Insights, da Vercel, a mesma empresa que hospeda o site. Eles registram as páginas visitadas, a origem da visita (de qual página ou site você veio), o país, o tipo de aparelho, o sistema e o navegador, e métricas de desempenho, como o tempo de carregamento. Os dados são usados só em estatísticas agregadas, sem identificar você.",
          "A página do pet é um endereço com um código, e quem tem o código vê os contatos do tutor. Por isso o código nunca é enviado a essa medição: ele é trocado por “[id]” no próprio navegador, antes do envio. Também não são enviados o que vem depois do “?” no endereço, exceto parâmetros de campanha (utm_), nem o conteúdo das páginas ou os dados do pet e dos tutores. O painel administrativo não é medido.",
          "No servidor, também guardamos o registro técnico de cada requisição (rota, resposta, tempo gasto e erros) para encontrar falhas e lentidão. Antes de gravar, o código do pet e o que vem depois do “?” no endereço são removidos, e esse registro não inclui os dados do pet nem dos tutores.",
          "Segundo a Vercel, a visita é reconhecida por um código calculado a partir da requisição, que é descartado em até 24 horas, sem ligá-la a uma pessoa ou a um endereço IP. Se você não quiser ser medido, use um bloqueador de rastreadores no navegador: o site continua funcionando normalmente.",
        ],
      },
      {
        id: "retencao",
        title: "Por quanto tempo guardamos",
        paragraphs: [
          "Guardamos os dados enquanto a página do pet estiver publicada. Se você pedir a remoção da página ou revogar o consentimento, tiramos a página do ar e eliminamos os dados em até 15 dias (art. 15 e art. 16 da LGPD).",
          "O código de confirmação vale 10 minutos e é apagado quando é usado ou quando vence. O registro dos pedidos de código é apagado cerca de 24 horas depois do último pedido.",
          "Guardamos por mais tempo só o que a lei exigir, como os registros de acesso do provedor, pelo prazo legal.",
        ],
      },
      {
        id: "direitos",
        title: "Seus direitos",
        paragraphs: ["Pelo art. 18 da LGPD, você pode pedir a qualquer momento:"],
        items: [
          "a confirmação de que tratamos seus dados;",
          "o acesso a eles;",
          "a correção de dados incompletos, inexatos ou desatualizados;",
          "a anonimização, o bloqueio ou a eliminação de dados desnecessários, excessivos ou tratados em desacordo com a lei;",
          "a portabilidade dos dados;",
          "a eliminação dos dados tratados com o seu consentimento;",
          "a informação sobre com quem compartilhamos os dados;",
          "a informação sobre a possibilidade de não consentir e sobre as consequências disso;",
          "a revogação do consentimento.",
        ],
        closing: [
          "Para exercer qualquer um deles, escreva para o canal indicado em Quem trata os seus dados. O atendimento é gratuito e respondemos em até 15 dias (art. 19, II). Podemos pedir informações para confirmar que você é a pessoa a quem os dados se referem, para que ninguém peça o acesso ou a remoção dos dados de outra pessoa.",
          "Você também pode apresentar uma reclamação à Autoridade Nacional de Proteção de Dados (ANPD), em www.gov.br/anpd.",
        ],
      },
      {
        id: "revogacao",
        title: "Revogar o consentimento",
        paragraphs: [
          "Você pode retirar o consentimento quando quiser, de forma gratuita e fácil, pelo mesmo canal. Sem a autorização para publicar os dados de contato a página do pet não pode existir. Por isso, revogar significa tirar a página do ar e eliminar os dados, e o QR Code da plaquinha deixa de mostrar as informações do pet.",
          "A revogação não desfaz o que foi tratado antes dela. Se você não aceitar publicar os dados no cadastro, não é possível criar a página do pet.",
        ],
      },
      {
        id: "seguranca",
        title: "Segurança",
        paragraphs: [
          "Adotamos medidas técnicas e administrativas para proteger os dados de acessos não autorizados e de situações acidentais ou ilícitas (art. 46 da LGPD): conexão criptografada (HTTPS) e acesso restrito ao painel administrativo e ao banco de dados.",
          "Se ocorrer um incidente de segurança que possa causar risco ou dano relevante, avisamos você e a ANPD, como exige o art. 48 da LGPD.",
        ],
      },
      {
        id: "menores",
        title: "Crianças e adolescentes",
        paragraphs: [
          "O cadastro é para maiores de 18 anos. Se o tutor for menor de idade, o cadastro deve ser feito por um responsável legal, com o consentimento específico exigido pelo art. 14 da LGPD. Se soubermos de dados de uma criança ou de um adolescente tratados sem esse consentimento, removemos a página.",
        ],
      },
      {
        id: "mudancas",
        title: "Mudanças nesta política",
        paragraphs: [
          "Esta política tem uma versão e uma data. Quando mudarmos algo importante, como a finalidade ou o compartilhamento dos dados, atualizamos a versão, avisamos pelos contatos cadastrados e pedimos novo aceite quando a lei exigir, para que você possa revogar o consentimento se não concordar (art. 8º, §6º).",
        ],
      },
    ],
  };
}
