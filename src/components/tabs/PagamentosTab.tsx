import React, { useState, useEffect, useRef } from 'react';
import { Pagamento, Fatura, MetodoPagamento } from '../../types';

interface PagamentosTabProps {
  utilizador: { id: string; nome: string; is_admin: boolean };
}

const API_BASE = 'http://localhost:3001/api';

export default function PagamentosTab({ utilizador }: PagamentosTabProps) {
  const [pagamentos, setPagamentos] = useState<Pagamento[]>([]);
  const [faturas, setFaturas] = useState<Fatura[]>([]);
  const [metodosPagamento, setMetodosPagamento] = useState<MetodoPagamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [mes, setMes] = useState(new Date().getMonth());
  const [ano, setAno] = useState(new Date().getFullYear());
  const [showModal, setShowModal] = useState(false);
  const [showDetalhesModal, setShowDetalhesModal] = useState(false);
  const [pagamentoSelecionado, setPagamentoSelecionado] = useState<Pagamento | null>(null);

  const comprovativoInputRef = useRef<HTMLInputElement>(null);

  const [novoPagamento, setNovoPagamento] = useState<Partial<Pagamento>>({
    data_pagamento: new Date().toISOString().split('T')[0],
  });

  useEffect(() => {
    carregarDados();
  }, [mes, ano]);

  const carregarDados = async () => {
    setLoading(true);
    try {
      const [pagamentosRes, faturasRes, metodosRes] = await Promise.all([
        fetch(`${API_BASE}/pagamentos?mes=${mes}&ano=${ano}`),
        fetch(`${API_BASE}/faturas?estado=pendentes`),
        fetch(`${API_BASE}/metodos-pagamento`),
      ]);

      const pagamentosData = await pagamentosRes.json();
      const faturasData = await faturasRes.json();
      const metodosData = await metodosRes.json();

      setPagamentos(pagamentosData);
      setFaturas(faturasData);
      setMetodosPagamento(metodosData);
    } catch (err) {
      console.error('Erro ao carregar dados:', err);
    } finally {
      setLoading(false);
    }
  };

  const salvarPagamento = async () => {
    try {
      const fatura = faturas.find(f => f.id === novoPagamento.fatura_id);
      if (!fatura) return;

      const response = await fetch(`${API_BASE}/pagamentos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          faturaId: novoPagamento.fatura_id,
          valor: novoPagamento.valor || fatura.valor,
          metodoPagamento: novoPagamento.metodo_pagamento,
          referencia: novoPagamento.referencia,
          observacao: novoPagamento.observacao,
          funcionarioId: utilizador.id,
        }),
      });

      if (response.ok) {
        setShowModal(false);
        setNovoPagamento({ data_pagamento: new Date().toISOString().split('T')[0] });
        carregarDados();
      }
    } catch (err) {
      console.error('Erro ao salvar pagamento:', err);
    }
  };

  const uploadComprovativo = async (pagamentoId: string, file: File) => {
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result?.toString().split(',')[1];
        if (base64) {
          await fetch(`${API_BASE}/pagamentos/${pagamentoId}/comprovativo`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              comprovativoBase64: base64, 
              nomeComprovativo: file.name,
            }),
          });
          carregarDados();
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Erro ao upload comprovativo:', err);
    }
  };

  const verDetalhes = (pagamento: Pagamento) => {
    setPagamentoSelecionado(pagamento);
    setShowDetalhesModal(true);
  };

  const formatarMoeda = (valor: number) => {
    return new Intl.NumberFormat('pt-PT', {
      style: 'currency',
      currency: 'EUR'
    }).format(valor);
  };

  const nomesMeses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 
                      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  const totalPagamentos = pagamentos.reduce((acc, p) => acc + p.valor, 0);

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>💳 Gestão de Pagamentos</h2>
        <div style={styles.controls}>
          <select value={mes} onChange={(e) => setMes(parseInt(e.target.value))} style={styles.select}>
            {nomesMeses.map((m, i) => <option key={i} value={i}>{m}</option>)}
          </select>
          <select value={ano} onChange={(e) => setAno(parseInt(e.target.value))} style={styles.select}>
            {[ano - 1, ano, ano + 1].map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <button 
            onClick={() => setShowModal(true)} 
            style={styles.addButton}
          >
            + Novo Pagamento
          </button>
        </div>
      </div>

      {/* Resumo */}
      <div style={styles.resumo}>
        <div style={styles.resumoCard}>
          <span style={styles.resumoLabel}>Total de Pagamentos</span>
          <span style={styles.resumoValor}>{formatarMoeda(totalPagamentos)}</span>
        </div>
        <div style={styles.resumoCard}>
          <span style={styles.resumoLabel}>Quantidade</span>
          <span style={styles.resumoValor}>{pagamentos.length}</span>
        </div>
        <div style={styles.resumoCard}>
          <span style={styles.resumoLabel}>Média por Pagamento</span>
          <span style={styles.resumoValor}>
            {formatarMoeda(pagamentos.length > 0 ? totalPagamentos / pagamentos.length : 0)}
          </span>
        </div>
      </div>

      {loading ? (
        <div style={styles.loading}>A carregar...</div>
      ) : (
        <div style={styles.tableContainer}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th>Data</th>
                <th>Fatura</th>
                <th>Fornecedor</th>
                <th>Valor</th>
                <th>Método</th>
                <th>Referência</th>
                <th>Comprovativo</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {pagamentos.map(pagamento => (
                <tr key={pagamento.id}>
                  <td>{new Date(pagamento.data_pagamento).toLocaleDateString('pt-PT')}</td>
                  <td>{pagamento.numero_fatura}</td>
                  <td>{pagamento.fornecedor_nome}</td>
                  <td style={styles.valor}>{formatarMoeda(pagamento.valor)}</td>
                  <td>{pagamento.metodo_pagamento}</td>
                  <td>{pagamento.referencia || '-'}</td>
                  <td>
                    {pagamento.comprovativo_path ? (
                      <span style={styles.comprovativoOk}>✓ Sim</span>
                    ) : (
                      <span style={styles.comprovativoNao}>✗ Não</span>
                    )}
                  </td>
                  <td>
                    <button onClick={() => verDetalhes(pagamento)} style={styles.actionButton} title="Ver detalhes">
                      👁️
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Novo Pagamento */}
      {showModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <h3>Novo Pagamento</h3>
            
            <div style={styles.formGroup}>
              <label>Fatura *</label>
              <select
                value={novoPagamento.fatura_id || ''}
                onChange={(e) => {
                  const fatura = faturas.find(f => f.id === e.target.value);
                  setNovoPagamento({
                    ...novoPagamento,
                    fatura_id: e.target.value,
                    valor: fatura?.valor,
                  });
                }}
                style={styles.input}
              >
                <option value="">Selecionar fatura...</option>
                {faturas.map(f => (
                  <option key={f.id} value={f.id}>
                    {f.numero_fatura} - {f.fornecedor_nome} ({formatarMoeda(f.valor)})
                  </option>
                ))}
              </select>
            </div>

            <div style={styles.formRow}>
              <div style={styles.formGroup}>
                <label>Valor *</label>
                <input
                  type="number"
                  step="0.01"
                  value={novoPagamento.valor || ''}
                  onChange={(e) => setNovoPagamento({...novoPagamento, valor: parseFloat(e.target.value)})}
                  style={styles.input}
                />
              </div>
              <div style={styles.formGroup}>
                <label>Data Pagamento</label>
                <input
                  type="date"
                  value={novoPagamento.data_pagamento || ''}
                  onChange={(e) => setNovoPagamento({...novoPagamento, data_pagamento: e.target.value})}
                  style={styles.input}
                />
              </div>
            </div>

            <div style={styles.formRow}>
              <div style={styles.formGroup}>
                <label>Método de Pagamento *</label>
                <select
                  value={novoPagamento.metodo_pagamento || ''}
                  onChange={(e) => setNovoPagamento({...novoPagamento, metodo_pagamento: e.target.value})}
                  style={styles.input}
                >
                  <option value="">Selecionar...</option>
                  {metodosPagamento.map(m => (
                    <option key={m.id} value={m.nome}>{m.nome}</option>
                  ))}
                </select>
              </div>
              <div style={styles.formGroup}>
                <label>Referência</label>
                <input
                  type="text"
                  value={novoPagamento.referencia || ''}
                  onChange={(e) => setNovoPagamento({...novoPagamento, referencia: e.target.value})}
                  style={styles.input}
                  placeholder="Nº transferência, etc."
                />
              </div>
            </div>

            <div style={styles.formGroup}>
              <label>Observação</label>
              <textarea
                value={novoPagamento.observacao || ''}
                onChange={(e) => setNovoPagamento({...novoPagamento, observacao: e.target.value})}
                style={styles.textarea}
              />
            </div>

            <div style={styles.modalButtons}>
              <button onClick={salvarPagamento} style={styles.saveButton}>
                Guardar
              </button>
              <button onClick={() => setShowModal(false)} style={styles.cancelButton}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detalhes */}
      {showDetalhesModal && pagamentoSelecionado && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <h3>Detalhes do Pagamento</h3>
            
            <div style={styles.detalhesGrid}>
              <div><strong>Fatura:</strong> {pagamentoSelecionado.numero_fatura}</div>
              <div><strong>Fornecedor:</strong> {pagamentoSelecionado.fornecedor_nome}</div>
              <div><strong>Valor:</strong> {formatarMoeda(pagamentoSelecionado.valor)}</div>
              <div><strong>Data:</strong> {new Date(pagamentoSelecionado.data_pagamento).toLocaleDateString('pt-PT')}</div>
              <div><strong>Método:</strong> {pagamentoSelecionado.metodo_pagamento}</div>
              <div><strong>Referência:</strong> {pagamentoSelecionado.referencia || '-'}</div>
            </div>

            {pagamentoSelecionado.observacao && (
              <div style={styles.section}>
                <h4>Observação</h4>
                <p>{pagamentoSelecionado.observacao}</p>
              </div>
            )}

            <div style={styles.section}>
              <h4>Comprovativo</h4>
              {pagamentoSelecionado.comprovativo_path ? (
                <p style={styles.comprovativoOk}>✓ Comprovativo anexado</p>
              ) : (
                <div>
                  <p style={styles.comprovativoNao}>✗ Sem comprovativo</p>
                  <input
                    type="file"
                    ref={comprovativoInputRef}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) uploadComprovativo(pagamentoSelecionado.id, file);
                    }}
                    style={{ display: 'none' }}
                  />
                  <button 
                    onClick={() => comprovativoInputRef.current?.click()}
                    style={styles.smallButton}
                  >
                    + Adicionar Comprovativo
                  </button>
                </div>
              )}
            </div>

            <div style={styles.modalButtons}>
              <button onClick={() => setShowDetalhesModal(false)} style={styles.cancelButton}>
                Fechar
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
    padding: '20px',
    color: 'white',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px',
    flexWrap: 'wrap',
    gap: '10px',
  },
  title: {
    margin: 0,
    color: 'white',
  },
  controls: {
    display: 'flex',
    gap: '10px',
    flexWrap: 'wrap',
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
  resumo: {
    display: 'flex',
    gap: '15px',
    marginBottom: '20px',
    flexWrap: 'wrap',
  },
  resumoCard: {
    background: 'rgba(255,255,255,0.1)',
    padding: '15px 25px',
    borderRadius: '8px',
    display: 'flex',
    flexDirection: 'column',
    minWidth: '150px',
  },
  resumoLabel: {
    fontSize: '12px',
    color: '#aaa',
    marginBottom: '5px',
  },
  resumoValor: {
    fontSize: '20px',
    fontWeight: 700,
    color: 'white',
  },
  loading: {
    textAlign: 'center',
    padding: '40px',
    color: '#aaa',
  },
  tableContainer: {
    overflowX: 'auto',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '8px',
  },
  valor: {
    textAlign: 'right',
    fontWeight: 600,
  },
  comprovativoOk: {
    color: '#27ae60',
  },
  comprovativoNao: {
    color: '#e74c3c',
  },
  actionButton: {
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    fontSize: '16px',
    margin: '0 4px',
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
  formRow: {
    display: 'flex',
    gap: '15px',
  },
  formGroup: {
    flex: 1,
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
  detalhesGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '10px',
    marginBottom: '20px',
    padding: '15px',
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '8px',
  },
  section: {
    marginBottom: '20px',
    padding: '15px',
    background: 'rgba(255,255,255,0.03)',
    borderRadius: '8px',
  },
  smallButton: {
    background: '#3498db',
    color: 'white',
    border: 'none',
    padding: '6px 12px',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '12px',
    marginTop: '10px',
  },
};
