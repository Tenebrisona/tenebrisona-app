/** `/diagnose`: a menu of places, a menu of symptoms, and what to try. What it says is in docs/guide/ and in the README of the Foundry module. */
import { ComponentType } from 'discord-api-types/v10'
import { APP_URL, button, COLORS, EPHEMERAL, linkButton, row, say, siteUrl } from './theme.mjs'

const guide = (path) => ({ en: `${APP_URL}/blob/main/${path}.md`, pt: `${APP_URL}/blob/main/${path}.pt-BR.md` })
const DISCORD_GUIDE = guide('docs/guide/online-table')
const FOUNDRY_GUIDE = guide('integrations/foundry-tenebrisona/README')

export const TOPICS = Object.freeze({
  discord: {
    name: { en: 'Stereo bot in Discord', pt: 'Bot estéreo no Discord' }, guide: DISCORD_GUIDE,
    symptoms: {
      encryption: {
        name: { en: 'It drops with code 4017 or an encryption error', pt: 'Cai com o código 4017 ou erro de cifra' },
        steps: {
          en: ['Discord only accepts voice with end-to-end encryption (DAVE), and closes with 4017 without it.', 'Update Tenebrisona: the encryption comes inside the app.', 'Join the channel again in **Settings > Direct stream to Discord**.', 'If it goes on, open a post in **#bug-reports** with the version and the message on the screen. Never paste the token.'],
          pt: ['O Discord só aceita voz com criptografia de ponta a ponta (DAVE), e fecha com 4017 sem ela.', 'Atualize o Tenebrisona: a criptografia vem dentro do app.', 'Entre no canal de novo em **Configurações > Transmissão direta no Discord**.', 'Se continuar, abra uma postagem em **#bug-reports** com a versão e a mensagem da tela. Nunca cole o token.']
        }
      },
      permission: {
        name: { en: 'It does not join, or the channel says “no permission”', pt: 'Não entra, ou o canal diz “sem permissão”' },
        steps: {
          en: ['In the voice channel, give the bot **View Channel**, **Connect** and **Speak**.', 'On a stage, a moderator must invite it to speak.', 'If the permissions are right, a firewall may be blocking the voice of Discord (UDP). Try another network.', 'As a last step, use **Copy invite link** and invite the bot again.'],
          pt: ['No canal de voz, dê ao bot **Ver canal**, **Conectar** e **Falar**.', 'Num palco, um moderador precisa convidá-lo a falar.', 'Se as permissões estão certas, um firewall pode estar bloqueando a voz do Discord (UDP). Teste outra rede.', 'Por fim, use **Copiar link de convite** e convide o bot de novo.']
        }
      },
      echo: {
        name: { en: 'I hear everything twice', pt: 'Ouço tudo em dobro' },
        steps: {
          en: ['Turn on **Silence the table on this computer during the stream**.', 'Or set the bot to 0% just for you, and hear the app without delay.', 'If you send your modulated voice through the bot, mute your microphone in Discord.'],
          pt: ['Ligue **Silenciar a mesa neste computador durante a transmissão**.', 'Ou deixe o bot em 0% só para você, e ouça o app sem atraso.', 'Se você manda a voz modulada pelo bot, silencie o seu microfone no Discord.']
        }
      }
    }
  },
  foundry: {
    name: { en: 'Foundry VTT', pt: 'Foundry VTT' }, guide: FOUNDRY_GUIDE,
    symptoms: {
      connection: {
        name: { en: 'The module does not connect', pt: 'O módulo não conecta' },
        steps: {
          en: ['The bridge only answers on `127.0.0.1`: the browser of the Keeper must be on the same computer as Tenebrisona.', 'Turn on **Settings > VTT Integration > local bridge**, copy the token again and paste it in the settings of the module.', 'In the module, check **Connect to Tenebrisona**.', 'If the app says that the module is old, export it again over the folder and restart Foundry.'],
          pt: ['A ponte só atende em `127.0.0.1`: o navegador do Guardião precisa estar no mesmo computador do Tenebrisona.', 'Ligue **Configurações > Integração VTT > ponte local**, copie o token de novo e cole nos ajustes do módulo.', 'No módulo, marque **Conectar ao Tenebrisona**.', 'Se o app disser que o módulo é antigo, exporte de novo por cima da pasta e reinicie o Foundry.']
        }
      },
      address: {
        name: { en: 'The browser blocks it (https or 192.168…)', pt: 'O navegador bloqueia (https ou 192.168…)' },
        steps: {
          en: ['Best: open Foundry in its own app or at `http://localhost:30000`.', 'At `http://192.168…`, Chrome refuses without asking. On the computer of the Keeper, use `localhost`.', 'On https (The Forge, your own server), Chrome and Edge ask for access to apps on this device: allow it.', 'Safari does not open the bridge from an https page. Use Chrome or Edge.'],
          pt: ['O melhor: abra o Foundry no aplicativo dele ou em `http://localhost:30000`.', 'Em `http://192.168…`, o Chrome nega sem perguntar. No computador do Guardião, use `localhost`.', 'Em https (The Forge, servidor próprio), o Chrome e o Edge pedem acesso a apps deste dispositivo: aceite.', 'O Safari não abre a ponte a partir de uma página https. Use Chrome ou Edge.']
        }
      },
      whispers: {
        name: { en: 'A player does not hear the private sounds', pt: 'Um jogador não ouve os sons privados' },
        steps: {
          en: ['The player must **click once on the Foundry page** after opening it: before that, the browser plays nothing.', 'They need the **Owner** permission on the actor.', 'Check **Volume of the whispers** in their settings of the module.', 'Files of more than 8 MB are not sent.'],
          pt: ['O jogador precisa **clicar uma vez na página do Foundry** depois de abri-la: antes disso, o navegador não toca nada.', 'Ele precisa da permissão **Dono** no ator.', 'Confira o **Volume dos sussurros** nos ajustes do módulo dele.', 'Arquivos de mais de 8 MB não são enviados.']
        }
      }
    }
  },
  phones: {
    name: { en: 'Table Headphones (QR code)', pt: 'Fones da Mesa (QR Code)' }, guide: { en: siteUrl('/docs/table-headphones/'), pt: siteUrl('/docs/table-headphones/', true) },
    symptoms: {
      page: {
        name: { en: 'The page does not open on the phone', pt: 'A página não abre no celular' },
        steps: {
          en: ['The phone and the computer must be on the **same Wi-Fi**. Turn off mobile data to test.', 'Networks for guests often keep devices apart. Use the main one.', 'In Windows Firewall, allow Tenebrisona on **private** networks, and check that this Wi-Fi is marked as private.', 'A VPN on either device can also be in the way.'],
          pt: ['O celular e o computador precisam estar no **mesmo Wi-Fi**. Desligue os dados móveis para testar.', 'Redes de convidados costumam isolar os aparelhos. Use a principal.', 'No Firewall do Windows, permita o Tenebrisona em redes **privadas**, e confira se este Wi-Fi está marcado como privado.', 'Uma VPN em qualquer um dos dois também pode atrapalhar.']
        }
      },
      silence: {
        name: { en: 'It is connected, but nothing plays', pt: 'Está conectado, mas não toca' },
        steps: {
          en: ['The player must tap the page once, and then you use **Test phone**.', 'Turn up the media volume of the phone and the volume at the foot of the page.', 'On older iPhones the sound stops with the screen: keep it on.', 'A whisper with nobody listening does not play at the table, so as not to give away the secret.'],
          pt: ['O jogador precisa tocar na página uma vez. Depois, use **Testar fone**.', 'Aumente o volume de mídia do celular e o volume no pé da página.', 'Em iPhones mais antigos o som para junto com a tela: deixe-a acesa.', 'Um sussurro sem ninguém ouvindo não toca na mesa, para não entregar o segredo.']
        }
      }
    }
  },
  windows: {
    name: { en: 'Installing on Windows', pt: 'Instalar no Windows' }, guide: { en: siteUrl('/download/'), pt: siteUrl('/download/', true) },
    symptoms: {
      smartscreen: {
        name: { en: 'SmartScreen warns about an unknown publisher', pt: 'O SmartScreen avisa sobre editor desconhecido' },
        steps: {
          en: ['It is expected: the installer is not signed, because a certificate costs money.', 'First, check the file with `SHA256SUMS.txt` (the other item of this menu).', 'If it matches, use **More info > Run anyway**.'],
          pt: ['É esperado: o instalador não tem assinatura, porque um certificado custa dinheiro.', 'Antes, confira o arquivo com o `SHA256SUMS.txt` (o outro item deste menu).', 'Se bater, use **Mais informações > Executar assim mesmo**.']
        }
      },
      checksum: {
        name: { en: 'How do I check the SHA256SUMS.txt?', pt: 'Como confiro o SHA256SUMS.txt?' },
        steps: {
          en: ['Download `SHA256SUMS.txt` from the same release.', 'In PowerShell, in the folder of the file: `Get-FileHash .\\Tenebrisona*.exe`', 'Compare the **Hash** with the line that has the name of your file. Capital letters do not matter.', 'If they differ, delete the file and download it again from GitHub. If they still differ, do not open it, and tell us.'],
          pt: ['Baixe o `SHA256SUMS.txt` da mesma release.', 'No PowerShell, na pasta do arquivo: `Get-FileHash .\\Tenebrisona*.exe`', 'Compare o **Hash** com a linha que tem o nome do seu arquivo. Maiúsculas não importam.', 'Se for diferente, apague e baixe de novo do GitHub. Se continuar diferente, não abra, e nos avise.']
        }
      }
    }
  }
})

