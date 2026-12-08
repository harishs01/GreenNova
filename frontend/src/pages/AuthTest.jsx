import { useAuth } from "../context/AuthContext";

export default function AuthTest() {

  const {
    user,
    profile,
    role,
    loading,
    error,
    isAuthenticated,
    logout,
    refreshProfile
  } = useAuth();

  if (loading) {
    return <h2>Checking authentication...</h2>;
  }

  return (
    <div style={{ padding: "40px" }}>

      <h1>AuthContext Testing Page</h1>

      <p>
        Authenticated: {String(isAuthenticated)}
      </p>

      <p>UID: {user?.uid || "None"}</p>

      <p>Name: {profile?.name || "None"}</p>

      <p>Email: {user?.email || "None"}</p>

      <p>Role: {role || "None"}</p>

      <p>Loading: {String(loading)}</p>

      <p>Error: {error || "None"}</p>

      <button
  onClick={async () => {
    try {
      await refreshProfile();
      alert("Profile refreshed successfully!");
    } catch {
      alert("Profile refresh failed!");
    }
  }}
  disabled={!user}
  style={{
    backgroundColor: "green",
    color: "white",
    padding: "10px 20px",
    marginRight: "15px",
    borderRadius: "5px",
    cursor: "pointer"
  }}
>
  Refresh Profile
</button>

<button
  onClick={async () => {
    try {
      await logout();
      alert("Logout successful!");
    } catch {
      alert("Logout failed!");
    }
  }}
  disabled={!user}
  style={{
    backgroundColor: "red",
    color: "white",
    padding: "10px 20px",
    borderRadius: "5px",
    cursor: "pointer"
  }}
>
  Logout
</button>

    </div>
  );
}