export interface SoundSource {
  /** Null when the whole site has one author and one license. */
  title: string | null
  author: string
  license: 'CC0 1.0' | 'CC BY 3.0' | 'CC BY 4.0' | 'Pixabay Content License' | 'Mixkit Sound Effects Free License'
  url: string
}

const freesound = (id: number, title: string, author: string, license: SoundSource['license'] = 'CC0 1.0'): SoundSource =>
  ({ title, author, license, url: `https://freesound.org/s/${id}/` })
/** The page of the box where the file is: the recordings have no page of their own. */
const usc = (title: string, box: string): SoundSource =>
  ({ title, author: 'USC Cinema / Sunset Editorial', license: 'CC0 1.0', url: `https://archive.org/details/${box}` })
const pixabay = (title: string, author: string, url: string): SoundSource => ({ title, author, license: 'Pixabay Content License', url })

/** What the sounds of the app are made of. The licenses of Freesound were read in the page of each sound on 2026-12-25, and the ones of the sounds that changed after the version 4 and of the Internet Archive on 2026-12-29. */
export const SOUND_SOURCES = {
  'fs-22416': freesound(22416, 'Four Heartbeats HQ_BeatSmith.wav', 'Lunardrive'),
  'fs-30974': freesound(30974, 'Record Crackles and Pops 1.wav', 'hello_flowers'),
  'fs-51163': freesound(51163, 'Running Up The Stairs.wav', 'RutgerMuller'),
  'fs-115919': freesound(115919, 'Chairs Break, Crash, pieces move.wav', 'issalcake'),
  'fs-134059': freesound(134059, 'Signature Writing Pencil', 'yzhamua'),
  'fs-175944': freesound(175944, 'Ghost Whispers', 'Litruv'),
  'fs-193817': freesound(193817, 'Four_Voices_Whispering_2_wEcho.wav', 'geoneo0'),
  'fs-209480': freesound(209480, 'Large Door Slam', 'cargio0003'),
  'fs-221650': freesound(221650, 'Footstep Drag Indoors .wav', 'abbahoot'),
  'fs-261295': freesound(261295, 'Body falling to floor 1', 'JakLocke', 'CC BY 4.0'),
  'fs-278135': freesound(278135, 'MetalScrape1.wav', 'warrenXG'),
  'fs-329324': freesound(329324, 'funeral bell-cloche funèbre.wav', 'aoristos'),
  'fs-337087': freesound(337087, 'writing - pen - wide 01.wav', 'Anthousai'),
  'fs-345635': freesound(345635, 'Frame drum_oneshot_RAW_15.wav', 'cabled_mess'),
  'fs-346181': freesound(346181, 'Music Box Slowing Down.wav', 'VSokorelos'),
  'fs-370036': freesound(370036, 'Grunt.wav', 'punisherman'),
  'fs-371194': freesound(371194, 'Cinematic Monster Drone in C', 'EphJayMusic'),
  'fs-377208': freesound(377208, 'tinnitus.aif', 'tnturner'),
  'fs-378249': freesound(378249, 'Asoada eerie movement creaking waterphone.wav', 'CawawaC'),
  'fs-389811': freesound(389811, 'Wooden Door Slamming Open.wav', 'krnash'),
  'fs-417994': freesound(417994, 'Body fall.wav', 'DylanTheFish'),
  'fs-423171': freesound(423171, 'Horror piano strings glissando down high strings', 'domestophonics'),
  'fs-441593': freesound(441593, 'Deep Impact', 'Poligonstudio'),
  'fs-456698': freesound(456698, 'Ear Ringing Long (Extended Falloff)', 'deleted_user_9482149'),
  'fs-460042': freesound(460042, 'Piano Shock Impact', 'DianneLaChauveSouris'),
  'fs-462251': freesound(462251, 'Male Laugh Hysterical 01.wav', 'Mrkelangelo1996'),
  'fs-465946': freesound(465946, 'Glass Breaking', 'AlterKartoffelsack'),
  'fs-475499': freesound(475499, 'Steps_stone_2(running).wav', 'o_ciz'),
  'fs-482807': freesound(482807, 'R15-44-Woman Crying Angrily.wav', 'craigsmith'),
  'fs-483234': freesound(483234, 'R09-76-Two Falls on Wooden Floor.wav', 'craigsmith'),
  'fs-501015': freesound(501015, 'Leather Stress 1 (Short)', 'Crinkem'),
  'fs-504641': freesound(504641, 'Underwater Ambience', 'Fission9'),
  'fs-509108': freesound(509108, 'Ball-bearing latched cupboard door', 'wlabarron'),
  'fs-518568': freesound(518568, 'Violin Solo Little Sad Story Mastering', 'szegvari'),
  'fs-521586': freesound(521586, 'bodhran hits.wav', 'Teh_Bucket'),
  'fs-534473': freesound(534473, 'Woman breathing heavily - scared panic or sexual context 01', 'khenshom'),
  'fs-539880': freesound(539880, 'Ticking mechanical clock with a pendulum.mp3', 'sounds-mp3'),
  'fs-541812': freesound(541812, '60Hz_Tube_Radio_Hum.wav', 'hetanoyokozuki'),
  'fs-553177': freesound(553177, 'Deep Bass Horror Loop', 'NachtmahrTV'),
  'fs-554307': freesound(554307, 'Scared Male Heavy Breathing', 'casiba842'),
  'fs-554906': freesound(554906, 'Male_Breath_Scared_Frozen_Loop_Stereo.wav', 'Nox_Sound'),
  'fs-570725': freesound(570725, 'Horror Texture5.mp3', 'Infinita08'),
  'fs-576970': freesound(576970, 'Wind, interior, very slow howling, window, winter, cold, 10.mp3', 'TRP'),
  'fs-662225': freesound(662225, 'Cello bow + knife 1', 'giddster'),
  'fs-662228': freesound(662228, 'Cello bow + saw', 'giddster'),
  'fs-667164': freesound(667164, 'Heart beats', 'Urra'),
  'fs-673424': freesound(673424, 'Falling body hits the floor', 'courtneyeck'),
  'fs-682772': freesound(682772, 'Running footsteps on wood.WAV', 'thomasanthony321'),
  'fs-710369': freesound(710369, 'Female exhale_JLD', 'jladuca'),
  'fs-712093': freesound(712093, 'A/C Vent Indoor Rumble', 'birdswkaren'),
  'fs-716907': freesound(716907, 'Wine Glass Medium Low', '+Elias+'),
  'fs-718345': freesound(718345, 'Distorted female and male laughter', 'rydra_wong'),
  'fs-725208': freesound(725208, 'Fiddle Hit', 'zombieallen'),
  'fs-763616': freesound(763616, 'Porcelain Shards', 'IENBA'),
  'fs-805599': freesound(805599, 'Bowing broken violin string 22 (tremolo)', 'giddster'),
  'fs-805634': freesound(805634, 'Bowing metal stairs with cello bow 7', 'giddster'),
  'fs-807221': freesound(807221, 'Mysterious_Weird_Wind_Drone_Cave_Whistle_Darkness_Ghost_Haunted_Spirit_24bit_48k_2ch_8s', 'BlueShrimp-'),
  'fs-830466': freesound(830466, 'Clawing or Scratching at wood', 'Wigglesworth'),
  'fs-840330': freesound(840330, 'Screeching Metal', 'Robo9418'),
  'fs-842169': freesound(842169, '2 Heavy Metal Clangs Free', 'AardsReal'),
  'fs-844098': freesound(844098, 'knife_sharpen_dry', 'perspektywa_tn'),
  'fs-860375': freesound(860375, 'Guy gasping in fear, guy being held by throat / choked', 'DeqstersLab', 'CC BY 4.0'),
  'fs-862613': freesound(862613, 'Apartment Door Old Creaky Wood Hinges Open Close Slow', 'ChristopherJngs'),
  'fs-867608': freesound(867608, 'Dissonant low cello hum', 'cbrews'),
  'fs-871189': freesound(871189, 'Textured Low Drone - Loop', 'kkenny101'),
  'fs-874974': freesound(874974, 'Pocket Watch Ticking Loop', 'Robo9418'),
  'fs-877023': freesound(877023, 'Underwater Explosion', 'CAT-FOX_ALEX'),
  'usc-g26-05': usc('G26-05-Wooden Chair Break', 'GOLD_TAPE_26_Crashes'),
  'usc-g51-09': usc('G51-09-Woman Sobs and Laughs', 'GOLD_TAPE_51_Voices'),
  'usc-heartbeat': usc('HMNHart_Human heartbeat_CS_USC', 'SSE_Library_HUMAN'),
  'usc-heartbeat-fast': usc('HMNHart_Human heartbeat; fast_CS_USC', 'SSE_Library_HUMAN'),
  'usc-panther': usc('CREAMnstr_Panther growl slowed down to create a monster_CS_USC', 'SSE_Library_CREATURES'),
  'usc-r05-02': usc('R05-02-Gong Hit', 'Red_Library_Music'),
  'usc-r09-12': usc('R09-12-Wooden Thuds and Slams', 'Red_Library_Doors'),
  'usc-r10-09': usc('R10-09-Heavy Boots on Wooden Floor', 'Red_Library_Footsteps_1'),
  'usc-r15-43': usc('R15-43-Woman Sobbing', 'Red_Library_Voices_Women'),
  'usc-r15-45': usc('R15-45-Heart Beat', 'Red_Library_Voices_Mixed'),
  'usc-r15-52': usc('R15-52-Man Breathing In and Out', 'Red_Library_Voices_Men_1'),
  'usc-r15-58': usc('R15-58-Zombies Moaning', 'Red_Library_Voices_Mixed'),
  'usc-r18-33': usc('R18-33-Drag Wood Box on Wood Floor', 'Red_Library_Foley_Props_2'),
  'usc-r21-46': usc('R21-46-Strumming Piano Strings', 'Red_Library_Music'),
  'usc-r22-12': usc('R22-12-Eerie Whistling Wind', 'Red_Library_Nature_Wind'),
  'usc-r22-45': usc('R22-45-Big Wood Creaks', 'Red_Library_Foley_Props_3'),
  'usc-r26-10': usc('R26-10-Shaking Heavy Cloth', 'Red_Library_Foley_Props_3'),
  'usc-r26-27': usc('R26-27-Sword Whooshes', 'Red_Library_Weapons_Swords'),
  'usc-r27-05': usc('R27-05-Foley Hits - Leather Wood Metal', 'Red_Library_Foley_Props_4'),
  'usc-r28-22': usc('R28-22-Small Clock Ticking', 'Red_Library_Machines_2'),
  'usc-r29-34': usc('R29-34-Big Object Falls and Crashes in Room', 'Red_Library_Crashes'),
  'usc-ram': usc('WOODImpt_Battering ram bangs against heavy door_CS_USC', 'SSE_Library_WOOD'),
  'usc-werewolf': usc('CREAHmn-WEREWOLF_Werewolf; heavy breathing and growling_CS_USC', 'SSE_Library_CREATURES'),
  'usc-wheezing': usc('VOXMale_Wheezing of dying man who’s been shot_CS_USC', 'SSE_Library_VOICES'),
  'usc-wood-fall': usc('WOODImpt_Wooden object falls but does not break_CS_USC', 'SSE_Library_WOOD'),
  'px-186382': pixabay('Harp Glissando Up C7 1', 'floraphonic', 'https://pixabay.com/sound-effects/musical-harp-glissando-up-c7-1-186382/'),
  'px-323052': pixabay('Sfx6 - Horror Suspense [Hiding - Heartbeat] (loop)', 'Yarzur_ofc', 'https://pixabay.com/sound-effects/film-special-effects-sfx6-horror-suspense-hiding-heartbeat-loop-323052/'),
  'px-66708': pixabay('Horror Ambience 01', 'freesound_community', 'https://pixabay.com/sound-effects/horror-horror-ambience-01-66708/'),
  mixkit: { title: null, author: 'Mixkit', license: 'Mixkit Sound Effects Free License', url: 'https://mixkit.co/free-sound-effects/' }
} as const satisfies Record<string, SoundSource>

export type SoundSourceId = keyof typeof SOUND_SOURCES

/** These licenses ask for the title, the author, a link and a word about the changes. */
export const needsAttribution = ({ license }: SoundSource): boolean => license.startsWith('CC BY')
