import { Route, Routes } from "react-router-dom";
import { Toaster } from "@pos/ui";
import CreateAccount from "./pages/CreateAccount";
import Dashboard from "./pages/Dashboard";
import Landing from "./pages/Landing";

function App(): React.JSX.Element {
  return (
    <>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/create-account" element={<CreateAccount />} />
        <Route path="/app/dashboard" element={<Dashboard />} />
      </Routes>
      <Toaster />
    </>
  );
}

export default App;
