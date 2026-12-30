// 30 Dec (team note): the switches turned on or off on the page (/api/switches, with the team's login), kept in one file beside the two site
// folders (C:\\sites\\data\\switch-changes.json on the server): each change with its minute, the oldest first. Server only.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readChanges, type SwChange } from "./golden-demos/switch-log";

const FILE = join(process.env.QUARTER_DIR || join(process.cwd(), "..", "data"), "switch-changes.json");
export const canStoreChanges = () => existsSync(dirname(FILE));
// a file that can not be read stops the read of the rows (the kept copy stays): never booked as if nothing had been changed
export const switchChanges = (): SwChange[] => (existsSync(FILE) ? readChanges(JSON.parse(readFileSync(FILE, "utf8"))) : []);
export function addChanges(add: SwChange[]): SwChange[] {
  const l = [...switchChanges(), ...add]; writeFileSync(FILE + ".tmp", JSON.stringify(l)); renameSync(FILE + ".tmp", FILE); return l;
}
