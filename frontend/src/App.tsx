import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import TaskListPage from "./pages/TaskListPage";
import TaskEditorPage from "./pages/TaskEditorPage";
import HistoryListPage from "./pages/HistoryListPage";
import HistoryDetailPage from "./pages/HistoryDetailPage";

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/tasks" replace />} />
        <Route path="/tasks" element={<TaskListPage />} />
        <Route path="/tasks/new" element={<TaskEditorPage mode="create" />} />
        <Route path="/tasks/:id" element={<TaskEditorPage mode="edit" />} />
        <Route path="/history" element={<HistoryListPage />} />
        <Route path="/history/:id" element={<HistoryDetailPage />} />
      </Routes>
    </Layout>
  );
}
