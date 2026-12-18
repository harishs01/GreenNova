import { getResources } from "./resourceService";
import { getProjects } from "./projectService";
import { getCommunityFinance } from "./communityFinanceService";

// ==========================================
// COMMUNITY OVERVIEW STATISTICS
// ==========================================

export const getCommunityOverview = async (communityId) => {
  if (!communityId) {
    throw new Error("Community ID is required.");
  }

  const results = await Promise.allSettled([
    getResources(communityId),
    getProjects(communityId),
    getCommunityFinance(communityId),
  ]);

  const [resourceResult, projectResult, financeResult] =
    results;

  const overview = {
    shared_resources: null,
    active_farming_goals: null,
    community_earnings: null,
    finance_partial: false,
    errors: [],
  };

  // ==========================================
  // SHARED RESOURCES
  // ==========================================

  if (resourceResult.status === "fulfilled") {
    const data = resourceResult.value;

    const resources = Array.isArray(data)
      ? data
      : data?.resources;

    if (Array.isArray(resources)) {
      overview.shared_resources = resources.length;
    } else {
      overview.errors.push(
        "Unexpected resource response."
      );
    }
  } else {
    overview.errors.push(
      "Unable to load shared resources."
    );
  }

  // ==========================================
  // ACTIVE FARMING GOALS
  // ==========================================

  if (projectResult.status === "fulfilled") {
    const data = projectResult.value;

    const projects = Array.isArray(data)
      ? data
      : data?.projects;

    if (Array.isArray(projects)) {
      overview.active_farming_goals = projects.filter(
        (project) =>
          ["planning", "cultivating"].includes(
            String(project.status).toLowerCase()
          )
      ).length;
    } else {
      overview.errors.push(
        "Unexpected farming project response."
      );
    }
  } else {
    overview.errors.push(
      "Unable to load farming goals."
    );
  }

  // ==========================================
  // COMMUNITY EARNINGS
  // ==========================================

  if (financeResult.status === "fulfilled") {
    const finance = financeResult.value;

    const revenue = finance?.total_revenue;

    const loaded = Number(
      finance?.loaded_projects || 0
    );

    const accessible = Number(
      finance?.accessible_projects || 0
    );

    const restricted = Number(
      finance?.restricted_projects || 0
    );

    overview.finance_partial = Boolean(
      finance?.is_partial || restricted > 0
    );

    if (accessible > 0 && loaded === 0) {
      overview.errors.push(
        "Project revenue could not be loaded."
      );
    } else if (accessible === 0 && restricted > 0) {
      overview.errors.push(
        "No accessible project revenue."
      );
    } else if (
      revenue !== null &&
      revenue !== undefined &&
      Number.isFinite(Number(revenue))
    ) {
      overview.community_earnings = Number(revenue);
    } else {
      overview.errors.push(
        "Unexpected finance response."
      );
    }
  } else {
    overview.errors.push(
      "Unable to load community earnings."
    );
  }

  return overview;
};