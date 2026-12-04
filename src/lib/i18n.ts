/**
 * Pure i18n module — no Next.js server-only deps so it can be imported
 * by Client Components. Locale resolution that needs request headers
 * lives in `i18n.server.ts`.
 */

import type { PetSpecies } from "@/types/pet";
import { TAG_ROUTE } from "./utils/routes";

export const SUPPORTED_LOCALES = ["pt-BR", "en-US"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "pt-BR";

/**
 * Legacy locale codes for backward compatibility.
 * Maps simplified codes (pt, en) to full locale codes (pt-BR, en-US).
 */
const LOCALE_ALIASES: Record<string, Locale> = {
  pt: "pt-BR",
  en: "en-US",
};

type Dictionary = {
  guardianContact: string;
  guardianOther: string;
  name: string;
  email: string;
  cellphone: string;
  /** Label of a guardian's first number when they list several. */
  cellphoneMain: string;
  /** Label of the n-th number (n ≥ 2). */
  cellphoneNumber: (n: number) => string;
  social: string;
  close: string;
  actionCall: string;
  actionCallTooltip: string;
  actionEmail: string;
  actionWhatsApp: string;
  actionTelegram: string;
  yearsOld: (n: number) => string;
  monthsOld: (n: number) => string;
  notFoundTitle: string;
  notFoundBody: string;
  backHome: string;
  landingTitle: string;
  landingBody: string;
  tryExamples: string;
  // Form (reserved entry → cadastro)
  formTitle: string;
  formLead: string;
  formTagLabel: string;
  formStepsTitle: string;
  formSteps: ReadonlyArray<{ title: string; body: string }>;
  formPublicNotice: string;
  requiredLegend: string;
  petSectionHint: string;
  petDetailsHint: string;
  guardianSectionHint: string;
  petNameHint: string;
  petNamePlaceholder: string;
  petBreedHint: string;
  petPictureTip: string;
  guardianNameHint: string;
  guardianNamePlaceholder: string;
  guardianEmailHint: string;
  guardianEmailPlaceholder: string;
  phoneHint: string;
  phoneChannelsLabel: string;
  socialHint: string;
  addGuardianHint: string;
  submitNotice: string;
  petSection: string;
  guardianSection: string;
  socialSectionOptional: string;
  petName: string;
  petGender: string;
  genderMale: string;
  genderFemale: string;
  petAge: string;
  /** "born {month year}", after the age. */
  bornOn: (monthYear: string) => string;
  /** The age when it is an estimate (the tutor gave an age, not a date): "about 2 years old". */
  approxAge: (age: string) => string;
  petSpecies: string;
  /** Name of each kind of pet; one entry per `PET_SPECIES` value. */
  species: Record<PetSpecies, string>;
  petWeight: string;
  petWeightPlaceholder: string;
  petWeightHint: string;
  petNeutered: string;
  neuteredYes: string;
  neuteredNo: string;
  neuteredUnknown: string;
  petBreed: string;
  petBreedPlaceholder: string;
  petDetailsSection: string;
  petAllergies: string;
  petAllergiesPlaceholder: string;
  petAllergiesHint: string;
  petAllergiesLimit: (max: number) => string;
  removeAllergy: (allergy: string) => string;
  petAbout: string;
  petAboutPlaceholder: string;
  aboutPet: (petName: string) => string;
  petPicture: string;
  petPictureDropzone: string;
  petPictureCamera: string;
  petPictureBrowseBtn: string;
  petPictureReplace: string;
  petPictureRemove: string;
  petPictureHint: string;
  petBirthdate: string;
  petBirthdatePlaceholder: string;
  petBirthdateHint: string;
  guardianName: string;
  guardianPhone: string;
  guardianEmailOptional: string;
  addGuardian: string;
  removeGuardian: string;
  guardianNumber: (n: number) => string;
  phoneChannelCall: string;
  phoneChannelRequired: string;
  phoneChannelLastOne: (n: number) => string;
  phoneIncomplete: string;
  addPhone: string;
  removePhone: string;
  removePhoneNumber: (n: number) => string;
  socialPlaceholder: string;
  optional: string;
  submit: string;
  submitting: string;
  errorMissing: string;
  errorPicture: string;
  errorPictureType: string;
  errorPictureSize: string;
  errorBirthdate: string;
  errorBirthdateIncomplete: string;
  errorBirthdateFuture: string;
  errorBirthdateTooOld: string;
  petBirthdateModeDate: string;
  petBirthdateModeAge: string;
  petAgeYears: string;
  petAgeMonths: string;
  petAgeHint: string;
  petAgeEcho: (approxBirth: string) => string;
  errorTooMany: string;
  errorAgeInvalid: string;
  errorAgeTooYoung: string;
  errorAgeTooOld: string;
  errorPhone: string;
  errorPhoneChannels: string;
  errorEmail: string;
  errorTagUnavailable: string;
  // Confirmation of the primary guardian's e-mail by a one-time code
  codeSend: string;
  codeSending: string;
  codeResend: string;
  codeResendIn: (seconds: number) => string;
  codeLabel: string;
  codePlaceholder: string;
  codeHint: string;
  codeSent: (email: string, minutes: number) => string;
  codePrivacyNote: string;
  errorCodeRequired: string;
  errorCodeWrong: string;
  errorCodeExpired: string;
  errorCodeLocked: string;
  errorCodeCooldown: string;
  errorTooManyCodes: string;
  errorVerificationUnavailable: string;
  // Shown when the confirmed e-mail's guardian is also published on other pets
  sharedUpdateTitle: string;
  sharedUpdateBody: (otherPets: number) => string;
  sharedUpdateAccept: string;
  // The e-mail that carries the code
  codeMailSubject: string;
  codeMailBody: (code: string, minutes: number) => string;
  errorDetails: string;
  errorWeight: (max: number) => string;
  errorConsent: string;
  // Consent to the terms and to publishing the page (checkboxes before "Publicar")
  consentLegend: string;
  consentTerms: { before: string; terms: string; between: string; privacy: string; after: string };
  consentPublic: string;
  consentRevokeHint: string;
  // Links to the legal documents (footers)
  legalNavLabel: string;
  legalTerms: string;
  legalPrivacy: string;
  // Link previews (Open Graph / Twitter)
  ogDescription: (petName: string) => string;
  ogGenericDescription: string;
  // Landing status
  statusReserved: string;
  statusActive: string;
  statusLost: string;
  // Lost-pet banner
  lostBadge: string;
  lostHeadline: (petName: string) => string;
  lostBody: string;
  lostCallPrimary: (guardianFirstName: string) => string;
  lostWhatsApp: string;
  lostTelegram: string;
  lostOtherGuardian: string;
};

const dictionaries: Record<Locale, Dictionary> = {
  "pt-BR": {
    guardianContact: "Meu Tutor",
    guardianOther: "Outro tutor da família",
    name: "Nome",
    email: "E-mail",
    cellphone: "Celular",
    cellphoneMain: "Celular principal",
    cellphoneNumber: (n) => `Celular ${n}`,
    social: "Redes sociais",
    close: "Fechar",
    actionCall: "Ligar",
    actionCallTooltip: "Clique neste botão para ligar para o tutor",
    actionEmail: "Enviar e-mail",
    actionWhatsApp: "Abrir WhatsApp",
    actionTelegram: "Abrir Telegram",
    yearsOld: (n) => (n === 1 ? "1 ano" : `${n} anos`),
    monthsOld: (n) => (n === 1 ? "1 mês" : `${n} meses`),
    notFoundTitle: "Pet não encontrado",
    notFoundBody:
      "Não encontramos nenhum pet com esse identificador. Verifique o link e tente novamente.",
    backHome: "Voltar ao início",
    landingTitle: "View Pet",
    landingBody: `Acesse ${TAG_ROUTE}/<hashId> para visualizar a página pública de um pet.`,
    tryExamples: "Exemplos para testar:",
    formTitle: "Cadastre seu pet",
    formLead:
      "Preencha uma vez e a plaquinha já funciona: quem escanear o QR vê a página do seu pet e consegue falar com você.",
    formTagLabel: "Plaquinha",
    formStepsTitle: "Como funciona",
    formSteps: [
      {
        title: "Preencha os dados",
        body: "Leva poucos minutos. Só o essencial é obrigatório: nome, tipo, sexo, foto e o contato do tutor (celular e e-mail).",
      },
      {
        title: "Publicamos a página",
        body: "Ao tocar em Publicar, a página do seu pet entra no ar na hora.",
      },
      {
        title: "Quem achar fala com você",
        body: "Basta escanear o QR da plaquinha para ver as informações e ligar ou mandar mensagem para o tutor.",
      },
    ],
    formPublicNotice:
      "Tudo o que você preencher aparece na página pública do pet, para qualquer pessoa que escanear o QR — inclusive os contatos do tutor. Confira os dados antes de publicar.",
    requiredLegend: "Campos com * são obrigatórios.",
    petSectionHint: "É o que aparece no topo da página pública.",
    petDetailsHint: "Opcional, mas ajuda quem cuidar do pet numa emergência — e o veterinário.",
    guardianSectionHint: "Quem encontrar o pet usa estes contatos. É a parte mais importante.",
    petNameHint: "Como seu pet é chamado.",
    petNamePlaceholder: "Ex.: Thor",
    petBreedHint: "Digite e escolha uma sugestão, ou escreva a sua. Sem raça definida? Use SRD.",
    petPictureTip: "Uma foto nítida, de frente e com boa luz ajuda quem encontrar o pet a reconhecê-lo.",
    guardianNameHint: "A pessoa que deve ser procurada.",
    guardianNamePlaceholder: "Ex.: Maria Silva",
    guardianEmailHint: "Aparece na página pública, com um botão para enviar e-mail.",
    guardianEmailPlaceholder: "nome@exemplo.com",
    phoneHint: "É o número em destaque. Marque como você aceita ser contatado.",
    phoneChannelsLabel: "Pode ser contatado por",
    socialHint: "Aparecem como links na página pública.",
    addGuardianHint: "Pet de família? A segunda pessoa também aparece como contato.",
    submitNotice: "Ao publicar, a página fica pública para quem escanear a plaquinha.",
    petSection: "Seu pet",
    guardianSection: "Contato do tutor",
    socialSectionOptional: "Redes sociais (opcional)",
    petName: "Nome do pet",
    petGender: "Sexo",
    genderMale: "Macho",
    genderFemale: "Fêmea",
    petAge: "Idade",
    bornOn: (monthYear) => `nasceu em ${monthYear}`,
    approxAge: (age) => `Cerca de ${age}`,
    petSpecies: "Tipo",
    species: { dog: "Cachorro", cat: "Gato" },
    petWeight: "Peso",
    petWeightPlaceholder: "Ex.: 4,5",
    petWeightHint: "Em quilos. Pode usar vírgula.",
    petNeutered: "Castrado(a)",
    neuteredYes: "Sim",
    neuteredNo: "Não",
    neuteredUnknown: "Não sei",
    petBreed: "Raça",
    petBreedPlaceholder: "Ex.: Shih Tzu, SRD…",
    petDetailsSection: "Mais detalhes",
    petAllergies: "Alergias",
    petAllergiesPlaceholder: "Ex.: frango, pólen…",
    petAllergiesHint: "Digite e pressione Enter para adicionar.",
    petAllergiesLimit: (max) => `Limite de ${max} alergias atingido.`,
    removeAllergy: (allergy) => `Remover alergia: ${allergy}`,
    petAbout: "Sobre",
    petAboutPlaceholder: "Personalidade, hábitos, cuidados especiais…",
    aboutPet: (petName) => `Sobre ${petName}`,
    petPicture: "Foto do pet",
    petPictureDropzone: "Arraste uma foto aqui",
    petPictureCamera: "Tirar foto agora",
    petPictureBrowseBtn: "Escolher do dispositivo",
    petPictureReplace: "Trocar foto",
    petPictureRemove: "Remover",
    petPictureHint: "JPG, PNG, WEBP ou GIF — até 5 MB.",
    petBirthdate: "Data de nascimento",
    petBirthdatePlaceholder: "DD/MM/AAAA",
    petBirthdateHint: "Digite dia, mês e ano. Ex.: 21/04/2018",
    guardianName: "Nome do tutor",
    guardianPhone: "Celular",
    guardianEmailOptional: "E-mail (opcional)",
    addGuardian: "Adicionar tutor",
    removeGuardian: "Remover",
    guardianNumber: (n) => `Tutor ${n}`,
    phoneChannelCall: "Chamadas",
    phoneChannelRequired: "Escolha pelo menos uma forma de contato.",
    phoneChannelLastOne: (n) =>
      `Não é possível desmarcar: o número ${n} precisa de pelo menos uma forma de contato.`,
    phoneIncomplete: "Digite o número com DDD (10 ou 11 dígitos).",
    addPhone: "Adicionar outro número",
    removePhone: "Remover",
    removePhoneNumber: (n) => `Remover celular ${n}`,
    socialPlaceholder: "@usuario",
    optional: "opcional",
    submit: "Publicar",
    submitting: "Enviando...",
    errorMissing: "Preencha todos os campos obrigatórios.",
    errorPicture: "Selecione uma foto do pet.",
    errorPictureType: "Formato não suportado. Use JPG, PNG, WEBP ou GIF.",
    errorPictureSize: "A foto excede 5 MB. Escolha um arquivo menor.",
    errorBirthdate: "Data de nascimento inválida.",
    errorBirthdateIncomplete: "Digite a data completa (dia/mês/ano).",
    errorBirthdateFuture: "A data não pode estar no futuro.",
    errorBirthdateTooOld: "Essa data é muito antiga. Confira o ano.",
    petBirthdateModeDate: "Sei a data",
    petBirthdateModeAge: "Só sei a idade",
    petAgeYears: "Anos",
    petAgeMonths: "Meses",
    petAgeHint: "Ex.: 2 anos e 4 meses, ou só 33 meses.",
    petAgeEcho: (approxBirth) => `Vamos registrar o nascimento por volta de ${approxBirth}.`,
    errorTooMany: "Muitas tentativas em pouco tempo. Aguarde alguns minutos.",
    errorAgeInvalid: "Idade inválida.",
    errorAgeTooYoung: "Informe pelo menos 1 mês de vida. Para filhotes mais novos, use a data.",
    errorAgeTooOld: "Essa idade é alta demais. Confira os valores.",
    errorDetails: "Confira raça, peso, alergias e sobre — algum valor está inválido ou longo demais.",
    errorWeight: (max) => `Peso inválido. Digite em quilos, até ${max}. Ex.: 4,5.`,
    errorConsent: "Marque as duas caixas de aceite para publicar a página.",
    errorTagUnavailable: "Esta tag não está disponível para cadastro. Recarregue a página.",
    codeSend: "Enviar código",
    codeSending: "Enviando código...",
    codeResend: "Enviar outro código",
    codeResendIn: (seconds) => `Enviar outro em ${seconds} s`,
    codeLabel: "Código de confirmação",
    codePlaceholder: "000000",
    codeHint: "Para confirmar que o e-mail é seu, toque em “Enviar código” e digite os 6 números que chegarem.",
    codeSent: (email, minutes) =>
      `Código enviado para ${email}. Ele vale por ${minutes} minutos. Não chegou? Confira o spam.`,
    codePrivacyNote: "Ao pedir o código, usamos seu e-mail para enviá-lo, como diz a Política de Privacidade.",
    errorCodeRequired: "Confirme seu e-mail: peça o código e digite os 6 números.",
    errorCodeWrong: "Código incorreto. Confira os 6 números do e-mail.",
    errorCodeExpired: "Este código não vale mais para este e-mail. Peça outro.",
    errorCodeLocked: "Muitas tentativas com este código. Peça outro.",
    errorCodeCooldown: "Acabamos de enviar um código. Aguarde um minuto para pedir outro.",
    errorTooManyCodes: "Códigos demais pedidos. Aguarde algumas horas e tente de novo.",
    errorVerificationUnavailable: "Não conseguimos confirmar o e-mail agora. Tente novamente em instantes.",
    sharedUpdateTitle: "Isso muda outras páginas",
    sharedUpdateBody: (otherPets) =>
      otherPets === 1
        ? "Este e-mail já é o contato de outro pet. O nome, os celulares e as redes sociais que você digitou agora vão substituir os que aparecem na página dele."
        : `Este e-mail já é o contato de outros ${otherPets} pets. O nome, os celulares e as redes sociais que você digitou agora vão substituir os que aparecem nas páginas deles.`,
    sharedUpdateAccept: "Entendi: atualizar também e publicar",
    codeMailSubject: "Seu código de confirmação do ViewPet",
    codeMailBody: (code, minutes) =>
      `Seu código de confirmação do ViewPet é: ${code}\n\nDigite-o no cadastro do pet. Ele vale por ${minutes} minutos e só pode ser usado uma vez.\n\nSe você não pediu este código, ignore esta mensagem: nada é publicado sem ele.`,
    consentLegend: "Termos e autorização",
    consentTerms: {
      before: "Li e aceito os ",
      terms: "Termos de Uso",
      between: " e estou ciente da ",
      privacy: "Política de Privacidade",
      after: ".",
    },
    consentPublic:
      "Autorizo a publicação, na página pública do pet, dos dados que informei neste cadastro, inclusive nome e telefones dos tutores, e declaro ter autorização das pessoas cujos contatos informei.",
    consentRevokeHint:
      "Você pode revogar essa autorização e pedir a exclusão da página a qualquer momento, pelo contato indicado na Política de Privacidade.",
    legalNavLabel: "Documentos legais",
    legalTerms: "Termos de Uso",
    legalPrivacy: "Política de Privacidade",
    errorPhone: "Confira os celulares: digite o número com DDD (10 ou 11 dígitos).",
    errorPhoneChannels:
      "Escolha pelo menos uma forma de contato (chamada, WhatsApp ou Telegram) para cada celular.",
    errorEmail: "Confira o e-mail do tutor: digite um endereço válido, como nome@exemplo.com.",
    ogDescription: (petName) => `Perfil de ${petName}. Contate o tutor pelo link.`,
    ogGenericDescription: "Veja as informações do seu pet e do dono em uma página pública.",
    statusReserved: "reservado — pronto para cadastro",
    statusActive: "ativo",
    statusLost: "perdido",
    lostBadge: "PERDIDO",
    lostHeadline: (petName) => `${petName} está perdido`,
    lostBody:
      "Você o encontrou? Ligue para o tutor agora — qualquer informação ajuda.",
    lostCallPrimary: (firstName) => `Ligar para ${firstName}`,
    lostWhatsApp: "WhatsApp",
    lostTelegram: "Telegram",
    lostOtherGuardian: "Outro tutor",
  },
  "en-US": {
    guardianContact: "Guardian Contact",
    guardianOther: "Other guardian in the family",
    name: "Name",
    email: "Email",
    cellphone: "Cellphone",
    cellphoneMain: "Main cellphone",
    cellphoneNumber: (n) => `Cellphone ${n}`,
    social: "Social",
    close: "Close",
    actionCall: "Call",
    actionCallTooltip: "Click this button to call the guardian",
    actionEmail: "Send email",
    actionWhatsApp: "Open WhatsApp",
    actionTelegram: "Open Telegram",
    yearsOld: (n) => (n === 1 ? "1 year old" : `${n} years old`),
    monthsOld: (n) => (n === 1 ? "1 month old" : `${n} months old`),
    notFoundTitle: "Pet not found",
    notFoundBody:
      "We couldn't find a pet with that identifier. Please check the link and try again.",
    backHome: "Back to home",
    landingTitle: "View Pet",
    landingBody: `Visit ${TAG_ROUTE}/<hashId> to see a pet's public profile.`,
    tryExamples: "Try these examples:",
    formTitle: "Set up your pet",
    formLead:
      "Fill this in once and the tag works: anyone who scans the QR sees your pet's page and can get in touch with you.",
    formTagLabel: "Tag",
    formStepsTitle: "How it works",
    formSteps: [
      {
        title: "Fill in the details",
        body: "It takes a few minutes. Only the essentials are required: name, type, gender, photo and the guardian's contact (phone and email).",
      },
      {
        title: "We publish the page",
        body: "The moment you tap Publish, your pet's page goes live.",
      },
      {
        title: "Whoever finds them reaches you",
        body: "They just scan the tag's QR to see the details and call or message the guardian.",
      },
    ],
    formPublicNotice:
      "Everything you fill in appears on the pet's public page, to anyone who scans the QR — including the guardian's contacts. Check the details before publishing.",
    requiredLegend: "Fields marked * are required.",
    petSectionHint: "This is what shows at the top of the public page.",
    petDetailsHint: "Optional, but it helps whoever looks after the pet in an emergency — and the vet.",
    guardianSectionHint: "Whoever finds the pet uses these contacts. This is the most important part.",
    petNameHint: "What your pet is called.",
    petNamePlaceholder: "E.g. Buddy",
    petBreedHint: "Type and pick a suggestion, or write your own. Not sure? Choose Mixed breed.",
    petPictureTip: "A clear, front-facing photo in good light helps whoever finds the pet recognise them.",
    guardianNameHint: "The person to reach out to.",
    guardianNamePlaceholder: "E.g. Jane Smith",
    guardianEmailHint: "Shown on the public page, with a button to send an email.",
    guardianEmailPlaceholder: "name@example.com",
    phoneHint: "This is the number shown first. Tick how you are happy to be contacted.",
    phoneChannelsLabel: "Can be reached by",
    socialHint: "Shown as links on the public page.",
    addGuardianHint: "Family pet? The second person is listed as a contact too.",
    submitNotice: "Once published, the page is public to anyone who scans the tag.",
    petSection: "Your pet",
    guardianSection: "Guardian contact",
    socialSectionOptional: "Social (optional)",
    petName: "Pet name",
    petGender: "Gender",
    genderMale: "Male",
    genderFemale: "Female",
    petAge: "Age",
    bornOn: (monthYear) => `born ${monthYear}`,
    approxAge: (age) => `About ${age}`,
    petSpecies: "Type",
    species: { dog: "Dog", cat: "Cat" },
    petWeight: "Weight",
    petWeightPlaceholder: "E.g. 4.5",
    petWeightHint: "In kilograms. A decimal point is fine.",
    petNeutered: "Neutered",
    neuteredYes: "Yes",
    neuteredNo: "No",
    neuteredUnknown: "Not sure",
    petBreed: "Breed",
    petBreedPlaceholder: "E.g. Shih Tzu, mixed breed…",
    petDetailsSection: "More details",
    petAllergies: "Allergies",
    petAllergiesPlaceholder: "E.g. chicken, pollen…",
    petAllergiesHint: "Type and press Enter to add.",
    petAllergiesLimit: (max) => `Limit of ${max} allergies reached.`,
    removeAllergy: (allergy) => `Remove allergy: ${allergy}`,
    petAbout: "About",
    petAboutPlaceholder: "Personality, habits, special care…",
    aboutPet: (petName) => `About ${petName}`,
    petPicture: "Pet picture",
    petPictureDropzone: "Drag a photo here",
    petPictureCamera: "Take a photo now",
    petPictureBrowseBtn: "Choose from device",
    petPictureReplace: "Replace photo",
    petPictureRemove: "Remove",
    petPictureHint: "JPG, PNG, WEBP or GIF — up to 5 MB.",
    petBirthdate: "Birthdate",
    petBirthdatePlaceholder: "DD/MM/YYYY",
    petBirthdateHint: "Type day, month and year. E.g. 21/04/2018",
    guardianName: "Guardian name",
    guardianPhone: "Phone",
    guardianEmailOptional: "Email (optional)",
    addGuardian: "Add guardian",
    removeGuardian: "Remove",
    guardianNumber: (n) => `Guardian ${n}`,
    phoneChannelCall: "Calls",
    phoneChannelRequired: "Choose at least one way to be contacted.",
    phoneChannelLastOne: (n) =>
      `Can't untick it: number ${n} needs at least one way to be contacted.`,
    phoneIncomplete: "Enter the number with area code (10 or 11 digits).",
    addPhone: "Add another number",
    removePhone: "Remove",
    removePhoneNumber: (n) => `Remove cellphone ${n}`,
    socialPlaceholder: "@username",
    optional: "optional",
    submit: "Publish",
    submitting: "Submitting...",
    errorMissing: "Please fill in all required fields.",
    errorPicture: "Please select a photo of the pet.",
    errorPictureType: "Unsupported format. Use JPG, PNG, WEBP or GIF.",
    errorPictureSize: "The photo is over 5 MB. Pick a smaller file.",
    errorBirthdate: "Invalid birthdate.",
    errorBirthdateIncomplete: "Enter the full date (day/month/year).",
    errorBirthdateFuture: "The date can't be in the future.",
    errorBirthdateTooOld: "That date is too far in the past. Check the year.",
    petBirthdateModeDate: "I know the date",
    petBirthdateModeAge: "I only know the age",
    petAgeYears: "Years",
    petAgeMonths: "Months",
    petAgeHint: "E.g. 2 years and 4 months, or just 33 months.",
    petAgeEcho: (approxBirth) => `We'll record the birth as around ${approxBirth}.`,
    errorTooMany: "Too many attempts in a short time. Wait a few minutes.",
    errorAgeInvalid: "Invalid age.",
    errorAgeTooYoung: "Enter at least 1 month. For younger pets, use the date.",
    errorAgeTooOld: "That age is too high. Check the values.",
    errorDetails: "Check breed, weight, allergies and about — a value is invalid or too long.",
    errorWeight: (max) => `Invalid weight. Enter it in kilograms, up to ${max}. E.g. 4.5.`,
    errorConsent: "Tick both boxes to publish the page.",
    errorTagUnavailable: "This tag isn't available for registration. Reload the page.",
    codeSend: "Send code",
    codeSending: "Sending code...",
    codeResend: "Send another code",
    codeResendIn: (seconds) => `Send another in ${seconds} s`,
    codeLabel: "Confirmation code",
    codePlaceholder: "000000",
    codeHint: "To confirm the email is yours, tap “Send code” and type the 6 digits you receive.",
    codeSent: (email, minutes) =>
      `Code sent to ${email}. It is valid for ${minutes} minutes. Not there? Check your spam folder.`,
    codePrivacyNote: "When you ask for the code, we use your email to send it, as the Privacy Policy says.",
    errorCodeRequired: "Confirm your email: ask for the code and type the 6 digits.",
    errorCodeWrong: "Wrong code. Check the 6 digits in the email.",
    errorCodeExpired: "This code is no longer valid for this email. Ask for another one.",
    errorCodeLocked: "Too many attempts with this code. Ask for another one.",
    errorCodeCooldown: "We have just sent a code. Wait a minute before asking for another.",
    errorTooManyCodes: "Too many codes requested. Wait a few hours and try again.",
    errorVerificationUnavailable: "We couldn't confirm the email right now. Try again shortly.",
    sharedUpdateTitle: "This changes other pages",
    sharedUpdateBody: (otherPets) =>
      otherPets === 1
        ? "This email is already the contact of another pet. The name, phone numbers and social links you typed now will replace the ones shown on its page."
        : `This email is already the contact of ${otherPets} other pets. The name, phone numbers and social links you typed now will replace the ones shown on their pages.`,
    sharedUpdateAccept: "I understand: update them too and publish",
    codeMailSubject: "Your ViewPet confirmation code",
    codeMailBody: (code, minutes) =>
      `Your ViewPet confirmation code is: ${code}\n\nType it in your pet's registration. It is valid for ${minutes} minutes and works only once.\n\nIf you didn't ask for this code, ignore this message: nothing is published without it.`,
    consentLegend: "Terms and authorization",
    consentTerms: {
      before: "I have read and accept the ",
      terms: "Terms of Use",
      between: " and I acknowledge the ",
      privacy: "Privacy Policy",
      after: " (both in Portuguese).",
    },
    consentPublic:
      "I authorize publishing the information I provided in this registration on the pet's public page, including the guardians' names and phone numbers, and I declare that I have permission from the people whose contact details I entered.",
    consentRevokeHint:
      "You can withdraw this authorization and ask for the page to be removed at any time, using the contact in the Privacy Policy.",
    legalNavLabel: "Legal documents",
    legalTerms: "Terms of Use",
    legalPrivacy: "Privacy Policy",
    errorPhone: "Check the cellphones: enter each number with area code (10 or 11 digits).",
    errorPhoneChannels:
      "Choose at least one way to be contacted (call, WhatsApp or Telegram) for each cellphone.",
    errorEmail: "Check the guardian's email: enter a valid address, like name@example.com.",
    ogDescription: (petName) => `${petName}'s profile. Contact the guardian through the link.`,
    ogGenericDescription: "See your pet's and guardian's information on a public page.",
    statusReserved: "reserved — ready for setup",
    statusActive: "active",
    statusLost: "lost",
    lostBadge: "LOST",
    lostHeadline: (petName) => `${petName} is missing`,
    lostBody:
      "Did you find them? Call the guardian now — any information helps.",
    lostCallPrimary: (firstName) => `Call ${firstName}`,
    lostWhatsApp: "WhatsApp",
    lostTelegram: "Telegram",
    lostOtherGuardian: "Other guardian",
  },
};

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}

