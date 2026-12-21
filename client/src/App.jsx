import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './AuthContext';
import GroupDetailPage from './GroupDetailPage';
import GroupsPage from './GroupsPage';
import LoginPage from './LoginPage';
import Navbar from './Navbar';
import ProtectedRoute from './ProtectedRoute';
import RegisterPage from './RegisterPage';

export default function App() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <Routes>
          <Route
            path="/"
            element={<Navigate to={user ? '/groups' : '/login'} replace />}
          />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/groups"
            element={
              <ProtectedRoute>
                <GroupsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/groups/:id"
            element={
              <ProtectedRoute>
                <GroupDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="*"
            element={<Navigate to={user ? '/groups' : '/login'} replace />}
          />
        </Routes>
      </main>
    </div>
  );
}
