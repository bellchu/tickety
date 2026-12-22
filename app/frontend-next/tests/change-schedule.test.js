const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");

const dates = loadPureTs("date-time.ts");
const { changeSchedule } = loadPureTs("change-schedule.ts", { "./date-time": dates });

function inZone(zone, run) {
  const original = process.env.TZ;
  process.env.TZ = zone;
  try {
    run();
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
}

test("title-only edits omit both original timestamps across offsets and clock changes", () => {
  for (const zone of ["America/Toronto", "Asia/Kathmandu", "Australia/Lord_Howe", "Europe/Paris", "UTC"]) {
    inZone(zone, () => {
      for (let day = 0; day < 365; day++) {
        const stamp = Date.UTC(2026, 0, day + 1, day % 24, 30, 43, 123);
        const record = {
          scheduled_start: new Date(stamp).toISOString().slice(0, -1),
          scheduled_end: new Date(stamp + 5000).toISOString(),
        };
        const result = changeSchedule(record);
        assert.equal(result.start.instant.getTime(), stamp);
        assert.equal(result.end.instant.getTime(), stamp + 5000);
        assert.deepEqual(result.fields, {});
        assert.deepEqual(changeSchedule(record, { local: result.start.local }).fields, {});
      }
    });
  }
});

test("edit in local time, change one endpoint or explicitly clear it", () => {
  inZone("America/Toronto", () => {
    const record = { scheduled_start: "2026-12-25T14:30:00", scheduled_end: "2026-12-25T13:00:00-05:00" };
    const result = changeSchedule(record);
    assert.equal(result.start.local, "2026-12-25T09:30");
    assert.equal(result.end.local, "2026-12-25T13:00");
    assert.deepEqual(changeSchedule(record, { local: "2026-12-25T10:45" }).fields, {
      scheduled_start: "2026-12-25T15:45:00.000Z",
    });
    assert.deepEqual(changeSchedule(record, undefined, { local: "" }).fields, { scheduled_end: null });
    assert.deepEqual(changeSchedule(null).fields, {});
    assert.equal(changeSchedule(record, { local: "2026-12-25T" }).fields, null);
    assert.equal(changeSchedule(record, { local: "2026-12-25T13:00" }).fields, null);
  });
});

test("skipped local minutes cannot silently roll forward", () => {
  inZone("America/Toronto", () => {
    const gap = changeSchedule(null, { local: "2026-03-08T02:30" });
    assert.equal(gap.fields, null);
    assert.match(gap.start.error, /doesn’t exist/);
    assert.deepEqual(changeSchedule(null, { local: "2026-03-08T01:59" }, { local: "2026-03-08T03:00" }).fields, {
      scheduled_start: "2026-03-08T06:59:00.000Z",
      scheduled_end: "2026-03-08T07:00:00.000Z",
    });
  });
});

test("a repeated hour needs an explicit instant and compares times in UTC", () => {
  inZone("America/Toronto", () => {
    const local = "2026-11-01T01:30";
    const first = "2026-11-01T05:30:00.000Z";
    const second = "2026-11-01T06:30:00.000Z";
    const result = changeSchedule(null, { local });
    assert.equal(result.fields, null);
    assert.deepEqual(result.start.options.map(value => value.toISOString()), [first, second]);
    assert.equal(changeSchedule(null, { local, occurrence: "invalid" }).fields, null);
    assert.deepEqual(changeSchedule(null, { local, occurrence: first }, { local, occurrence: second }).fields, {
      scheduled_start: first, scheduled_end: second,
    });
    assert.equal(changeSchedule(null, { local, occurrence: second }, { local, occurrence: first }).fields, null);
    const saved = { scheduled_start: "2026-11-01T06:30:42.995", scheduled_end: null };
    assert.equal(changeSchedule(saved).start.occurrence, second);
    assert.deepEqual(changeSchedule(saved).fields, {});
    assert.deepEqual(changeSchedule(saved, { local, occurrence: first }).fields, { scheduled_start: first });
  });
});

test("repeated local minutes can be half an hour apart", () => {
  inZone("Australia/Lord_Howe", () => {
    const result = changeSchedule(null, { local: "2026-04-05T01:45" });
    assert.equal(result.fields, null);
    assert.equal(result.start.options[1] - result.start.options[0], 30 * 60_000);
  });
});
