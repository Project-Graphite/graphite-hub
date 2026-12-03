import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { recordDeploy, validReport, type DeployReport } from './deploys.ts';
import { memoryDatabase, recordingBus } from './testing.ts';

const REPORT: DeployReport = {
  project: 'strata',
  tag: 'sha-0123456789abcdef',
  startedAt: '2026-11-20T10:00:00.000Z',
  finishedAt: '2026-11-20T10:01:30.000Z',
  ok: true,
  healthStatus: 200,
  healthMs: 42,
  by: 'AmrMsCLL',
};

function setup() {
  const db = memoryDatabase();
  const { bus, recorded } = recordingBus();
  const rows = () =>
    db
      .prepare('SELECT project, tag, started_at, ok FROM deploys ORDER BY id')
      .all()
      .map((row) => ({ ...row }));
  return { db, bus, recorded, rows };
}

describe('deploy reports', () => {
  it('accepts a report with a project slug, a tag, two times and an outcome, and nothing less', () => {
    assert.ok(validReport(REPORT));
    assert.ok(
      validReport({ ...REPORT, healthStatus: undefined, healthMs: undefined, by: undefined }),
    );
    for (const report of [
      null,
      'strata',
      { ...REPORT, project: 'Strata' },
      { ...REPORT, project: '../strata' },
      { ...REPORT, tag: 7 },
      { ...REPORT, startedAt: 'yesterday' },
      { ...REPORT, finishedAt: undefined },
      { ...REPORT, ok: 'true' },
    ]) {
      assert.equal(validReport(report), false, JSON.stringify(report));
    }
  });

  it('records a deploy once per project and start time, however often the report arrives', async () => {
    const { db, bus, recorded, rows } = setup();
    await recordDeploy(db, bus, REPORT);
    await recordDeploy(db, bus, REPORT);
    await recordDeploy(db, bus, { ...REPORT, ok: false, finishedAt: '2026-11-20T10:05:00.000Z' });
    assert.deepEqual(rows(), [
      { project: 'strata', tag: 'sha-0123456789abcdef', started_at: REPORT.startedAt, ok: 1 },
    ]);
    assert.equal(recorded.length, 1);
    await recordDeploy(db, bus, { ...REPORT, startedAt: '2026-11-21T10:00:00.000Z' });
    assert.equal(rows().length, 2);
    assert.equal(recorded.length, 2);
  });

  it('tells the console the project, the short tag, the outcome and how long it took', async () => {
    const { db, bus, recorded } = setup();
    await recordDeploy(db, bus, { ...REPORT, ok: false });
    const [event] = recorded;
    assert.equal(event.public, true);
    assert.equal(event.topic, 'deploys');
    assert.equal(event.summary, 'strata failed to deploy 0123456');
    assert.equal(event.detail.durationMs, 90_000);
    assert.equal(event.at, REPORT.finishedAt);
  });
});
