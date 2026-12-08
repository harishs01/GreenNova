import { useEffect, useState } from "react";
import axios from "axios";

function App() {

  const [data, setData] = useState(null);

  useEffect(() => {

    axios.get("http://localhost:8000/")
      .then(response => {
        setData(response.data);
      })
      .catch(error => {
        console.log(error);
      });

  }, []);

  return (
    <div>
      <h1>AGRILOOP AI</h1>
      <h2>Team GreenNova</h2>

      <p>
        {data ? data.status : "Connecting..."}
      </p>
    </div>
  );
}

export default App;