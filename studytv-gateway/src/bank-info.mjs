import { snapshotCounts } from "./bank-counts.mjs";

// v3 is the frozen 3,150-question starter snapshot. A staged v4 index is
// never evidence that the paired TV has installed the corresponding APK.
export function bankInfo(grade, level, version = 4) {
  const counts = version === 4
    ? [...snapshotCounts[grade + "_" + level]]
    : [grade === 3 ? 100 : 50, 50, 50, 50];
  return { grade, level, total: counts.reduce((a, b) => a + b, 0), counts,
    source: "bundled-apk", version: version === 4 ? 4 : 3 };
}

export function catalogFor(reportedVersion) {
  const version = reportedVersion === 4 ? 4 : 3;
  return { catalogVersion: version, reportedBankVersion: reportedVersion ?? null,
    countsMatchReportedVersion: version === reportedVersion };
}
