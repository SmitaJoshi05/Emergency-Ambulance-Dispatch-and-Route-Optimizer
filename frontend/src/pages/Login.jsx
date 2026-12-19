import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const ROLE_REDIRECTS = {
  admin:          '/dashboard',
  dispatcher:     '/dashboard',
  driver:         '/dashboard',
  hospital_staff: '/dashboard',
};

export default function Login() {
  const { login, user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const [showPw, setShowPw]     = useState(false);

  if (authLoading) return <p>Loading...</p>;
  if (user) return <Navigate to={user.must_change_password?'/change-password':'/dashboard'} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data=await login(email,password);
      navigate(data.user.must_change_password?'/change-password':(ROLE_REDIRECTS[data.user.role]||'/dashboard'));
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const styles = {
    page: {
      minHeight: '100vh', display: 'flex',
      alignItems: 'center', justifyContent: 'center',
      backgroundColor: '#e9eff4', padding: '1rem',
    },
    card: {
      background: '#fff', borderRadius: '12px',
      border: '0.5px solid rgba(0,0,0,0.1)',
      padding: '2rem', width: '100%', maxWidth: '380px',
    },
    logo: {
      display: 'flex', alignItems: 'center',
      gap: '10px', marginBottom: '1.75rem',
    },
    icon: {
      width: '36px', height: '36px', borderRadius: '8px',
      background: '#136c79', display: 'flex',
      alignItems: 'center', justifyContent: 'center',
    },
    title: { fontSize: '15px', fontWeight: '500', margin: 0 },
    sub:   { fontSize: '11px', color: '#888', margin: 0 },
    label: { display: 'block', fontSize: '12px', fontWeight: '500', color: '#666', marginBottom: '6px' },
    input: {
      width: '100%', height: '38px', padding: '0 12px',
      border: '0.5px solid #ddd', borderRadius: '8px',
      fontSize: '14px', outline: 'none', boxSizing: 'border-box',
    },
    btn: {
      width: '100%', height: '40px', background: '#136c79',
      color: '#fff', border: 'none', borderRadius: '8px',
      fontSize: '14px', fontWeight: '500', cursor: 'pointer',
      marginTop: '0.25rem', opacity: loading ? 0.7 : 1,
    },
    error: {
      background: '#fff5f5', border: '0.5px solid #feb2b2',
      borderRadius: '8px', padding: '10px 12px',
      fontSize: '13px', color: '#c53030', marginBottom: '1rem',
    },
    group: { marginBottom: '1rem' },
    pwWrap: { position: 'relative' },
    pwBtn: {
      position: 'absolute', right: '10px', top: '50%',
      transform: 'translateY(-50%)', background: 'none',
      border: 'none', cursor: 'pointer', color: '#aaa',
      padding: '4px', display: 'flex', alignItems: 'center',
    },
  };

  return (
    <div style={styles.page}>
      <div style={styles.card}>
        <div style={styles.logo}>
          <div style={styles.icon}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
              stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12h2l2-7 4 14 3-9 2 2h5"/>
            </svg>
          </div>
          <div>
            <p style={styles.title}>Ambulance Dispatch</p>
            <p style={styles.sub}>Emergency Response System</p>
          </div>
        </div>

        {error && <div role="alert" style={styles.error}>{error}</div>}

        <form onSubmit={handleSubmit}>
          <div style={styles.group}>
            <label style={styles.label} htmlFor="login-email">Email</label>
            <input id="login-email" autoComplete="username" style={styles.input} type="email" placeholder="you@ambulance.com"
              value={email} onChange={e => setEmail(e.target.value)} required />
          </div>

          <div style={styles.group}>
            <label style={styles.label} htmlFor="login-password">Password</label>
            <div style={styles.pwWrap}>
              <input
                style={{ ...styles.input, paddingRight: '38px' }}
                id="login-password" autoComplete="current-password" type={showPw ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
              />
              <button type="button" aria-label={showPw?"Hide password":"Show password"} style={styles.pwBtn} onClick={() => setShowPw(p => !p)}>
                {showPw
                  ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                  : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                }
              </button>
            </div>
          </div>

          <button type="submit" style={styles.btn} disabled={loading}>
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
