/** Retained legacy booking parser; active booking policies keep their existing stricter parsers. */
const toMin = (v: string) => {
      const m = v.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
      if (!m) return NaN;
      let h = +m[1],
        mi = +m[2];
      if (h === 12) h = 0;
      if (m[3].toUpperCase() === "PM") h += 12;
      return h * 60 + mi
    };
export const range = (v: string) => {
      const p = v.split(/\s*(?:—|–|-)\s*/);
      if (p.length !== 2) return null;
      const a = toMin(p[0]),
        e = toMin(p[1]);
      return Number.isFinite(a) && Number.isFinite(e) ? { start: a, end: e } : null
    };
export const overlaps = (a: string, b: string) => {
      const x = range(a),
        y = range(b);
      return !!x && !!y && x.start < y.end && y.start < x.end
    };

