// Domain types shared by all layers (architecture §5.1).

export type LevelId = 'l1' | 'l2' | 'l3' | 'l4';
export type Sensitivity = 'strict' | 'medium' | 'tolerant';

export interface Level {
  id: LevelId;
  /** 1..4 */
  order: number;
  /** Shown only in the parent area. */
  name: string;
  /** Color of the track on the home screen map. */
  color: string;
  /** 'sounds' = level 1: always tolerant matching + collapseRepeats. */
  matchMode: 'sounds' | 'words';
  /** Levels 1 and 2: speech synthesis stretches the word. */
  stretchTts: boolean;
}

export type WordImage =
  | { kind: 'emoji'; emoji: string } // default
  | { kind: 'media'; mediaId: string }; // file/camera, Blob in IndexedDB

export interface Word {
  /** Default words: stable ids ('l1-brrrm'); new words: crypto.randomUUID(). */
  id: string;
  levelId: LevelId;
  /** E.g. "auto". */
  text: string;
  /** "Good enough to pass" phrases. */
  passPhrases: string[];
  /** Order within the level (0..n-1, dense). */
  order: number;
  image: WordImage;
  /** MediaRecord.id of the parent's voice recording. */
  recordingId?: string;
}

export interface MediaRecord {
  id: string;
  kind: 'image' | 'audio';
  mimeType: string;
  blob: Blob;
  /** ISO timestamp. */
  createdAt: string;
}

export interface Settings {
  /** Default "Kiki". */
  carName: string;
  /** 0..99, default 7. */
  carNumber: number;
  /** Default "" (used only in the synthesized praise). */
  childName: string;
  /** Default 'medium'. */
  sensitivity: Sensitivity;
  /** 1..5, default 3. */
  maxAttempts: number;
  /** Default true. */
  micEnabled: boolean;
  /** 4–6 digits, default "1234". */
  pin: string;
}

export interface Progress {
  /** Default ['l1']. */
  unlockedLevelIds: LevelId[];
  /** Total completed races (determines the next reward). */
  completedRaces: number;
}

export type RewardKind = 'stripe' | 'sticker' | 'horn';

export interface Reward {
  id: string;
  kind: RewardKind;
  /** Color / sticker id / horn id. */
  value: string;
}

export interface Garage {
  /** In the order they were earned. */
  earnedRewardIds: string[];
  /** Reward id or null. */
  stripe: string | null;
  sticker: string | null;
  /** 'horn-basic' (always available) or a reward id. */
  horn: string;
}

/** One row per (word, local day). */
export interface StatBucket {
  wordId: string;
  /** 'YYYY-MM-DD' in the device's local time. */
  date: string;
  /** Times shown (1 per flag). */
  shown: number;
  /** Successes by speech recognition. */
  recognized: number;
  /** Parent confirmations. */
  confirmed: number;
  /** ISO timestamp. */
  lastSuccessAt: string | null;
}

export interface WordStats {
  wordId: string;
  shown: number;
  recognized: number;
  confirmed: number;
  lastSuccessAt: string | null;
}

/**
 * Generated sound effects (architecture §6). Defined in core because the race reducer emits them;
 * `platform/ports.ts` re-exports this type.
 */
export type SfxName =
  | 'engine'
  | 'engineSoft'
  | 'tink'
  | 'joy'
  | 'fanfare'
  | 'horn-basic'
  | 'horn-high'
  | 'horn-low'
  | 'horn-melody';

/**
 * Speech recognizer failure reasons (architecture §6). Defined in core because the race reducer
 * receives them in `MIC_UNAVAILABLE`; `platform/ports.ts` re-exports this type.
 */
export type RecognizerError = 'not-allowed' | 'unsupported' | 'network' | 'other';
