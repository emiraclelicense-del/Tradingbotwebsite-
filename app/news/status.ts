// News (Kaiser 18 Dec): the state of a row's actual figure, the same on the page and in the connector's news tool.
// - filled     the actual is there
// - upcoming   not released yet
// - checking   released less than 30 minutes ago: the server looks for it every minute (FXStreet, after 10 minutes also FXEmpire)
// - pending    released 30 minutes ago or more and still empty: missing (not zero)
// - no_figure  a release without a number (statement, speech, press conference, holiday): nothing to fill
export const RETRY_MS = 30 * 60000, BACKUP_AFTER_MS = 10 * 60000;
export type ActualStatus = "filled" | "upcoming" | "checking" | "pending" | "no_figure";

// titles whose calendar name differs from the sources' names: matched by this table (see app/api/news-sync/actuals.ts)
export const TITLE_PAIRS: { cur: string; title: RegExp; fxstreet: RegExp; fxempire: RegExp }[] = [
  { cur: "USD", title: /^(prelim|revised) uom consumer sentiment$/i, fxstreet: /^michigan consumer sentiment index$/i, fxempire: /^michigan consumer sentiment (prel|final)$/i },
  { cur: "USD", title: /^(prelim|revised) uom inflation expectations$/i, fxstreet: /^uom 1-year consumer inflation expectations?$/i, fxempire: /^michigan inflation expectations (prel|final)$/i },
  { cur: "USD", title: /^cb leading index m\/m$/i, fxstreet: /^(cb |conference board )?leading ind(ex|icators?)( mom)?$/i, fxempire: /^cb leading index mom$/i },
];
export const pairOf = (title: string, cur: string) => TITLE_PAIRS.find((p) => p.cur === cur.toUpperCase() && p.title.test(title.trim()));
const hasNum = (s: string | null | undefined) => /\d/.test(String(s ?? ""));

// a release that has a figure to fill: a previous or forecast number, or a title in the pair table
export const wantsFigure = (e: { title: string; country: string; impact?: string | null; previous?: string | null; forecast?: string | null }) =>
  e.impact !== "Holiday" && (hasNum(e.previous) || hasNum(e.forecast) || !!pairOf(e.title, e.country));

export function actualStatus(e: { title: string; country: string; impact?: string | null; at: string; previous?: string | null; forecast?: string | null; actual?: string | null }, now = Date.now()): ActualStatus {
  if (e.actual && String(e.actual).trim()) return "filled";
  const ms = Date.parse(e.at);
  if (ms > now) return "upcoming";
  if (!wantsFigure(e)) return "no_figure";
  return now - ms < RETRY_MS ? "checking" : "pending";
}
