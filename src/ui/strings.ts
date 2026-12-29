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
    parentGear: 'Roditeljski deo',
  },
  race: {
    /** Race screen (accessible label of the screen root). */
    screen: (order: number) => `Staza ${order}`,
    /** The word bubble above the car; tapping it repeats the word (the word itself is not shown). */
    bubble: 'Ponovi reč',
  },
  placeholder: {
    /** Temporary screens until the real ones exist. */
    screen: 'Ekran u izradi',
  },
} as const;
