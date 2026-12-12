import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { DemoDatabase } from "../../../src/data/DemoDatabase";
import { LocalDataProvider } from "../../../src/data/LocalDataProvider";
import { DemoSeedService } from "../../../src/data/DemoSeedService";
import {
  buildStreakOverview,
  computeStreakFromQualifiedActivityTimestamps,
  createInitialUserStreakState,
  grantVip2MilestoneReward,
  recordQualifyingStudyActivity,
  resolveEffectiveSubscription,
} from "../../../src/lib/streakRewardEngine";
import {
  getUserStreakOverview,
  syncUserStreakAndVip2,
} from "../streakRewardService";
import studentRouter from "../routes";

function createInMemorySupabaseMock(currentUserId: string) {
  const rows: Array<Record<string, any>> = [];
  const profileUpdates: Array<{ userId: string; current_streak: number }> = [];

  const mock: any = {
    rows,
    profileUpdates,
    from(table: string) {
      if (table === "learning_activity_events") {
        let filterUserId: string | null = null;
        const builder: any = {
          select() {
            return builder;
          },
          eq(col: string, val: string) {
            if (col === "user_id") filterUserId = val;
            return builder;
          },
          order() {
            const data = rows
              .filter((r) => !filterUserId || r.user_id === filterUserId)
              .sort((a, b) =>
                String(a.occurred_at).localeCompare(String(b.occurred_at))
              );
            return Promise.resolve({ data, error: null });
          },
          upsert(payload: Record<string, any>) {
            const exists = rows.some(
              (r) =>
                r.user_id === payload.user_id &&
                r.dedup_key &&
                r.dedup_key === payload.dedup_key
            );
            if (!exists) {
              rows.push({
                id: `evt-${rows.length + 1}`,
                ...payload,
              });
            }
            return Promise.resolve({ data: payload, error: null });
          },
        };
        return builder;
      }

      if (table === "profiles") {
        let targetId: string | null = null;
        return {
          update(vals: Record<string, any>) {
            return {
              eq(col: string, val: string) {
                if (col === "id") targetId = val;
                if (targetId && typeof vals.current_streak === "number") {
                  profileUpdates.push({
                    userId: targetId,
                    current_streak: vals.current_streak,
                  });
                }
                return Promise.resolve({ data: null, error: null });
              },
            };
          },
        };
      }

      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle() {
          return Promise.resolve({ data: null, error: null });
        },
      };
    },
    __seedEvent(row: Record<string, any>) {
      rows.push({ id: `evt-${rows.length + 1}`, ...row });
    },
    __currentUserId: currentUserId,
  };

  return mock;
}

