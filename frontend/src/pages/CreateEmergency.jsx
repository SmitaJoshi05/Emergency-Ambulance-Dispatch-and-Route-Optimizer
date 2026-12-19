import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api as axios } from '../api';
import { useAuth } from '../context/AuthContext';

const SEVERITY_OPTIONS = [
  { value: 'critical', label: 'Critical', color: '#C53030', bg: '#FFF5F5', border: '#FEB2B2' },
  { value: 'medium',   label: 'Medium',   color: '#C05621', bg: '#FFFAF0', border: '#FBD38D' },
  { value: 'low',      label: 'Low',      color: '#276749', bg: '#F0FFF4', border: '#9AE6B4' },
];

export default function CreateEmergency() {
  const { token } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    patient_name:     '',
    location_address: '',
    latitude:         '',
    longitude:        '',
    severity:         '',
    description:      '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [locating, setLocating] = useState(false);

  const handleChange = (e) => {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const detectLocation = () => {
    if (!navigator.geolocation)
      return alert('Geolocation not supported in this browser');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm(prev => ({
          ...prev,
          latitude:  pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
        setLocating(false);
      },
      () => {
        alert('Could not detect location. Enter manually.');
        setLocating(false);
      }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.latitude || !form.longitude)
      return setError('Location coordinates are required. Use "Detect" or enter manually.');

    if (!form.severity) return setError('Select an operator-assessed severity.');
    setLoading(true);
    try {
      await axios.post(
        `${process.env.REACT_APP_API_URL}/api/emergencies`,
        {
          ...form,
          latitude:  parseFloat(form.latitude),
          longitude: parseFloat(form.longitude),
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      navigate('/emergencies');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create emergency');
    } finally {
      setLoading(false);
    }
  };

  const styles = {
    page:    { padding: '2rem', maxWidth: '560px', margin: '0 auto' },
    header:  { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1.75rem' },
    back:    { background: 'none', border: '0.5px solid #ddd', borderRadius: '8px', padding: '6px 12px', fontSize: '13px', cursor: 'pointer' },
    title:   { fontSize: '18px', fontWeight: '500', margin: 0 },
    card:    { background: '#fff', border: '0.5px solid #eee', borderRadius: '12px', padding: '1.5rem' },
    label:   { display: 'block', fontSize: '12px', fontWeight: '500', color: '#666', marginBottom: '6px' },
    input:   { width: '100%', height: '38px', padding: '0 12px', border: '0.5px solid #ddd', borderRadius: '8px', fontSize: '14px', outline: 'none', boxSizing: 'border-box' },
    group:   { marginBottom: '1.1rem' },
    row:     { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' },
    error:   { background: '#FFF5F5', border: '0.5px solid #FEB2B2', borderRadius: '8px', padding: '10px 12px', fontSize: '13px', color: '#C53030', marginBottom: '1rem' },
    locRow:  { display: 'flex', gap: '8px' },
    locBtn:  { height: '38px', padding: '0 14px', border: '0.5px solid #ddd', borderRadius: '8px', background: 'none', fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 },
    submit:  { width: '100%', height: '42px', background: '#E53E3E', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: '500', cursor: 'pointer', marginTop: '0.5rem' },
    sevGrid: { display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px' },
    sevOpt:  (opt, selected) => ({
      padding: '10px', borderRadius: '8px', cursor: 'pointer', textAlign: 'center',
      border: `1.5px solid ${selected ? opt.color : opt.border}`,
      background: selected ? opt.bg : '#fff',
      transition: 'all 0.15s',
    }),
    sevLabel: (opt, selected) => ({
      fontSize: '13px', fontWeight: selected ? '500' : '400',
      color: selected ? opt.color : '#666',
    }),
  };

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <button style={styles.back} onClick={() => navigate('/emergencies')}>← Back</button>
        <h1 style={styles.title}>New emergency</h1>
      </div>

      <div style={styles.card}>
        {error && <div style={styles.error}>{error}</div>}

        <form onSubmit={handleSubmit}>
          <div style={styles.group}>
            <label style={styles.label}>Patient name <span style={{ color: '#aaa', fontWeight: 400 }}>(optional)</span></label>
            <input style={styles.input} name="patient_name" maxLength={255}
              placeholder="e.g. Arjun Kumar"
              value={form.patient_name} onChange={handleChange} />
          </div>

          <div style={styles.group}>
            <label style={styles.label}>Location address <span style={{ color: '#aaa', fontWeight: 400 }}>(optional)</span></label>
            <input style={styles.input} name="location_address" maxLength={500}
              placeholder="e.g. 14 Anna Nagar, Chennai"
              value={form.location_address} onChange={handleChange} />
          </div>

          <div style={{ ...styles.group }}>
            <label style={styles.label}>Coordinates <span style={{ color: '#C53030' }}>*</span></label>
            <div style={styles.locRow}>
              <input style={{ ...styles.input, flex: 1 }} name="latitude"
                placeholder="Latitude" type="number" step="any" min={-90} max={90} required
                value={form.latitude} onChange={handleChange} />
              <input style={{ ...styles.input, flex: 1 }} name="longitude"
                placeholder="Longitude" type="number" step="any" min={-180} max={180} required
                value={form.longitude} onChange={handleChange} />
              <button type="button" style={styles.locBtn} onClick={detectLocation} disabled={locating}>
                {locating ? 'Detecting...' : 'Detect'}
              </button>
            </div>
          </div>

          <div style={styles.group}>
            <label style={styles.label}>Severity <span style={{ color: '#C53030' }}>*</span></label>
            <div style={styles.sevGrid}>
              {SEVERITY_OPTIONS.map(opt => (
                <button type="button" aria-pressed={form.severity===opt.value}
                  key={opt.value}
                  style={styles.sevOpt(opt, form.severity === opt.value)}
                  onClick={() => setForm(prev => ({ ...prev, severity: opt.value }))}
                >
                  <div style={styles.sevLabel(opt, form.severity === opt.value)}>{opt.label}</div>
                </button>
              ))}
            </div>
          </div>

          <div style={styles.group}>
            <label style={styles.label} htmlFor="description">Operational notes (optional)</label>
            <textarea id="description" name="description" rows={3} maxLength={2000} value={form.description} onChange={handleChange} style={{...styles.input,height:'auto',padding:8}}/>
          </div>
          <p style={{fontSize:12,color:'#64748b'}}>Severity is entered by the operator; this system does not perform clinical triage.</p>
          <button type="submit" style={styles.submit} disabled={loading}>
            {loading ? 'Creating...' : 'Create emergency'}
          </button>
        </form>
      </div>
    </div>
  );
}
