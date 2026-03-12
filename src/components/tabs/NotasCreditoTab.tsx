import React, { useState, useEffect } from 'react';
import { NotaCredito, Fornecedor, Utilizador } from '../../types';

interface NotasCreditoTabProps {
  utilizador?: Utilizador;
}

const API_BASE = 'http://localhost:3001/api';

export default function NotasCreditoTab({ utilizador }: NotasCreditoTabProps) {
  const [notas, setNotas] = useState<NotaCredito[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showConfirmarApagar, setShowConfirmarApagar] = useState(false);
  const [notaSelecionada, setNotaSelecionada] = useState<NotaCredito | null>(null);
  const [erroDuplicado, setErroDuplicado] = useState('');
  const [senhaConfirmacao, setSenhaConfirmacao] = useState('');
  const [erroSenha, setErroSenha] = useState('');
  
  // Estado para mostrar notas usadas ou disponíveis
  const [mostrarUsadas, setMostrarUsadas] = useState(false);
  
  // Form state
  const [fornecedorId, setFornecedorId] = useState('');
  const [numeroNota, setNumeroNota] = useState('');
  const [valor, setValor] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [notasRes, fornecedoresRes] = await Promise.all([
        fetch(`${API_BASE}/notas-credito`),
        fetch(`${API_BASE}/fornecedores`),
      ]);
      
      setNotas(await notasRes.json());
      setFornecedores(await fornecedoresRes.json());
    } catch (err) {
      console.error('Erro ao carregar dados:', err);
    } finally {
      setLoading(false);
    }
  };

  // Verificar se nota já existe ao digitar
  const verificarNotaExistente = async (numero: string, fornId: string) => {
    if (!numero || !fornId) return;
    
    try {
      const response = await fetch(`${API_BASE}/notas-credito/verificar/${fornId}/${numero}`);
      const data = await response.json();
      
      if (data.existe) {
        setErroDuplicado(`⚠️ Já existe uma nota de crédito com o número "${numero}" para este fornecedor!`);
      } else {
        setErroDuplicado('');
      }
    } catch (err) {
      console.error('Erro ao verificar nota:', err);
    }
  };

  const handleNumeroChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const valor = e.target.value;
    setNumeroNota(valor);
    if (fornecedorId) {
      verificarNotaExistente(valor, fornecedorId);
    }
  };

  const handleFornecedorChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const valor = e.target.value;
    setFornecedorId(valor);
    if (numeroNota) {
      verificarNotaExistente(numeroNota, valor);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (erroDuplicado) {
      alert('❌ Não pode guardar: ' + erroDuplicado);
      return;
    }
    
    try {
      const response = await fetch(`${API_BASE}/notas-credito`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numeroNota,
          fornecedorId,
          valor: parseFloat(valor),
        }),
      });

      const data = await response.json();

      if (response.ok) {
        alert('✅ Nota de crédito criada com sucesso!');
        setShowForm(false);
        resetForm();
        loadData();
      } else {
        if (data.erro === 'NOTA_DUPLICADA') {
          alert('❌ ' + data.mensagem);
        } else {
          alert('❌ Erro: ' + data.erro);
        }
      }
    } catch (err) {
      alert('❌ Erro ao criar nota de crédito');
    }
  };

  const iniciarApagar = (nota: NotaCredito) => {
    if (nota.utilizada) {
      alert('❌ Não é possível apagar uma nota de crédito já utilizada.');
      return;
    }
    setNotaSelecionada(nota);
    setShowConfirmarApagar(true);
    setSenhaConfirmacao('');
    setErroSenha('');
  };

  const confirmarApagar = async () => {
    if (!notaSelecionada || !senhaConfirmacao || !utilizador) return;

    try {
      // Verificar senha
      const responseVerify = await fetch(`${API_BASE}/auth/verificar-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: utilizador.id,
          password: senhaConfirmacao,
        }),
      });

      const dataVerify = await responseVerify.json();
      
      if (!dataVerify.valido) {
        setErroSenha('❌ Senha incorreta!');
        return;
      }

      // Apagar nota
      const response = await fetch(`${API_BASE}/notas-credito/${notaSelecionada.id}`, {
        method: 'DELETE',
      });

      const data = await response.json();

      if (response.ok) {
        alert('✅ ' + data.mensagem);
        setShowConfirmarApagar(false);
        setNotaSelecionada(null);
        setSenhaConfirmacao('');
        loadData();
      } else {
        alert('❌ Erro: ' + data.erro);
      }
    } catch (err) {
      alert('❌ Erro ao apagar nota de crédito');
    }
  };

  const resetForm = () => {
    setFornecedorId('');
    setNumeroNota('');
    setValor('');
    setErroDuplicado('');
  };

  const formatarValor = (valor: number) => {
    return new Intl.NumberFormat('pt-PT', {
      style: 'currency',
      currency: 'EUR',
    }).format(valor);
  };

  const formatarData = (data: string) => {
    return new Date(data).toLocaleDateString('pt-PT');
  };

  const getStatusNota = (utilizada: boolean) => {
    if (utilizada) {
      return { 
        text: 'Utilizada', 
        color: '#155724', 
        bgColor: '#d4edda',
        icon: '✅',
        borderColor: '#c3e6cb'
      };
    }
    return { 
      text: 'Disponível', 
      color: '#856404', 
      bgColor: '#fff3cd',
      icon: '📋',
      borderColor: '#ffeeba'
    };
  };

  // Filtrar notas conforme o estado
  const notasFiltradas = notas.filter(n => mostrarUsadas ? n.utilizada : !n.utilizada);

  if (loading) {
    return <div style={styles.loading}>🔄 A carregar...</div>;
  }

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <h2 style={styles.title}>📄 Notas de Crédito</h2>
        <button onClick={() => setShowForm(!showForm)} style={styles.buttonPrimary}>
          {showForm ? '❌ Cancelar' : '➕ Nova Nota de Crédito'}
        </button>
      </div>

      {/* Formulário */}
      {showForm && (
        <div style={styles.card}>
          <h3 style={styles.cardTitle}>Nova Nota de Crédito</h3>
          
          {erroDuplicado && (
            <div style={styles.errorBox}>
              {erroDuplicado}
            </div>
          )}
          
          <form onSubmit={handleSubmit}>
            <div style={styles.formGrid}>
              <div style={styles.formGroup}>
                <label style={styles.label}>Fornecedor *</label>
                <select
                  style={styles.select}
                  value={fornecedorId}
                  onChange={handleFornecedorChange}
                  required
                >
                  <option value="">Selecione</option>
                  {fornecedores.map(f => (
                    <option key={f.id} value={f.id}>{f.nome}</option>
                  ))}
                </select>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Número da Nota *</label>
                <input
                  type="text"
                  style={{...styles.input, borderColor: erroDuplicado ? '#e74c3c' : '#e0e0e0'}}
                  value={numeroNota}
                  onChange={handleNumeroChange}
                  placeholder="Ex: NC-2024-001"
                  required
                />
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Valor (€) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  style={styles.input}
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </div>
            </div>

            <button 
              type="submit" 
              style={styles.buttonSuccess}
              disabled={!!erroDuplicado}
            >
              💾 Guardar Nota de Crédito
            </button>
          </form>
        </div>
      )}

      {/* Botão para alternar entre notas usadas e disponíveis */}
      <div style={styles.card}>
        <div style={styles.toggleContainer}>
          <h3 style={styles.cardTitle}>
            {mostrarUsadas ? `📋 Notas de Crédito Utilizadas (${notasFiltradas.length})` : `📋 Notas de Crédito Disponíveis (${notasFiltradas.length})`}
          </h3>
          <button 
            onClick={() => setMostrarUsadas(!mostrarUsadas)} 
            style={mostrarUsadas ? styles.buttonDisponiveis : styles.buttonUsadas}
          >
            {mostrarUsadas ? '📋 Ver Disponíveis' : '✅ Ver Utilizadas'}
          </button>
        </div>
        
        {notasFiltradas.length === 0 ? (
          <p style={styles.empty}>
            {mostrarUsadas ? '📭 Não há notas de crédito utilizadas.' : '📭 Não há notas de crédito disponíveis. Todas já foram utilizadas.'}
          </p>
        ) : (
          <div style={styles.cardsGrid}>
            {notasFiltradas.map((nota) => {
              const status = getStatusNota(nota.utilizada);
              return (
                <div key={nota.id} style={styles.notaCard}>
                  {/* Cabeçalho do Card */}
                  <div style={styles.notaCardHeader}>
                    <div style={styles.notaNumero}>{nota.numero_nota}</div>
                    <div style={{
                      ...styles.notaStatus,
                      backgroundColor: status.bgColor,
                      color: status.color,
                      border: `1px solid ${status.borderColor}`,
                    }}>
                      <span>{status.icon}</span>
                      <span>{status.text}</span>
                    </div>
                  </div>
                  
                  {/* Corpo do Card */}
                  <div style={styles.notaCardBody}>
                    <div style={styles.notaFornecedor}>
                      <span style={styles.notaLabel}>Fornecedor</span>
                      <span style={styles.notaValorTexto}>{nota.fornecedor_nome}</span>
                    </div>
                    
                    <div style={styles.notaValorSection}>
                      <span style={styles.notaLabel}>Valor</span>
                      <span style={styles.notaValorGrande}>{formatarValor(nota.valor)}</span>
                    </div>
                    
                    <div style={styles.notaData}>
                      <span style={styles.notaLabel}>Data</span>
                      <span style={styles.notaDataTexto}>{formatarData(nota.data)}</span>
                    </div>
                  </div>
                  
                  {/* Ações do Card */}
                  <div style={styles.notaCardActions}>
                    {!nota.utilizada && utilizador && (
                      <button
                        onClick={() => iniciarApagar(nota)}
                        style={styles.buttonApagarCard}
                      >
                        🗑️ Eliminar
                      </button>
                    )}
                    {nota.utilizada && (
                      <div style={styles.notaUtilizadaMsg}>
                        ✅ Nota já utilizada em pagamento
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Confirmar Apagar */}
      {showConfirmarApagar && notaSelecionada && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <div style={styles.modalIcon}>⚠️</div>
            <h3>Confirmar Eliminação</h3>
            <p>Tem a certeza que deseja apagar a nota de crédito?</p>
            <p><strong>{notaSelecionada.numero_nota}</strong></p>
            <p>{notaSelecionada.fornecedor_nome}</p>
            <p style={styles.valorGrande}>{formatarValor(notaSelecionada.valor)}</p>
            
            <div style={styles.confirmarBox}>
              <p style={styles.confirmarText}>Digite a sua senha para confirmar:</p>
              <input
                type="password"
                style={{...styles.input, borderColor: erroSenha ? '#e74c3c' : '#e0e0e0'}}
                value={senhaConfirmacao}
                onChange={(e) => {
                  setSenhaConfirmacao(e.target.value);
                  setErroSenha('');
                }}
                placeholder="Sua senha"
                autoFocus
              />
              {erroSenha && <p style={styles.erroSenha}>{erroSenha}</p>}
            </div>

            <div style={styles.modalButtons}>
              <button onClick={confirmarApagar} style={styles.buttonDanger}>
                🗑️ Confirmar Eliminação
              </button>
              <button
                onClick={() => {
                  setShowConfirmarApagar(false);
                  setNotaSelecionada(null);
                  setSenhaConfirmacao('');
                  setErroSenha('');
                }}
                style={styles.buttonSecondary}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    animation: 'fadeIn 0.3s ease-out',
  },
  loading: {
    textAlign: 'center',
    padding: '40px',
    color: 'white',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px',
  },
  title: {
    color: 'white',
    margin: 0,
  },
  buttonPrimary: {
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 600,
  },
  buttonSuccess: {
    background: '#27ae60',
    color: 'white',
    border: 'none',
    padding: '12px 24px',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 600,
  },
  buttonDanger: {
    background: '#e74c3c',
    color: 'white',
    border: 'none',
    padding: '12px 24px',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 600,
  },
  buttonSecondary: {
    background: '#95a5a6',
    color: 'white',
    border: 'none',
    padding: '12px 24px',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
  },
  card: {
    background: 'white',
    borderRadius: '12px',
    padding: '25px',
    marginBottom: '20px',
    boxShadow: '0 4px 15px rgba(0,0,0,0.1)',
  },
  cardTitle: {
    marginTop: 0,
    marginBottom: '20px',
    color: '#333',
  },
  errorBox: {
    background: '#f8d7da',
    color: '#721c24',
    padding: '12px',
    borderRadius: '8px',
    marginBottom: '15px',
  },
  formGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '15px',
    marginBottom: '15px',
  },
  formGroup: {
    marginBottom: '15px',
  },
  label: {
    display: 'block',
    marginBottom: '5px',
    fontWeight: 600,
    color: '#333',
    fontSize: '14px',
  },
  select: {
    width: '100%',
    padding: '10px',
    border: '2px solid #e0e0e0',
    borderRadius: '6px',
    fontSize: '14px',
    backgroundColor: 'white',
  },
  input: {
    width: '100%',
    padding: '10px',
    border: '2px solid #e0e0e0',
    borderRadius: '6px',
    fontSize: '14px',
  },
  empty: {
    textAlign: 'center',
    color: '#999',
    padding: '40px',
  },
  // Estilos do botão toggle
  toggleContainer: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px',
  },
  buttonUsadas: {
    background: '#27ae60',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 600,
  },
  buttonDisponiveis: {
    background: '#f39c12',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 600,
  },
  // Estilos dos Cards Premium
  cardsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
    gap: '20px',
  },
  notaCard: {
    background: 'white',
    borderRadius: '16px',
    boxShadow: '0 4px 20px rgba(0,0,0,0.08)',
    border: '1px solid #e8e8e8',
    overflow: 'hidden',
    transition: 'all 0.3s ease',
    display: 'flex',
    flexDirection: 'column',
  },
  notaCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    background: 'linear-gradient(135deg, #fff9e6 0%, #fff3cd 100%)',
    borderBottom: '1px solid #e8e8e8',
  },
  notaNumero: {
    fontSize: '16px',
    fontWeight: 700,
    color: '#856404',
  },
  notaStatus: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 12px',
    borderRadius: '20px',
    fontSize: '12px',
    fontWeight: 600,
  },
  notaCardBody: {
    padding: '20px',
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  notaFornecedor: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  notaLabel: {
    fontSize: '11px',
    color: '#718096',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    fontWeight: 600,
  },
  notaValorTexto: {
    fontSize: '15px',
    color: '#2d3748',
    fontWeight: 500,
  },
  notaValorSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    padding: '12px',
    background: '#fff9e6',
    borderRadius: '10px',
  },
  notaValorGrande: {
    fontSize: '24px',
    fontWeight: 700,
    color: '#f39c12',
  },
  notaData: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  notaDataTexto: {
    fontSize: '13px',
    color: '#4a5568',
  },
  notaCardActions: {
    display: 'flex',
    gap: '10px',
    padding: '16px 20px',
    borderTop: '1px solid #e8e8e8',
    background: '#fafafa',
  },
  buttonApagarCard: {
    flex: 1,
    background: '#e74c3c',
    color: 'white',
    border: 'none',
    padding: '10px 16px',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: 600,
    transition: 'all 0.2s ease',
  },
  notaUtilizadaMsg: {
    flex: 1,
    textAlign: 'center',
    padding: '10px 16px',
    background: '#d4edda',
    color: '#155724',
    borderRadius: '8px',
    fontSize: '13px',
    fontWeight: 500,
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  modal: {
    background: 'white',
    padding: '30px',
    borderRadius: '12px',
    width: '90%',
    maxWidth: '400px',
    textAlign: 'center',
  },
  modalIcon: {
    fontSize: '48px',
    marginBottom: '10px',
  },
  valorGrande: {
    fontSize: '24px',
    fontWeight: 700,
    color: '#f39c12',
    margin: '15px 0',
  },
  confirmarBox: {
    margin: '20px 0',
    textAlign: 'left',
  },
  confirmarText: {
    fontSize: '14px',
    color: '#666',
    marginBottom: '10px',
  },
  erroSenha: {
    color: '#e74c3c',
    fontSize: '13px',
    marginTop: '5px',
  },
  modalButtons: {
    display: 'flex',
    gap: '10px',
    justifyContent: 'center',
    marginTop: '20px',
  },
};
