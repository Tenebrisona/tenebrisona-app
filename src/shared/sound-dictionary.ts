/**
 * The words that name what is heard, in Portuguese without accents and in English, both in lowercase and singular.
 * A term may have more than one word. `visual` is what to look for in an image: what makes the noise and not the noise.
 * Without it, the word describes another one, such as "rangendo". The first line of a repeated word is its best translation.
 */
export const SOUND_TERMS: readonly (readonly [pt: string, en: string, visual?: string])[] = [
  // Doors, houses and objects
  ['porta', 'door', 'old wooden door'], ['portao', 'gate', 'old iron gate'], ['macaneta', 'doorknob', 'old doorknob'],
  ['fechadura', 'lock', 'antique lock'], ['chave', 'key', 'antique keys'], ['dobradica', 'hinge', 'rusty door hinge'],
  ['janela', 'window', 'old window night'], ['escada', 'stairs', 'dark staircase'], ['escadaria', 'staircase', 'dark staircase'],
  ['assoalho', 'floorboard', 'old wooden floor'], ['piso', 'floor', 'old wooden floor'], ['corredor', 'corridor', 'dark corridor'],
  ['casa', 'house', 'haunted house'], ['mansao', 'mansion', 'old mansion'], ['porao', 'basement', 'dark basement'], ['sotao', 'attic', 'dark attic'],
  ['quarto', 'room', 'abandoned room'], ['cozinha', 'kitchen', 'old kitchen'], ['elevador', 'elevator', 'vintage elevator'],
  ['lareira', 'fireplace', 'fireplace fire'], ['relogio', 'clock', 'antique clock'], ['despertador', 'alarm clock', 'vintage alarm clock'],
  ['telefone', 'telephone', 'vintage telephone'], ['radio', 'radio', 'vintage radio'], ['gramofone', 'gramophone', 'gramophone'],
  ['vitrola', 'phonograph', 'vintage phonograph'], ['livro', 'book', 'old books candle'], ['papel', 'paper', 'old paper'],
  ['pagina', 'page', 'old book pages'], ['carta', 'letter', 'old letter'], ['vidro', 'glass', 'broken glass'], ['espelho', 'mirror', 'antique mirror'],
  ['garrafa', 'bottle', 'old bottles'], ['corrente', 'chain', 'rusty chains'], ['corda', 'rope', 'old rope'], ['caixa', 'box', 'old wooden box'],
  ['bau', 'chest', 'old wooden chest'], ['moeda', 'coin', 'old coins'], ['vela', 'candle', 'candle dark'], ['fosforo', 'match', 'lit match dark'],
  ['lanterna', 'lantern', 'old lantern'], ['lampada', 'lamp', 'light bulb dark'], ['movel', 'furniture', 'antique furniture'],
  ['cadeira', 'chair', 'old wooden chair'], ['cama', 'bed', 'old iron bed'], ['madeira', 'wood', 'old wood'], ['metal', 'metal', 'rusty metal'],
  ['pedra', 'stone', 'stone wall dark'], ['brinquedo', 'toy', 'creepy old toy'], ['boneca', 'doll', 'creepy old doll'],
  ['maquina de escrever', 'typewriter', 'vintage typewriter'], ['caixa de musica', 'music box', 'antique music box'], ['tesoura', 'scissors', 'old scissors'],
  ['tecido', 'cloth', 'dark fabric'], ['cortina', 'curtain', 'dark curtains'],
  // Bodies and voices
  ['passo', 'footstep', 'footsteps dark'], ['passos', 'footsteps', 'footsteps dark'], ['bota', 'boot', 'old leather boots'],
  ['sussurro', 'whisper', 'shadow'], ['murmurio', 'murmur', 'shadow'], ['grito', 'scream', 'horror painting'], ['berro', 'yell', 'horror painting'],
  ['gemido', 'moan', 'ghost'], ['choro', 'crying', 'weeping statue'], ['soluco', 'sob', 'weeping statue'], ['risada', 'laughter', 'creepy mask'],
  ['riso', 'laugh', 'creepy mask'], ['gargalhada', 'laughter', 'creepy mask'], ['suspiro', 'sigh', 'foggy window'],
  ['respiracao', 'breathing', 'foggy window'], ['respiro', 'breath', 'foggy window'], ['ofegante', 'panting'], ['tosse', 'cough', 'sick portrait'],
  ['coracao', 'heart', 'anatomical heart'], ['batimento', 'heartbeat', 'anatomical heart'], ['voz', 'voice', 'silhouette dark'],
  ['fala', 'speech', 'silhouette dark'], ['conversa', 'conversation', 'people vintage cafe'], ['multidao', 'crowd', 'vintage crowd'],
  ['crianca', 'child', 'vintage child portrait'], ['bebe', 'baby', 'vintage baby carriage'], ['mulher', 'woman', 'vintage woman portrait'],
  ['homem', 'man', 'vintage man portrait'], ['sangue', 'blood', 'dark red liquid'], ['osso', 'bone', 'old bones'], ['cranio', 'skull', 'skull candle'],
  ['carne', 'flesh', 'raw meat dark'], ['corpo', 'body', 'silhouette dark'], ['mao', 'hand', 'hand shadow'], ['olho', 'eye', 'eye close up'],
  ['aplauso', 'applause', 'vintage theater audience'],
  // Weather and nature
  ['chuva', 'rain', 'heavy rain'], ['garoa', 'drizzle', 'rain window'], ['tempestade', 'storm', 'storm clouds'], ['temporal', 'storm', 'storm clouds'],
  ['tormenta', 'storm', 'storm at sea'], ['trovao', 'thunder', 'lightning storm'], ['trovoada', 'thunderstorm', 'lightning storm'],
  ['relampago', 'lightning', 'lightning storm'], ['raio', 'lightning', 'lightning storm'], ['vento', 'wind', 'windy landscape'],
  ['ventania', 'gale', 'windy landscape'], ['neve', 'snow', 'snow forest night'], ['nevasca', 'blizzard', 'blizzard'], ['gelo', 'ice', 'ice cave'],
  ['granizo', 'hail', 'hail storm'], ['nevoa', 'mist', 'foggy forest'], ['neblina', 'fog', 'foggy forest'], ['nevoeiro', 'fog', 'foggy harbor'],
  ['fogo', 'fire', 'fire flames'], ['chama', 'flame', 'fire flames'], ['fogueira', 'campfire', 'campfire night'], ['incendio', 'blaze', 'burning building'],
  ['fumaca', 'smoke', 'smoke dark'], ['agua', 'water', 'dark water'], ['gota', 'drop', 'water drops'], ['goteira', 'dripping', 'cave water drops'],
  ['pingo', 'drip', 'water drops'], ['mar', 'sea', 'dark sea'], ['oceano', 'ocean', 'dark ocean'], ['onda', 'wave', 'stormy sea waves'],
  ['praia', 'beach', 'foggy beach'], ['rio', 'river', 'dark river'], ['lago', 'lake', 'foggy lake'], ['cachoeira', 'waterfall', 'waterfall'],
  ['pantano', 'swamp', 'foggy swamp'], ['floresta', 'forest', 'dark forest'], ['mata', 'woods', 'dark woods'], ['bosque', 'woods', 'dark woods'],
  ['selva', 'jungle', 'dense jungle'], ['arvore', 'tree', 'dead tree'], ['folha', 'leaf', 'autumn leaves'], ['galho', 'branch', 'bare branches'],
  ['montanha', 'mountain', 'misty mountains'], ['deserto', 'desert', 'desert night'], ['caverna', 'cave', 'dark cave'], ['terremoto', 'earthquake', 'earthquake ruins'],
  ['noite', 'night', 'night moon'], ['lua', 'moon', 'full moon'], ['estrela', 'star', 'starry night'], ['terra', 'earth', 'dark soil'], ['lama', 'mud', 'mud footprints'],
  // Animals and creatures
  ['lobo', 'wolf', 'wolf night'], ['uivo', 'howl', 'wolf howling'], ['cachorro', 'dog', 'black dog'], ['cao', 'dog', 'black dog'], ['latido', 'bark', 'black dog'],
  ['rosnado', 'growl', 'wolf teeth'], ['rugido', 'roar', 'monster'], ['gato', 'cat', 'black cat'], ['rato', 'rat', 'rat dark'], ['corvo', 'crow', 'crow'],
  ['coruja', 'owl', 'owl night'], ['passaro', 'bird', 'birds dead tree'], ['ave', 'bird', 'birds dead tree'], ['gaivota', 'seagull', 'seagulls stormy sea'],
  ['morcego', 'bat', 'bats night'], ['cavalo', 'horse', 'black horse'], ['galope', 'gallop', 'galloping horse'], ['inseto', 'insect', 'insect macro'],
  ['mosca', 'fly', 'fly macro'], ['abelha', 'bee', 'bee swarm'], ['grilo', 'cricket', 'night field'], ['aranha', 'spider', 'spider web'], ['cobra', 'snake', 'snake'],
  ['sapo', 'frog', 'swamp frog'], ['tentaculo', 'tentacle', 'octopus tentacles'], ['monstro', 'monster', 'monster engraving'], ['criatura', 'creature', 'monster engraving'],
  ['fantasma', 'ghost', 'ghost'], ['demonio', 'demon', 'demon painting'], ['zumbi', 'zombie', 'cemetery hand'], ['bruxa', 'witch', 'witch painting'],
  // Places
  ['igreja', 'church', 'old church interior'], ['catedral', 'cathedral', 'gothic cathedral'], ['capela', 'chapel', 'abandoned chapel'],
  ['mosteiro', 'monastery', 'old monastery'], ['templo', 'temple', 'ancient temple'], ['altar', 'altar', 'dark altar'],
  ['cemiterio', 'cemetery', 'old cemetery'], ['tumulo', 'grave', 'old gravestone'], ['tumba', 'tomb', 'ancient tomb'], ['cripta', 'crypt', 'crypt'],
  ['caixao', 'coffin', 'old coffin'], ['biblioteca', 'library', 'old library'], ['museu', 'museum', 'old museum hall'], ['hospital', 'hospital', 'abandoned hospital'],
  ['hospicio', 'asylum', 'abandoned asylum'], ['manicomio', 'asylum', 'abandoned asylum'], ['laboratorio', 'laboratory', 'vintage laboratory'],
  ['escola', 'school', 'abandoned school'], ['universidade', 'university', 'gothic university'], ['delegacia', 'police station', 'vintage police station'],
  ['prisao', 'prison', 'abandoned prison'], ['masmorra', 'dungeon', 'dungeon'], ['castelo', 'castle', 'dark castle'], ['torre', 'tower', 'old tower'],
  ['ruina', 'ruin', 'ancient ruins'], ['rua', 'street', 'foggy street night'], ['cidade', 'city', 'vintage city night'], ['vila', 'village', 'old village fog'],
  ['mercado', 'market', 'vintage market'], ['taverna', 'tavern', 'old tavern'], ['bar', 'bar', 'vintage bar'], ['restaurante', 'restaurant', 'vintage restaurant'],
  ['cabare', 'cabaret', 'vintage cabaret'], ['teatro', 'theater', 'old theater'], ['circo', 'circus', 'vintage circus'], ['hotel', 'hotel', 'old hotel hallway'],
  ['fabrica', 'factory', 'abandoned factory'], ['mina', 'mine', 'abandoned mine tunnel'], ['tunel', 'tunnel', 'dark tunnel'], ['esgoto', 'sewer', 'sewer tunnel'],
  ['porto', 'harbor', 'foggy harbor'], ['farol', 'lighthouse', 'lighthouse storm'], ['ponte', 'bridge', 'old bridge fog'], ['fazenda', 'farm', 'abandoned farm'],
  ['espaco', 'space', 'nebula'], ['vazio', 'void', 'black void'], ['abismo', 'abyss', 'dark abyss'],
  // Machines and vehicles
  ['carro', 'car', 'vintage car'], ['automovel', 'automobile', 'vintage car'], ['caminhao', 'truck', 'vintage truck'], ['motocicleta', 'motorcycle', 'vintage motorcycle'],
  ['motor', 'engine', 'old engine'], ['buzina', 'horn', 'vintage car'], ['trem', 'train', 'steam train'], ['locomotiva', 'locomotive', 'steam locomotive'],
  ['estacao', 'station', 'old train station'], ['navio', 'ship', 'old ship'], ['barco', 'boat', 'old boat fog'], ['submarino', 'submarine', 'submarine'],
  ['aviao', 'airplane', 'vintage airplane'], ['carruagem', 'carriage', 'horse carriage'], ['carroca', 'cart', 'old wooden cart'], ['maquina', 'machine', 'old machinery'],
  ['engrenagem', 'gear', 'old gears'], ['gerador', 'generator', 'old generator'], ['eletricidade', 'electricity', 'tesla coil'], ['faisca', 'spark', 'electric sparks'],
  ['vapor', 'steam', 'steam pipes'], ['cano', 'pipe', 'rusty pipes'], ['alarme', 'alarm', 'red warning light'], ['sirene', 'siren', 'vintage siren'],
  ['estatica', 'static', 'tv static'], ['serra', 'saw', 'old saw'], ['martelo', 'hammer', 'old hammer'],
  // Weapons and blows
  ['tiro', 'gunshot', 'old revolver'], ['disparo', 'gunshot', 'old revolver'], ['tiro', 'shot', 'old revolver'], ['tiro de arma', 'gun shot', 'old revolver'], ['arma', 'gun', 'old revolver'],
  ['revolver', 'revolver', 'old revolver'], ['pistola', 'pistol', 'old pistol'], ['rifle', 'rifle', 'old rifle'], ['espingarda', 'shotgun', 'old shotgun'],
  ['metralhadora', 'machine gun', 'tommy gun'], ['bala', 'bullet', 'old bullets'], ['canhao', 'cannon', 'old cannon'], ['explosao', 'explosion', 'explosion'],
  ['bomba', 'bomb', 'explosion'], ['faca', 'knife', 'old knife'], ['punhal', 'dagger', 'ancient dagger'], ['espada', 'sword', 'old sword'],
  ['machado', 'axe', 'old axe'], ['chicote', 'whip', 'leather whip'], ['soco', 'punch', 'vintage boxing'], ['golpe', 'hit'], ['pancada', 'thud'], ['impacto', 'impact'],
  ['batida', 'knock'], ['queda', 'fall'], ['estrondo', 'boom'], ['quebra', 'break'], ['estalo', 'crack'], ['rangido', 'creak'], ['rangendo', 'creaking'],
  ['arranhao', 'scratch', 'scratched wall'], ['zumbido', 'hum'], ['chiado', 'hiss'], ['ruido', 'noise'], ['barulho', 'noise'], ['eco', 'echo'],
  // Rites, instruments and music
  ['sino', 'bell', 'old bell'], ['gongo', 'gong', 'gong'], ['orgao', 'organ', 'church pipe organ'], ['piano', 'piano', 'old piano'], ['violino', 'violin', 'old violin'],
  ['violoncelo', 'cello', 'cello'], ['violao', 'guitar', 'old guitar'], ['harpa', 'harp', 'harp'], ['flauta', 'flute', 'flute'], ['tambor', 'drum', 'old drum'],
  ['trompete', 'trumpet', 'vintage trumpet'], ['saxofone', 'saxophone', 'vintage saxophone'], ['orquestra', 'orchestra', 'orchestra'], ['coro', 'choir', 'cathedral choir'],
  ['coral', 'choir', 'cathedral choir'], ['cantico', 'chant', 'hooded monks'], ['canto', 'singing', 'vintage singer'], ['reza', 'prayer', 'praying hands'],
  ['oracao', 'prayer', 'praying hands'], ['ritual', 'ritual', 'occult candles'], ['magia', 'magic', 'occult candles'], ['feitico', 'spell', 'old grimoire'],
  ['portal', 'portal', 'stone archway'], ['culto', 'cult', 'hooded figures'], ['festa', 'party', 'vintage party'], ['baile', 'ball', 'vintage ballroom'], ['danca', 'dance', 'vintage dance'],
  ['funeral', 'funeral', 'vintage funeral'], ['guerra', 'war', 'ruined battlefield'], ['batalha', 'battle', 'battle painting'], ['perseguicao', 'chase', 'running figure night'],
  // What describes the others
  ['forte', 'heavy'], ['pesado', 'heavy'], ['leve', 'light'], ['velho', 'old'], ['velha', 'old'], ['antigo', 'ancient'], ['antiga', 'ancient'], ['escuro', 'dark'],
  ['escura', 'dark'], ['sombrio', 'gloomy'], ['sombria', 'gloomy'], ['misterioso', 'mysterious'], ['misteriosa', 'mysterious'], ['assustador', 'scary'],
  ['terror', 'horror', 'horror painting'], ['medo', 'fear', 'horror painting'], ['pesadelo', 'nightmare', 'nightmare painting'], ['sonho', 'dream', 'surreal painting'],
  ['morte', 'death', 'grim reaper'], ['tensao', 'tension'], ['suspense', 'suspense'], ['abandonado', 'abandoned'], ['abandonada', 'abandoned'],
  ['quebrado', 'broken'], ['quebrada', 'broken'], ['quebrando', 'breaking'], ['abrindo', 'opening'], ['fechando', 'closing'], ['batendo', 'slamming'],
  ['caindo', 'falling'], ['correndo', 'running'], ['andando', 'walking'], ['chorando', 'crying'], ['rindo', 'laughing'], ['gritando', 'screaming'], ['queimando', 'burning']
]

/** Lowercase and without accents, as the terms are written. */
export const termKey = (word: string): string => word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** The word itself, and what it may be the plural of, in the two languages. Takes what `termKey` returns. */
export function singularsOf(word: string): string[] {
  const forms = [word]
  const change = (end: RegExp, singular: string) => {
    if (word.length > 3 && end.test(word)) forms.push(word.replace(end, singular))
  }
  change(/(?:oes|aes)$/, 'ao')
  change(/ais$/, 'al')
  change(/eis$/, 'el')
  change(/ns$/, 'm')
  change(/ies$/, 'y')
  change(/ves$/, 'f')
  change(/es$/, '')
  change(/s$/, '')
  return forms
}
