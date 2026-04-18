import { useNavigate } from 'react-router-dom';

export default function Unauthorized() {
  const navigate = useNavigate();
  return (
    <div style={{ padding: '3rem', textAlign: 'center' }}>
      <h2 style={{ fontSize: '18px', fontWeight: '500' }}>Access denied</h2>
      <p style={{ color: '#888', marginTop: '0.5rem', fontSize: '14px' }}>
        You don't have permission to view this page.
      </p>
      <button onClick={() => navigate('/dashboard')}
        style={{ marginTop: '1.5rem', padding: '8px 20px', borderRadius: '8px',
          border: '0.5px solid #ddd', background: 'none', cursor: 'pointer', fontSize: '14px' }}>
        Go to dashboard
      </button>
    </div>
  );
}