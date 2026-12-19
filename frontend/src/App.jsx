import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import AppShell from './components/AppShell';
import Analytics from './pages/Analytics';
import PrivateRoute from './components/PrivateRoute';
import Notifications from './pages/Notifications';
import Operations from './pages/Operations';
import Hospitals from './pages/Hospitals';
import Tracking from './pages/Tracking';
import Ambulances from './pages/Ambulances';
import Login from './pages/Login';
import ChangePassword from './pages/ChangePassword';
import Dashboard from './pages/Dashboard';
import Unauthorized from './pages/Unauthorized';
import Emergencies     from './pages/Emergencies';
import CreateEmergency from './pages/CreateEmergency';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/change-password" element={<ChangePassword />} />
          <Route path="/unauthorized" element={<Unauthorized />} />

          <Route element={<PrivateRoute><AppShell /></PrivateRoute>}>
          <Route path="/dashboard" element={
            <PrivateRoute>
              <Dashboard />
            </PrivateRoute>
          } />

          <Route path="/notifications" element={<PrivateRoute><Notifications /></PrivateRoute>} />
          <Route path="/operations" element={<PrivateRoute allowedRoles={['admin','dispatcher']}><Operations /></PrivateRoute>} />

          <Route path="/hospitals" element={<PrivateRoute allowedRoles={['admin','dispatcher','hospital_staff']}><Hospitals /></PrivateRoute>} />

          <Route path="/tracking" element={<PrivateRoute allowedRoles={['dispatcher','admin','hospital_staff','driver']}><Tracking /></PrivateRoute>} />

          <Route path="/ambulances" element={
            <PrivateRoute allowedRoles={['dispatcher', 'admin', 'hospital_staff', 'driver']}>
              <Ambulances />
            </PrivateRoute>
          } />

          <Route path="/emergencies" element={
            <PrivateRoute allowedRoles={['dispatcher', 'admin', 'hospital_staff', 'driver']}>
              <Emergencies />
            </PrivateRoute>
          } />

          <Route path="/emergencies/new" element={
            <PrivateRoute allowedRoles={['dispatcher', 'admin']}>
              <CreateEmergency />
            </PrivateRoute>
          } />

          <Route path="/analytics" element={<PrivateRoute allowedRoles={['admin','dispatcher']}><Analytics /></PrivateRoute>} />
          </Route>
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