/**
 * Checks if a value is a valid locale code, including legacy aliases.
 */
export function isLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/**
 * Normalizes a locale string to a supported Locale.
 * Handles both full locale codes (pt-BR, en-US) and legacy simplified codes (pt, en).
 * Returns the normalized locale or undefined if not supported.
 */
export function normalizeLocale(value: string): Locale | undefined {
  // Some Android browsers and webviews write the tag with an underscore ("pt_BR").
  const tag = value.trim().replace(/_/g, "-");

  // Check if it's already a valid full locale code
  if (isLocale(tag)) return tag;

  // Check if it's a legacy alias
  const normalized = LOCALE_ALIASES[tag.toLowerCase()];
  if (normalized) return normalized;

  // Try extracting the language part from locale codes like "pt-PT" → "pt" → "pt-BR"
  const langPart = tag.toLowerCase().split("-")[0];
  return LOCALE_ALIASES[langPart];
}

/**
 * The language tags of an `Accept-Language` header, most preferred first:
 * ordered by their `q` weight (ties keep the header's order) and without the
 * ones the client rules out (`q=0`) or the `*` wildcard.
 *
 * "pt-BR,pt;q=0.9,en-US;q=0.8" → ["pt-BR", "pt", "en-US"]
 */
export function parseAcceptLanguage(header: string): string[] {
  return header
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.map((p) => /^\s*q\s*=\s*([\d.]+)\s*$/i.exec(p)?.[1]).find((v) => v !== undefined);
      return { tag: tag.trim(), q: q === undefined ? 1 : Number(q), index };
    })
    .filter(({ tag, q }) => tag !== "" && tag !== "*" && q > 0)
    .sort((x, y) => y.q - x.q || x.index - y.index)
    .map(({ tag }) => tag);
}

/** The first supported locale in a preference-ordered list of language tags. */
export function localeFromLanguages(languages: readonly string[]): Locale | undefined {
  for (const tag of languages) {
    const locale = normalizeLocale(tag);
    if (locale) return locale;
  }
  return undefined;
}
