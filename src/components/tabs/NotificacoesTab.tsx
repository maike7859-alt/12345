import React, { useState, useEffect } from 'react';
import { Notificacao } from '../../types';

interface NotificacoesTabProps {
  utilizador: { id: string; nome: string; is_admin: boolean };
}

const API_BASE = 'http://localhost:3001/api';

export default function NotificacoesTab({ utilizador }: NotificacoesTabProps) {
  const [notificacoes, setNotificacoes] = useState<Notificacao[]>([]);
  const [naoLidas, setNaoLidas] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState<'todas' | 'nao-lidas' | 'lidas'>('todas');

  useEffect(() => {
    carregarNotificacoes();
  }, []);

  const carregarNotificacoes = async () => {
    setLoading(true);
    try {
      const response = await fetch(
        `${API_BASE}/notificacoes?utilizadorId=${utilizador.id}&apenasNaoLidas=false`
      );
      const data = await response.json();
      setNotificacoes(data.notificacoes);
      setNaoLidas(data.naoLidas);
    } catch (err) {
      console.error('Erro ao carregar notificações:', err);
    } finally {
      setLoading(false);
    }
  };

  const marcarComoLida = async (id: string) => {
    try {
      await fetch(`${API_BASE}/notificacoes/${id}/lida`, {
        method: 'PUT',
      });
      carregarNotificacoes();
    } catch (err) {
      console.error('Erro ao marcar como lida:', err);
    }
  };

  const marcarTodasComoLidas = async () => {
    try {
      await fetch(`${API_BASE}/notificacoes/marcar-todas-lidas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ utilizadorId: utilizador.id }),
      });
      carregarNotificacoes();
    } catch (err) {
      console.error('Erro ao marcar todas como lidas:', err);
    }
  };

  const getTipoIcon = (tipo: string) => {
    switch (tipo) {
      case 'fatura_vencida': return '⚠️';
      case 'backup_pendente': return '💾';
      case 'licenca_expirar': return '🔔';
      case 'banco_horas': return '⏱️';
      default: return '📢';
    }
  };

  const getTipoCor = (tipo: string) => {
    switch (tipo) {
      case 'fatura_vencida': return '#e74c3c';
      case 'backup_pendente': return '#f39c12';
      case 'licenca_expirar': return '#9b59b6';
      case 'banco_horas': return '#3498db';
      default: return '#95a5a6';
    }
  };

  const notificacoesFiltradas = notificacoes.filter(n => {
    if (filtro === 'nao-lidas') return !n.lida;
    if (filtro === 'lidas') return n.lida;
    return true;
  });

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>🔔 Notificações</h2>
        <div style={styles.headerActions}>
          {naoLidas > 0 && (
            <button onClick={marcarTodasComoLidas} style={styles.markAllButton}>
              Marcar todas como lidas
            </button>
          )}
        </div>
      </div>

      <div style={styles.stats}>
        <div style={styles.stat}>
          <span style={styles.statNumber}>{notificacoes.length}</span>
          <span style={styles.statLabel}>Total</span>
        </div>
        <div style={{...styles.stat, background: 'rgba(231, 76, 60, 0.2)'}}>
          <span style={{...styles.statNumber, color: '#e74c3c'}}>{naoLidas}</span>
          <span style={styles.statLabel}>Não lidas</span>
        </div>
        <div style={styles.stat}>
          <span style={styles.statNumber}>{notificacoes.length - naoLidas}</span>
          <span style={styles.statLabel}>Lidas</span>
        </div>
      </div>

      <div style={styles.filters}>
        <button 
          onClick={() => setFiltro('todas')} 
          style={filtro === 'todas' ? styles.filterActive : styles.filterButton}
        >
          Todas
        </button>
        <button 
          onClick={() => setFiltro('nao-lidas')} 
          style={filtro === 'nao-lidas' ? styles.filterActive : styles.filterButton}
        >
          Não lidas
        </button>
        <button 
          onClick={() => setFiltro('lidas')} 
          style={filtro === 'lidas' ? styles.filterActive : styles.filterButton}
        >
          Lidas
        </button>
      </div>

      {loading ? (
        <div style={styles.loading}>A carregar...</div>
      ) : notificacoesFiltradas.length === 0 ? (
        <div style={styles.empty}>
          <span style={styles.emptyIcon}>📭</span>
          <p>Sem notificações</p>
        </div>
      ) : (
        <div style={styles.list}>
          {notificacoesFiltradas.map(notif => (
            <div 
              key={notif.id} 
              style={{...styles.item, ...(notif.lida ? styles.itemLida : {})}}
            >
              <div style={{...styles.icon, backgroundColor: getTipoCor(notif.tipo)}}>
                {getTipoIcon(notif.tipo)}
              </div>
              <div style={styles.content}>
                <div style={styles.headerRow}>
                  <h4 style={styles.titulo}>{notif.titulo}</h4>
                  <span style={styles.data}>
                    {new Date(notif.created_at).toLocaleString('pt-PT')}
                  </span>
                </div>
                <p style={styles.mensagem}>{notif.mensagem}</p>
                {notif.dados && (
                  <div style={styles.dados}>
                    {Object.entries(notif.dados).map(([key, value]) => (
                      <span key={key} style={styles.dado}>
                        {key}: {String(value)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {!notif.lida && (
                <button 
                  onClick={() => marcarComoLida(notif.id)}
                  style={styles.markButton}
                  title="Marcar como lida"
                >
                  ✓
                </button>
              )}
            </div>
          ))}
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
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px',
  },
  title: {
    margin: 0,
    color: 'white',
  },
  headerActions: {
    display: 'flex',
    gap: '10px',
  },
  markAllButton: {
    background: '#3498db',
    color: 'white',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '14px',
  },
  stats: {
    display: 'flex',
    gap: '15px',
    marginBottom: '20px',
  },
  stat: {
    background: 'rgba(255,255,255,0.1)',
    padding: '15px 25px',
    borderRadius: '8px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  statNumber: {
    fontSize: '24px',
    fontWeight: 700,
    color: 'white',
  },
  statLabel: {
    fontSize: '12px',
    color: '#aaa',
    marginTop: '5px',
  },
  filters: {
    display: 'flex',
    gap: '10px',
    marginBottom: '20px',
  },
  filterButton: {
    background: 'rgba(255,255,255,0.1)',
    color: 'white',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  filterActive: {
    background: '#3498db',
    color: 'white',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  loading: {
    textAlign: 'center',
    padding: '40px',
    color: '#aaa',
  },
  empty: {
    textAlign: 'center',
    padding: '60px 20px',
    color: '#aaa',
  },
  emptyIcon: {
    fontSize: '48px',
    display: 'block',
    marginBottom: '15px',
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  item: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '15px',
    background: 'rgba(255,255,255,0.05)',
    padding: '15px',
    borderRadius: '8px',
    borderLeft: '4px solid #3498db',
  },
  itemLida: {
    borderLeftColor: '#95a5a6',
    opacity: 0.7,
  },
  icon: {
    width: '40px',
    height: '40px',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '18px',
    flexShrink: 0,
  },
  content: {
    flex: 1,
  },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '5px',
  },
  titulo: {
    margin: 0,
    color: 'white',
    fontSize: '16px',
  },
  data: {
    color: '#aaa',
    fontSize: '12px',
  },
  mensagem: {
    margin: '5px 0',
    color: '#ccc',
    fontSize: '14px',
    lineHeight: 1.5,
  },
  dados: {
    display: 'flex',
    gap: '10px',
    flexWrap: 'wrap',
    marginTop: '10px',
  },
  dado: {
    background: 'rgba(255,255,255,0.1)',
    padding: '4px 8px',
    borderRadius: '4px',
    fontSize: '12px',
    color: '#aaa',
  },
  markButton: {
    background: '#27ae60',
    color: 'white',
    border: 'none',
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    cursor: 'pointer',
    fontSize: '16px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
};
