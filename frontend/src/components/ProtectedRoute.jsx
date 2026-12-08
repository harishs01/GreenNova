import { Navigate, useLocation } from "react-router-dom";

import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({
  children,
  allowedRoles
}) {

  const {
    user,
    isAuthenticated,
    loading,
    role,
    error,
    refreshProfile,
    logout
  } = useAuth();

  const location = useLocation();


  // 1. CHECK LOADING

  if (loading) {
    return <h2>Checking authentication...</h2>;
  }


  // 2. CHECK FIREBASE SESSION

  if (!user) {
    return (
      <Navigate
        to="/login"
        state={{ from: location }}
        replace
      />
    );
  }


  // 3. CHECK APPLICATION PROFILE

  if (!isAuthenticated || error) {
    return (
      <div>
        <h2>Unable to load your profile.</h2>

        <button onClick={() => {
          refreshProfile().catch(() => {
            alert("Profile loading failed.");
          });
        }}>
          Retry
        </button>

        <button onClick={() => {
          logout().catch(() => {
            alert("Logout failed.");
          });
        }}>
          Logout
        </button>
      </div>
    );
  }


  // 4. CHECK USER ROLE

  if (
    allowedRoles &&
    !allowedRoles.includes(role)
  ) {
    return <Navigate to="/unauthorized" replace />;
  }


  // 5. ALLOW ACCESS

  return children;
}