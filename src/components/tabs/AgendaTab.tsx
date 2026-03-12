import React, { useState, useEffect } from 'react';
import { AgendaEvento, Fornecedor, Fatura } from '../../types';

interface AgendaTabProps {
  utilizador: { id: string; nome: string; is_admin: boolean };
}

const API_BASE = 'http://localhost:3001/api';

export default function AgendaTab({ utilizador }: AgendaTabProps) {
  const [eventos, setEventos] = useState<AgendaEvento[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [faturas, setFaturas] = useState<Fatura[]>([]);
  const [loading, setLoading] = useState(true);
  const [mes, setMes] = useState(new Date().getMonth());
  const [ano, setAno] = useState(new Date().getFullYear());
  const [showModal, setShowModal] = useState(false);
  const [novoEvento, setNovoEvento] = useState<Partial<AgendaEvento>>({
    tipo: 'lembrete',
  });

  useEffect(() => {
    carregarDados();
  }, [mes, ano]);

  const carregarDados = async () => {
    setLoading(true);
    try {
      const [eventosRes, fornRes, faturasRes] = await Promise.all([
        fetch(`${API_BASE}/agenda?mes=${mes}&ano=${ano}`),
        fetch(`${API_BASE}/fornecedores`),
        fetch(`${API_BASE}/faturas?estado=pendentes`),
      ]);

      const eventosData = await eventosRes.json();
      const fornData = await fornRes.json();
      const faturasData = await faturasRes.json();

      setEventos(eventosData);
      setFornecedores(fornData);
      setFaturas(faturasData);
    } catch (err) {
      console.error('Erro ao carregar dados:', err);
    } finally {
      setLoading(false);
    }
  };

  const criarEvento = async () => {
    try {
      const response = await fetch(`${API_BASE}/agenda`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(novoEvento),
      });

      if (response.ok) {
        setShowModal(false);
        setNovoEvento({ tipo: 'lembrete' });
        carregarDados();
      }
    } catch (err) {
      console.error('Erro ao criar evento:', err);
    }
  };

  const getDiasDoMes = () => {
    const diasNoMes = new Date(ano, mes + 1, 0).getDate();
    const primeiroDia = new Date(ano, mes, 1).getDay();
    return { diasNoMes, primeiroDia };
  };

  const getEventosDoDia = (dia: number) => {
    const dataStr = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    return eventos.filter(e => e.data.startsWith(dataStr));
  };

  const getTipoCor = (tipo: string) => {
    switch (tipo) {
      case 'vencimento': return '#e74c3c';
      case 'pagamento': return '#27ae60';
      case 'lembrete': return '#f39c12';
      default: return '#95a5a6';
    }
  };

  const { diasNoMes, primeiroDia } = getDiasDoMes();
  const nomesMeses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 
                      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  const faturasAVencer = faturas.filter(f => {
    if (!f.data_vencimento) return false;
    const venc = new Date(f.data_vencimento);
    const hoje = new Date();
    const diff = Math.ceil((venc.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));
    return diff <= 7 && diff >= 0;
  });

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>📅 Agenda Financeira</h2>
        <div style={styles.controls}>
          <select value={mes} onChange={(e) => setMes(parseInt(e.target.value))} style={styles.select}>
            {nomesMeses.map((m, i) => <option key={i} value={i}>{m}</option>)}
          </select>
          <select value={ano} onChange={(e) => setAno(parseInt(e.target.value))} style={styles.select}>
            {[ano - 1, ano, ano + 1].map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <button onClick={() => setShowModal(true)} style={styles.addButton}>
            + Novo Evento
          </button>
        </div>
      </div>

      {/* Alertas de Faturas a Vencer */}
      {faturasAVencer.length > 0 && (
        <div style={styles.alertSection}>
          <h3 style={styles.alertTitle}>⚠️ Faturas a Vencer (Próximos 7 dias)</h3>
          <div style={styles.alertList}>
            {faturasAVencer.map(fatura => (
              <div key={fatura.id} style={styles.alertItem}>
                <span style={styles.alertFatura}>{fatura.numero_fatura}</span>
                <span style={styles.alertFornecedor}>{fatura.fornecedor_nome}</span>
                <span style={styles.alertValor}>{formatarMoeda(fatura.valor)}</span>
                <span style={styles.alertData}>Vence: {formatarData(fatura.data_vencimento!)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Calendário */}
      <div style={styles.calendarContainer}>
        <div style={styles.calendarHeader}>
          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(dia => (
            <div key={dia} style={styles.diaSemana}>{dia}</div>
          ))}
        </div>
        <div style={styles.calendarGrid}>
          {Array.from({ length: primeiroDia }).map((_, i) => (
            <div key={`empty-${i}`} style={styles.diaVazio} />
          ))}
          {Array.from({ length: diasNoMes }).map((_, dia) => {
            const diaNum = dia + 1;
            const eventosDia = getEventosDoDia(diaNum);
            const hoje = new Date().getDate() === diaNum && 
                        new Date().getMonth() === mes && 
                        new Date().getFullYear() === ano;

            return (
              <div key={diaNum} style={{...styles.dia, ...(hoje ? styles.diaHoje : {})}}>
                <span style={styles.diaNumero}>{diaNum}</span>
                {eventosDia.map((evento, idx) => (
                  <div 
                    key={idx} 
                    style={{...styles.evento, backgroundColor: getTipoCor(evento.tipo)}}
                    title={`${evento.titulo} - ${formatarMoeda(evento.valor || 0)}`}
                  >
                    {evento.titulo.substring(0, 15)}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Lista de Eventos */}
      <div style={styles.eventosSection}>
        <h3 style={styles.sectionTitle}>Eventos do Mês</h3>
        {eventos.length === 0 ? (
          <p style={styles.emptyMessage}>Nenhum evento para este mês</p>
        ) : (
          <div style={styles.eventosList}>
            {eventos.map(evento => (
              <div key={evento.id} style={styles.eventoCard}>
                <div style={{...styles.eventoTipo, backgroundColor: getTipoCor(evento.tipo)}}>
                  {evento.tipo}
                </div>
                <div style={styles.eventoInfo}>
                  <h4 style={styles.eventoTitulo}>{evento.titulo}</h4>
                  <p style={styles.eventoData}>{formatarData(evento.data)}</p>
                  {evento.fornecedor_nome && (
                    <p style={styles.eventoFornecedor}>{evento.fornecedor_nome}</p>
                  )}
                  {evento.valor && (
                    <p style={styles.eventoValor}>{formatarMoeda(evento.valor)}</p>
                  )}
                  {evento.descricao && (
                    <p style={styles.eventoDescricao}>{evento.descricao}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Novo Evento */}
      {showModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <h3>Novo Evento</h3>
            <div style={styles.formGroup}>
              <label>Título</label>
              <input 
                type="text" 
                value={novoEvento.titulo || ''} 
                onChange={(e) => setNovoEvento({...novoEvento, titulo: e.target.value})}
                style={styles.input}
              />
            </div>
            <div style={styles.formGroup}>
              <label>Tipo</label>
              <select 
                value={novoEvento.tipo} 
                onChange={(e) => setNovoEvento({...novoEvento, tipo: e.target.value as any})}
                style={styles.input}
              >
                <option value="lembrete">Lembrete</option>
                <option value="vencimento">Vencimento</option>
                <option value="pagamento">Pagamento</option>
                <option value="outro">Outro</option>
              </select>
            </div>
            <div style={styles.formGroup}>
              <label>Data</label>
              <input 
                type="date" 
                value={novoEvento.data || ''} 
                onChange={(e) => setNovoEvento({...novoEvento, data: e.target.value})}
                style={styles.input}
              />
            </div>
            <div style={styles.formGroup}>
              <label>Valor (opcional)</label>
              <input 
                type="number" 
                value={novoEvento.valor || ''} 
                onChange={(e) => setNovoEvento({...novoEvento, valor: parseFloat(e.target.value)})}
                style={styles.input}
              />
            </div>
            <div style={styles.formGroup}>
              <label>Fornecedor (opcional)</label>
              <select 
                value={novoEvento.fornecedor_id || ''} 
                onChange={(e) => setNovoEvento({...novoEvento, fornecedor_id: e.target.value || undefined})}
                style={styles.input}
              >
                <option value="">Selecionar...</option>
                {fornecedores.map(f => (
                  <option key={f.id} value={f.id}>{f.nome}</option>
                ))}
              </select>
            </div>
            <div style={styles.formGroup}>
              <label>Descrição</label>
              <textarea 
                value={novoEvento.descricao || ''} 
                onChange={(e) => setNovoEvento({...novoEvento, descricao: e.target.value})}
                style={styles.textarea}
              />
            </div>
            <div style={styles.modalButtons}>
              <button onClick={criarEvento} style={styles.saveButton}>Guardar</button>
              <button onClick={() => setShowModal(false)} style={styles.cancelButton}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat('pt-PT', {
    style: 'currency',
    currency: 'EUR'
  }).format(valor);
}

function formatarData(data: string): string {
  return new Date(data).toLocaleDateString('pt-PT');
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
  controls: {
    display: 'flex',
    gap: '10px',
  },
  select: {
    padding: '8px 12px',
    borderRadius: '6px',
    border: '1px solid #ddd',
    fontSize: '14px',
  },
  addButton: {
    background: '#27ae60',
    color: 'white',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    cursor: 'pointer',
    fontWeight: 600,
  },
  alertSection: {
    background: 'rgba(231, 76, 60, 0.1)',
    border: '1px solid #e74c3c',
    borderRadius: '8px',
    padding: '15px',
    marginBottom: '20px',
  },
  alertTitle: {
    margin: '0 0 10px 0',
    color: '#e74c3c',
    fontSize: '16px',
  },
  alertList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  alertItem: {
    display: 'flex',
    gap: '15px',
    alignItems: 'center',
    background: 'rgba(255,255,255,0.1)',
    padding: '10px',
    borderRadius: '6px',
  },
  alertFatura: {
    fontWeight: 600,
    minWidth: '100px',
  },
  alertFornecedor: {
    flex: 1,
  },
  alertValor: {
    fontWeight: 600,
    color: '#f39c12',
  },
  alertData: {
    color: '#e74c3c',
    fontSize: '12px',
  },
  calendarContainer: {
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '8px',
    padding: '15px',
    marginBottom: '20px',
  },
  calendarHeader: {
    display: 'grid',
    gridTemplateColumns: 'repeat(7, 1fr)',
    gap: '5px',
    marginBottom: '10px',
  },
  diaSemana: {
    textAlign: 'center',
    fontWeight: 600,
    color: '#aaa',
    fontSize: '12px',
  },
  calendarGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(7, 1fr)',
    gap: '5px',
  },
  dia: {
    minHeight: '80px',
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '4px',
    padding: '5px',
    position: 'relative',
  },
  diaHoje: {
    border: '2px solid #3498db',
  },
  diaVazio: {
    minHeight: '80px',
  },
  diaNumero: {
    fontSize: '12px',
    color: '#aaa',
  },
  evento: {
    fontSize: '10px',
    padding: '2px 4px',
    borderRadius: '3px',
    marginTop: '2px',
    color: 'white',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  eventosSection: {
    marginTop: '20px',
  },
  sectionTitle: {
    color: 'white',
    marginBottom: '15px',
  },
  emptyMessage: {
    color: '#aaa',
    textAlign: 'center',
    padding: '20px',
  },
  eventosList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  eventoCard: {
    display: 'flex',
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '8px',
    overflow: 'hidden',
  },
  eventoTipo: {
    padding: '15px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '100px',
    color: 'white',
    fontWeight: 600,
    textTransform: 'uppercase',
    fontSize: '12px',
  },
  eventoInfo: {
    padding: '15px',
    flex: 1,
  },
  eventoTitulo: {
    margin: '0 0 5px 0',
    color: 'white',
  },
  eventoData: {
    margin: '0 0 5px 0',
    color: '#aaa',
    fontSize: '14px',
  },
  eventoFornecedor: {
    margin: '0 0 5px 0',
    color: '#3498db',
    fontSize: '14px',
  },
  eventoValor: {
    margin: '0 0 5px 0',
    color: '#27ae60',
    fontWeight: 600,
  },
  eventoDescricao: {
    margin: 0,
    color: '#888',
    fontSize: '13px',
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0,0,0,0.7)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  modal: {
    background: '#2c3e50',
    padding: '25px',
    borderRadius: '12px',
    width: '90%',
    maxWidth: '500px',
    color: 'white',
  },
  formGroup: {
    marginBottom: '15px',
  },
  input: {
    width: '100%',
    padding: '10px',
    borderRadius: '6px',
    border: '1px solid #ddd',
    fontSize: '14px',
    marginTop: '5px',
  },
  textarea: {
    width: '100%',
    padding: '10px',
    borderRadius: '6px',
    border: '1px solid #ddd',
    fontSize: '14px',
    minHeight: '80px',
    marginTop: '5px',
  },
  modalButtons: {
    display: 'flex',
    gap: '10px',
    justifyContent: 'flex-end',
    marginTop: '20px',
  },
  saveButton: {
    background: '#27ae60',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  cancelButton: {
    background: '#95a5a6',
    color: 'white',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
};
