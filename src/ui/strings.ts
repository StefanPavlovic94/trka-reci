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
    /** The finish: trophy (and the new reward, T-029) after the 5th flag. */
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
  placeholder: {
    /** Temporary screens until the real ones exist. */
    screen: 'Ekran u izradi',
  },
} as const;
