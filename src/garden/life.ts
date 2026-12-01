import type { StationName } from '../models/garden.js';

/** The commands Ahmad lives by, and how many times a day each is fulfilled. */
export const COMMANDS = [
  { id: 'salah', text: 'Establish the five daily prayers', perDay: 5 },
  { id: 'quran', text: 'Recite the Quran', perDay: 1 },
  { id: 'gratitude', text: 'Eat of the good provision and be grateful', perDay: 2 },
  { id: 'parents', text: 'Honour your parents — visit them daily', perDay: 1 },
  { id: 'family', text: 'Be good to your wife and children', perDay: 1 },
  { id: 'work', text: 'Work honestly — tend the garden', perDay: 1 },
  { id: 'kindness', text: 'Be kind to all creatures', perDay: 1 },
  { id: 'dhikr', text: 'Remember Allah often', perDay: 1 },
  { id: 'rest', text: 'Rest at night', perDay: 1 },
] as const;

export type CommandId = (typeof COMMANDS)[number]['id'];

export type Activity = 'pray' | 'read' | 'eat' | 'tend' | 'feed' | 'wander' | 'visit' | 'play' | 'sleep';

export interface Task {
  id: string;
  /** Hour of day (0–24) the task becomes due. */
  hour: number;
  activity: Activity;
  station?: StationName;
  /** Game hours spent doing it once arrived (sleep runs until wake-up instead). */
  hours: number;
  command: CommandId;
  /** Shown in the status line, e.g. "Praying Fajr". */
  label: string;
  /** Speech bubble when starting / finishing. */
  say?: string;
  sayAfter?: string;
  /** Entry for the book of deeds. */
  deed: string;
}

const prayer = (name: string, hour: number): Task => ({
  id: name.toLowerCase(),
  hour,
  activity: 'pray',
  station: 'mat',
  hours: 0.6,
  command: 'salah',
  label: `Praying ${name}`,
  say: 'Allahu Akbar',
  sayAfter: 'Alhamdulillah',
  deed: `Prayed ${name}`,
});

/** One day of Ahmad's life, in order. */
export const DAY_PLAN: Task[] = [
  prayer('Fajr', 4.8),
  { id: 'quran', hour: 6, activity: 'read', station: 'bench', hours: 0.7, command: 'quran', label: 'Reciting the Quran', say: 'Bismillah', sayAfter: 'Sadaqallahul Azeem', deed: 'Recited the Quran' },
  { id: 'breakfast', hour: 7.2, activity: 'eat', station: 'treeA', hours: 0.5, command: 'gratitude', label: 'Eating breakfast', say: 'Bismillah', sayAfter: 'Alhamdulillah', deed: 'Ate with gratitude' },
  { id: 'work', hour: 8.0, activity: 'tend', station: 'flowers', hours: 2.0, command: 'work', label: 'Tending the garden', say: 'Bismillah', deed: 'Worked in the garden' },
  { id: 'parents', hour: 10.2, activity: 'visit', station: 'parents', hours: 2.0, command: 'parents', label: 'Visiting his parents', say: 'Assalamu alaikum, Abbu, Ammi!', sayAfter: 'My Lord, have mercy on them', deed: 'Visited and served his parents' },
  prayer('Dhuhr', 12.5),
  { id: 'birds', hour: 14, activity: 'feed', station: 'pond', hours: 0.8, command: 'kindness', label: 'Feeding the birds', say: 'Eat, little ones', deed: 'Fed the birds' },
  prayer('Asr', 15.75),
  { id: 'reflect', hour: 16.6, activity: 'wander', hours: 0.7, command: 'dhikr', label: 'Walking & remembering Allah', say: 'SubhanAllah', sayAfter: 'Alhamdulillah', deed: 'Remembered Allah' },
  { id: 'family', hour: 17.3, activity: 'play', station: 'lawn', hours: 0.8, command: 'family', label: 'Playing with his family', say: "Come, let's play!", sayAfter: 'Alhamdulillah for my family', deed: 'Spent time with his family' },
  prayer('Maghrib', 18.3),
  { id: 'dinner', hour: 19.1, activity: 'eat', station: 'treeB', hours: 0.5, command: 'gratitude', label: 'Eating dinner', say: 'Bismillah', sayAfter: 'Alhamdulillah', deed: 'Ate with gratitude' },
  prayer('Isha', 20),
  { id: 'sleep', hour: 21, activity: 'sleep', station: 'door', hours: 0, command: 'rest', label: 'Sleeping', say: 'Bismillah', deed: 'Rested at night' },
];

export const WAKE_HOUR = 4.5;

// --- Life span --------------------------------------------------------------
export const START_AGE = 20;
/** How much older his father and mother are. */
export const FATHER_AGE_GAP = 28;
export const MOTHER_AGE_GAP = 25;
export const JUDGEMENT_AGE = 63;
export const YEARS_PER_DAY = 1.5;

/** Real seconds per game hour at 1× speed (one day ≈ 96 s). */
export const SECONDS_PER_HOUR = 4;
/** Time runs faster while Ahmad sleeps. */
export const SLEEP_SPEEDUP = 5;
/** The clock slows while he walks between places, so prayers stay on time. */
export const WALK_TIME_FACTOR = 0.35;

/** What is said during a visit, by progress through it. Lines rotate day by day. */
export const VISIT_LINES: { at: number; who: 'ahmad' | 'father' | 'mother' | 'child'; lines: string[] }[] = [
  { at: 0.1, who: 'father', lines: ['Wa alaikum assalam, my son!', 'Wa alaikum assalam! Come, sit with us', 'Wa alaikum assalam, beta!'] },
  { at: 0.24, who: 'child', lines: ['Assalamu alaikum, Dada, Dadi!', 'Dadi, we missed you!', 'Dada, look how big I am!'] },
  { at: 0.38, who: 'ahmad', lines: ['I brought you fruit from the garden', 'Ammi, I picked these fresh for you', 'Here, the sweetest ones today'] },
  { at: 0.52, who: 'mother', lines: ['JazakAllahu khayran, beta', 'May Allah reward you, my son', 'Your visits are our joy'] },
  { at: 0.68, who: 'father', lines: ['May Allah be pleased with you', 'May Allah bless your life and deeds', 'May Allah grant you Jannah'] },
  { at: 0.84, who: 'ahmad', lines: ['Ameen', 'Ameen, ya Rabb', 'Ameen'] },
];
