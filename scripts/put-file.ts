// 30 Dec: writes a file whole (a temporary file, then put in its place). On Windows that last step is refused (EPERM) while another program has
// the old file open: 43 times in 33 hours for the demo accounts' texts, and the accounts then waited for the next round, up to a minute.
// So it is tried again every 25 ms for at most `wait` ms; still refused = the error, as before
import { renameSync, writeFileSync } from "node:fs";
export function putFile(file: string, text: string | Uint8Array, wait = 3000): number {
  const tmp = `${file}.tmp`, t0 = Date.now(); writeFileSync(tmp, text);
  for (;;) {
    try { renameSync(tmp, file); return Date.now() - t0; }
    catch (e) {
      if (!["EPERM", "EACCES", "EBUSY"].includes((e as { code?: string }).code ?? "") || Date.now() - t0 >= wait) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}
