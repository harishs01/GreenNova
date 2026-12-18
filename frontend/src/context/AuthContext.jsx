
import {
  createContext,
  useContext,
  useEffect,
  useState
} from "react";

import { onAuthStateChanged } from "firebase/auth";

import { auth } from "../config/firebase";

import {
  getUserProfile,
  logoutUser
} from "../services/authService";


// ==========================================
// 1. CREATE AUTH CONTEXT
// ==========================================

const AuthContext = createContext(null);


// ==========================================
// 2. AUTH PROVIDER
// ==========================================

export function AuthProvider({ children }) {

  const [user, setUser] = useState(null);

  const [profile, setProfile] = useState(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");


// ==========================================
// 3. MONITOR AUTHENTICATION STATE
// ==========================================

  useEffect(() => {

    let active = true;
    let requestId = 0;

    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {

        const currentRequest = ++requestId;

        setLoading(true);
        setError("");
        setUser(firebaseUser);
        setProfile(null);

        try {

          if (firebaseUser) {

            const data = await getUserProfile();

            if (active && currentRequest === requestId) {

              setProfile(data);

            }

          }

        } catch (err) {

          if (active && currentRequest === requestId) {

            setError("Unable to load user profile.");

            setProfile(null);

          }

        } finally {

          if (active && currentRequest === requestId) {

            setLoading(false);

          }

        }

      }
    );

    return () => {

      active = false;

      unsubscribe();

    };

  }, []);


// ==========================================
// 4. LOGOUT FUNCTION
// ==========================================

  const logout = async () => {

    await logoutUser();

  };


// ==========================================
// 5. REFRESH USER PROFILE
// ==========================================

  const refreshProfile = async () => {

    const uid = auth.currentUser?.uid;

    if (!uid) return;

    const data = await getUserProfile();

    if (auth.currentUser?.uid === uid) {

      setProfile(data);

      setError("");

    }

    return data;

  };


// ==========================================
// 6. CONTEXT VALUES
// ==========================================

  const value = {

    user,

    profile,

    loading,

    error,

    role: profile?.role || null,

    isAuthenticated: Boolean(user && profile),

    logout,

    refreshProfile

  };


// ==========================================
// 7. PROVIDE AUTH CONTEXT
// ==========================================

  return (

    <AuthContext.Provider value={value}>

      {children}

    </AuthContext.Provider>

  );

}


// ==========================================
// 8. CUSTOM AUTH HOOK
// ==========================================

export function useAuth() {

  const context = useContext(AuthContext);

  if (!context) {

    throw new Error(
      "useAuth must be used inside AuthProvider"
    );

  }

  return context;

}
