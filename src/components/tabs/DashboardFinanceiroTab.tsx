import React, { useState, useEffect } from 'react';
import { ResumoFinanceiro } from '../../types';

const API_BASE = 'http://localhost:3001/api';

export default function DashboardFinanceiroTab() {
  const [resumo, setResumo] = useState<ResumoFinanceiro | null>(null);
  const [loading, setLoading] = useState(true);
  const [mes, setMes] = useState(new Date().getMonth());
  const [ano, setAno] = useState(new Date().getFullYear());

  useEffect(() => {
    carregarDados();
  }, [mes, ano]);

  const carregarDados = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE}/relatorios/resumo?mes=${mes}&ano=${ano}`);
      const data = await response.json();
      setResumo({
  ...data,
  despesasPorCategoria: data.despesasPorCategoria || [],
  topFornecedores: data.topFornecedores || [],
  evolucaoMensal: data.evolucaoMensal || []
});
    } catch (err) {
      console.error('Erro ao carregar dashboard:', err);
    } finally {
      setLoading(false);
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

  if (loading) {
    return <div style={styles.loading}>A carregar dashboard...</div>;
  }

  if (!resumo) {
    return <div style={styles.loading}>Sem dados disponíveis</div>;
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>📊 Dashboard Financeiro</h2>
        <div style={styles.controls}>
          <select value={mes} onChange={(e) => setMes(parseInt(e.target.value))} style={styles.select}>
            {nomesMeses.map((m, i) => <option key={i} value={i}>{m}</option>)}
          </select>
          <select value={ano} onChange={(e) => setAno(parseInt(e.target.value))} style={styles.select}>
            {[ano - 1, ano, ano + 1].map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </div>

      {/* Cards Principais */}
      <div style={styles.cardsGrid}>
        <div style={{...styles.card, borderLeft: '4px solid #3498db'}}>
          <div style={styles.cardIcon}>📄</div>
          <div style={styles.cardContent}>
            <span style={styles.cardLabel}>Total Faturas</span>
            <span style={styles.cardValue}>{formatarMoeda(resumo.faturas.total)}</span>
            <span style={styles.cardSub}>{resumo.faturas.quantidade} faturas</span>
          </div>
        </div>

        <div style={{...styles.card, borderLeft: '4px solid #27ae60'}}>
          <div style={styles.cardIcon}>✅</div>
          <div style={styles.cardContent}>
            <span style={styles.cardLabel}>Pagas</span>
            <span style={{...styles.cardValue, color: '#27ae60'}}>
              {formatarMoeda(resumo.faturas.pagas.valor)}
            </span>
            <span style={styles.cardSub}>{resumo.faturas.pagas.quantidade} faturas</span>
          </div>
        </div>

        <div style={{...styles.card, borderLeft: '4px solid #e74c3c'}}>
          <div style={styles.cardIcon}>⏳</div>
          <div style={styles.cardContent}>
            <span style={styles.cardLabel}>Pendentes</span>
            <span style={{...styles.cardValue, color: '#e74c3c'}}>
              {formatarMoeda(resumo.faturas.pendentes.valor)}
            </span>
            <span style={styles.cardSub}>{resumo.faturas.pendentes.quantidade} faturas</span>
          </div>
        </div>

        <div style={{...styles.card, borderLeft: '4px solid #9b59b6'}}>
          <div style={styles.cardIcon}>📝</div>
          <div style={styles.cardContent}>
            <span style={styles.cardLabel}>Notas de Crédito</span>
            <span style={{...styles.cardValue, color: '#9b59b6'}}>
              {formatarMoeda(resumo.notasCredito.total)}
            </span>
            <span style={styles.cardSub}>{resumo.notasCredito.quantidade} notas</span>
          </div>
        </div>
      </div>

      {/* Gráficos e Tabelas */}
      <div style={styles.contentGrid}>
        {/* Despesas por Categoria */}
        <div style={styles.section}>
          <h3 style={styles.sectionTitle}>🏷️ Despesas por Categoria</h3>
          {resumo.despesasPorCategoria?.length > 0 ? (
            <div style={styles.categoriasList}>
              {resumo.despesasPorCategoria?.map((cat, i) => (
                <div key={i} style={styles.categoriaItem}>
                  <div style={styles.categoriaInfo}>
                    <span style={styles.categoriaNome}>{cat.categoria || 'Sem categoria'}</span>
                    <span style={styles.categoriaQuantidade}>{cat.quantidade} faturas</span>
                  </div>
                  <div style={styles.categoriaBarra}>
                    <div 
                      style={{
                        ...styles.categoriaProgresso,
                        width: `${(cat.total / resumo.faturas.total) * 100}%`,
                      }}
                    />
                  </div>
                  <span style={styles.categoriaValor}>{formatarMoeda(cat.total)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles.emptyMessage}>Sem dados de categorias</p>
          )}
        </div>

        {/* Top Fornecedores */}
        <div style={styles.section}>
          <h3 style={styles.sectionTitle}>🏆 Top Fornecedores</h3>
          {resumo.topFornecedores?.length > 0 ? (
            <div style={styles.fornecedoresList}>
              {resumo.topFornecedores?.map((forn, i) => (
                <div key={i} style={styles.fornecedorItem}>
                  <div style={styles.fornecedorRank}>{i + 1}</div>
                  <div style={styles.fornecedorInfo}>
                    <span style={styles.fornecedorNome}>{forn.nome}</span>
                    <span style={styles.fornecedorQuantidade}>{forn.quantidade} faturas</span>
                  </div>
                  <span style={styles.fornecedorValor}>{formatarMoeda(forn.total)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles.emptyMessage}>Sem dados de fornecedores</p>
          )}
        </div>

        {/* Evolução Mensal */}
        <div style={{...styles.section, gridColumn: 'span 2'}}>
          <h3 style={styles.sectionTitle}>📈 Evolução Mensal</h3>
          {resumo.evolucaoMensal?.length > 0 ? (
            <div style={styles.evolucaoChart}>
              {resumo.evolucaoMensal?.map((mes, i) => {
                const max = Math.max(...resumo.evolucaoMensal.map(m => m.total));
                return (
                  <div key={i} style={styles.mesBarra}>
                    <div 
                      style={{
                        ...styles.mesColuna,
                        height: `${(mes.total / max) * 150}px`,
                      }}
                    />
                    <span style={styles.mesLabel}>{nomesMeses[mes.mes - 1].substring(0, 3)}</span>
                    <span style={styles.mesValor}>{formatarMoeda(mes.total)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p style={styles.emptyMessage}>Sem dados de evolução</p>
          )}
        </div>
      </div>

      {/* Resumo Rápido */}
      <div style={styles.resumoRapido}>
        <h3 style={styles.sectionTitle}>📋 Resumo do Período</h3>
        <div style={styles.resumoGrid}>
          <div style={styles.resumoItem}>
            <span style={styles.resumoLabel}>Período</span>
            <span style={styles.resumoValue}>{nomesMeses[mes]} {ano}</span>
          </div>
          <div style={styles.resumoItem}>
            <span style={styles.resumoLabel}>Taxa de Pagamento</span>
            <span style={styles.resumoValue}>
              {resumo.faturas.quantidade > 0 
                ? ((resumo.faturas.pagas.quantidade / resumo.faturas.quantidade) * 100).toFixed(1)
                : 0}%
            </span>
          </div>
          <div style={styles.resumoItem}>
            <span style={styles.resumoLabel}>Valor Médio/Fatura</span>
            <span style={styles.resumoValue}>
              {formatarMoeda(resumo.faturas.quantidade > 0 
                ? resumo.faturas.total / resumo.faturas.quantidade 
                : 0)}
            </span>
          </div>
          <div style={styles.resumoItem}>
            <span style={styles.resumoLabel}>Fornecedores Ativos</span>
            <span style={styles.resumoValue}>{resumo.topFornecedores?.length || 0}</span>
          </div>
        </div>
      </div>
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
  },
  select: {
    padding: '8px 12px',
    borderRadius: '6px',
    border: '1px solid #ddd',
    fontSize: '14px',
  },
  loading: {
    textAlign: 'center',
    padding: '40px',
    color: '#aaa',
  },
  cardsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
    gap: '15px',
    marginBottom: '20px',
  },
  card: {
    background: 'rgba(255,255,255,0.1)',
    padding: '20px',
    borderRadius: '12px',
    display: 'flex',
    alignItems: 'center',
    gap: '15px',
  },
  cardIcon: {
    fontSize: '32px',
  },
  cardContent: {
    display: 'flex',
    flexDirection: 'column',
  },
  cardLabel: {
    fontSize: '12px',
    color: '#aaa',
    textTransform: 'uppercase',
    letterSpacing: '1px',
  },
  cardValue: {
    fontSize: '24px',
    fontWeight: 700,
    color: 'white',
  },
  cardSub: {
    fontSize: '12px',
    color: '#888',
  },
  contentGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '20px',
    marginBottom: '20px',
  },
  section: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  sectionTitle: {
    margin: '0 0 15px 0',
    fontSize: '16px',
    color: 'white',
  },
  categoriasList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  categoriaItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
  },
  categoriaInfo: {
    display: 'flex',
    justifyContent: 'space-between',
  },
  categoriaNome: {
    fontWeight: 600,
  },
  categoriaQuantidade: {
    fontSize: '12px',
    color: '#aaa',
  },
  categoriaBarra: {
    height: '8px',
    background: 'rgba(255,255,255,0.1)',
    borderRadius: '4px',
    overflow: 'hidden',
  },
  categoriaProgresso: {
    height: '100%',
    background: 'linear-gradient(to right, #3498db, #5dade2)',
    borderRadius: '4px',
    transition: 'width 0.3s',
  },
  categoriaValor: {
    textAlign: 'right',
    fontSize: '14px',
    fontWeight: 600,
  },
  fornecedoresList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  fornecedorItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '10px',
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '8px',
  },
  fornecedorRank: {
    width: '28px',
    height: '28px',
    borderRadius: '50%',
    background: '#f39c12',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 700,
    fontSize: '12px',
  },
  fornecedorInfo: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
  },
  fornecedorNome: {
    fontWeight: 600,
  },
  fornecedorQuantidade: {
    fontSize: '12px',
    color: '#aaa',
  },
  fornecedorValor: {
    fontWeight: 600,
    color: '#27ae60',
  },
  evolucaoChart: {
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    height: '200px',
    gap: '10px',
  },
  mesBarra: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    flex: 1,
  },
  mesColuna: {
    width: '100%',
    background: 'linear-gradient(to top, #27ae60, #2ecc71)',
    borderRadius: '4px 4px 0 0',
    minHeight: '5px',
    transition: 'height 0.3s',
  },
  mesLabel: {
    marginTop: '8px',
    fontSize: '11px',
    color: '#aaa',
  },
  mesValor: {
    fontSize: '10px',
    color: '#888',
  },
  emptyMessage: {
    color: '#888',
    textAlign: 'center',
    padding: '20px',
  },
  resumoRapido: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  resumoGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '15px',
  },
  resumoItem: {
    display: 'flex',
    flexDirection: 'column',
    background: 'rgba(255,255,255,0.05)',
    padding: '15px',
    borderRadius: '8px',
  },
  resumoLabel: {
    fontSize: '12px',
    color: '#aaa',
    marginBottom: '5px',
  },
  resumoValue: {
    fontSize: '16px',
    fontWeight: 600,
  },
};
