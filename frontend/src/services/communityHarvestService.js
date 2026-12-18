import { getAuth } from "firebase/auth";

import { getMyCommunities } from "./communityService";

import {
  getProjects,
  getProjectDetails,
} from "./projectService";

// ==========================================
// HELPERS
// ==========================================

const toGrams = (value) => {
  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    return 0;
  }

  return Math.round(number * 1000);
};

const toKg = (grams) => grams / 1000;

// ==========================================
// GET CURRENT USER'S COMMUNITY HARVESTS
// ==========================================

export const getCommunityHarvests = async () => {
  const user = getAuth().currentUser;

  if (!user) {
    throw new Error("Please log in first.");
  }

  const uid = user.uid;

  const records = [];
  const errors = [];

  const ensureSameUser = () => {
    if (getAuth().currentUser?.uid !== uid) {
      throw new Error("User session changed.");
    }
  };

  // ==========================================
  // 1. GET USER COMMUNITIES
  // ==========================================

  const communityData = await getMyCommunities();

  ensureSameUser();

  const communities = Array.isArray(communityData)
    ? communityData
    : communityData?.communities;

  if (!Array.isArray(communities)) {
    throw new Error("Unexpected community response.");
  }

  const uniqueCommunities = new Map();

  for (const community of communities) {
    const communityId =
      community.community_id || community.id;

    if (communityId) {
      uniqueCommunities.set(communityId, community);
    }
  }

  const visitedProjects = new Set();

  // ==========================================
  // 2. GET PROJECTS FROM EACH COMMUNITY
  // ==========================================

  for (const [communityId, community] of uniqueCommunities) {
    ensureSameUser();

    let projects;

    try {
      const projectData = await getProjects(communityId);

      ensureSameUser();

      projects = Array.isArray(projectData)
        ? projectData
        : projectData?.projects;

      if (!Array.isArray(projects)) {
        throw new Error("Unexpected project response.");
      }
    } catch (err) {
      ensureSameUser();

      errors.push({
        community_id: communityId,
        message:
          `Unable to load projects from ${
            community.name || "community"
          }.`,
      });

      continue;
    }

    // ==========================================
    // 3. GET INDIVIDUAL PROJECT CONTRIBUTIONS
    // ==========================================

    for (const project of projects) {
      ensureSameUser();

      if (project.is_participant !== true) {
        continue;
      }

      const projectId = project.project_id;

      if (!projectId) continue;

      const projectKey =
        `${communityId}_${projectId}`;

      if (visitedProjects.has(projectKey)) {
        continue;
      }

      visitedProjects.add(projectKey);

      try {
        const details = await getProjectDetails(
          communityId,
          projectId
        );

        ensureSameUser();

        if (details.project_id !== projectId) {
          throw new Error("Project response mismatch.");
        }

        const contribution = details.my_contribution;

        if (!contribution) continue;

        if (contribution.uid !== uid) {
          throw new Error("Contribution user mismatch.");
        }

        const crops = contribution.contributions;

        if (!Array.isArray(crops)) {
          throw new Error("Invalid contribution response.");
        }

        // ==========================================
        // 4. EXTRACT INDIVIDUAL HARVEST RECORDS
        // ==========================================

        const visitedCrops = new Set();

        for (const crop of crops) {
          const cropName = String(
            crop.crop_name || ""
          ).trim();

          if (!cropName) continue;

          const cropKey = cropName.toLowerCase();

          if (visitedCrops.has(cropKey)) continue;

          visitedCrops.add(cropKey);

          const harvestedGrams = toGrams(
            crop.harvested_kg
          );

          const deliveredGrams = toGrams(
            crop.delivered_kg
          );

          const committedGrams = toGrams(
            crop.committed_kg
          );

          const soldGrams = toGrams(
            crop.sold_kg
          );

          // Skip crops that have not been harvested.

          if (harvestedGrams <= 0) {
            continue;
          }

          let harvestStatus = "Harvested";

          if (deliveredGrams >= harvestedGrams) {
            harvestStatus = "Delivered";
          } else if (deliveredGrams > 0) {
            harvestStatus = "Partially delivered";
          }

          records.push({
            record_id:
              `community_${communityId}_${projectId}_${cropKey}`,

            source: "community",

            community_id: communityId,

            community_name:
              community.name || "Community",

            project_id: projectId,

            project_name:
              details.name ||
              project.name ||
              "Farming project",

            project_status:
              details.status || project.status,

            crop_name: cropName,

            committed_kg: toKg(committedGrams),

            harvested_kg: toKg(harvestedGrams),

            actual_yield_kg: toKg(harvestedGrams),

            delivered_kg: toKg(deliveredGrams),

            sold_kg: toKg(soldGrams),

            available_kg: toKg(
              Math.max(
                0,
                harvestedGrams - deliveredGrams
              )
            ),

            harvest_status: harvestStatus,

            harvested_at: null,

            quantity: null,
          });
        }
      } catch (err) {
        ensureSameUser();

        errors.push({
          community_id: communityId,
          project_id: projectId,
          message:
            `Unable to load harvests from ${
              project.name || "farming project"
            }.`,
        });
      }
    }
  }

  // ==========================================
  // 5. CALCULATE HARVEST STATISTICS
  // ==========================================

  ensureSameUser();

  const totalHarvestedGrams = records.reduce(
    (sum, record) =>
      sum + toGrams(record.harvested_kg),
    0
  );

  const totalDeliveredGrams = records.reduce(
    (sum, record) =>
      sum + toGrams(record.delivered_kg),
    0
  );

  const totalSoldGrams = records.reduce(
    (sum, record) =>
      sum + toGrams(record.sold_kg),
    0
  );

  return {
    user_id: uid,

    total_communities: uniqueCommunities.size,

    total_harvest_records: records.length,

    total_harvested_kg: toKg(
      totalHarvestedGrams
    ),

    total_delivered_kg: toKg(
      totalDeliveredGrams
    ),

    total_sold_kg: toKg(
      totalSoldGrams
    ),

    records,

    is_partial: errors.length > 0,

    errors,
  };
};