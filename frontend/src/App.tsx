import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { Spinner } from "./components/ui";
import { useAuth } from "./contexts/AuthContext";
import Categories from "./pages/Categories";
import Dashboard from "./pages/Dashboard";
import Evaluation from "./pages/Evaluation";
import Features from "./pages/Features";
import Feedback from "./pages/Feedback";
import Gallery from "./pages/Gallery";
import { ForgotPassword, Login, Register, ResetPassword } from "./pages/Auth";
import Search from "./pages/Search";
import Studio from "./pages/Studio";
import Weights from "./pages/Weights";

function Protected() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  return user ? <Layout /> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password/:token" element={<ResetPassword />} />
      <Route element={<Protected />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/gallery" element={<Gallery />} />
        <Route path="/categories" element={<Categories />} />
        <Route path="/studio" element={<Studio />} />
        <Route path="/features" element={<Features />} />
        <Route path="/search" element={<Search />} />
        <Route path="/search/:sessionId" element={<Feedback />} />
        <Route path="/search/:sessionId/weights" element={<Weights />} />
        <Route path="/evaluation" element={<Evaluation />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
