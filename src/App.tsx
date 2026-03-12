import React, { useState, useEffect } from 'react';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import SetupInicial from './components/SetupInicial';
import { Utilizador, LicencaStatus } from './types';

const API_BASE = 'http://localhost:3001/api';

function App() {
  const [utilizador, setUtilizador] = useState<Utilizador | null>(null);
  const [loading, setLoading] = useState(true);
  const [primeiraExecucao, setPrimeiraExecucao] = useState(false);
  const [dbConnected, setDbConnected] = useState(false);
  const [licencaStatus, setLicencaStatus] = useState<LicencaStatus | null>(null);

  useEffect(() => {
    checkHealth();
  }, []);

  const checkHealth = async () => {
    try {
      const response = await fetch(`${API_BASE}/health`);
      const data = await response.json();
      
      setPrimeiraExecucao(data.primeiraExecucao);
      setDbConnected(data.database === 'connected');
      
      if (data.licenca) {
        setLicencaStatus(data.licenca);
      }
    } catch (err) {
      console.error('Erro ao verificar health:', err);
      setDbConnected(false);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = (user: Utilizador) => {
    setUtilizador(user);
  };

  const handleLogout = () => {
    setUtilizador(null);
  };

  const handleSetupComplete = () => {
    setPrimeiraExecucao(false);
    checkHealth();
  };

  if (loading) {
    return (
      <div style={styles.loading}>
        <div style={styles.spinner}></div>
        <p>A iniciar Meu Super Pro...</p>
      </div>
    );
  }

  if (primeiraExecucao) {
    return <SetupInicial onComplete={handleSetupComplete} />;
  }

  if (!utilizador) {
    return <Login onLogin={handleLogin} licencaStatus={licencaStatus} />;
  }

  return <Dashboard utilizador={utilizador} onLogout={handleLogout} />;
}

const styles: Record<string, React.CSSProperties> = {
  loading: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100vh',
    background: '#1f2937',
    color: 'white',
  },
  spinner: {
    width: '50px',
    height: '50px',
    border: '4px solid rgba(255,255,255,0.1)',
    borderTop: '4px solid #3498db',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
    marginBottom: '20px',
  },
};

export default App;
