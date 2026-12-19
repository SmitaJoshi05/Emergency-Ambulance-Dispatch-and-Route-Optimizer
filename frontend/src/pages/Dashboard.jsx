// import { useAuth } from '../context/AuthContext';
// import { useNavigate } from 'react-router-dom';

// const ROLE_COLORS = {
//   admin:          '#6B46C1',
//   dispatcher:     '#2B6CB0',
//   driver:         '#276749',
//   hospital_staff: '#C05621',
// };

// export default function Dashboard() {
//   const { user, logout } = useAuth();
//   const navigate = useNavigate();

//   const handleLogout = () => {
//     logout();
//     navigate('/login');
//   };

//   return (
//     <div style={{ padding: '2rem', maxWidth: '600px', margin: '0 auto' }}>
//       <div style={{
//         display: 'flex', justifyContent: 'space-between',
//         alignItems: 'center', marginBottom: '1.5rem',
//       }}>
//         <h1 style={{ fontSize: '18px', fontWeight: '500' }}>Dashboard</h1>
//         <button onClick={handleLogout} style={{
//           padding: '6px 14px', border: '0.5px solid #ddd',
//           borderRadius: '8px', background: 'none',
//           fontSize: '13px', cursor: 'pointer',
//         }}>
//           Sign out
//         </button>
//       </div>

//       <div style={{
//         background: '#fff', border: '0.5px solid #eee',
//         borderRadius: '12px', padding: '1.25rem',
//       }}>
//         <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
//           <div style={{
//             width: '44px', height: '44px', borderRadius: '50%',
//             background: ROLE_COLORS[user?.role] || '#888',
//             display: 'flex', alignItems: 'center', justifyContent: 'center',
//             color: '#fff', fontWeight: '500', fontSize: '16px',
//           }}>
//             {user?.name?.charAt(0).toUpperCase()}
//           </div>
//           <div>
//             <p style={{ margin: 0, fontWeight: '500' }}>{user?.name}</p>
//             <p style={{ margin: 0, fontSize: '13px', color: '#888' }}>{user?.email}</p>
//             <a href="/ambulances" style={{ fontSize: '13px', color: '#2B6CB0' }}>
//               → View Ambulances
//             </a>
//           </div>
//           <span style={{
//             marginLeft: 'auto', fontSize: '11px', padding: '4px 10px',
//             borderRadius: '20px', background: ROLE_COLORS[user?.role] + '20',
//             color: ROLE_COLORS[user?.role], fontWeight: '500',
//           }}>
//             {user?.role}
//           </span>
//         </div>
//       </div>

//       <p style={{ marginTop: '1.5rem', fontSize: '13px', color: '#aaa', textAlign: 'center' }}>
//         Emergency dispatch and fleet management prototype.
//       </p>
//     </div>
//   );
// }

import NotificationLink from '../components/NotificationLink';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';

const ROLE_COLORS = {
  admin:          '#6B46C1',
  dispatcher:     '#2B6CB0',
  driver:         '#276749',
  hospital_staff: '#C05621',
};

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try { await logout(); navigate('/login'); } catch { alert('Could not sign out. Try again.'); }
  };

  return (
    <div style={{ padding: '2rem', maxWidth: '600px', margin: '0 auto' }}>
      
      {/* Header */}
      <div style={{
        display: 'flex', justifyContent: 'space-between',
        alignItems: 'center', marginBottom: '1.5rem',
      }}>
        <h1 style={{ fontSize: '18px', fontWeight: '500' }}>Dashboard</h1>
        <button onClick={handleLogout} style={{
          padding: '6px 14px', border: '0.5px solid #ddd',
          borderRadius: '8px', background: 'none',
          fontSize: '13px', cursor: 'pointer',
        }}>
          Sign out
        </button>
      </div>

      {/* User Card */}
      <div style={{
        background: '#fff', border: '0.5px solid #eee',
        borderRadius: '12px', padding: '1.25rem',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          
          <div style={{
            width: '44px', height: '44px', borderRadius: '50%',
            background: ROLE_COLORS[user?.role] || '#888',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff', fontWeight: '500', fontSize: '16px',
          }}>
            {user?.name?.charAt(0).toUpperCase()}
          </div>

          <div>
            <p style={{ margin: 0, fontWeight: '500' }}>{user?.name}</p>
            <p style={{ margin: 0, fontSize: '13px', color: '#888' }}>
              {user?.email}
            </p>
          </div>

          <span style={{
            marginLeft: 'auto', fontSize: '11px', padding: '4px 10px',
            borderRadius: '20px',
            background: ROLE_COLORS[user?.role] + '20',
            color: ROLE_COLORS[user?.role],
            fontWeight: '500',
          }}>
            {user?.role}
          </span>

        </div>
      </div>

      {/* Navigation Buttons */}
      <div style={{
        display: 'flex',
        gap: '10px',
        marginTop: '1.5rem',
        flexWrap: 'wrap'
      }}>

        <button onClick={() => navigate('/change-password')}>Change password</button>
        <button onClick={() => navigate('/tracking')}>Fleet tracking</button>
        <NotificationLink />
        {['admin','dispatcher'].includes(user?.role)&&<button onClick={()=>navigate('/operations')}>Operational exceptions</button>}
        {['admin','dispatcher','hospital_staff'].includes(user?.role)&&<button onClick={()=>navigate('/hospitals')}>Hospitals</button>}
        {['dispatcher','admin','hospital_staff','driver'].includes(user?.role) && (
          <button
            onClick={() => navigate('/emergencies')}
            style={{
              padding: '10px 20px',
              background: '#E53E3E',
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: '500',
              cursor: 'pointer'
            }}
          >
            Emergencies
          </button>
        )}

        {['dispatcher','admin','hospital_staff','driver'].includes(user?.role) && (
          <button
            onClick={() => navigate('/ambulances')}
            style={{
              padding: '10px 20px',
              background: '#fff',
              border: '0.5px solid #ddd',
              borderRadius: '8px',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            Ambulances
          </button>
        )}

      </div>

      {/* Footer */}
      <p style={{
        marginTop: '1.5rem',
        fontSize: '13px',
        color: '#aaa',
        textAlign: 'center'
      }}>
        Emergency dispatch and fleet management prototype.
      </p>

    </div>
  );
}
