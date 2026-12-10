import { useEffect, useState } from "react";

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN");

export default function MaterialsList({ materials = [] }) {
  const [checked, setChecked] = useState([]);

  useEffect(() => {
    setChecked([]);
  }, [materials]);

  function toggle(index) {
    setChecked((previous) =>
      previous.includes(index)
        ? previous.filter((item) => item !== index)
        : [...previous, index]
    );
  }

  return (
    <section className="gn-panel">
      <p className="gn-eyebrow">GARDEN ESSENTIALS</p>
      <h2>Materials checklist</h2>

      <p className="gn-muted">
        {checked.length} of {materials.length} items collected
      </p>

      <div className="gn-table-wrapper">
        <table className="gn-table">
          <thead>
            <tr>
              <th>Done</th>
              <th>Material</th>
              <th>Quantity</th>
              <th>Unit price</th>
              <th>Total</th>
            </tr>
          </thead>

          <tbody>
            {materials.map((item, index) => (
              <tr key={index}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Collected ${item.item_name}`}
                    checked={checked.includes(index)}
                    onChange={() => toggle(index)}
                  />
                </td>

                <td
                  className={
                    checked.includes(index) ? "gn-completed" : ""
                  }
                >
                  {item.item_name}
                </td>

                <td>{item.quantity}</td>
                <td>₹{money(item.unit_price_inr)}</td>
                <td>₹{money(item.total_cost_inr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}