function compareArrival(a, b) {
  const aTime = new Date(a.queue_order_at || a.created_at).getTime();
  const bTime = new Date(b.queue_order_at || b.created_at).getTime();
  return aTime - bTime || Number(a.id) - Number(b.id);
}

function orderQueue(tokens, settings = {}, now = new Date()) {
  const interval = Math.max(1, Number(settings.priority_fairness_interval) || 4);
  const escalationMinutes = Math.max(1, Number(settings.priority_escalation_minutes) || 60);
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const effective = tokens.map((token) => {
    const waitedMinutes = (nowMs - new Date(token.queue_order_at || token.created_at).getTime()) / 60000;
    const escalated = Number(token.priority || 0) === 0 && waitedMinutes >= escalationMinutes;
    return {
      ...token,
      effective_priority: escalated ? 2 : Number(token.priority || 0),
    };
  });

  const priority = effective
    .filter((token) => token.effective_priority > 0)
    .sort((a, b) => b.effective_priority - a.effective_priority || compareArrival(a, b));
  const general = effective
    .filter((token) => token.effective_priority === 0)
    .sort(compareArrival);
  const ordered = [];
  let priorityRun = 0;
  while (priority.length || general.length) {
    if (priority.length && priorityRun < interval) {
      ordered.push(priority.shift());
      priorityRun += 1;
    } else if (general.length) {
      ordered.push(general.shift());
      priorityRun = 0;
    } else if (priority.length) {
      ordered.push(priority.shift());
      priorityRun += 1;
    }
  }
  return ordered;
}

module.exports = { orderQueue, compareArrival };