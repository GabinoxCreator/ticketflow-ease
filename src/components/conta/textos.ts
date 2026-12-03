/*
 * Textos que o cliente lê na Minha Conta sobre "quem é a pessoa" (OS-322:
 * OS-302 primeiro CPF e OS-303 aviso para confirmar o e-mail).
 *
 * ⚠️ PROPOSTA, ESPERANDO O OK DO GABRIEL (26/10/2026). Texto que cliente lê é
 * decisão dele: estes são os textos propostos pelo chat, construídos já no
 * lugar para a tela poder ser conferida. Se ele mudar alguma frase, é só
 * trocar aqui; nenhum outro arquivo repete estes textos.
 */
export const TEXTOS_CONTA = {
  // OS-302: o CPF digitado já está em outra conta (definir_meu_cpf responde 'cpf_de_outra_conta').
  cpfDeOutraConta:
    'Este CPF já está em outra conta da FestPag. Se ele é seu, entre por aquela conta ou fale com o suporte.',
  // OS-302: tentativas demais de gravar o primeiro CPF (definir_meu_cpf responde 'muitas_tentativas').
  cpfMuitasTentativas: 'Muitas tentativas seguidas. Espere um pouco e tente de novo.',

  // OS-303: aviso no topo da Minha Conta, para conta sem nenhum contato confirmado.
  avisoTitulo: 'Confirme o seu e-mail',
  avisoTituloSemEmail: 'Adicione o seu e-mail',
  avisoComEmail:
    'Ingressos comprados fora do site (no evento ou com o produtor) e cortesias só entram na sua conta depois que você confirma o seu e-mail. É rápido: mandamos um código de 6 números.',
  avisoSemEmail:
    'Ingressos comprados fora do site (no evento ou com o produtor) e cortesias só entram na sua conta depois que você confirma um e-mail. Adicione o seu e mandamos um código de 6 números.',
  avisoBotaoConfirmar: 'Confirmar meu e-mail',
  avisoBotaoAdicionar: 'Adicionar e-mail',

  // OS-303: logo depois do "E-mail confirmado!", quando pedidos sem dono entraram na conta.
  pedidosQueEntraram: (n: number) =>
    n === 1
      ? 'Encontramos 1 pedido seu e ele já está em Meus ingressos.'
      : `Encontramos ${n} pedidos seus e eles já estão em Meus ingressos.`,
} as const;

/*
 * Bloco "Minha facial" da Minha Conta (OS-482, 03/12/2026).
 *
 * Aprovados pelo Gabriel em 03/12/2026 ("Aprovo como está"); a janela de apagar
 * mudou depois, com a decisão de não apagar na carteira pelo perfil. Regras que estes textos seguem: "facial", nunca a outra palavra (26/08);
 * sem travessão; pagamento pela facial NÃO aparece aqui na fase 1 (decisão do chat
 * na ficha: só fala de pagamento para quem tem carteira vinculada, e o site ainda
 * não sabe disso); o site guarda a foto, então nada de "não guardamos a sua foto".
 */
export const TEXTOS_FACIAL = {
  titulo: 'Minha facial',
  subtitulo: 'Entrada nos eventos olhando para a câmera',

  // sem facial
  semTitulo: 'Você ainda não cadastrou a sua facial',
  semTexto:
    'Com ela, você entra nos eventos olhando para a câmera na portaria. É opcional: sem ela, você entra pelo QR do ingresso.',
  semBotao: 'Cadastrar a minha facial',
  // sem facial e sem CPF: a portaria acha o ingresso pelo CPF da conta
  semCpfTexto:
    'Para cadastrar a sua facial, salve primeiro o seu CPF em Dados pessoais, logo abaixo. É pelo CPF que a portaria encontra o seu ingresso.',

  // com facial
  ativaSelo: 'Ativa',
  ativaDesde: (data: string) => `Cadastrada em ${data}`,
  ativaTexto: 'Na portaria, é só olhar para a câmera. O QR do ingresso continua valendo.',
  refazerBotao: 'Refazer a facial',
  apagarBotao: 'Apagar a facial',

  // refazer
  refazerTitulo: 'Refazer a minha facial',
  refazerTexto:
    'A foto nova entra no lugar da antiga. Escolha um lugar bem iluminado e tire boné e óculos escuros.',
  refazerAutorizo:
    'Autorizo o uso da minha nova foto no lugar da antiga, para as mesmas finalidades que já autorizei, conforme a',
  refazerContinuar: 'Tirar a foto nova',
  refazerCancelar: 'Cancelar',
  refazerFeito: 'Facial atualizada. Na portaria, já vale a foto nova.',

  // apagar
  apagarTitulo: 'Apagar a minha facial?',
  // 03/12: o perfil NÃO apaga na carteira (decisão do Gabriel, "Não apagar na
  // carteira pelo perfil"); na carteira, pelo app dela (Perfil > Retirar
  // consentimento da facial).
  apagarItens: [
    'A sua foto sai da FestPag.',
    'A sua conta e os seus ingressos continuam.',
    'Nos eventos, você entra pelo QR do ingresso.',
    'Se você usa a carteira FaceCashless, a facial de lá se apaga no app da carteira, em Perfil.',
  ],
  apagarParceiro:
    'O parceiro que faz o reconhecimento na portaria guarda uma cópia da foto. Para que ela também seja apagada, escreva para',
  apagarEmail: 'suporte@festpag.digital',
  apagarConfirmar: 'Apagar a facial',
  apagarCancelar: 'Cancelar',
  apagando: 'Apagando...',
  apagarFeito: 'Facial apagada. Nos eventos, você entra pelo QR do ingresso.',
  apagarErro: 'Não conseguimos apagar a sua facial agora. Tente de novo em alguns minutos.',

  // depois do cadastro pelo perfil
  voltarParaConta: 'Voltar para a minha conta',
} as const;