const select = (customId, placeholder, options) => row({ type: ComponentType.StringSelect, custom_id: customId, placeholder, options })
const optionsOf = (locale, items) => Object.entries(items).map(([value, { name }]) => ({ label: say(locale, name), value }))

export const buildStart = (locale) => ({
  flags: EPHEMERAL,
  embeds: [{
    title: say(locale, { en: 'What went quiet?', pt: 'O que ficou mudo?' }),
    description: say(locale, { en: 'Choose where the problem is. Only you see this.', pt: 'Escolha onde está o problema. Só você vê isto.' }),
    color: COLORS.BRASS
  }],
  components: [select('diagnose:topic', say(locale, { en: 'Where is it?', pt: 'Onde está?' }), optionsOf(locale, TOPICS))]
})

const backButton = (locale) => button(say(locale, { en: 'Back to the start', pt: 'Voltar ao início' }), 'diagnose:start')

export function buildTopic(locale, id) {
  const topic = TOPICS[id]
  return {
    embeds: [{ title: say(locale, topic.name), description: say(locale, { en: 'What happens?', pt: 'O que acontece?' }), color: COLORS.BRASS }],
    components: [select(`diagnose:symptom:${id}`, say(locale, { en: 'Choose the symptom', pt: 'Escolha o sintoma' }), optionsOf(locale, topic.symptoms)), row(backButton(locale))]
  }
}

