import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import Landing from "./pages/Landing.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import { RequireAuth } from "./lib/auth.jsx";
import PublicLayout from "./components/market/PublicLayout.jsx";

// App pages load on demand so the landing page stays light on phones
const AppLayout = lazy(() => import("./components/app/AppLayout.jsx"));
const Dashboard = lazy(() => import("./pages/Dashboard.jsx"));
const StrategyEditor = lazy(() => import("./pages/StrategyEditor.jsx"));
const GuidedBuilder = lazy(() => import("./pages/GuidedBuilder.jsx"));
const DescribeStrategy = lazy(() => import("./pages/DescribeStrategy.jsx"));
const PineLab = lazy(() => import("./pages/PineLab.jsx"));
const PineCourse = lazy(() => import("./pages/PineCourse.jsx"));
const PineLesson = lazy(() => import("./pages/PineLesson.jsx"));
const Signals = lazy(() => import("./pages/Signals.jsx"));
const Account = lazy(() => import("./pages/Account.jsx"));
const Marketplace = lazy(() => import("./pages/Marketplace.jsx"));
const AlgorithmPage = lazy(() => import("./pages/AlgorithmPage.jsx"));
const ExpertProfile = lazy(() => import("./pages/ExpertProfile.jsx"));
const ExpertProgram = lazy(() => import("./pages/ExpertProgram.jsx"));
const Admin = lazy(() => import("./pages/Admin.jsx"));
const FactSheet = lazy(() => import("./pages/FactSheet.jsx"));

export default function App() {
  return (
    <Suspense fallback={<div className="page-loading">Loading…</div>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route element={<PublicLayout />}>
          <Route path="/marketplace" element={<Marketplace />} />
          <Route path="/marketplace/:id" element={<AlgorithmPage />} />
          <Route path="/marketplace/:id/factsheet" element={<FactSheet />} />
          <Route path="/experts/:id" element={<ExpertProfile />} />
        </Route>
        <Route path="/app" element={<RequireAuth><AppLayout /></RequireAuth>}>
          <Route index element={<Dashboard />} />
          <Route path="strategies/guided" element={<GuidedBuilder />} />
          <Route path="strategies/describe" element={<DescribeStrategy />} />
          <Route path="strategies/:id" element={<StrategyEditor />} />
          <Route path="pine" element={<PineLab />} />
          <Route path="pine/learn" element={<PineCourse />} />
          <Route path="pine/learn/:lessonId" element={<PineLesson />} />
          <Route path="signals" element={<Signals />} />
          <Route path="account" element={<Account />} />
          <Route path="marketplace" element={<Marketplace />} />
          <Route path="marketplace/:id" element={<AlgorithmPage />} />
          <Route path="marketplace/:id/factsheet" element={<FactSheet />} />
          <Route path="experts" element={<ExpertProgram />} />
          <Route path="experts/:id" element={<ExpertProfile />} />
          <Route path="admin" element={<Admin />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
