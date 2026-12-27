/**
 * `/phobia` and `/mania`. The lists are ours, with common words for each fear, and are not Tables IX and X of the
 * Keeper Rulebook, which belong to Chaosium: the bot also rolls the 1D100 for whoever has the book open.
 */
import { chance, rollDie } from './dice.mjs'
import { ambienceField } from './madness.mjs'
import { COLORS, say } from './theme.mjs'

/** How each kind of fear or compulsion sounds at the table. */
export const THEMES = Object.freeze({
  dark: { level: 1, acoustics: 'crypt', path: 'orbit', vacuum: { en: 'when the last light goes out', pt: 'quando a última luz se apaga' } },
  water: { level: 2, acoustics: 'rlyeh', path: 'overhead', vacuum: { en: 'as the head goes under', pt: 'quando a cabeça afunda' } },
  closed: { level: 2, acoustics: 'door', path: 'corners', vacuum: { en: 'when the door shuts', pt: 'quando a porta se fecha' } },
  open: { level: 1, acoustics: 'original', path: 'retreat', vacuum: { en: 'when they look up, and nothing holds them down', pt: 'quando olham para cima, e nada os segura no chão' } },
  creature: { level: 2, acoustics: 'original', path: 'stalk_nape', vacuum: { en: 'when something small stops moving', pt: 'quando algo pequeno para de se mexer' } },
  people: { level: 1, acoustics: 'door', path: 'orbit', vacuum: { en: 'when everybody stops talking at once', pt: 'quando todos se calam ao mesmo tempo' } },
  body: { level: 2, acoustics: 'rlyeh', path: 'off', vacuum: { en: 'when they look at their own hands', pt: 'quando olham para as próprias mãos' } },
  death: { level: 2, acoustics: 'crypt', path: 'overhead', vacuum: { en: 'when the lid moves', pt: 'quando a tampa se mexe' } },
  noise: { level: 3, acoustics: 'gramophone', path: 'corners', vacuum: { en: 'right after the loudest moment', pt: 'logo depois do momento mais alto' } },
  machine: { level: 2, acoustics: 'telephone', path: 'pass_behind', vacuum: { en: 'when the line goes dead', pt: 'quando a linha cai' } },
  fire: { level: 3, acoustics: 'original', path: 'corners', vacuum: { en: 'when the match is struck', pt: 'quando o fósforo é riscado' } },
  ritual: { level: 1, acoustics: 'gramophone', path: 'orbit', vacuum: { en: 'when the count goes wrong', pt: 'quando a conta dá errado' } },
  words: { level: 1, acoustics: 'telephone', path: 'stalk_nape', vacuum: { en: 'before the word that must not be said', pt: 'antes da palavra que não se pode dizer' } },
  glory: { level: 2, acoustics: 'crypt', path: 'overhead', vacuum: { en: 'when nobody kneels', pt: 'quando ninguém se ajoelha' } }
})

const list = (rows) => Object.freeze(rows.map(([enName, ptName, en, pt, theme]) => ({ name: { en: enName, pt: ptName }, about: { en, pt }, theme })))

