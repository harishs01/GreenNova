import {
  BrowserRouter,
  Routes,
  Route,
  Link,
} from "react-router-dom";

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

        <Route path="/login" element={<Login />} />

        <Route path="/register" element={<Register />} />

        <Route
          path="/forgot-password"
          element={
            <Placeholder title="Reset your password" />
          }
        />

      </Routes>

    </BrowserRouter>
  );
}