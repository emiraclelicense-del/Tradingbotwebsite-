// types of Kaiser's replay script (replay-app.js)
export type ReplayApi = {
  LC: unknown;
  days: [string, number, number, number, number, number, number, number][];
  candles: (week: string) => Promise<number[][]>;
  trades: (week: string) => Promise<unknown[][]>;
};
export function startReplay(root: HTMLElement, api: ReplayApi): () => void;