async function runTests() {
  console.log("Running Learning Streak & VIP 2 Reward Test Suite (14 cases)...");

  // 1. First study activity -> streak = 1
  {
    const base = createInitialUserStreakState("user-1", new Date("2026-05-01T10:00:00+07:00"));
    const res = recordQualifyingStudyActivity(base, {
      activityType: "lesson_completed",
      activityId: "lesson-1",
      occurredAt: "2026-05-01T10:00:00+07:00",
      timeZone: "Asia/Ho_Chi_Minh",
    });
    assert.equal(res.qualified, true);
    assert.equal(res.streakIncremented, true);
    assert.equal(res.overview.currentStreak, 1);
    assert.equal(res.overview.longestStreak, 1);
    assert.equal(res.overview.studiedToday, true);
    assert.equal(res.overview.maintenanceStatus, "maintained_today");
  }

  // 2. Consecutive local days -> streak increments
  {
    let state = createInitialUserStreakState("user-2");
    for (let day = 1; day <= 3; day++) {
      const res = recordQualifyingStudyActivity(state, {
        activityType: "quiz_completed",
        activityId: `quiz-${day}`,
        occurredAt: `2026-05-0${day}T15:00:00+07:00`,
        timeZone: "Asia/Ho_Chi_Minh",
      });
      state = res.state;
      assert.equal(res.overview.currentStreak, day);
    }
    assert.equal(state.longestStreak, 3);
  }

  // 3. Multiple study activities same local day -> increments once only
  {
    let state = createInitialUserStreakState("user-3");
    const r1 = recordQualifyingStudyActivity(state, {
      activityType: "lesson_completed",
      activityId: "l-1",
      occurredAt: "2026-05-10T08:00:00+07:00",
      timeZone: "Asia/Ho_Chi_Minh",
    });
    state = r1.state;
    const r2 = recordQualifyingStudyActivity(state, {
      activityType: "pomodoro_completed",
      activityId: "p-1",
      durationSeconds: 1500,
      occurredAt: "2026-05-10T21:30:00+07:00",
      timeZone: "Asia/Ho_Chi_Minh",
    });
    assert.equal(r2.qualified, true);
    assert.equal(r2.streakIncremented, false);
    assert.equal(r2.overview.currentStreak, 1);
  }

  // 4. Missing 1+ full days -> resets currentStreak, preserves longestStreak
  {
    let state = createInitialUserStreakState("user-4");
    for (let d = 1; d <= 5; d++) {
      state = recordQualifyingStudyActivity(state, {
        activityType: "lesson_completed",
        activityId: `l-${d}`,
        occurredAt: `2026-05-0${d}T18:00:00+07:00`,
        timeZone: "Asia/Ho_Chi_Minh",
      }).state;
    }
    assert.equal(state.currentStreak, 5);
    assert.equal(state.longestStreak, 5);

    // Check overview on Day 7 (missed Day 6) -> broken
    const brokenView = buildStreakOverview(
      state,
      new Date("2026-05-07T09:00:00+07:00"),
      "Asia/Ho_Chi_Minh"
    );
    assert.equal(brokenView.currentStreak, 0);
    assert.equal(brokenView.longestStreak, 5);
    assert.equal(brokenView.maintenanceStatus, "broken");

    // Resume on Day 7 -> currentStreak resets to 1, longestStreak remains 5
    const resumed = recordQualifyingStudyActivity(state, {
      activityType: "lesson_completed",
      activityId: "l-7",
      occurredAt: "2026-05-07T10:00:00+07:00",
      timeZone: "Asia/Ho_Chi_Minh",
    });
    assert.equal(resumed.overview.currentStreak, 1);
    assert.equal(resumed.overview.longestStreak, 5);
  }

  // 5. Local timezone boundary (Asia/Ho_Chi_Minh 23:55 vs 00:05 next local day across UTC same day)
  {
    // 2026-06-01T16:55:00Z == 2026-06-01 23:55:00+07:00
    // 2026-06-01T17:05:00Z == 2026-06-02 00:05:00+07:00 (both same UTC date 2026-06-01!)
    let state = createInitialUserStreakState("user-tz");
    const r1 = recordQualifyingStudyActivity(state, {
      activityType: "lesson_completed",
      activityId: "tz-1",
      occurredAt: "2026-06-01T16:55:00Z",
      timeZone: "Asia/Ho_Chi_Minh",
    });
    assert.equal(r1.activityLocalDate, "2026-06-01");
    assert.equal(r1.overview.currentStreak, 1);

    const r2 = recordQualifyingStudyActivity(r1.state, {
      activityType: "lesson_completed",
      activityId: "tz-2",
      occurredAt: "2026-06-01T17:05:00Z",
      timeZone: "Asia/Ho_Chi_Minh",
    });
    assert.equal(r2.activityLocalDate, "2026-06-02");
    assert.equal(r2.streakIncremented, true);
    assert.equal(r2.overview.currentStreak, 2);
  }

  // 6. Login/open/empty check-in/short study/break does NOT increment streak
  {
    const db = new DemoDatabase();
    const provider = new LocalDataProvider(db);
    await provider.resetService.resetAllDemoData();
    const before = await provider.getStreakOverview();

    // Empty check-in grants XP only, never increments streak
    const checkIn = await provider.performDemoCheckIn();
    assert.equal(checkIn.xpAdded, 15);
    const afterCheckIn = await provider.getStreakOverview();
    assert.equal(afterCheckIn.currentStreak, before.currentStreak);

    // Opening a lesson does NOT increment streak
    await provider.updateLessonProgress("lesson-vl10-b4-do-dich-chuyen", {
      action: "open",
    });
    const afterOpen = await provider.getStreakOverview();
    assert.equal(afterOpen.currentStreak, before.currentStreak);

    // < 5 min study session (120s) does NOT qualify for streak
    const shortRes = recordQualifyingStudyActivity(
      createInitialUserStreakState("short-u"),
      {
        activityType: "pomodoro_completed",
        activityId: "short-pomo",
        durationSeconds: 120,
        occurredAt: "2026-05-01T10:00:00+07:00",
        timeZone: "Asia/Ho_Chi_Minh",
      }
    );
    assert.equal(shortRes.qualified, false);
    assert.equal(shortRes.overview.currentStreak, 0);
  }

  // 7 & 8. Reaching 30 days -> auto-grants 15 days VIP 2; reloading/studying again on Day 30 never double-grants
  {
    let state = createInitialUserStreakState("user-30");
    const baseMs = Date.UTC(2026, 0, 1, 12, 0, 0);
    for (let i = 0; i < 29; i++) {
      const ts = new Date(baseMs + i * 86_400_000).toISOString();
      const res = recordQualifyingStudyActivity(state, {
        activityType: "lesson_completed",
        activityId: `d-${i + 1}`,
        occurredAt: ts,
        timeZone: "UTC",
      });
      state = res.state;
      assert.equal(res.newlyGrantedVip2, null);
    }
    assert.equal(state.currentStreak, 29);

    const day30Iso = new Date(baseMs + 29 * 86_400_000).toISOString();
    const res30 = recordQualifyingStudyActivity(state, {
      activityType: "lesson_completed",
      activityId: "d-30",
      occurredAt: day30Iso,
      timeZone: "UTC",
    });
    assert.equal(res30.overview.currentStreak, 30);
    assert.ok(res30.newlyGrantedVip2 !== null);
    assert.equal(res30.newlyGrantedVip2?.milestoneDays, 30);
    assert.equal(res30.overview.vip2.isActive, true);
    assert.equal(res30.overview.justReachedMilestone, 30);

    // Re-studying on Day 30 -> must NOT double-grant VIP 2
    const res30b = recordQualifyingStudyActivity(res30.state, {
      activityType: "quiz_completed",
      activityId: "d-30-extra",
      occurredAt: new Date(baseMs + 29 * 86_400_000 + 3600_000).toISOString(),
      timeZone: "UTC",
    });
    assert.equal(res30b.newlyGrantedVip2, null);
    assert.equal(res30b.state.vip2Reward.history.length, 1);
  }

  // 9. Day 60 & Day 90 -> repeatable VIP 2 grants
  {
    let state = createInitialUserStreakState("user-90");
    const baseMs = Date.UTC(2026, 0, 1, 12, 0, 0);
    const grants: number[] = [];
    for (let i = 0; i < 90; i++) {
      const res = recordQualifyingStudyActivity(state, {
        activityType: "pomodoro_completed",
        activityId: `p-${i + 1}`,
        durationSeconds: 1500,
        occurredAt: new Date(baseMs + i * 86_400_000).toISOString(),
        timeZone: "UTC",
      });
      state = res.state;
      if (res.newlyGrantedVip2) {
        grants.push(res.newlyGrantedVip2.milestoneDays);
      }
    }
    assert.deepEqual(grants, [30, 60, 90]);
    assert.equal(state.vip2Reward.history.length, 3);
  }

  // 10. Active VIP 2 stacking -> extends endDate by +15 days cleanly
  {
    const initial = createInitialUserStreakState("user-stack").vip2Reward;
    const t0 = new Date("2026-05-01T10:00:00Z");
    const first = grantVip2MilestoneReward(initial, {
      milestoneDays: 30,
      streakEpoch: 1,
      grantedAt: t0,
    });
    assert.ok(first.grantedItem);
    assert.equal(first.grantedItem?.stacked, false);
    const firstEnd = Date.parse(first.updated.activeEndDate!);

    // Grant second reward while first is still active (5 days later)
    const t1 = new Date("2026-05-06T10:00:00Z");
    const second = grantVip2MilestoneReward(first.updated, {
      milestoneDays: 30,
      streakEpoch: 2,
      grantedAt: t1,
    });
    assert.ok(second.grantedItem);
    assert.equal(second.grantedItem?.stacked, true);
    const secondEnd = Date.parse(second.updated.activeEndDate!);
    assert.equal(secondEnd - firstEnd, 15 * 86_400_000);
  }

  // 11 & 12. Auto-expiration reverts to underlying plan & never overwrites PLUS/PRO/FAMILY
  {
    const t0 = new Date("2026-05-01T10:00:00Z");
    const reward = grantVip2MilestoneReward(
      createInitialUserStreakState("user-exp").vip2Reward,
      { milestoneDays: 30, streakEpoch: 1, grantedAt: t0 }
    ).updated;

    // During 15 days: FREE elevates to PRO, FAMILY stays FAMILY, PLUS elevates to PRO
    const during = new Date("2026-05-10T10:00:00Z");
    const subFreeDuring = resolveEffectiveSubscription("FREE", reward, during);
    assert.equal(subFreeDuring.purchasedTier, "FREE");
    assert.equal(subFreeDuring.effectiveTier, "PRO");
    assert.equal(subFreeDuring.isVip2Active, true);

    const subPlusDuring = resolveEffectiveSubscription("PLUS", reward, during);
    assert.equal(subPlusDuring.purchasedTier, "PLUS");
    assert.equal(subPlusDuring.effectiveTier, "PRO");

    const subFamilyDuring = resolveEffectiveSubscription("FAMILY", reward, during);
    assert.equal(subFamilyDuring.purchasedTier, "FAMILY");
    assert.equal(subFamilyDuring.effectiveTier, "FAMILY");
    assert.equal(subFamilyDuring.isVip2Active, true);

    // After 15 days -> auto-expires back to purchasedTier
    const after = new Date("2026-05-17T10:00:00Z");
    const subFreeAfter = resolveEffectiveSubscription("FREE", reward, after);
    assert.equal(subFreeAfter.isVip2Active, false);
    assert.equal(subFreeAfter.effectiveTier, "FREE");

    const subPlusAfter = resolveEffectiveSubscription("PLUS", reward, after);
    assert.equal(subPlusAfter.isVip2Active, false);
    assert.equal(subPlusAfter.effectiveTier, "PLUS");
  }

  // 13. Strict per-user isolation (Demo profiles & Backend service + /api/student/streak auth)
  {
    // Demo profile isolation
    const db = new DemoDatabase();
    const seeder = new DemoSeedService(db);
    await seeder.seedAll();
    const provider = new LocalDataProvider(db);

    await provider.simulateSubscriptionCheckout({
      targetTier: "FAMILY",
      outcome: "payment_success",
    });
    const profiles = await provider.listFamilyProfiles();
    assert.ok(profiles.length >= 2);
    const p1 = profiles[0];
    const p2 = profiles[1];

    await provider.switchActiveProfile(p2.id);
    const p2Before = await provider.getStreakOverview();
    await provider.switchActiveProfile(p1.id);
    const p1Before = await provider.getStreakOverview();
    assert.notEqual(p1Before.userId, p2Before.userId);

    // Backend userA vs userB isolation
    const mockDb = createInMemorySupabaseMock("user-a");
    for (let i = 0; i < 30; i++) {
      const occurredAt = new Date(Date.UTC(2026, 4, 1, 10) + i * 86_400_000).toISOString();
      mockDb.__seedEvent({
        user_id: "user-a",
        event_type: "lesson_completed",
        duration_seconds: 0,
        dedup_key: `ua-${i}`,
        occurred_at: occurredAt,
        metadata: {},
      });
    }
    const syncA = await syncUserStreakAndVip2(mockDb, "user-a", {
      activityType: "lesson_completed",
      activityId: "ua-29",
      occurredAt: new Date(Date.UTC(2026, 4, 1, 10) + 29 * 86_400_000),
      timeZone: "UTC",
      serviceClientOverride: mockDb,
    });
    assert.equal(syncA.overview.currentStreak, 30);
    assert.equal(syncA.overview.vip2.isActive, true);
    assert.ok(syncA.newlyGrantedVip2);

    // Calling sync again on day 30 for user-a must NOT double-grant
    const syncA2 = await syncUserStreakAndVip2(mockDb, "user-a", {
      activityType: "quiz_completed",
      activityId: "ua-30-dup",
      occurredAt: new Date(Date.UTC(2026, 4, 1, 11) + 29 * 86_400_000),
      timeZone: "UTC",
      serviceClientOverride: mockDb,
    });
    assert.equal(syncA2.newlyGrantedVip2, null);

    // User B remains completely isolated (0 streak, no VIP 2)
    const ovB = await getUserStreakOverview(mockDb, "user-b", {
      timeZone: "UTC",
      now: new Date(Date.UTC(2026, 4, 30, 12)),
    });
    assert.equal(ovB.currentStreak, 0);
    assert.equal(ovB.vip2.isActive, false);

    // Unauthenticated /api/student/streak must reject with 401
    const app = express();
    app.use(express.json());
    app.use("/api/student", studentRouter);
    const server = app.listen(0);
    try {
      const addr = server.address() as { port: number };
      const unauthRes = await fetch(`http://127.0.0.1:${addr.port}/api/student/streak`);
      assert.equal(unauthRes.status, 401);
    } finally {
      server.close();
    }
  }

  // 14. UI cleanup verification (no Quản trị Demo, Focus Radio, or Study Room)
  {
    const root = process.cwd();
    assert.equal(
      fs.existsSync(path.join(root, "src/components/admin/DemoAdminPanel.tsx")),
      false
    );
    assert.equal(
      fs.existsSync(path.join(root, "src/app/(study-room)/study-room/page.tsx")),
      false
    );
    assert.equal(
      fs.existsSync(path.join(root, "src/components/LofiPlayer.tsx")),
      false
    );

    const appSource = fs.readFileSync(path.join(root, "src/App.tsx"), "utf8");
    assert.equal(appSource.includes("Quản trị Demo"), false);
    assert.equal(appSource.includes("Focus Radio"), false);
    assert.equal(appSource.includes("GLOBAL_TRACKS"), false);
    assert.equal(appSource.includes("study-room"), false);

    const adminSource = fs.readFileSync(
      path.join(root, "src/app/(admin)/admin/page.tsx"),
      "utf8"
    );
    assert.equal(adminSource.includes("DemoAdminPanel"), false);
    assert.equal(adminSource.includes("isDemoMode || !authzVerified || !isStaff"), true);

    const serverSource = fs.readFileSync(path.join(root, "server.ts"), "utf8");
    assert.equal(serverSource.includes("socket.io"), false);

    const dashSource = fs.readFileSync(
      path.join(root, "src/app/(dashboard)/dashboard/page.tsx"),
      "utf8"
    );
    assert.equal(dashSource.includes("Xin chào,"), true);
    assert.equal(dashSource.includes("Nhiệm vụ hằng ngày"), false);
    assert.equal(dashSource.includes("Gói tài khoản VIP"), false);
    assert.equal(dashSource.includes("Chuỗi học tập"), false);

    const journeySource = fs.readFileSync(
      path.join(root, "src/app/(learning-journey)/learning-journey/page.tsx"),
      "utf8"
    );
    assert.equal(journeySource.includes("Chuỗi ngày học"), true);
    assert.equal(journeySource.includes("Nhiệm vụ"), true);
    assert.equal(journeySource.includes("Coming Soon"), true);
    assert.equal(journeySource.includes("VIP 2"), true);
  }

  // Sanity check computeStreakFromQualifiedActivityTimestamps read-only flag
  {
    const tsList = Array.from({ length: 30 }, (_, i) => ({
      activityType: "lesson_completed" as const,
      activityId: `ro-${i}`,
      occurredAt: new Date(Date.UTC(2026, 0, 1, 10) + i * 86_400_000).toISOString(),
    }));
    const ro = computeStreakFromQualifiedActivityTimestamps(
      "u-ro",
      tsList,
      null,
      new Date(Date.UTC(2026, 0, 30, 12)),
      "UTC",
      { autoGrantMilestones: false }
    );
    assert.equal(ro.overview.currentStreak, 30);
    assert.equal(ro.overview.vip2.isActive, false);
  }

  console.log("ALL 14 STREAK & VIP 2 + UI CLEANUP TESTS PASSED.");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
