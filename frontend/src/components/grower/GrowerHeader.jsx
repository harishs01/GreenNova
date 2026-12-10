import { Leaf } from "lucide-react";

export default function GrowerHeader({ name }) {
  const displayName = name || "Grower";

  return (
    <header className="gn-header">
      <div>
        <p className="gn-eyebrow">YOUR GREEN JOURNEY</p>
        <h1>Welcome, {displayName}.</h1>
        <p>Make room for a little more green.</p>
      </div>

      <div className="gn-profile">
        <Leaf size={19} />

        <div className="gn-avatar">
          {displayName.charAt(0).toUpperCase()}
        </div>
      </div>
    </header>
  );
}