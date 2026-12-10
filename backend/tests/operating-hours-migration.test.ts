import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
test("extending closing hours preserves full-day leave and historical/partial periods", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(
      "CREATE TABLE CoachAvailabilityBlock(id TEXT PRIMARY KEY, date TEXT, kind TEXT, startMinute INT, endMinute INT, revision INT, updatedAt DATETIME); CREATE TABLE CoachAvailabilityRevision(id INT PRIMARY KEY, revision INT); INSERT INTO CoachAvailabilityRevision VALUES (1,7)",
    );
    const insert = db.prepare(
      "INSERT INTO CoachAvailabilityBlock VALUES(?,?,?,?,?,1,CURRENT_TIMESTAMP)",
    );
    insert.run("full", "9999-12-01", "OFF_DUTY", 360, 1260);
    insert.run("history", "2000-01-01", "OFF_DUTY", 360, 1260);
    insert.run("partial", "9999-12-01", "OFF_DUTY", 480, 1260);
    insert.run("explicit", "9999-12-01", "BLOCKED", 360, 1260);
    db.exec(
      readFileSync(
        new URL(
          "../prisma/migrations/20261210160000_extend_operating_hours/migration.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const get = (id: string) =>
      db.prepare("SELECT * FROM CoachAvailabilityBlock WHERE id=?").get(id)!;
    assert.equal(get("full").endMinute, 1320);
    assert.equal(get("full").revision, 2);
    for (const id of ["history", "partial", "explicit"]) {
      assert.equal(get(id).endMinute, 1260);
      assert.equal(get(id).revision, 1);
    }
    assert.equal(
      db.prepare("SELECT revision FROM CoachAvailabilityRevision").get()!
        .revision,
      8,
    );
  } finally {
    db.close();
  }
});
