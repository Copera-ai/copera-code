/** The Copera CLI account text the Plugins page shows; the browser resolves it in its active language. */

/** English dictionary and key source. */
export const en = {
  'section.title': 'Copera CLI account',
  'status.checking': 'Checking connection',
  'status.disconnected': 'Not connected',
  'status.connected': 'Connected',
  'step.authorizing': 'Waiting for a saved token',
  'step.connecting': 'Connecting',
  'detail.signed-out': 'Connect the Copera CLI so the agent can work with your Copera documents, Designs, Drive, boards, channels, agenda, and inbox.',
  'detail.connected': 'The agent can use Copera in conversations.',
  'detail.authorizing': 'Create a token on the Copera page, then run "{program}" auth login --token in a terminal and paste it there. This section updates when the token is saved.',
  hint: 'The token is shared with the copera command in your terminal.',
  failed: 'No token was saved. Try again.',
  'action.connect': 'Connect Copera CLI',
  'action.open': 'Open Copera page',
  'action.cancel': 'Cancel',
  'action.check': 'Check again',
  'badge.connected': 'Connected',
  'badge.disconnected': 'Not connected',
  'badge.connecting': 'Connecting',
  'activation.title': 'Connect the Copera CLI',
  'activation.body': 'The Copera CLI plugin is on. Connect it to use your Copera workspace in conversations.',
  'notice.connected': 'Copera CLI connected',
}

/** Every key of the Copera CLI text. */
export type CoperaTextKey = keyof typeof en

/** Brazilian Portuguese dictionary. */
export const pt: Record<CoperaTextKey, string> = {
  'section.title': 'Conta do Copera CLI',
  'status.checking': 'Verificando a conexão',
  'status.disconnected': 'Não conectado',
  'status.connected': 'Conectado',
  'step.authorizing': 'Aguardando um token salvo',
  'step.connecting': 'Conectando',
  'detail.signed-out': 'Conecte o Copera CLI para que o agente trabalhe com seus documentos, Designs, Drive, quadros, canais, agenda e caixa de entrada do Copera.',
  'detail.connected': 'O agente pode usar o Copera nas conversas.',
  'detail.authorizing': 'Crie um token na página do Copera, depois execute "{program}" auth login --token em um terminal e cole-o lá. Esta seção é atualizada quando o token for salvo.',
  hint: 'O token é compartilhado com o comando copera do seu terminal.',
  failed: 'Nenhum token foi salvo. Tente novamente.',
  'action.connect': 'Conectar Copera CLI',
  'action.open': 'Abrir página do Copera',
  'action.cancel': 'Cancelar',
  'action.check': 'Verificar novamente',
  'badge.connected': 'Conectado',
  'badge.disconnected': 'Não conectado',
  'badge.connecting': 'Conectando',
  'activation.title': 'Conectar o Copera CLI',
  'activation.body': 'O plugin Copera CLI está ativo. Conecte-o para usar seu workspace do Copera nas conversas.',
  'notice.connected': 'Copera CLI conectado',
}

/** Dictionaries in the languages the Copera Code locale catalog offers. */
export const dictionaries = { en, pt }
