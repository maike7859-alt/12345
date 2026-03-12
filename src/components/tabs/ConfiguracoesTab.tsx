import React, { useState, useEffect } from 'react';
import { Utilizador, BackupStatus, AuditoriaLog } from '../../types';

interface ConfiguracoesTabProps {
  utilizador: Utilizador;
}

const API_BASE = 'http://localhost:3001/api';

export default function ConfiguracoesTab({ utilizador }: ConfiguracoesTabProps) {
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  const [utilizadores, setUtilizadores] = useState<Utilizador[]>([]);
  const [auditoria, setAuditoria] = useState<AuditoriaLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'backup' | 'utilizadores' | 'auditoria' | 'permissoes'>('backup');
  const [backupPasta, setBackupPasta] = useState('');
  const [backupAuto, setBackupAuto] = useState({
    diario: true,
    semanal: true,
    mensal: true,
  });
  const [novoUtilizador, setNovoUtilizador] = useState({
    nome: '',
    email: '',
    password: '',
    role: 'funcionario' as const,
  });
  const [passwordAtual, setPasswordAtual] = useState('');
  const [novaPassword, setNovaPassword] = useState('');
  const [confirmarPassword, setConfirmarPassword] = useState('');

  useEffect(() => {
    carregarDados();
  }, []);

  const carregarDados = async () => {
    setLoading(true);
    try {
      const [backupRes, usersRes, auditoriaRes, configRes] = await Promise.all([
        fetch(`${API_BASE}/backup/status`),
        fetch(`${API_BASE}/utilizadores`),
        fetch(`${API_BASE}/auditoria?limite=50`),
        fetch(`${API_BASE}/config/app`),
      ]);

      const backupData = await backupRes.json();
      const usersData = await usersRes.json();
      const auditoriaData = await auditoriaRes.json();
      const configData = await configRes.json();

      setBackupStatus(backupData);
      setBackupPasta(backupData.pastaBackup || '');
      setUtilizadores(usersData);
      setAuditoria(auditoriaData);
      setBackupAuto({
        diario: configData.backup_auto_diario ?? true,
        semanal: configData.backup_auto_semanal ?? true,
        mensal: configData.backup_auto_mensal ?? true,
      });
    } catch (err) {
      console.error('Erro ao carregar configurações:', err);
    } finally {
      setLoading(false);
    }
  };

  const realizarBackup = async (tipo: 'manual' | 'diario' | 'semanal' | 'mensal') => {
    try {
      const response = await fetch(`${API_BASE}/backup/realizar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo }),
      });
      const data = await response.json();
      
      if (data.sucesso) {
        alert(`✅ Backup ${tipo} realizado com sucesso!`);
        carregarDados();
      } else {
        alert('❌ Erro: ' + data.erro);
      }
    } catch (err) {
      alert('❌ Erro ao realizar backup');
    }
  };

  const alterarPastaBackup = async () => {
    try {
      const response = await fetch(`${API_BASE}/backup/pasta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pasta: backupPasta }),
      });
      
      if (response.ok) {
        alert('✅ Pasta de backup alterada!');
        carregarDados();
      }
    } catch (err) {
      alert('❌ Erro ao alterar pasta');
    }
  };

  const salvarConfigBackup = async () => {
    try {
      await fetch(`${API_BASE}/config/app`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          backup_auto_diario: backupAuto.diario,
          backup_auto_semanal: backupAuto.semanal,
          backup_auto_mensal: backupAuto.mensal,
        }),
      });
      alert('✅ Configurações guardadas!');
    } catch (err) {
      alert('❌ Erro ao guardar configurações');
    }
  };

  const criarUtilizador = async () => {
    try {
      const response = await fetch(`${API_BASE}/utilizadores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(novoUtilizador),
      });
      
      if (response.ok) {
        alert('✅ Utilizador criado!');
        setNovoUtilizador({ nome: '', email: '', password: '', role: 'funcionario' });
        carregarDados();
      }
    } catch (err) {
      alert('❌ Erro ao criar utilizador');
    }
  };

  const alterarPassword = async () => {
    if (novaPassword !== confirmarPassword) {
      alert('❌ As passwords não coincidem');
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/auth/alterar-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: utilizador.id,
          passwordAtual,
          novaPassword,
        }),
      });
      
      if (response.ok) {
        alert('✅ Password alterada!');
        setPasswordAtual('');
        setNovaPassword('');
        setConfirmarPassword('');
      } else {
        const data = await response.json();
        alert('❌ ' + data.erro);
      }
    } catch (err) {
      alert('❌ Erro ao alterar password');
    }
  };

  const exportarBackup = async () => {
    try {
      const response = await fetch(`${API_BASE}/backup/export`);
      const data = await response.json();
      
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `backup_export_${new Date().toISOString().split('T')[0]}.json`;
      link.click();
    } catch (err) {
      alert('❌ Erro ao exportar backup');
    }
  };

  const diasDesde = (data: string | null) => {
    if (!data) return null;
    const ultimo = new Date(data);
    const agora = new Date();
    return Math.floor((agora.getTime() - ultimo.getTime()) / (1000 * 60 * 60 * 24));
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>⚙️ Configurações</h2>
      </div>

      <div style={styles.tabs}>
        <button 
          onClick={() => setActiveTab('backup')} 
          style={activeTab === 'backup' ? styles.tabActive : styles.tab}
        >
          💾 Backup
        </button>
        <button 
          onClick={() => setActiveTab('utilizadores')} 
          style={activeTab === 'utilizadores' ? styles.tabActive : styles.tab}
        >
          👥 Utilizadores
        </button>
        <button 
          onClick={() => setActiveTab('permissoes')} 
          style={activeTab === 'permissoes' ? styles.tabActive : styles.tab}
        >
          🔐 Permissões
        </button>
        <button 
          onClick={() => setActiveTab('auditoria')} 
          style={activeTab === 'auditoria' ? styles.tabActive : styles.tab}
        >
          📜 Auditoria
        </button>
      </div>

      {loading ? (
        <div style={styles.loading}>A carregar...</div>
      ) : (
        <div style={styles.content}>
          {activeTab === 'backup' && backupStatus && (
            <div style={styles.backupSection}>
              <div style={styles.backupStatus}>
                <h3>Estado do Backup</h3>
                <div style={styles.statusGrid}>
                  <div style={styles.statusItem}>
                    <span style={styles.statusLabel}>Último Backup</span>
                    <span style={styles.statusValue}>
                      {backupStatus.ultimoBackup 
                        ? `${diasDesde(backupStatus.ultimoBackup)} dias atrás`
                        : 'Nunca'}
                    </span>
                  </div>
                  <div style={styles.statusItem}>
                    <span style={styles.statusLabel}>Backup Diário</span>
                    <span style={styles.statusValue}>
                      {backupStatus.ultimoBackupDiario 
                        ? new Date(backupStatus.ultimoBackupDiario).toLocaleDateString('pt-PT')
                        : 'Nunca'}
                    </span>
                  </div>
                  <div style={styles.statusItem}>
                    <span style={styles.statusLabel}>Backup Semanal</span>
                    <span style={styles.statusValue}>
                      {backupStatus.ultimoBackupSemanal 
                        ? new Date(backupStatus.ultimoBackupSemanal).toLocaleDateString('pt-PT')
                        : 'Nunca'}
                    </span>
                  </div>
                  <div style={styles.statusItem}>
                    <span style={styles.statusLabel}>Backup Mensal</span>
                    <span style={styles.statusValue}>
                      {backupStatus.ultimoBackupMensal 
                        ? new Date(backupStatus.ultimoBackupMensal).toLocaleDateString('pt-PT')
                        : 'Nunca'}
                    </span>
                  </div>
                </div>
              </div>

              <div style={styles.backupConfig}>
                <h3>Configuração de Backup</h3>
                <div style={styles.formGroup}>
                  <label>Pasta de Backup</label>
                  <div style={styles.inputRow}>
                    <input
                      type="text"
                      value={backupPasta}
                      onChange={(e) => setBackupPasta(e.target.value)}
                      style={styles.input}
                      placeholder="Caminho da pasta..."
                    />
                    <button onClick={alterarPastaBackup} style={styles.button}>
                      Alterar
                    </button>
                  </div>
                </div>

                <div style={styles.checkboxGroup}>
                  <label>
                    <input
                      type="checkbox"
                      checked={backupAuto.diario}
                      onChange={(e) => setBackupAuto({...backupAuto, diario: e.target.checked})}
                    />
                    Backup automático diário (2h da manhã)
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={backupAuto.semanal}
                      onChange={(e) => setBackupAuto({...backupAuto, semanal: e.target.checked})}
                    />
                    Backup automático semanal (Domingo 3h)
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={backupAuto.mensal}
                      onChange={(e) => setBackupAuto({...backupAuto, mensal: e.target.checked})}
                    />
                    Backup automático mensal (Dia 1, 4h)
                  </label>
                </div>

                <button onClick={salvarConfigBackup} style={styles.saveButton}>
                  Guardar Configurações
                </button>
              </div>

              <div style={styles.backupActions}>
                <h3>Ações de Backup</h3>
                <div style={styles.buttonRow}>
                  <button onClick={() => realizarBackup('manual')} style={styles.actionButton}>
                    💾 Backup Manual
                  </button>
                  <button onClick={exportarBackup} style={styles.actionButton}>
                    📤 Exportar Dados
                  </button>
                </div>
              </div>

              {backupStatus.historico && backupStatus.historico.length > 0 && (
                <div style={styles.backupHistory}>
                  <h3>Histórico de Backups</h3>
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        <th>Data</th>
                        <th>Tipo</th>
                        <th>Ficheiro</th>
                        <th>Tamanho</th>
                      </tr>
                    </thead>
                    <tbody>
                      {backupStatus.historico.slice(0, 10).map((item, i) => (
                        <tr key={i}>
                          <td>{new Date(item.data).toLocaleString('pt-PT')}</td>
                          <td>{item.tipo}</td>
                          <td>{item.ficheiro}</td>
                          <td>{(item.tamanho / 1024).toFixed(1)} KB</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'utilizadores' && (
            <div style={styles.utilizadoresSection}>
              <div style={styles.novoUtilizador}>
                <h3>Novo Utilizador</h3>
                <div style={styles.formRow}>
                  <input
                    type="text"
                    placeholder="Nome"
                    value={novoUtilizador.nome}
                    onChange={(e) => setNovoUtilizador({...novoUtilizador, nome: e.target.value})}
                    style={styles.input}
                  />
                  <input
                    type="email"
                    placeholder="Email"
                    value={novoUtilizador.email}
                    onChange={(e) => setNovoUtilizador({...novoUtilizador, email: e.target.value})}
                    style={styles.input}
                  />
                  <input
                    type="password"
                    placeholder="Password"
                    value={novoUtilizador.password}
                    onChange={(e) => setNovoUtilizador({...novoUtilizador, password: e.target.value})}
                    style={styles.input}
                  />
                  <select
                    value={novoUtilizador.role}
                    onChange={(e) => setNovoUtilizador({...novoUtilizador, role: e.target.value as any})}
                    style={styles.input}
                  >
                    <option value="funcionario">Funcionário</option>
                    <option value="gestor">Gestor</option>
                    <option value="auditor">Auditor</option>
                  </select>
                  <button onClick={criarUtilizador} style={styles.button}>
                    Criar
                  </button>
                </div>
              </div>

              <div style={styles.listaUtilizadores}>
                <h3>Utilizadores</h3>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th>Nome</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Estado</th>
                      <th>Último Acesso</th>
                    </tr>
                  </thead>
                  <tbody>
                    {utilizadores.map(u => (
                      <tr key={u.id}>
                        <td>{u.nome}</td>
                        <td>{u.email || '-'}</td>
                        <td>{u.role}</td>
                        <td>{u.ativo ? 'Ativo' : 'Inativo'}</td>
                        <td>{u.ultimo_acesso ? new Date(u.ultimo_acesso).toLocaleString('pt-PT') : 'Nunca'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'permissoes' && (
            <div style={styles.permissoesSection}>
              <h3>Alterar Password</h3>
              <div style={styles.passwordForm}>
                <input
                  type="password"
                  placeholder="Password atual"
                  value={passwordAtual}
                  onChange={(e) => setPasswordAtual(e.target.value)}
                  style={styles.input}
                />
                <input
                  type="password"
                  placeholder="Nova password"
                  value={novaPassword}
                  onChange={(e) => setNovaPassword(e.target.value)}
                  style={styles.input}
                />
                <input
                  type="password"
                  placeholder="Confirmar nova password"
                  value={confirmarPassword}
                  onChange={(e) => setConfirmarPassword(e.target.value)}
                  style={styles.input}
                />
                <button onClick={alterarPassword} style={styles.button}>
                  Alterar Password
                </button>
              </div>

              <div style={styles.permissoesInfo}>
                <h3>Permissões por Role</h3>
                <div style={styles.permissoesGrid}>
                  <div style={styles.permissaoCard}>
                    <h4>👑 Admin</h4>
                    <ul>
                      <li>Acesso total ao sistema</li>
                      <li>Gestão de utilizadores</li>
                      <li>Configurações de backup</li>
                      <li>Auditoria completa</li>
                    </ul>
                  </div>
                  <div style={styles.permissaoCard}>
                    <h4>👔 Gestor</h4>
                    <ul>
                      <li>Gestão de faturas</li>
                      <li>Gestão de fornecedores</li>
                      <li>Pagamentos</li>
                      <li>Relatórios</li>
                    </ul>
                  </div>
                  <div style={styles.permissaoCard}>
                    <h4>👤 Funcionário</h4>
                    <ul>
                      <li>Ver faturas</li>
                      <li>Criar faturas</li>
                      <li>Ver fornecedores</li>
                      <li>Ver pagamentos</li>
                    </ul>
                  </div>
                  <div style={styles.permissaoCard}>
                    <h4>🔍 Auditor</h4>
                    <ul>
                      <li>Ver faturas</li>
                      <li>Ver relatórios</li>
                      <li>Auditoria</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'auditoria' && (
            <div style={styles.auditoriaSection}>
              <h3>Registo de Auditoria</h3>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Utilizador</th>
                    <th>Ação</th>
                    <th>Entidade</th>
                    <th>Detalhes</th>
                  </tr>
                </thead>
                <tbody>
                  {auditoria.map((log, i) => (
                    <tr key={i}>
                      <td>{new Date(log.created_at).toLocaleString('pt-PT')}</td>
                      <td>{log.utilizador_nome || 'Sistema'}</td>
                      <td>{log.acao}</td>
                      <td>{log.entidade || '-'}</td>
                      <td>{log.detalhes ? JSON.stringify(log.detalhes).substring(0, 50) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    padding: '20px',
    color: 'white',
  },
  header: {
    marginBottom: '20px',
  },
  title: {
    margin: 0,
    color: 'white',
  },
  tabs: {
    display: 'flex',
    gap: '5px',
    marginBottom: '20px',
    borderBottom: '1px solid rgba(255,255,255,0.1)',
    paddingBottom: '10px',
  },
  tab: {
    background: 'rgba(255,255,255,0.1)',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  tabActive: {
    background: '#3498db',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  loading: {
    textAlign: 'center',
    padding: '40px',
    color: '#aaa',
  },
  content: {
    minHeight: '400px',
  },
  backupSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  backupStatus: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  statusGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '15px',
    marginTop: '15px',
  },
  statusItem: {
    display: 'flex',
    flexDirection: 'column',
    background: 'rgba(255,255,255,0.05)',
    padding: '15px',
    borderRadius: '8px',
  },
  statusLabel: {
    fontSize: '12px',
    color: '#aaa',
    marginBottom: '5px',
  },
  statusValue: {
    fontSize: '16px',
    fontWeight: 600,
  },
  backupConfig: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  formGroup: {
    marginBottom: '15px',
  },
  inputRow: {
    display: 'flex',
    gap: '10px',
  },
  input: {
    flex: 1,
    padding: '10px',
    borderRadius: '6px',
    border: '1px solid #ddd',
    fontSize: '14px',
  },
  button: {
    background: '#3498db',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  checkboxGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    marginBottom: '15px',
  },
  saveButton: {
    background: '#27ae60',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  backupActions: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  buttonRow: {
    display: 'flex',
    gap: '10px',
    flexWrap: 'wrap',
  },
  actionButton: {
    background: '#9b59b6',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  backupHistory: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    marginTop: '15px',
  },
  utilizadoresSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  novoUtilizador: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  formRow: {
    display: 'flex',
    gap: '10px',
    flexWrap: 'wrap',
  },
  listaUtilizadores: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  permissoesSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  passwordForm: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    maxWidth: '400px',
  },
  permissoesInfo: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  permissoesGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '15px',
    marginTop: '15px',
  },
  permissaoCard: {
    background: 'rgba(255,255,255,0.05)',
    padding: '15px',
    borderRadius: '8px',
  },
  auditoriaSection: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
};
