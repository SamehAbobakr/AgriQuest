// Clears per-item verification feedback for one stage and dismisses that stage's message.
export function clearLabItemFeedback(stage, ids, setItemFb, setStageMsg) {
  const list = Array.isArray(ids) ? ids : [ids];
  setItemFb((prev) => {
    let changed = false;
    const nextStage = { ...prev[stage] };
    for (const id of list) {
      if (nextStage[id]) {
        delete nextStage[id];
        changed = true;
      }
    }
    return changed ? { ...prev, [stage]: nextStage } : prev;
  });
  setStageMsg((prev) => (prev[stage] ? { ...prev, [stage]: null } : prev));
}
