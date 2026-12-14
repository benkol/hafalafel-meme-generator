// Minimal reader for the phpMyAdmin/MySQL dump of the old site.
// Returns { tableName: [ {col: value, ...}, ... ] } for every INSERT statement.

export function parseDump(sql) {
  const tables = {};
  const re = /INSERT INTO `(\w+)` \(([^)]*)\) VALUES\s*/g;
  let m;
  while ((m = re.exec(sql))) {
    const table = m[1];
    const cols = m[2].split(",").map((c) => c.trim().replace(/`/g, ""));
    const { rows, end } = readTuples(sql, re.lastIndex);
    re.lastIndex = end;
    const list = (tables[table] ??= []);
    for (const r of rows) {
      if (r.length !== cols.length) throw new Error(`${table}: row has ${r.length} values, expected ${cols.length}`);
      list.push(Object.fromEntries(cols.map((c, i) => [c, r[i]])));
    }
  }
  return tables;
}

const ESC = { n: "\n", r: "\r", t: "\t", 0: "\0", b: "\b", Z: "\x1a" };

function readTuples(s, i) {
  const rows = [];
  for (;;) {
    while (/\s|,/.test(s[i])) i++;
    if (s[i] === ";") return { rows, end: i + 1 };
    if (s[i] !== "(") throw new Error(`Unexpected '${s[i]}' at ${i}`);
    i++;
    const row = [];
    for (;;) {
      while (s[i] === " ") i++;
      if (s[i] === "'") {
        let v = "";
        i++;
        for (;;) {
          const ch = s[i];
          if (ch === "\\") {
            const nx = s[i + 1];
            v += ESC[nx] ?? nx;
            i += 2;
          } else if (ch === "'" && s[i + 1] === "'") {
            v += "'";
            i += 2;
          } else if (ch === "'") {
            i++;
            break;
          } else {
            v += ch;
            i++;
          }
        }
        row.push(v);
      } else {
        let j = i;
        while (s[j] !== "," && s[j] !== ")") j++;
        const raw = s.slice(i, j).trim();
        row.push(raw === "NULL" ? null : Number(raw));
        i = j;
      }
      while (s[i] === " ") i++;
      if (s[i] === ",") {
        i++;
        continue;
      }
      if (s[i] === ")") {
        i++;
        break;
      }
      throw new Error(`Unexpected '${s[i]}' at ${i}`);
    }
    rows.push(row);
  }
}
