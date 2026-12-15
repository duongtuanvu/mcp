// Development-only: index static JSON counts. Never synthesize or ship question text to the Worker.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const directory = new URL("../../studytv-poc/app/src/main/assets/banks/", import.meta.url);
const output = new URL("../src/bank-counts.mjs", import.meta.url);
const files = new Set(readdirSync(directory).filter(name => name.endsWith(".json")));
const rows = [];
for (let grade = 1; grade <= 5; grade++) {
  for (const level of ["medium", "hard", "very-hard"]) {
    const counts = [0, 1, 2, 3].map(subject => {
      const name = grade + "_" + subject + "_" + level + ".json";
      if (!files.delete(name)) throw Error("Missing " + name);
      const bank = JSON.parse(readFileSync(new URL(name, directory), "utf8"));
      if (bank.schemaVersion !== 1 || bank.grade !== grade || bank.subject !== subject ||
          bank.level !== level || !Array.isArray(bank.questions) || bank.questions.length === 0)
        throw Error("Invalid bank " + name);
      return bank.questions.length;
    });
    rows.push('  "' + grade + '_' + level + '": ' + JSON.stringify(counts));
  }
}
if (files.size) throw Error("Unexpected banks: " + [...files].join(", "));
const source = "// Build-time index only. Refresh with npm run banks:sync in studytv-gateway.\n" +
  "export const snapshotCounts = {\n" + rows.join(",\n") + "\n};\n";
if (process.argv.includes("--check")) {
  if (readFileSync(output, "utf8").replaceAll("\r\n", "\n") !== source)
    throw Error("Stale count index; run npm run banks:sync in studytv-gateway");
} else {
  writeFileSync(output, source);
}
