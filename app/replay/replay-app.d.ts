// types of Kaiser's replay script (replay-app.js)
export type ReplayApi = {
  LC: unknown;
  days: [string, number, number, number, number, number, number, number][];
  candles: (week: string) => Promise<number[][]>;
  trades: (week: string) => Promise<unknown[][]>;
  ticks?: (week: string) => Promise<[number, number][]>;   // the Dukascopy ticks per UTC minute (Kaiser 22 Dec item 11)
};
export function startReplay(root: HTMLElement, api: ReplayApi): () => void;