export function buildAdvice(locale, id, symptomId) {
  const topic = TOPICS[id]
  const symptom = topic.symptoms[symptomId]
  return {
    embeds: [{
      title: say(locale, symptom.name),
      description: say(locale, symptom.steps).map((step, i) => `${i + 1}. ${step}`).join('\n'),
      color: COLORS.LAMP,
      footer: { text: say(locale, { en: 'Still nothing? Open a post in #help-and-support, in the Tenebrisona server, and say what you already tried.', pt: 'Nada ainda? Abra uma postagem em #help-and-support, no servidor do Tenebrisona, e conte o que já tentou.' }) }
    }],
    components: [
      select(`diagnose:symptom:${id}`, say(locale, { en: 'Another symptom', pt: 'Outro sintoma' }), optionsOf(locale, topic.symptoms)),
      row(backButton(locale), linkButton(say(locale, { en: 'Read the guide', pt: 'Ler o guia' }), say(locale, topic.guide)))
    ]
  }
}

/** Words of a title, in the two languages, and the page that answers them. The first that fits wins. */
const CLUES = [
  [/4017|\bdave\b|encrypt|criptograf|cifra/i, 'discord', 'encryption'],
  [/smart ?screen|unknown publisher|editor desconhecido/i, 'windows', 'smartscreen'],
  [/sha-?256|checksum/i, 'windows', 'checksum'],
  [/\becho|\beco\b|twice|dobro|duplicad/i, 'discord', 'echo'],
  [/foundry.*(whisper|private|sussurr|privad)|(whisper|sussurr).*foundry/i, 'foundry', 'whispers'],
  [/192\.168|the forge|mixed content/i, 'foundry', 'address'],
  [/foundry/i, 'foundry', 'connection'],
  [/(phone|celular|qr ?code|headphone|fones? da mesa).*(silen|sound|som\b|hear|ouv|mud[oa])/i, 'phones', 'silence'],
  [/\bphones?\b|celular|qr ?code|fones? da mesa/i, 'phones', 'page'],
  [/discord.*(join|entra|permiss)|(join|entra|permiss).*discord/i, 'discord', 'permission']
]

/** What a title seems to be about, or null. */
export function guess(title) {
  const [, topic, symptom] = CLUES.find(([pattern]) => pattern.test(title ?? '')) ?? []
  if (!topic) return null
  const { name } = TOPICS[topic].symptoms[symptom]
  return { name, button: button('See what to try · Ver o que tentar', `diagnose:open:${topic}:${symptom}`, 1) }
}

function step({ interaction, args: [stage, topic, symptom], respond, locale }) {
  // This button is on a message that everybody reads
  if (stage === 'open' && TOPICS[topic]?.symptoms[symptom]) return respond.reply({ flags: EPHEMERAL, ...buildAdvice(locale, topic, symptom) })
  const value = interaction.data.values?.[0]
  if (stage === 'topic' && TOPICS[value]) return respond.update(buildTopic(locale, value))
  if (stage === 'symptom' && TOPICS[topic]?.symptoms[value]) return respond.update(buildAdvice(locale, topic, value))
  const { embeds, components } = buildStart(locale)
  return respond.update({ embeds, components })
}

export const diagnose = {
  commands: [{ name: 'diagnose', description: 'Find out why the table went quiet, step by step', description_localizations: { 'pt-BR': 'Descubra por que a mesa ficou muda, passo a passo' } }],
  onCommand: { diagnose: ({ respond, locale }) => respond.reply(buildStart(locale)) },
  onComponent: { diagnose: step }
}
