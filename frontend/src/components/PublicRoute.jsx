import { Navigate } from "react-router-dom";

import { useAuth } from "../context/AuthContext";

import { getDashboardRoute } from "../utils/roleRoutes";

export default function PublicRoute({ children }) {

  const { isAuthenticated, loading, role } = useAuth();

  // Wait until authentication is checked
  if (loading) {
    return <h2>Checking authentication...</h2>;
  }

  // Redirect already logged-in users
  if (isAuthenticated) {
    return (
      <Navigate
        to={getDashboardRoute(role)}
        replace
      />
    );
  }

  // Allow guests to access the page
  return children;
}