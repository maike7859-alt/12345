import React, { useState, useEffect, useRef } from 'react';
import { Fatura, Fornecedor, NotaCredito, OCRResultado, FaturaComentario, FaturaAnexo, FaturaHistorico, LicencaStatus } from '../../types';

interface FaturasTabProps {
  utilizador: { id: string; nome: string; is_admin: boolean };
  licencaStatus: LicencaStatus | null;
}

const API_BASE = 'http://localhost:3001/api';

export default function FaturasTab({ utilizador, licencaStatus }: FaturasTabProps) {
  const [faturas, setFaturas] = useState<Fatura[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [notasCredito, setNotasCredito] = useState<NotaCredito[]>([]);
  const [loading, setLoading] = useState(true);
  const [mes, setMes] = useState(new Date().getMonth());
  const [ano, setAno] = useState(new Date().getFullYear());
  const [estado, setEstado] = useState<string>('');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [showDetalhesModal, setShowDetalhesModal] = useState(false);
  const [faturaSelecionada, setFaturaSelecionada] = useState<Fatura | null>(null);
  const [editingFatura, setEditingFatura] = useState<Fatura | null>(null);
  const [novoComentario, setNovoComentario] = useState('');
  const [processingOCR, setProcessingOCR] = useState(false);
  const [duplicadoAlert, setDuplicadoAlert] = useState<{existe: boolean, faturaId?: string} | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const anexoInputRef = useRef<HTMLInputElement>(null);

  const [novaFatura, setNovaFatura] = useState<Partial<Fatura>>({
    data_emissao: new Date().toISOString().split('T')[0],
  });

  useEffect(() => {
    carregarDados();
  }, [mes, ano, estado]);

  const carregarDados = async () => {
    setLoading(true);
    try {
      const [faturasRes, fornRes] = await Promise.all([
        fetch(`${API_BASE}/faturas?mes=${mes}&ano=${ano}${estado ? `&estado=${estado}` : ''}${search ? `&search=${search}` : ''}`),
        fetch(`${API_BASE}/fornecedores`),
      ]);

      const faturasData = await faturasRes.json();
      const fornData = await fornRes.json();

      setFaturas(faturasData);
      setFornecedores(fornData);
    } catch (err) {
      console.error('Erro ao carregar dados:', err);
    } finally {
      setLoading(false);
    }
  };

  const verificarDuplicado = async (numeroFatura: string, fornecedorId: string) => {
    if (!numeroFatura || !fornecedorId) return;
    
    try {
      const response = await fetch(`${API_BASE}/faturas/verificar/${fornecedorId}/${numeroFatura}`);
      const data = await response.json();
      setDuplicadoAlert(data.existe ? data : null);
    } catch (err) {
      console.error('Erro ao verificar duplicado:', err);
    }
  };

  const processarOCR = async (file: File) => {
    setProcessingOCR(true);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result?.toString().split(',')[1];
        if (base64) {
          const response = await fetch(`${API_BASE}/faturas/ocr`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pdfBase64: base64 }),
          });
          
          const data: OCRResultado = await response.json();
          
          if (data.sucesso) {
            setNovaFatura(prev => ({
              ...prev,
              numero_fatura: data.dados.numeroFatura || prev.numero_fatura,
              valor: data.dados.valor || prev.valor,
              data_emissao: data.dados.data || prev.data_emissao,
            }));
            
            // Procurar fornecedor pelo nome ou NIF
            if (data.dados.fornecedor || data.dados.nif) {
              const fornecedorEncontrado = fornecedores.find(f => 
                f.nome.toLowerCase().includes((data.dados.fornecedor || '').toLowerCase()) ||
                f.nif === data.dados.nif
              );
              if (fornecedorEncontrado) {
                setNovaFatura(prev => ({ ...prev, fornecedor_id: fornecedorEncontrado.id }));
              }
            }
          }
        }
        setProcessingOCR(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Erro no OCR:', err);
      setProcessingOCR(false);
    }
  };

  const uploadPDF = async (faturaId: string, file: File) => {
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result?.toString().split(',')[1];
        if (base64) {
          await fetch(`${API_BASE}/faturas/${faturaId}/upload-pdf`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              pdfBase64: base64, 
              nomeFicheiro: file.name 
            }),
          });
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Erro ao upload PDF:', err);
    }
  };

  const uploadAnexo = async (faturaId: string, file: File, descricao?: string) => {
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result?.toString().split(',')[1];
        if (base64) {
          await fetch(`${API_BASE}/faturas/${faturaId}/anexos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              ficheiroBase64: base64, 
              nomeFicheiro: file.name,
              tipo: file.type,
              descricao 
            }),
          });
          if (faturaSelecionada) {
            verDetalhes(faturaSelecionada.id);
          }
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Erro ao upload anexo:', err);
    }
  };

  const adicionarComentario = async () => {
    if (!faturaSelecionada || !novoComentario.trim()) return;
    
    try {
      await fetch(`${API_BASE}/faturas/${faturaSelecionada.id}/comentarios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          utilizadorId: utilizador.id,
          comentario: novoComentario,
        }),
      });
      setNovoComentario('');
      verDetalhes(faturaSelecionada.id);
    } catch (err) {
      console.error('Erro ao adicionar comentário:', err);
    }
  };

  const verDetalhes = async (faturaId: string) => {
    try {
      const response = await fetch(`${API_BASE}/faturas/${faturaId}`);
      const data = await response.json();
      setFaturaSelecionada(data);
      setShowDetalhesModal(true);
    } catch (err) {
      console.error('Erro ao carregar detalhes:', err);
    }
  };

  const salvarFatura = async () => {
    try {
      const url = editingFatura 
        ? `${API_BASE}/faturas/${editingFatura.id}`
        : `${API_BASE}/faturas`;
      
      const method = editingFatura ? 'PUT' : 'POST';
      
      const body = editingFatura ? {
        ...novaFatura,
        utilizadorId: utilizador.id,
      } : {
        numeroFatura: novaFatura.numero_fatura,
        fornecedorId: novaFatura.fornecedor_id,
        valor: novaFatura.valor,
        iva: novaFatura.iva,
        dataEmissao: novaFatura.data_emissao,
        dataVencimento: novaFatura.data_vencimento,
        categoria: novaFatura.categoria,
        centroCusto: novaFatura.centro_custo,
        descricao: novaFatura.descricao,
        funcionarioId: utilizador.id,
      };
      
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (response.ok) {
        setShowModal(false);
        setEditingFatura(null);
        setNovaFatura({ data_emissao: new Date().toISOString().split('T')[0] });
        setDuplicadoAlert(null);
        carregarDados();
      } else {
        const error = await response.json();
        if (error.erro === 'FATURA_DUPLICADA') {
          alert(error.mensagem);
        }
      }
    } catch (err) {
      console.error('Erro ao salvar fatura:', err);
    }
  };

  const eliminarFatura = async (id: string) => {
    if (!confirm('Tem certeza que deseja eliminar esta fatura?')) return;
    
    try {
      await fetch(`${API_BASE}/faturas/${id}`, { method: 'DELETE' });
      carregarDados();
    } catch (err) {
      console.error('Erro ao eliminar fatura:', err);
    }
  };

  const pagarFatura = async (fatura: Fatura) => {
    try {
      // Buscar notas de crédito disponíveis
      const ncResponse = await fetch(`${API_BASE}/faturas/notas-credito-disponiveis/${fatura.fornecedor_id}`);
      const ncDisponiveis = await ncResponse.json();
      
      let notasCreditoIds: string[] = [];
      let valoresNotas: number[] = [];
      
      if (ncDisponiveis.length > 0) {
        const usarNC = confirm(`Existem ${ncDisponiveis.length} nota(s) de crédito disponível(eis) para este fornecedor. Deseja utilizá-la(s)?`);
        if (usarNC) {
          // Simplificação: usar todas as notas de crédito disponíveis
          notasCreditoIds = ncDisponiveis.map((nc: NotaCredito) => nc.id);
          valoresNotas = ncDisponiveis.map((nc: NotaCredito) => nc.valor);
        }
      }
      
      const formaPagamento = prompt('Forma de pagamento:', 'Transferência Bancária') || 'Transferência Bancária';
      
      await fetch(`${API_BASE}/faturas/${fatura.id}/pagar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formaPagamento,
          notasCreditoIds,
          valoresNotas,
        }),
      });
      
      carregarDados();
    } catch (err) {
      console.error('Erro ao pagar fatura:', err);
    }
  };

  const formatarMoeda = (valor: number) => {
    return new Intl.NumberFormat('pt-PT', {
      style: 'currency',
      currency: 'EUR'
    }).format(valor);
  };

  const nomesMeses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 
                      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>📝 Gestão de Faturas</h2>
        <div style={styles.controls}>
          <input
            type="text"
            placeholder="Pesquisar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && carregarDados()}
            style={styles.searchInput}
          />
          <select value={estado} onChange={(e) => setEstado(e.target.value)} style={styles.select}>
            <option value="">Todos os estados</option>
            <option value="pendentes">Pendentes</option>
            <option value="pagas">Pagas</option>
          </select>
          <select value={mes} onChange={(e) => setMes(parseInt(e.target.value))} style={styles.select}>
            {nomesMeses.map((m, i) => <option key={i} value={i}>{m}</option>)}
          </select>
          <select value={ano} onChange={(e) => setAno(parseInt(e.target.value))} style={styles.select}>
            {[ano - 1, ano, ano + 1].map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <button 
            onClick={() => { setEditingFatura(null); setShowModal(true); }} 
            style={styles.addButton}
          >
            + Nova Fatura
          </button>
        </div>
      </div>

      {loading ? (
        <div style={styles.loading}>A carregar...</div>
      ) : (
        <div style={styles.tableContainer}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th>Nº Fatura</th>
                <th>Fornecedor</th>
                <th>Valor</th>
                <th>Data Emissão</th>
                <th>Vencimento</th>
                <th>Estado</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {faturas.map(fatura => (
                <tr key={fatura.id}>
                  <td>{fatura.numero_fatura}</td>
                  <td>{fatura.fornecedor_nome}</td>
                  <td style={styles.valor}>{formatarMoeda(fatura.valor)}</td>
                  <td>{new Date(fatura.data_emissao).toLocaleDateString('pt-PT')}</td>
                  <td>{fatura.data_vencimento ? new Date(fatura.data_vencimento).toLocaleDateString('pt-PT') : '-'}</td>
                  <td>
                    <span style={{
                      ...styles.estado,
                      ...(fatura.pago ? styles.estadoPago : styles.estadoPendente)
                    }}>
                      {fatura.pago ? '✓ Pago' : '⏳ Pendente'}
                    </span>
                  </td>
                  <td>
                    <button onClick={() => verDetalhes(fatura.id)} style={styles.actionButton} title="Ver detalhes">
                      👁️
                    </button>
                    {!fatura.pago && (
                      <button onClick={() => pagarFatura(fatura)} style={styles.actionButton} title="Pagar">
                        💶
                      </button>
                    )}
                    <button 
                      onClick={() => {
                        setEditingFatura(fatura);
                        setNovaFatura(fatura);
                        setShowModal(true);
                      }} 
                      style={styles.actionButton}
                      title="Editar"
                    >
                      ✏️
                    </button>
                    <button onClick={() => eliminarFatura(fatura.id)} style={styles.actionButton} title="Eliminar">
                      🗑️
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Nova/Editar Fatura */}
      {showModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <h3>{editingFatura ? 'Editar Fatura' : 'Nova Fatura'}</h3>
            
            {/* Upload PDF com OCR */}
            {!editingFatura && (
              <div style={styles.formGroup}>
                <label>Upload PDF (OCR automático)</label>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) processarOCR(file);
                  }}
                  style={styles.fileInput}
                />
                {processingOCR && <span style={styles.processing}>A processar OCR...</span>}
              </div>
            )}

            <div style={styles.formRow}>
              <div style={styles.formGroup}>
                <label>Nº Fatura *</label>
                <input
                  type="text"
                  value={novaFatura.numero_fatura || ''}
                  onChange={(e) => {
                    setNovaFatura({...novaFatura, numero_fatura: e.target.value});
                    if (novaFatura.fornecedor_id) {
                      verificarDuplicado(e.target.value, novaFatura.fornecedor_id);
                    }
                  }}
                  style={{...styles.input, ...(duplicadoAlert?.existe ? styles.inputError : {})}}
                />
                {duplicadoAlert?.existe && (
                  <span style={styles.errorText}>⚠️ Fatura duplicada detectada!</span>
                )}
              </div>
              <div style={styles.formGroup}>
                <label>Fornecedor *</label>
                <select
                  value={novaFatura.fornecedor_id || ''}
                  onChange={(e) => {
                    setNovaFatura({...novaFatura, fornecedor_id: e.target.value});
                    if (novaFatura.numero_fatura) {
                      verificarDuplicado(novaFatura.numero_fatura, e.target.value);
                    }
                  }}
                  style={styles.input}
                >
                  <option value="">Selecionar...</option>
                  {fornecedores.map(f => (
                    <option key={f.id} value={f.id}>{f.nome}</option>
                  ))}
                </select>
              </div>
            </div>

            <div style={styles.formRow}>
              <div style={styles.formGroup}>
                <label>Valor *</label>
                <input
                  type="number"
                  step="0.01"
                  value={novaFatura.valor || ''}
                  onChange={(e) => setNovaFatura({...novaFatura, valor: parseFloat(e.target.value)})}
                  style={styles.input}
                />
              </div>
              <div style={styles.formGroup}>
                <label>IVA</label>
                <input
                  type="number"
                  step="0.01"
                  value={novaFatura.iva || ''}
                  onChange={(e) => setNovaFatura({...novaFatura, iva: parseFloat(e.target.value)})}
                  style={styles.input}
                />
              </div>
            </div>

            <div style={styles.formRow}>
              <div style={styles.formGroup}>
                <label>Data Emissão</label>
                <input
                  type="date"
                  value={novaFatura.data_emissao || ''}
                  onChange={(e) => setNovaFatura({...novaFatura, data_emissao: e.target.value})}
                  style={styles.input}
                />
              </div>
              <div style={styles.formGroup}>
                <label>Data Vencimento</label>
                <input
                  type="date"
                  value={novaFatura.data_vencimento || ''}
                  onChange={(e) => setNovaFatura({...novaFatura, data_vencimento: e.target.value})}
                  style={styles.input}
                />
              </div>
            </div>

            <div style={styles.formRow}>
              <div style={styles.formGroup}>
                <label>Categoria</label>
                <input
                  type="text"
                  value={novaFatura.categoria || ''}
                  onChange={(e) => setNovaFatura({...novaFatura, categoria: e.target.value})}
                  style={styles.input}
                  placeholder="Ex: Fornecedores"
                />
              </div>
              <div style={styles.formGroup}>
                <label>Centro de Custo</label>
                <input
                  type="text"
                  value={novaFatura.centro_custo || ''}
                  onChange={(e) => setNovaFatura({...novaFatura, centro_custo: e.target.value})}
                  style={styles.input}
                />
              </div>
            </div>

            <div style={styles.formGroup}>
              <label>Descrição</label>
              <textarea
                value={novaFatura.descricao || ''}
                onChange={(e) => setNovaFatura({...novaFatura, descricao: e.target.value})}
                style={styles.textarea}
              />
            </div>

            <div style={styles.modalButtons}>
              <button onClick={salvarFatura} style={styles.saveButton} disabled={duplicadoAlert?.existe}>
                {editingFatura ? 'Guardar' : 'Criar'}
              </button>
              <button onClick={() => { setShowModal(false); setDuplicadoAlert(null); }} style={styles.cancelButton}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detalhes */}
      {showDetalhesModal && faturaSelecionada && (
        <div style={styles.modalOverlay}>
          <div style={{...styles.modal, maxWidth: '700px'}}>
            <h3>Detalhes da Fatura {faturaSelecionada.numero_fatura}</h3>
            
            <div style={styles.detalhesGrid}>
              <div><strong>Fornecedor:</strong> {faturaSelecionada.fornecedor_nome}</div>
              <div><strong>Valor:</strong> {formatarMoeda(faturaSelecionada.valor)}</div>
              <div><strong>Data Emissão:</strong> {new Date(faturaSelecionada.data_emissao).toLocaleDateString('pt-PT')}</div>
              <div><strong>Vencimento:</strong> {faturaSelecionada.data_vencimento ? new Date(faturaSelecionada.data_vencimento).toLocaleDateString('pt-PT') : '-'}</div>
              <div><strong>Estado:</strong> {faturaSelecionada.pago ? 'Pago' : 'Pendente'}</div>
              <div><strong>Categoria:</strong> {faturaSelecionada.categoria || '-'}</div>
            </div>

            {/* Anexos */}
            <div style={styles.section}>
              <h4>📎 Anexos</h4>
              <input
                type="file"
                ref={anexoInputRef}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadAnexo(faturaSelecionada.id, file);
                }}
                style={{ display: 'none' }}
              />
              <button 
                onClick={() => anexoInputRef.current?.click()}
                style={styles.smallButton}
              >
                + Adicionar Anexo
              </button>
              {faturaSelecionada.anexos && faturaSelecionada.anexos.length > 0 ? (
                <ul style={styles.list}>
                  {faturaSelecionada.anexos.map(anexo => (
                    <li key={anexo.id}>{anexo.nome_ficheiro} ({(anexo.tamanho || 0 / 1024).toFixed(1)} KB)</li>
                  ))}
                </ul>
              ) : (
                <p style={styles.emptyText}>Sem anexos</p>
              )}
            </div>

            {/* Comentários */}
            <div style={styles.section}>
              <h4>💬 Comentários</h4>
              <div style={styles.comentariosList}>
                {faturaSelecionada.comentarios && faturaSelecionada.comentarios.length > 0 ? (
                  faturaSelecionada.comentarios.map(com => (
                    <div key={com.id} style={styles.comentario}>
                      <strong>{com.utilizador_nome}:</strong> {com.comentario}
                      <span style={styles.comentarioData}>
                        {new Date(com.created_at).toLocaleString('pt-PT')}
                      </span>
                    </div>
                  ))
                ) : (
                  <p style={styles.emptyText}>Sem comentários</p>
                )}
              </div>
              <div style={styles.comentarioInput}>
                <input
                  type="text"
                  value={novoComentario}
                  onChange={(e) => setNovoComentario(e.target.value)}
                  placeholder="Adicionar comentário..."
                  style={styles.input}
                />
                <button onClick={adicionarComentario} style={styles.smallButton}>Enviar</button>
              </div>
            </div>

            {/* Histórico */}
            <div style={styles.section}>
              <h4>📜 Histórico</h4>
              {faturaSelecionada.historico && faturaSelecionada.historico.length > 0 ? (
                <ul style={styles.historicoList}>
                  {faturaSelecionada.historico.map(hist => (
                    <li key={hist.id}>
                      <strong>{hist.acao}</strong> por {hist.utilizador_nome} em {' '}
                      {new Date(hist.created_at).toLocaleString('pt-PT')}
                    </li>
                  ))}
                </ul>
              ) : (
                <p style={styles.emptyText}>Sem histórico</p>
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
  searchInput: {
    padding: '8px 12px',
    borderRadius: '6px',
    border: '1px solid #ddd',
    fontSize: '14px',
    minWidth: '200px',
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
  estado: {
    padding: '4px 8px',
    borderRadius: '12px',
    fontSize: '12px',
    fontWeight: 600,
  },
  estadoPago: {
    background: '#d4edda',
    color: '#155724',
  },
  estadoPendente: {
    background: '#fff3cd',
    color: '#856404',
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
    maxHeight: '90vh',
    overflow: 'auto',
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
  inputError: {
    borderColor: '#e74c3c',
  },
  errorText: {
    color: '#e74c3c',
    fontSize: '12px',
    marginTop: '4px',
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
  fileInput: {
    marginTop: '5px',
  },
  processing: {
    color: '#f39c12',
    fontSize: '12px',
    marginLeft: '10px',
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
  list: {
    margin: '10px 0 0 0',
    paddingLeft: '20px',
  },
  emptyText: {
    color: '#888',
    fontSize: '14px',
    marginTop: '10px',
  },
  comentariosList: {
    maxHeight: '200px',
    overflowY: 'auto',
    marginBottom: '10px',
  },
  comentario: {
    padding: '10px',
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '6px',
    marginBottom: '8px',
  },
  comentarioData: {
    display: 'block',
    fontSize: '11px',
    color: '#888',
    marginTop: '4px',
  },
  comentarioInput: {
    display: 'flex',
    gap: '10px',
  },
  historicoList: {
    margin: '10px 0 0 0',
    paddingLeft: '20px',
    fontSize: '13px',
    color: '#aaa',
  },
};
