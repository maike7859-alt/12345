import React, { useState, useEffect, useRef } from 'react';
import { Fornecedor, RankingFornecedor, HistoricoDespesaFornecedor } from '../../types';

interface FornecedoresTabProps {
  utilizador: { id: string; nome: string; is_admin: boolean };
}

const API_BASE = 'http://localhost:3001/api';

export default function FornecedoresTab({ utilizador }: FornecedoresTabProps) {
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [ranking, setRanking] = useState<RankingFornecedor[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [showDetalhesModal, setShowDetalhesModal] = useState(false);
  const [showRankingModal, setShowRankingModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [fornecedorSelecionado, setFornecedorSelecionado] = useState<Fornecedor | null>(null);
  const [editingFornecedor, setEditingFornecedor] = useState<Fornecedor | null>(null);
  const [ano, setAno] = useState(new Date().getFullYear());
  const [importData, setImportData] = useState('');
  const [importResult, setImportResult] = useState<any>(null);
  
  const anexoInputRef = useRef<HTMLInputElement>(null);

  const [novoFornecedor, setNovoFornecedor] = useState<Partial<Fornecedor>>({
    ativo: true,
  });

  useEffect(() => {
    carregarFornecedores();
  }, [search]);

  const carregarFornecedores = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/fornecedores?search=${search}`);
      const data = await response.json();
      setFornecedores(data);
    } catch (err) {
      console.error('Erro ao carregar fornecedores:', err);
    } finally {
      setLoading(false);
    }
  };

  const carregarRanking = async () => {
    try {
      const response = await fetch(`${API_BASE}/fornecedores/ranking/despesas?ano=${ano}&limite=10`);
      const data = await response.json();
      setRanking(data);
    } catch (err) {
      console.error('Erro ao carregar ranking:', err);
    }
  };

  const verDetalhes = async (fornecedor: Fornecedor) => {
    try {
      const response = await fetch(`${API_BASE}/fornecedores/${fornecedor.id}`);
      const data = await response.json();
      setFornecedorSelecionado(data);
      setShowDetalhesModal(true);
    } catch (err) {
      console.error('Erro ao carregar detalhes:', err);
    }
  };

  const salvarFornecedor = async () => {
    try {
      const url = editingFornecedor 
        ? `${API_BASE}/fornecedores/${editingFornecedor.id}`
        : `${API_BASE}/fornecedores`;
      
      const method = editingFornecedor ? 'PUT' : 'POST';
      
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(novoFornecedor),
      });

      if (response.ok) {
        setShowModal(false);
        setEditingFornecedor(null);
        setNovoFornecedor({ ativo: true });
        carregarFornecedores();
      }
    } catch (err) {
      console.error('Erro ao salvar fornecedor:', err);
    }
  };

  const eliminarFornecedor = async (id: string) => {
    if (!confirm('Tem certeza que deseja eliminar este fornecedor?')) return;
    
    try {
      await fetch(`${API_BASE}/fornecedores/${id}`, { method: 'DELETE' });
      carregarFornecedores();
    } catch (err) {
      console.error('Erro ao eliminar fornecedor:', err);
    }
  };

  const importarExcel = async () => {
    try {
      // Parse CSV/Excel simples
      const linhas = importData.trim().split('\n');
      const dados = linhas.map(linha => {
        const colunas = linha.split(';');
        return {
          nome: colunas[0]?.trim(),
          nif: colunas[1]?.trim(),
          morada: colunas[2]?.trim(),
          telefone: colunas[3]?.trim(),
          email: colunas[4]?.trim(),
          nib_iban: colunas[5]?.trim(),
        };
      }).filter(d => d.nome);

      const response = await fetch(`${API_BASE}/importar/fornecedores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dados }),
      });

      const result = await response.json();
      setImportResult(result.resultados);
      
      if (result.sucesso) {
        carregarFornecedores();
      }
    } catch (err) {
      console.error('Erro ao importar:', err);
    }
  };

  const uploadAnexo = async (fornecedorId: string, file: File) => {
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result?.toString().split(',')[1];
        if (base64) {
          await fetch(`${API_BASE}/fornecedores/${fornecedorId}/anexos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              ficheiroBase64: base64, 
              nomeFicheiro: file.name,
              tipo: file.type,
            }),
          });
          if (fornecedorSelecionado) {
            verDetalhes(fornecedorSelecionado);
          }
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Erro ao upload anexo:', err);
    }
  };

  const formatarMoeda = (valor: number) => {
    return new Intl.NumberFormat('pt-PT', {
      style: 'currency',
      currency: 'EUR'
    }).format(valor);
  };

  const exportarParaExcel = () => {
    const csv = [
      ['Nome', 'NIF', 'Morada', 'Telefone', 'Email', 'NIB/IBAN', 'Categoria'].join(';'),
      ...fornecedores.map(f => [
        f.nome,
        f.nif || '',
        f.morada || '',
        f.telefone || '',
        f.email || '',
        f.nib_iban || '',
        f.categoria || '',
      ].join(';'))
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'fornecedores.csv';
    link.click();
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>🏢 Gestão de Fornecedores</h2>
        <div style={styles.controls}>
          <input
            type="text"
            placeholder="Pesquisar fornecedor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={styles.searchInput}
          />
          <button onClick={() => { setShowRankingModal(true); carregarRanking(); }} style={styles.rankingButton}>
            🏆 Ranking
          </button>
          <button onClick={() => setShowImportModal(true)} style={styles.importButton}>
            📥 Importar
          </button>
          <button onClick={exportarParaExcel} style={styles.exportButton}>
            📤 Exportar
          </button>
          <button 
            onClick={() => { setEditingFornecedor(null); setShowModal(true); }} 
            style={styles.addButton}
          >
            + Novo Fornecedor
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
                <th>Nome</th>
                <th>NIF</th>
                <th>Telefone</th>
                <th>Email</th>
                <th>Categoria</th>
                <th>Estado</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {fornecedores.map(fornecedor => (
                <tr key={fornecedor.id}>
                  <td>{fornecedor.nome}</td>
                  <td>{fornecedor.nif || '-'}</td>
                  <td>{fornecedor.telefone || '-'}</td>
                  <td>{fornecedor.email || '-'}</td>
                  <td>{fornecedor.categoria || '-'}</td>
                  <td>
                    <span style={{
                      ...styles.estado,
                      ...(fornecedor.ativo ? styles.estadoAtivo : styles.estadoInativo)
                    }}>
                      {fornecedor.ativo ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td>
                    <button onClick={() => verDetalhes(fornecedor)} style={styles.actionButton} title="Ver detalhes">
                      👁️
                    </button>
                    <button 
                      onClick={() => {
                        setEditingFornecedor(fornecedor);
                        setNovoFornecedor(fornecedor);
                        setShowModal(true);
                      }} 
                      style={styles.actionButton}
                      title="Editar"
                    >
                      ✏️
                    </button>
                    <button onClick={() => eliminarFornecedor(fornecedor.id)} style={styles.actionButton} title="Eliminar">
                      🗑️
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Novo/Editar Fornecedor */}
      {showModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <h3>{editingFornecedor ? 'Editar Fornecedor' : 'Novo Fornecedor'}</h3>
            
            <div style={styles.formGroup}>
              <label>Nome *</label>
              <input
                type="text"
                value={novoFornecedor.nome || ''}
                onChange={(e) => setNovoFornecedor({...novoFornecedor, nome: e.target.value})}
                style={styles.input}
              />
            </div>

            <div style={styles.formRow}>
              <div style={styles.formGroup}>
                <label>NIF</label>
                <input
                  type="text"
                  value={novoFornecedor.nif || ''}
                  onChange={(e) => setNovoFornecedor({...novoFornecedor, nif: e.target.value})}
                  style={styles.input}
                />
              </div>
              <div style={styles.formGroup}>
                <label>Categoria</label>
                <input
                  type="text"
                  value={novoFornecedor.categoria || ''}
                  onChange={(e) => setNovoFornecedor({...novoFornecedor, categoria: e.target.value})}
                  style={styles.input}
                  placeholder="Ex: Materiais"
                />
              </div>
            </div>

            <div style={styles.formRow}>
              <div style={styles.formGroup}>
                <label>Telefone</label>
                <input
                  type="text"
                  value={novoFornecedor.telefone || ''}
                  onChange={(e) => setNovoFornecedor({...novoFornecedor, telefone: e.target.value})}
                  style={styles.input}
                />
              </div>
              <div style={styles.formGroup}>
                <label>Email</label>
                <input
                  type="email"
                  value={novoFornecedor.email || ''}
                  onChange={(e) => setNovoFornecedor({...novoFornecedor, email: e.target.value})}
                  style={styles.input}
                />
              </div>
            </div>

            <div style={styles.formGroup}>
              <label>Morada</label>
              <textarea
                value={novoFornecedor.morada || ''}
                onChange={(e) => setNovoFornecedor({...novoFornecedor, morada: e.target.value})}
                style={styles.textarea}
              />
            </div>

            <div style={styles.formGroup}>
              <label>NIB/IBAN</label>
              <input
                type="text"
                value={novoFornecedor.nib_iban || ''}
                onChange={(e) => setNovoFornecedor({...novoFornecedor, nib_iban: e.target.value})}
                style={styles.input}
              />
            </div>

            <div style={styles.formGroup}>
              <label>Notas</label>
              <textarea
                value={novoFornecedor.notas || ''}
                onChange={(e) => setNovoFornecedor({...novoFornecedor, notas: e.target.value})}
                style={styles.textarea}
              />
            </div>

            <div style={styles.formGroup}>
              <label>
                <input
                  type="checkbox"
                  checked={novoFornecedor.ativo}
                  onChange={(e) => setNovoFornecedor({...novoFornecedor, ativo: e.target.checked})}
                />
                Ativo
              </label>
            </div>

            <div style={styles.modalButtons}>
              <button onClick={salvarFornecedor} style={styles.saveButton}>
                {editingFornecedor ? 'Guardar' : 'Criar'}
              </button>
              <button onClick={() => setShowModal(false)} style={styles.cancelButton}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detalhes */}
      {showDetalhesModal && fornecedorSelecionado && (
        <div style={styles.modalOverlay}>
          <div style={{...styles.modal, maxWidth: '700px'}}>
            <h3>{fornecedorSelecionado.nome}</h3>
            
            <div style={styles.detalhesGrid}>
              <div><strong>NIF:</strong> {fornecedorSelecionado.nif || '-'}</div>
              <div><strong>Categoria:</strong> {fornecedorSelecionado.categoria || '-'}</div>
              <div><strong>Telefone:</strong> {fornecedorSelecionado.telefone || '-'}</div>
              <div><strong>Email:</strong> {fornecedorSelecionado.email || '-'}</div>
              <div><strong>Morada:</strong> {fornecedorSelecionado.morada || '-'}</div>
              <div><strong>NIB/IBAN:</strong> {fornecedorSelecionado.nib_iban || '-'}</div>
            </div>

            {/* Histórico de Despesas */}
            <div style={styles.section}>
              <h4>📊 Histórico de Despesas</h4>
              {fornecedorSelecionado.historicoDespesas && fornecedorSelecionado.historicoDespesas.length > 0 ? (
                <table style={styles.smallTable}>
                  <thead>
                    <tr>
                      <th>Período</th>
                      <th>Quantidade</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fornecedorSelecionado.historicoDespesas.map((hist, idx) => (
                      <tr key={idx}>
                        <td>{hist.mes}/{hist.ano}</td>
                        <td>{hist.quantidade}</td>
                        <td>{formatarMoeda(hist.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p style={styles.emptyText}>Sem histórico de despesas</p>
              )}
            </div>

            {/* Anexos */}
            <div style={styles.section}>
              <h4>📎 Anexos</h4>
              {fornecedorSelecionado.anexos && fornecedorSelecionado.anexos.length > 0 ? (
                <ul style={styles.list}>
                  {fornecedorSelecionado.anexos.map(anexo => (
                    <li key={anexo.id}>{anexo.nome_ficheiro}</li>
                  ))}
                </ul>
              ) : (
                <p style={styles.emptyText}>Sem anexos</p>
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

      {/* Modal Ranking */}
      {showRankingModal && (
        <div style={styles.modalOverlay}>
          <div style={{...styles.modal, maxWidth: '600px'}}>
            <h3>🏆 Ranking de Fornecedores por Despesa</h3>
            
            <div style={styles.formGroup}>
              <label>Ano</label>
              <select value={ano} onChange={(e) => { setAno(parseInt(e.target.value)); carregarRanking(); }} style={styles.input}>
                {[ano - 2, ano - 1, ano, ano + 1].map(a => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>

            {ranking.length > 0 ? (
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Fornecedor</th>
                    <th>Faturas</th>
                    <th>Total</th>
                    <th>Média</th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.map((item, idx) => (
                    <tr key={item.id}>
                      <td>{idx + 1}</td>
                      <td>{item.nome}</td>
                      <td>{item.total_faturas}</td>
                      <td style={styles.valor}>{formatarMoeda(item.total_despesa)}</td>
                      <td>{formatarMoeda(item.media_fatura)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p style={styles.emptyText}>Sem dados para o ano selecionado</p>
            )}

            <div style={styles.modalButtons}>
              <button onClick={() => setShowRankingModal(false)} style={styles.cancelButton}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Importar */}
      {showImportModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <h3>📥 Importar Fornecedores</h3>
            
            <p style={styles.infoText}>
              Cole os dados no formato CSV (separado por ponto-e-vírgula):<br/>
              <code>Nome;NIF;Morada;Telefone;Email;NIB_IBAN</code>
            </p>
            
            <textarea
              value={importData}
              onChange={(e) => setImportData(e.target.value)}
              style={{...styles.textarea, minHeight: '150px'}}
              placeholder="Exemplo:&#10;ABC Materiais, Lda;123456789;Rua Principal, 1;210000000;abc@email.pt;PT50000000000000000000001&#10;XYZ Serviços, Lda;987654321;Av. Central, 2;210000001;xyz@email.pt;PT50000000000000000000002"
            />

            {importResult && (
              <div style={styles.importResult}>
                <p><strong>Resultado:</strong></p>
                <p>Sucesso: {importResult.sucesso}</p>
                <p>Erros: {importResult.erros}</p>
                {importResult.detalhes.length > 0 && (
                  <details>
                    <summary>Ver detalhes dos erros</summary>
                    <ul>
                      {importResult.detalhes.map((d: any, i: number) => (
                        <li key={i}>{d.nome}: {d.erro}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}

            <div style={styles.modalButtons}>
              <button onClick={importarExcel} style={styles.saveButton}>
                Importar
              </button>
              <button onClick={() => { setShowImportModal(false); setImportResult(null); setImportData(''); }} style={styles.cancelButton}>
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
  rankingButton: {
    background: '#9b59b6',
    color: 'white',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  importButton: {
    background: '#f39c12',
    color: 'white',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    cursor: 'pointer',
  },
  exportButton: {
    background: '#3498db',
    color: 'white',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    cursor: 'pointer',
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
  smallTable: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '13px',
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
  estadoAtivo: {
    background: '#d4edda',
    color: '#155724',
  },
  estadoInativo: {
    background: '#f8d7da',
    color: '#721c24',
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
  list: {
    margin: '10px 0 0 0',
    paddingLeft: '20px',
  },
  emptyText: {
    color: '#888',
    fontSize: '14px',
    marginTop: '10px',
  },
  infoText: {
    fontSize: '13px',
    color: '#aaa',
    marginBottom: '15px',
  },
  importResult: {
    marginTop: '15px',
    padding: '15px',
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '8px',
  },
};
