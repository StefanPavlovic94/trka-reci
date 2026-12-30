// All user-facing texts (Serbian, Latin script, ekavian) — architecture §14.
// Child screens show no text: these strings are used only as accessible labels (aria-label) there.

export const strings = {
  app: {
    title: 'Trka reči',
  },
  common: {
    back: 'Nazad',
  },
  home: {
    screen: 'Početni ekran',
    /** Big car in the garage; tapping it opens the garage. */
    car: (carName: string) => `${carName}, garaža`,
    levels: 'Staze',
    level: (order: number) => `Staza ${order}`,
    levelLocked: (order: number) => `Staza ${order}, zaključana`,
  },
  race: {
    /** Race screen (accessible label of the screen root). */
    screen: (order: number) => `Staza ${order}`,
    /** The word bubble above the car; tapping it repeats the word (the word itself is not shown). */
    bubble: 'Ponovi reč',
    /** The finish: trophy and the new reward after the 5th flag. */
    finish: 'Cilj! Pehar',
    /** Big house button on the finish: back to the home screen. */
    goHome: 'Kući',
    /** Discreet thumb button (bottom left): the parent counts the child's attempt as a success. */
    parentConfirm: 'Potvrdi pokušaj',
    /**
     * Non-blocking strip for the parent when the microphone is unavailable or denied (the race goes on
     * with the thumb only). The only text on the race screen; it is not meant for the child.
     */
    micBanner: 'Mikrofon nije dostupan. Dodirnite palac kad dete pokuša.',
  },
  reward: {
    /** The new reward on the finish screen (and later in the garage); no visible text for the child. */
    stripe: 'Nova traka',
    sticker: 'Nova nalepnica',
    /** A horn reward is a button: tapping it plays the horn. */
    horn: 'Nova truba',
  },
  garage: {
    screen: 'Garaža',
    /** The big car in the garage; tapping it plays the selected horn. */
    car: (carName: string) => `${carName}, zatrubi`,
    stripes: 'Trake',
    stickers: 'Nalepnice',
    horns: 'Trube',
    noStripe: 'Bez trake',
    noSticker: 'Bez nalepnice',
    basicHorn: 'Obična truba',
    /** Accessible names of the reward tiles (by reward id); no visible text for the child. */
    items: {
      'stripe-yellow': 'Žuta traka',
      'stripe-white': 'Bela traka',
      'stripe-blue': 'Plava traka',
      'stripe-green': 'Zelena traka',
      'sticker-star': 'Zvezda',
      'sticker-lightning': 'Munja',
      'sticker-flame': 'Plamen',
      'sticker-heart': 'Srce',
      'sticker-number': 'Broj',
      'horn-high': 'Visoka truba',
      'horn-low': 'Duboka truba',
      'horn-melody': 'Truba sa melodijom',
    } as Record<string, string>,
  },
  parentGate: {
    /** The parent gear (home and race screen): hold for 3 s, then the PIN. */
    gear: 'Roditeljski deo',
  },
  pin: {
    title: 'Unesite PIN',
    delete: 'Obriši',
    cancel: 'Otkaži',
    /** Accessible description of the entry dots. */
    entered: (count: number, total: number) => `Uneto cifara: ${count} od ${total}`,
  },
  parent: {
    title: 'Roditeljski deo',
    menu: 'Meni roditelja',
    levels: 'Nivoi i reči',
    settings: 'Podešavanja',
    progress: 'Napredak',
    backup: 'Backup i uvoz',
    about: 'O igri',
    /** Leaves the parent area (ends the parent session). */
    backToGame: 'Nazad na igru',
  },
  parentLevels: {
    /** LevelsScreen (#/roditelj/nivoi). */
    title: 'Nivoi i reči',
    list: 'Nivoi',
    /** Word count with the Serbian plural: 1 reč, 2 reči, 5 reči, 21 reč… */
    wordCount: (count: number) =>
      `${count} ${count % 10 === 1 && count % 100 !== 11 ? 'reč' : 'reči'}`,
    unlocked: 'Otključan',
    /** Accessible name of the lock switch of one level. */
    unlockedLabel: (levelName: string) => `Otključan: ${levelName}`,
    firstAlwaysUnlocked: 'Prvi nivo je uvek otključan.',
    noWords: 'Nema reči — nivo se ne može igrati.',
    saveFailed: 'Čuvanje nije uspelo. Pokušajte ponovo.',
  },
  parentWords: {
    /** LevelWordsScreen (#/roditelj/nivoi/:levelId). */
    list: (levelName: string) => `Reči nivoa ${levelName}`,
    empty: 'Ovaj nivo nema reči. Dok ne dodate bar jednu, nivo se ne može igrati.',
    loading: 'Učitavanje…',
    addWord: 'Dodaj reč',
    hasRecording: 'ima snimak',
    moveUp: (text: string) => `Pomeri gore: ${text}`,
    moveDown: (text: string) => `Pomeri dole: ${text}`,
    delete: 'Obriši',
    deleteLabel: (text: string) => `Obriši: ${text}`,
    confirmTitle: 'Brisanje reči',
    confirmText: (text: string) =>
      `Obrisati reč „${text}“? Brišu se i njena slika, snimak i statistika.`,
    confirmDelete: 'Obriši',
    cancel: 'Otkaži',
    loadFailed: 'Reči nije moguće učitati.',
    saveFailed: 'Čuvanje nije uspelo. Pokušajte ponovo.',
  },
  wordEditor: {
    /** WordEditor (#/roditelj/nivoi/:levelId/nova and #/roditelj/rec/:wordId). */
    titleNew: 'Nova reč',
    titleEdit: 'Izmena reči',
    level: (levelName: string) => `Nivo: ${levelName}`,
    text: 'Tekst reči',
    textEmpty: 'Unesite tekst reči.',
    textTooLong: (max: number) => `Tekst može imati najviše ${max} znakova.`,
    passPhrases: 'Dovoljno za prolaz',
    passPhrasesHint: 'Odvojite zarezima, npr. za „auto“: au, ato, aut',
    passPhrasesList: 'Stavke liste za prolaz',
    passPhrasesNone: 'Lista je prazna — prolazi samo cela reč.',
    picture: 'Slika',
    pictureSelected: 'Izabrana slika:',
    pictureMedia: 'slika iz fajla',
    palette: 'Česti emoji',
    paletteItem: (emoji: string) => `Emoji ${emoji}`,
    customEmoji: 'Drugi emoji',
    customEmojiHint: 'Unesite tačno jedan emoji.',
    customEmojiInvalid: 'Unesite tačno jedan emoji (bez slova i brojeva).',
    photoPick: 'Izaberi sliku',
    photoTake: 'Slikaj',
    photoRestoreEmoji: 'Vrati emoji',
    photoProcessing: 'Obrađujem sliku…',
    photoFailed: 'Sliku nije moguće učitati. Izaberite drugu sliku.',
    recording: 'Snimak glasa',
    recordingHint:
      'Kiki pušta vaš snimak umesto sintetizovanog glasa. Snimak traje najviše 10 sekundi.',
    recordingNone: 'Nema snimka — Kiki izgovara reč sintezom govora.',
    recordingStored: 'Reč ima snimak.',
    recordingNew: 'Novi snimak — čuva se kad pritisnete Sačuvaj.',
    recordingRemoved: 'Snimak će biti obrisan kad pritisnete Sačuvaj.',
    record: 'Snimi',
    recordStop: 'Stop',
    play: 'Pusti',
    removeRecording: 'Obriši snimak',
    recordingStarting: 'Uključujem mikrofon…',
    recordingNow: 'Snimam… Pritisnite Stop kad završite (najviše 10 s).',
    playing: 'Puštam snimak…',
    micDenied:
      'Mikrofon nije dozvoljen. Dozvolite pristup mikrofonu u podešavanjima browsera, pa pokušajte ponovo.',
    recordingUnsupported: 'Ovaj browser ne podržava snimanje zvuka.',
    recordingFailed: 'Snimanje nije uspelo. Pokušajte ponovo.',
    recordingMissing: 'Snimak nije pronađen.',
    save: 'Sačuvaj',
    cancel: 'Otkaži',
    delete: 'Obriši',
    loading: 'Učitavanje…',
    notFound: 'Reč nije pronađena. Možda je obrisana.',
    loadFailed: 'Reč nije moguće učitati.',
    saveFailed: 'Čuvanje nije uspelo. Pokušajte ponovo.',
  },
  parentProgress: {
    /** ProgressScreen (#/roditelj/napredak). */
    title: 'Napredak',
    period: 'Prikaz statistike',
    today: 'Danas',
    total: 'Ukupno',
    word: 'Reč',
    shown: 'Prikazano',
    recognized: 'Prepoznato',
    confirmed: 'Potvrđeno',
    lastSuccess: 'Poslednji uspeh',
    /** Caption of one level's table. */
    levelTable: (levelName: string, period: string) => `${levelName} — ${period.toLowerCase()}`,
    legend:
      'Prikazano: koliko puta je reč bila na zastavici. Prepoznato: uspesi prepoznavanjem govora. Potvrđeno: vaše potvrde palcem.',
    loading: 'Učitavanje…',
    empty: 'Nema reči.',
    clear: 'Obriši statistiku',
    confirmTitle: 'Brisanje statistike',
    confirmText:
      'Obrisati svu statistiku (danas i ukupno) za sve reči? Reči, snimci i nagrade ostaju.',
    confirmClear: 'Obriši',
    cancel: 'Otkaži',
    cleared: 'Statistika je obrisana.',
    loadFailed: 'Statistiku nije moguće učitati.',
    clearFailed: 'Brisanje nije uspelo. Pokušajte ponovo.',
  },
  parentSettings: {
    /** SettingsScreen (#/roditelj/podesavanja). */
    title: 'Podešavanja',
    game: 'Igra',
    carName: 'Ime auta',
    carNameEmpty: 'Unesite ime auta.',
    carNameTooLong: (max: number) => `Ime auta može imati najviše ${max} znakova.`,
    carNumber: 'Broj na autu',
    carNumberHint: 'Ceo broj od 0 do 99.',
    carNumberInvalid: 'Broj na autu mora biti ceo broj od 0 do 99.',
    childName: 'Ime deteta (nije obavezno)',
    childNameHint: (carName: string) =>
      `Koristi se samo u pohvali koju ${carName} izgovara, npr. „Bravo, <ime>!“. Ako ostane prazno, pohvala je bez imena. Ime ostaje samo na ovom uređaju.`,
    childNameTooLong: (max: number) => `Ime deteta može imati najviše ${max} znakova.`,
    sensitivity: 'Osetljivost prepoznavanja',
    sensitivityHint:
      'Strogo traži skoro tačan izgovor, tolerantno prihvata i približne pokušaje. Prvi nivo (zvuci auta) je uvek tolerantan.',
    sensitivityOption: { strict: 'Strogo', medium: 'Srednje', tolerant: 'Tolerantno' },
    maxAttempts: 'Broj pokušaja pre nego što auto ipak krene',
    maxAttemptsHint: 'Posle toliko neuspelih pokušaja auto ponovi reč sporije i krene dalje.',
    micEnabled: 'Koristi mikrofon',
    micEnabledHint:
      'Ako je mikrofon isključen, auto kreće samo kad dodirnete palac (roditeljska potvrda).',
    save: 'Sačuvaj',
    saved: 'Podešavanja su sačuvana.',
    saveFailed: 'Čuvanje nije uspelo. Pokušajte ponovo.',
    pin: 'Promena PIN-a',
    pinHint: 'PIN štiti ulaz u roditeljski deo. Ima 4 do 6 cifara.',
    pinNew: 'Novi PIN',
    pinRepeat: 'Ponovite novi PIN',
    pinChange: 'Promeni PIN',
    pinFormat: 'PIN mora imati od 4 do 6 cifara (samo brojevi). PIN nije promenjen.',
    pinMismatch: 'Dva unosa PIN-a se ne poklapaju. PIN nije promenjen.',
    pinChanged: 'PIN je promenjen.',
  },
  parentBackup: {
    /** BackupScreen (#/roditelj/backup), section "Backup" (.trka.json). */
    title: 'Backup i uvoz',
    backup: 'Backup',
    backupHint:
      'Izvoz čuva sve reči (sa slikama i snimcima), podešavanja, napredak, nagrade i statistiku u jedan fajl (.trka.json). Uvoz tog fajla vraća sve kako je bilo u trenutku izvoza.',
    export: 'Izvezi',
    exporting: 'Pravim backup…',
    exported: (fileName: string) => `Backup je sačuvan kao „${fileName}“.`,
    exportFailed: 'Izvoz nije uspeo. Pokušajte ponovo.',
    import: 'Uvezi',
    importing: 'Uvozim…',
    importHint: 'Uvoz zamenjuje sve postojeće reči, podešavanja, napredak i statistiku.',
    readFailed: 'Fajl nije moguće pročitati.',
    mediaInvalid: 'Backup je oštećen: slika ili snimak nije ispravan. Podaci nisu promenjeni.',
    confirmTitle: 'Uvoz backupa',
    confirmText: 'Ovo će zameniti sve postojeće podatke. Nastaviti?',
    confirmImport: 'Zameni',
    cancel: 'Otkaži',
    imported: (count: number) =>
      `Backup je uvezen (${count} ${count % 10 === 1 && count % 100 !== 11 ? 'reč' : 'reči'}).`,
    importCancelled: 'Uvoz je otkazan. Podaci nisu promenjeni.',
    importFailed: 'Uvoz nije uspeo. Podaci nisu promenjeni.',
  },
  parentGtb: {
    /** BackupScreen (#/roditelj/backup), section "Uvoz iz Govornog trenera" (.gtb, architecture §12.2). */
    title: 'Uvoz iz Govornog trenera',
    hint: 'Kartice iz aplikacije Govorni trener (.gtb) postaju reči izabranog nivoa, sa slikom, snimkom i listom za prolaz. Dodaju se na kraj nivoa; reči koje u nivou već postoje se preskaču, a ništa se ne briše.',
    chooseFile: 'Izaberi .gtb fajl',
    noFile: 'Fajl nije izabran.',
    chosenFile: (fileName: string) => `Izabran fajl: „${fileName}“`,
    level: 'Nivo',
    includeEasy: 'Uvezi i lake kartice',
    import: 'Uvezi',
    importing: 'Uvozim kartice…',
    report: (imported: number, skipped: number, missing: number) =>
      `Uvezeno: ${imported}, preskočeno (već postoji): ${skipped}, bez slike/snimka: ${missing}.`,
    readFailed: 'Fajl nije moguće pročitati.',
    importFailed: 'Uvoz nije uspeo. Podaci nisu promenjeni.',
  },
  parentAbout: {
    /** AboutScreen (#/roditelj/o-igri): a short guide for the parent. */
    title: 'O igri',
    /** Mandatory sentence (PRD §1): must stand on this screen word for word. */
    notice: 'Igra je dodatak vežbama, ne zamena za logopeda.',
    noticeMore:
      'Ako vas brine kako dete govori, posavetujte se sa logopedom. Igra pomaže da dete rado pokušava da govori kod kuće.',
    /** Sections of the guide, in display order (`carName` from the settings, `defaultPin` from ADR-0006). */
    sections: (carName: string, defaultPin: string) => [
      {
        id: 'play',
        title: 'Kako se igra',
        paragraphs: [
          `Dete dodirne stazu na početnom ekranu. Iznad auta ${carName} pojavi se oblačić sa slikom reči, ${carName} izgovori reč i onda sluša (farovi svetle).`,
          `Kad dete ponovi reč, ${carName} vozi do sledeće zastavice. Posle pet zastavica prolazi kroz cilj, dete dobija pehar i nagradu za garažu, a otključava se sledeća staza.`,
          'Igra nagrađuje pokušaj, ne savršen izgovor. Ako reč ne uspe, auto je ponovi; posle nekoliko pokušaja (broj se menja u Podešavanjima) polako je ponovi i ipak krene dalje, bez ikakvog znaka greške. Dodir na oblačić ponovo pušta reč.',
          'Igrajte zajedno: dete ne čita, a igra računa na roditelja pored njega.',
        ],
      },
      {
        id: 'thumb',
        title: 'Roditeljska potvrda (palac)',
        paragraphs: [
          'U donjem levom uglu staze je poluprozirno dugme sa palcem. Dodirnite ga kad dete pokuša da izgovori reč, a prepoznavanje ne razume njegov izgovor: pokušaj se računa kao uspeh i auto kreće.',
          'Palac je glavni način igre za decu čiji izgovor prepoznavanje još ne razume. Koristite ga slobodno, uvek kad dete pokuša. Ako mikrofon nije dostupan, odbijen je ili je isključen u Podešavanjima, auto kreće samo na palac.',
        ],
      },
      {
        id: 'recording',
        title: 'Snimanje vašeg glasa',
        paragraphs: [
          `U delu Nivoi i reči otvorite reč, pritisnite Snimi, izgovorite reč i pritisnite Stop (snimak traje najviše 10 sekundi), pa Sačuvaj. ${carName} tada pušta vaš snimak umesto sintetizovanog glasa, a poslednji put ga pušta sporije.`,
          'Ako sintetizovani glas na ovom uređaju ne zvuči dobro (na primer nema srpskog glasa ili reč zvuči strano), preporučujemo da snimite svoj glas za reči koje dete vežba. Poznat glas detetu je i najprijatniji.',
        ],
      },
      {
        id: 'gate',
        title: 'Roditeljski deo i PIN',
        paragraphs: [
          `U roditeljski deo se ulazi, a sa staze izlazi, ovako: držite zupčanik u gornjem desnom uglu 3 sekunde, pa unesite PIN (podrazumevani je ${defaultPin}, menja se u Podešavanjima). Kratak dodir ne radi ništa, pa dete ne može slučajno da uđe ili prekine vožnju.`,
          'Kapija štiti od slučajnog ulaska deteta; nije bezbednosna zaštita podataka.',
          `Ako zaboravite PIN, obrišite podatke ovog sajta u podešavanjima browsera. PIN se vraća na ${defaultPin}, ali se brišu i sve reči, slike, snimci, statistika i podešavanja.`,
        ],
      },
      {
        id: 'privacy',
        title: 'Privatnost',
        paragraphs: [
          'Sve ostaje na ovom uređaju: reči, slike, snimci vašeg glasa, ime deteta i statistika čuvaju se samo u ovom browseru. Igra nema server, nalog, analitiku ni reklame i nikome ne šalje vaše podatke.',
          'Izuzetak je prepoznavanje govora: za njega igra koristi ugrađeni servis browsera (na Chrome-u je to Google-ov servis za prepoznavanje govora), pa prepoznavanje radi samo uz internet. Bez interneta igra radi dalje uz palac.',
        ],
      },
    ],
  },
} as const;
