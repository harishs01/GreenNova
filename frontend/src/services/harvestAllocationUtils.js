export function getHarvestBalance(plant, batch) {
  const total = Math.max(
    0,
    Math.floor(Number(plant.actual_yield_kg || 0) * 1000)
  );

  const individual = Number(
    batch?.total_quantity_g ??
    plant.seller_quantity_g ??
    0
  );

  const community = Number(
    plant.community_quantity_g ?? 0
  );

  const calculated = total - individual - community;

  const remaining = Number(
    plant.remaining_harvest_g ?? calculated
  );

  const valid =
    [total, individual, community, remaining].every(
      (value) => Number.isSafeInteger(value) && value >= 0
    ) &&
    remaining === calculated &&
    !(plant.seller_allocated && individual === 0) &&
    !(plant.community_allocated && community === 0);

  return {
    total,
    individual,
    community,
    remaining: valid ? remaining : 0,
    valid,
  };
}

export function cropMatches(plantName, projectName) {
  const plant = String(plantName || "").trim().toLowerCase();
  const project = String(projectName || "").trim().toLowerCase();

  return Boolean(project) && (
    plant === project ||
    plant.startsWith(`${project} -`)
  );
}

export function toGrams(value) {
  if (!/^\d+(\.\d{1,3})?$/.test(value)) return 0;

  const grams = Math.round(Number(value) * 1000);

  return Number.isSafeInteger(grams) ? grams : 0;
}