// "Vrátit" of the week recalculation (/app/api/coach/week-recalc): every day
// it changed goes back as it was. The new session goes first, then the old
// one comes back: a local workout of the app's plan is restored, a workout
// that came only from Intervals.icu is saved anew from its copy, and a gym
// day gets its old exercises (or none, when the recalc made it). Each step
// done is taken off its item, so what could not be put back is returned with
// only the steps left, and a second tap finishes it. Newest first: a second
// Apply after a half-done one added its own items after the first one's.
export async function undoRecalcBackups(backups, ops) {
  const left = [];
  for (const b of [...(backups || [])].reverse()) {
    try {
      if (b.newEventId) { await ops.deletePlannedEvent({ eventId: b.newEventId }); b.newEventId = null; }
      if (b.newGym && !b.oldGymValues) { await ops.cancelGymPlan(b.date); b.newGym = false; }
      if (b.oldLocalEventId && b.oldEventDeleted) { await ops.restoreLocalWorkout(b.oldLocalEventId, b.link || null); b.oldEventDeleted = false; }
      if (b.oldEvent) { await ops.restoreEvent(b.oldEvent, b.oldEventId); b.oldEvent = null; }
      if (b.oldGymValues) { await ops.restoreGym(b.date, b.oldGymValues, b.oldGymTime || null); b.oldGymValues = null; }
    } catch (error) {
      console.error('Week recalc undo item failed', b.date, error?.message || error);
      left.unshift(b);
    }
  }
  return left;
}
