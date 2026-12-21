// What a reported chat message said, for the admin report screens. A member
// can edit a message after it's reported, so each report keeps the text as it
// was reported (ChatReport.bodyAtReport) and every earlier version is kept in
// ChatMessageEdit. Pure functions, no database.

// The text as it was first reported. Reports come newest first; reports from
// before edits existed carry no text (null).
export function reportedBody(reports) {
  for (let i = reports.length - 1; i >= 0; i -= 1) {
    if (reports[i].bodyAtReport != null) return reports[i].bodyAtReport;
  }
  return null;
}

// The reported text when it differs from what the message says now (edited
// or removed since), else null: nothing extra to show.
export function asReported(bodyAtReport, currentBody) {
  return bodyAtReport != null && bodyAtReport !== currentBody ? bodyAtReport : null;
}