export const PHOBIAS = list([
  ['Nyctophobia', 'Nictofobia', 'the night and the dark', 'a noite e o escuro', 'dark'],
  ['Selenophobia', 'Selenofobia', 'the moon', 'a lua', 'dark'],
  ['Somniphobia', 'Somnifobia', 'falling asleep', 'adormecer', 'dark'],
  ['Homichlophobia', 'Homiclofobia', 'fog', 'neblina', 'dark'],
  ['Thalassophobia', 'Talassofobia', 'the sea', 'o mar', 'water'],
  ['Ichthyophobia', 'Ictiofobia', 'fish', 'peixes', 'water'],
  ['Bathophobia', 'Batofobia', 'depths', 'profundezas', 'water'],
  ['Claustrophobia', 'Claustrofobia', 'tight places', 'lugares apertados', 'closed'],
  ['Taphophobia', 'Tafofobia', 'being buried alive', 'ser enterrado vivo', 'closed'],
  ['Siderodromophobia', 'Siderodromofobia', 'trains', 'trens', 'closed'],
  ['Acrophobia', 'Acrofobia', 'heights', 'altura', 'open'],
  ['Agoraphobia', 'Agorafobia', 'open or crowded places with no way out', 'lugares abertos ou cheios, sem saída fácil', 'open'],
  ['Astrophobia', 'Astrofobia', 'the stars and what is between them', 'as estrelas e o que há entre elas', 'open'],
  ['Dendrophobia', 'Dendrofobia', 'trees', 'árvores', 'open'],
  ['Cryophobia', 'Criofobia', 'cold and ice', 'frio e gelo', 'open'],
  ['Arachnophobia', 'Aracnofobia', 'spiders', 'aranhas', 'creature'],
  ['Ophidiophobia', 'Ofidiofobia', 'snakes', 'serpentes', 'creature'],
  ['Musophobia', 'Musofobia', 'rats and mice', 'ratos e camundongos', 'creature'],
  ['Chiroptophobia', 'Quiropterofobia', 'bats', 'morcegos', 'creature'],
  ['Cynophobia', 'Cinofobia', 'dogs', 'cães', 'creature'],
  ['Ornithophobia', 'Ornitofobia', 'birds', 'pássaros', 'creature'],
  ['Entomophobia', 'Entomofobia', 'insects', 'insetos', 'creature'],
  ['Scopophobia', 'Escopofobia', 'being watched', 'ser observado', 'people'],
  ['Xenophobia', 'Xenofobia', 'strangers', 'desconhecidos', 'people'],
  ['Ochlophobia', 'Oclofobia', 'crowds', 'multidões', 'people'],
  ['Autophobia', 'Autofobia', 'being alone', 'ficar só', 'people'],
  ['Coulrophobia', 'Coulrofobia', 'clowns', 'palhaços', 'people'],
  ['Automatonophobia', 'Automatonofobia', 'figures that imitate people', 'figuras que imitam gente', 'people'],
  ['Hemophobia', 'Hemofobia', 'blood', 'sangue', 'body'],
  ['Mysophobia', 'Misofobia', 'dirt and germs', 'sujeira e germes', 'body'],
  ['Iatrophobia', 'Iatrofobia', 'doctors', 'médicos', 'body'],
  ['Catoptrophobia', 'Catoptrofobia', 'mirrors', 'espelhos', 'body'],
  ['Necrophobia', 'Necrofobia', 'corpses', 'cadáveres', 'death'],
  ['Coimetrophobia', 'Coimetrofobia', 'cemeteries', 'cemitérios', 'death'],
  ['Phasmophobia', 'Fasmofobia', 'ghosts', 'fantasmas', 'death'],
  ['Phonophobia', 'Fonofobia', 'loud sounds', 'sons altos', 'noise'],
  ['Astraphobia', 'Astrafobia', 'thunder and lightning', 'trovões e relâmpagos', 'noise'],
  ['Melophobia', 'Melofobia', 'music', 'música', 'noise'],
  ['Telephonophobia', 'Telefonofobia', 'answering the telephone', 'atender o telefone', 'machine'],
  ['Mechanophobia', 'Mecanofobia', 'machines', 'máquinas', 'machine'],
  ['Pyrophobia', 'Pirofobia', 'fire', 'fogo', 'fire'],
  ['Bibliophobia', 'Bibliofobia', 'books, and what they might say', 'livros, e o que podem dizer', 'words']
])

