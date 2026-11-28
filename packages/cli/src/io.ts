/**
 * Output streams, injectable so commands can be tested without touching the real console.
 * `out` carries everything an agent consumes (data, errors, suggestions) as TOON; `err` carries
 * human-oriented diagnostics such as reload logs from a running viewer server.
 */
export interface Io {
  out: (text: string) => void;
  err: (text: string) => void;
}

export const processIo: Io = {
  out: (text) => process.stdout.write(text.endsWith('\n') ? text : `${text}\n`),
  err: (text) => process.stderr.write(text.endsWith('\n') ? text : `${text}\n`),
};

/** Styles for `err` output only: stdout stays plain so agents never see escape codes. */
const useColor = () => process.stderr.isTTY && !process.env.NO_COLOR;
const wrap = (open: number, close: number) => (text: string) =>
  useColor() ? `\u001b[${open}m${text}\u001b[${close}m` : text;

export const style = {
  bold: wrap(1, 22),
  dim: wrap(2, 22),
  red: wrap(31, 39),
  green: wrap(32, 39),
  yellow: wrap(33, 39),
  cyan: wrap(36, 39),
};
