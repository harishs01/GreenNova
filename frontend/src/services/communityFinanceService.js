import { getProjects } from "./projectService";
import { getProjectFinance } from "./financeService";

// ==========================================
// FINANCE UTILITIES
// ==========================================

const toPaise = (value) =>
  Math.round(Number(value || 0) * 100);

const toGrams = (value) =>
  Math.round(Number(value || 0) * 1000);

const toRupees = (value) => value / 100;

const toKg = (value) => value / 1000;

const getErrorMessage = (error) => {
  const detail = error.response?.data?.detail;

  if (typeof detail === "string") {
    return detail;
  }

  if (Array.isArray(detail)) {
    return detail.map((item) => item.msg).join(", ");
  }

  return error.message || "Unable to load finance data.";
};

// ==========================================
// COMMUNITY FINANCE SUMMARY
// ==========================================

export const getCommunityFinance = async (communityId) => {
  if (!communityId) {
    throw new Error("Community ID is required.");
  }

  // Fetch existing community projects

  const projectResponse = await getProjects(communityId);

  if (!Array.isArray(projectResponse?.projects)) {
    throw new Error("Invalid project list response.");
  }

  const allProjects = projectResponse.projects;

  // Prevent duplicate project aggregation

  const uniqueProjects = [
    ...new Map(
      allProjects
        .filter((project) => project.project_id)
        .map((project) => [
          project.project_id,
          project,
        ])
    ).values(),
  ];

  // Only projects accessible to this user

  const accessibleProjects = uniqueProjects.filter(
    (project) => project.is_participant === true
  );

  const projectFinances = [];
  const failedProjects = [];

  // Fetch finance data in small batches

  const batchSize = 5;

  for (
    let index = 0;
    index < accessibleProjects.length;
    index += batchSize
  ) {
    const batch = accessibleProjects.slice(
      index,
      index + batchSize
    );

    const results = await Promise.allSettled(
      batch.map(async (project) => {
        const finance = await getProjectFinance(
          communityId,
          project.project_id
        );

        if (
          !finance ||
          finance.project_id !== project.project_id
        ) {
          throw new Error("Invalid finance response.");
        }

        return {
          ...finance,
          project_name:
            finance.project_name || project.name,
        };
      })
    );

    results.forEach((result, resultIndex) => {
      if (result.status === "fulfilled") {
        projectFinances.push(result.value);
      } else {
        failedProjects.push({
          project_id: batch[resultIndex].project_id,
          project_name: batch[resultIndex].name,
          error: getErrorMessage(result.reason),
        });
      }
    });
  }

  // ==========================================
  // AGGREGATE FINANCIAL DATA
  // ==========================================

  let totalRevenue = 0;
  let totalPaid = 0;
  let totalUnpaid = 0;

  let totalDelivered = 0;
  let totalSold = 0;
  let totalUnsold = 0;

  let myRevenue = 0;
  let myFinalizedRevenue = 0;
  let myReceivedRevenue = 0;
  let myPendingRevenue = 0;

  let completedProjects = 0;
  let fulfilledProjects = 0;
  let finalizedProjects = 0;

  let pendingSettlements = 0;
  let paidSettlements = 0;

  const salesHistory = [];
  const settlements = [];

  projectFinances.forEach((finance) => {
    totalRevenue += toPaise(finance.total_revenue);

    totalPaid += toPaise(finance.total_paid);

    totalUnpaid += toPaise(
      finance.total_unpaid_revenue
    );

    totalDelivered += toGrams(
      finance.total_delivered_kg
    );

    totalSold += toGrams(finance.total_sold_kg);

    totalUnsold += toGrams(finance.total_unsold_kg);

    if (finance.status === "completed") {
      completedProjects++;
    }

    if (finance.status === "fulfilled") {
      fulfilledProjects++;
    }

    if (finance.finance_finalized) {
      finalizedProjects++;
    }

    // ==========================================
    // PERSONAL EARNINGS
    // ==========================================

    const personal = finance.my_finance;

    if (personal) {
      myRevenue += toPaise(personal.total_revenue);

      myFinalizedRevenue += toPaise(
        personal.finalized_revenue
      );

      myReceivedRevenue += toPaise(
        personal.received_revenue
      );

      if (personal.settlement_status === "pending") {
        myPendingRevenue += Math.max(
          0,
          toPaise(personal.finalized_revenue) -
            toPaise(personal.received_revenue)
        );
      }
    }

    // ==========================================
    // SALES HISTORY
    // ==========================================

    const sales = finance.sales_history || [];

    sales.forEach((sale) => {
      salesHistory.push({
        ...sale,

        project_id: finance.project_id,

        project_name: finance.project_name,

        record_key:
          `${finance.project_id}_${sale.transaction_id}`,
      });
    });

    // ==========================================
    // SETTLEMENT HISTORY
    // ==========================================

    const members = finance.member_finance || [];

    members.forEach((member) => {
      if (member.settlement_status === "pending") {
        pendingSettlements++;
      }

      if (member.settlement_status === "paid") {
        paidSettlements++;
      }

      if (
        !finance.finance_finalized ||
        !member.settlement_id
      ) {
        return;
      }

      settlements.push({
        ...member,

        project_id: finance.project_id,

        project_name: finance.project_name,

        record_key:
          `${finance.project_id}_${member.settlement_id}`,

        outstanding_revenue: toRupees(
          Math.max(
            0,
            toPaise(member.finalized_revenue) -
              toPaise(member.received_revenue)
          )
        ),

        is_creator: finance.is_creator,
      });
    });
  });

  // ==========================================
  // SORT TRANSACTION HISTORY
  // ==========================================

  const dateValue = (value) => {
    const timestamp = new Date(value).getTime();

    return Number.isFinite(timestamp)
      ? timestamp
      : 0;
  };

  salesHistory.sort(
    (first, second) =>
      dateValue(second.created_at) -
      dateValue(first.created_at)
  );

  // ==========================================
  // FINAL SUMMARY RESPONSE
  // ==========================================

  return {
    community_id: communityId,

    total_projects: uniqueProjects.length,

    accessible_projects: accessibleProjects.length,

    loaded_projects: projectFinances.length,

    restricted_projects:
      uniqueProjects.length -
      accessibleProjects.length,

    failed_projects: failedProjects,

    is_partial: failedProjects.length > 0,

    completed_projects: completedProjects,

    fulfilled_projects: fulfilledProjects,

    finalized_projects: finalizedProjects,

    total_revenue: toRupees(totalRevenue),

    total_paid: toRupees(totalPaid),

    total_unpaid_revenue: toRupees(totalUnpaid),

    total_delivered_kg: toKg(totalDelivered),

    total_sold_kg: toKg(totalSold),

    total_unsold_kg: toKg(totalUnsold),

    pending_settlements: pendingSettlements,

    paid_settlements: paidSettlements,

    my_finance: {
      total_revenue: toRupees(myRevenue),

      finalized_revenue: toRupees(
        myFinalizedRevenue
      ),

      received_revenue: toRupees(
        myReceivedRevenue
      ),

      pending_revenue: toRupees(
        myPendingRevenue
      ),
    },

    projects: projectFinances,

    sales_history: salesHistory,

    settlements,
  };
};