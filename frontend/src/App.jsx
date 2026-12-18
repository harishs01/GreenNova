import AuthTest from "./pages/AuthTest";
import ProtectedRoute from "./components/ProtectedRoute";
import PublicRoute from "./components/PublicRoute";
import GrowerDashboard from "./pages/grower/GrowerDashboard";
import CommunityHome from "./pages/community/CommunityHome";
import CommunityDetails from "./pages/community/CommunityDetails";

import {
  BrowserRouter,
  Routes,
  Route,
  Link,
} from "react-router-dom";

import "./config/firebase";

import Home from "./pages/Home";
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";

import "./App.css";

function Placeholder({ title }) {
  return (
    <div className="placeholder-page">
      <h1>{title}</h1>
      <p>This page is under development.</p>

      <Link to="/" className="primary-button">
        Back to Home
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>

        <Route path="/" element={<Home />} />

        <Route
          path="/login"
          element={
            <PublicRoute>
              <Login />
            </PublicRoute>
          }
        />

        <Route
          path="/register"
          element={
            <PublicRoute>
              <Register />
            </PublicRoute>
          }
        />

        <Route
          path="/forgot-password"
          element={
            <Placeholder title="Reset your password" />
          }
        />

        <Route
          path="/auth-test"
          element={<AuthTest />}
        />

        <Route
          path="/grower/dashboard"
          element={
            <ProtectedRoute allowedRoles={["grower"]}>
              <GrowerDashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/community-preview"
          element={
            <ProtectedRoute allowedRoles={["grower"]}>
              <CommunityHome />
            </ProtectedRoute>
          }
        />
        <Route
          path="/community/:communityId"
          element={
            <ProtectedRoute allowedRoles={["grower"]}>
              <CommunityDetails />
            </ProtectedRoute>
            }
        />

        <Route
          path="/consumer/dashboard"
          element={
            <ProtectedRoute allowedRoles={["consumer"]}>
              <Placeholder title="Consumer Dashboard" />
            </ProtectedRoute>
          }
        />

        <Route
          path="/coordinator/dashboard"
          element={
            <ProtectedRoute allowedRoles={["coordinator"]}>
              <Placeholder title="Coordinator Dashboard" />
            </ProtectedRoute>
          }
        />

        <Route
          path="/unauthorized"
          element={
            <Placeholder title="403 - Access Denied" />
          }
        />

      </Routes>
    </BrowserRouter>
  );
}