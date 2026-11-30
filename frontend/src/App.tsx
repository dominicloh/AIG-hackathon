import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Ask from "./screens/patient/Ask";
import Confirm from "./screens/patient/Confirm";
import Home from "./screens/patient/Home";
import Medicine from "./screens/patient/Medicine";
import Messages from "./screens/patient/Messages";
import QuickCheck from "./screens/patient/QuickCheck";
import Rewards from "./screens/patient/Rewards";
import Scan from "./screens/patient/Scan";
import Join from "./screens/patient/Join";
import Dashboard from "./screens/staff/Dashboard";
import Enrol from "./screens/staff/Enrol";
import PatientDetail from "./screens/staff/PatientDetail";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Patient app */}
        <Route path="/" element={<Home />} />
        <Route path="/scan" element={<Scan />} />
        <Route path="/scan/confirm" element={<Confirm />} />
        <Route path="/med/:id" element={<Medicine />} />
        <Route path="/med/:id/check" element={<QuickCheck />} />
        <Route path="/ask" element={<Ask />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/rewards" element={<Rewards />} />
        <Route path="/join" element={<Join />} />
        <Route path="/join/:token" element={<Join />} />
        {/* Pharmacist (staff) view */}
        <Route path="/staff" element={<Dashboard />} />
        <Route path="/staff/patient/:id" element={<PatientDetail />} />
        <Route path="/staff/enrol" element={<Enrol />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