export const MANIAS = list([
  ['Arithmomania', 'Aritmomania', 'counting everything', 'contar tudo', 'ritual'],
  ['Ablutomania', 'Ablutomania', 'washing, again and again', 'se lavar, de novo e de novo', 'ritual'],
  ['Syllogomania', 'Silogomania', 'keeping every object found', 'guardar cada objeto encontrado', 'ritual'],
  ['Kleptomania', 'Cleptomania', 'stealing things that are of no use', 'furtar coisas sem serventia', 'ritual'],
  ['Oniomania', 'Oniomania', 'buying', 'comprar', 'ritual'],
  ['Doromania', 'Doromania', 'giving presents', 'dar presentes', 'ritual'],
  ['Monomania', 'Monomania', 'one single idea', 'uma única ideia', 'ritual'],
  ['Graphomania', 'Grafomania', 'writing everything down', 'escrever tudo', 'words'],
  ['Bibliomania', 'Bibliomania', 'having books, not always reading them', 'possuir livros, nem sempre lê-los', 'words'],
  ['Onomatomania', 'Onomatomania', 'a word that comes back all the time', 'uma palavra que volta o tempo todo', 'words'],
  ['Mythomania', 'Mitomania', 'lying without need', 'mentir sem necessidade', 'words'],
  ['Logomania', 'Logomania', 'talking without pause', 'falar sem parar', 'words'],
  ['Megalomania', 'Megalomania', 'one’s own greatness', 'a própria grandeza', 'glory'],
  ['Theomania', 'Teomania', 'being a god, or the chosen of one', 'ser um deus, ou o escolhido de um', 'glory'],
  ['Demonomania', 'Demonomania', 'having something inside', 'ter algo dentro de si', 'glory'],
  ['Entheomania', 'Enteomania', 'devotion without limits', 'a devoção sem limites', 'glory'],
  ['Pyromania', 'Piromania', 'setting fires', 'atear fogo', 'fire'],
  ['Hydromania', 'Hidromania', 'water', 'água', 'water'],
  ['Dromomania', 'Dromomania', 'walking away without a destination', 'sair andando sem destino', 'open'],
  ['Agromania', 'Agromania', 'being out in the open', 'estar em campo aberto', 'open'],
  ['Anthomania', 'Antomania', 'flowers', 'flores', 'open'],
  ['Nyctomania', 'Nictomania', 'the night', 'a noite', 'dark'],
  ['Necromania', 'Necromania', 'death and the dead', 'a morte e os mortos', 'death'],
  ['Melomania', 'Melomania', 'music', 'música', 'noise'],
  ['Choreomania', 'Coreomania', 'dancing until the body gives up', 'dançar até o corpo ceder', 'noise'],
  ['Trichotillomania', 'Tricotilomania', 'pulling out one’s hair', 'arrancar os cabelos', 'body'],
  ['Dipsomania', 'Dipsomania', 'drinking', 'beber', 'body'],
  ['Phagomania', 'Fagomania', 'eating', 'comer', 'body'],
  ['Zoomania', 'Zoomania', 'animals', 'animais', 'creature'],
  ['Ailuromania', 'Ailuromania', 'cats', 'gatos', 'creature'],
  ['Xenomania', 'Xenomania', 'everything that comes from far away', 'tudo o que vem de longe', 'people'],
  ['Mechanomania', 'Mecanomania', 'machines and how they work', 'máquinas e o seu funcionamento', 'machine']
])

export const draw = (items, random = chance) => items[rollDie(items.length, random) - 1]

const buildAffliction = (locale, { item, number, prefix, table }) => ({
  embeds: [{
    title: say(locale, item.name),
    description: `${say(locale, prefix)} **${say(locale, item.about)}**.`,
    fields: [
      ambienceField(locale, THEMES[item.theme]),
      {
        name: say(locale, { en: 'With the book open', pt: 'Com o livro aberto' }),
        value: say(locale, { en: `Your 1D100 is **${number}**: use it on Table ${table}, if you prefer the list of the book.`, pt: `O seu 1D100 deu **${number}**: use na Tabela ${table}, se preferir a lista do livro.` })
      }
    ],
    color: COLORS.LIVE_CRIMSON,
    footer: { text: say(locale, { en: 'This one comes from the list of the Archivist, not from the book.', pt: 'Esta vem da lista do Arquivista, não do livro.' }) }
  }]
})

export const buildPhobia = (locale, item, number) => buildAffliction(locale, { item, number, table: 'IX', prefix: { en: 'Fear of', pt: 'Medo:' } })
export const buildMania = (locale, item, number) => buildAffliction(locale, { item, number, table: 'X', prefix: { en: 'A compulsion for', pt: 'Compulsão:' } })

export const afflictions = {
  commands: [
    { name: 'phobia', description: 'Draw a phobia, with the sound that goes with it', description_localizations: { 'pt-BR': 'Sorteia uma fobia, com o som que combina com ela' } },
    { name: 'mania', description: 'Draw a mania, with the sound that goes with it', description_localizations: { 'pt-BR': 'Sorteia uma mania, com o som que combina com ela' } }
  ],
  onCommand: {
    phobia: ({ respond, locale, random }) => respond.reply(buildPhobia(locale, draw(PHOBIAS, random), rollDie(100, random))),
    mania: ({ respond, locale, random }) => respond.reply(buildMania(locale, draw(MANIAS, random), rollDie(100, random)))
  }
}
