
import {
  Leaf,
  LayoutDashboard,
  Sprout,
  Layers,
  Flower2,
  Scan,
  ShoppingBasket,
  BookOpen,
  History,
  Users,
  CloudSun,
  Store,
  LogOut
} from "lucide-react";

import { useNavigate } from "react-router-dom";

export default function GrowerSidebar({
  active,
  onNavigate,
  onLogout
}) {

  const navigate = useNavigate();

  const menu = [

    {
      id: "seller",
      label: "Seller Studio",
      icon: Store
    },

    {
      id: "overview",
      label: "Overview",
      icon: LayoutDashboard
    },

    {
      id: "planner",
      label: "AI Garden Planner",
      icon: Sprout
    },

    {
      id: "plans",
      label: "Saved Garden Plans",
      icon: Layers
    },

    {
      id: "garden",
      label: "My Active Garden",
      icon: Flower2
    },

    // LIVE WEATHER DASHBOARD

    {
      id: "weather",
      label: "Garden Weather",
      icon: CloudSun
    },

    {
      id: "disease",
      label: "Plant Health Scanner",
      icon: Scan
    },

    {
      id: "results",
      label: "Selected Garden Plan",
      icon: Leaf
    },

    {
      id: "materials",
      label: "Materials & Budget",
      icon: ShoppingBasket
    },

    {
      id: "guide",
      label: "Growing Guide",
      icon: BookOpen
    },

    {
      id: "harvest",
      label: "Harvest History",
      icon: History
    },

    // COMMUNITY DASHBOARD

    {
      id: "community",
      label: "Community",
      icon: Users
    }

  ];

  const handleNavigation = (id) => {

  if (id === "seller") {
    navigate("/seller/dashboard");
    return;
  }

  if (id === "community") {
    navigate("/community-preview");
    return;
  }

  onNavigate(id);
};

  return (

    <aside className="gn-sidebar">

      <div className="gn-brand">

        <Leaf size={28} />

        <span>GREENNOVA</span>

      </div>

      <p className="gn-sidebar-caption">
        GROWER WORKSPACE
      </p>

      <nav className="gn-navigation">

        {menu.map(({ id, label, icon: Icon }) => (

          <button
            key={id}
            className={`gn-nav-item ${
              active === id ? "active" : ""
            }`}
            onClick={() => handleNavigation(id)}
          >

            <Icon size={19} />

            <span>{label}</span>

          </button>

        ))}

      </nav>

      <div className="gn-sidebar-bottom">

        <div className="gn-sidebar-note">

          <Leaf size={24} />

          <p>
            Small spaces.
            <br />
            Greener living.
          </p>

        </div>

        <button
          className="gn-nav-item"
          onClick={onLogout}
        >

          <LogOut size={19} />

          Sign out

        </button>

      </div>

    </aside>

  );
}
