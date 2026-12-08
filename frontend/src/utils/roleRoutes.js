export function getDashboardRoute(role) {

  switch (role) {

    case "grower":
      return "/grower/dashboard";

    case "consumer":
      return "/consumer/dashboard";

    case "coordinator":
      return "/coordinator/dashboard";

    default:
      return "/unauthorized";
  }
}