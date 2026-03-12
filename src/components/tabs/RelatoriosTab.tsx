import React, { useState, useEffect } from 'react';
import { ResumoFinanceiro, EvolucaoAnual, RelatorioPagamentos, DespesaCategoria } from '../../types';

const API_BASE = 'http://localhost:3001/api';

export default function RelatoriosTab() {
  const [mes, setMes] = useState(new Date().getMonth());
  const [ano, setAno] = useState(new Date().getFullYear());
  const [resumo, setResumo] = useState<ResumoFinanceiro | null>(null);
  const [evolucaoAnual, setEvolucaoAnual] = useState<EvolucaoAnual | null>(null);
  const [relatorioPagamentos, setRelatorioPagamentos] = useState<RelatorioPagamentos | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'resumo' | 'evolucao' | 'pagamentos' | 'categorias'>('resumo');

  useEffect(() => {
    carregarDados();
  }, [mes, ano]);

  const carregarDados = async () => {
    setLoading(true);
    try {
      const [resumoRes, evolucaoRes, pagamentosRes] = await Promise.all([
        fetch(`${API_BASE}/relatorios/resumo?mes=${mes}&ano=${ano}`),
        fetch(`${API_BASE}/relatorios/evolucao-anual?ano=${ano}`),
        fetch(`${API_BASE}/relatorios/pagamentos?mes=${mes}&ano=${ano}`),
      ]);

      const resumoData = await resumoRes.json();
      const evolucaoData = await evolucaoRes.json();
      const pagamentosData = await pagamentosRes.json();

      setResumo(resumoData);
      setEvolucaoAnual(evolucaoData);
      setRelatorioPagamentos(pagamentosData);
    } catch (err) {
      console.error('Erro ao carregar relatórios:', err);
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

  const exportarCSV = () => {
    if (!resumo) return;

    let csv = '';
    
    if (activeTab === 'resumo') {
      csv = [
        ['Relatório de Resumo Financeiro', `${nomesMeses[mes]}/${ano}`].join(';'),
        '',
        ['Faturas', 'Valor', 'Quantidade'].join(';'),
        ['Total', resumo.faturas.total, resumo.faturas.quantidade].join(';'),
        ['Pagas', resumo.faturas.pagas.valor, resumo.faturas.pagas.quantidade].join(';'),
        ['Pendentes', resumo.faturas.pendentes.valor, resumo.faturas.pendentes.quantidade].join(';'),
        '',
        ['Notas de Crédito', resumo.notasCredito.total, resumo.notasCredito.quantidade].join(';'),
        '',
        ['Despesas por Categoria'].join(';'),
        ['Categoria', 'Quantidade', 'Total'].join(';'),
        ...resumo.despesasPorCategoria.map(d => [d.categoria, d.quantidade, d.total].join(';')),
        '',
        ['Top Fornecedores'].join(';'),
        ['Fornecedor', 'Quantidade', 'Total'].join(';'),
        ...resumo.topFornecedores.map(f => [f.nome, f.quantidade, f.total].join(';')),
      ].join('\n');
    } else if (activeTab === 'evolucao' && evolucaoAnual) {
      csv = [
        ['Evolução Anual de Despesas', ano.toString()].join(';'),
        '',
        ['Mês', 'Quantidade', 'Total', 'Pago', 'Pendente'].join(';'),
        ...evolucaoAnual.dados.map(d => [
          nomesMeses[d.mes - 1], d.quantidade, d.total, d.total_pago, d.total_pendente
        ].join(';')),
      ].join('\n');
    } else if (activeTab === 'pagamentos' && relatorioPagamentos) {
      csv = [
        ['Relatório de Pagamentos', `${nomesMeses[mes]}/${ano}`].join(';'),
        '',
        ['Método de Pagamento', 'Quantidade', 'Total'].join(';'),
        ...relatorioPagamentos.dados.map(d => [d.metodo_pagamento, d.quantidade, d.total].join(';')),
      ].join('\n');
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `relatorio_${activeTab}_${ano}_${mes + 1}.csv`;
    link.click();
  };

  const renderGraficoBarras = (dados: { mes: number; total: number }[]) => {
    const max = Math.max(...dados.map(d => d.total || 1));
    
    return (
      <div style={styles.grafico}>
        {dados.map((d, i) => (
          <div key={i} style={styles.barraContainer}>
            <div 
              style={{
                ...styles.barra,
                height: `${(d.total / max) * 200}px`,
              }}
            />
            <span style={styles.barraLabel}>{nomesMeses[d.mes - 1].substring(0, 3)}</span>
            <span style={styles.barraValor}>{formatarMoeda(d.total)}</span>
          </div>
        ))}
      </div>
    );
  };

  const renderGraficoPizza = (dados: DespesaCategoria[]) => {
    const total = dados.reduce((acc, d) => acc + d.total, 0);
    let anguloAtual = 0;
    const cores = ['#e74c3c', '#3498db', '#f39c12', '#27ae60', '#9b59b6', '#1abc9c', '#34495e', '#e67e22'];

    return (
      <div style={styles.pizzaContainer}>
        <svg viewBox="0 0 200 200" style={styles.pizza}>
          {dados.map((d, i) => {
            const angulo = (d.total / total) * 360;
            const inicio = anguloAtual;
            anguloAtual += angulo;
            
            const x1 = 100 + 80 * Math.cos((inicio - 90) * Math.PI / 180);
            const y1 = 100 + 80 * Math.sin((inicio - 90) * Math.PI / 180);
            const x2 = 100 + 80 * Math.cos((inicio + angulo - 90) * Math.PI / 180);
            const y2 = 100 + 80 * Math.sin((inicio + angulo - 90) * Math.PI / 180);
            
            const grandeArco = angulo > 180 ? 1 : 0;
            
            return (
              <path
                key={i}
                d={`M 100 100 L ${x1} ${y1} A 80 80 0 ${grandeArco} 1 ${x2} ${y2} Z`}
                fill={cores[i % cores.length]}
                stroke="white"
                strokeWidth="2"
              />
            );
          })}
        </svg>
        <div style={styles.legenda}>
          {dados.map((d, i) => (
            <div key={i} style={styles.legendaItem}>
              <span style={{...styles.legendaCor, backgroundColor: cores[i % cores.length]}} />
              <span>{d.categoria}: {((d.total / total) * 100).toFixed(1)}%</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>📈 Relatórios Profissionais</h2>
        <div style={styles.controls}>
          <select value={mes} onChange={(e) => setMes(parseInt(e.target.value))} style={styles.select}>
            {nomesMeses.map((m, i) => <option key={i} value={i}>{m}</option>)}
          </select>
          <select value={ano} onChange={(e) => setAno(parseInt(e.target.value))} style={styles.select}>
            {[ano - 2, ano - 1, ano, ano + 1].map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <button onClick={exportarCSV} style={styles.exportButton}>
            📤 Exportar CSV
          </button>
        </div>
      </div>

      <div style={styles.tabs}>
        <button 
          onClick={() => setActiveTab('resumo')} 
          style={activeTab === 'resumo' ? styles.tabActive : styles.tab}
        >
          📊 Resumo
        </button>
        <button 
          onClick={() => setActiveTab('evolucao')} 
          style={activeTab === 'evolucao' ? styles.tabActive : styles.tab}
        >
          📈 Evolução Anual
        </button>
        <button 
          onClick={() => setActiveTab('pagamentos')} 
          style={activeTab === 'pagamentos' ? styles.tabActive : styles.tab}
        >
          💳 Pagamentos
        </button>
        <button 
          onClick={() => setActiveTab('categorias')} 
          style={activeTab === 'categorias' ? styles.tabActive : styles.tab}
        >
          🏷️ Categorias
        </button>
      </div>

      {loading ? (
        <div style={styles.loading}>A carregar...</div>
      ) : (
        <div style={styles.content}>
          {activeTab === 'resumo' && resumo && (
            <div style={styles.resumoContainer}>
              <div style={styles.cardsRow}>
                <div style={styles.card}>
                  <h3>Total Faturas</h3>
                  <p style={styles.cardValor}>{formatarMoeda(resumo.faturas.total)}</p>
                  <p style={styles.cardSub}>{resumo.faturas.quantidade} faturas</p>
                </div>
                <div style={{...styles.card, background: 'rgba(39, 174, 96, 0.2)'}}>
                  <h3>Pagas</h3>
                  <p style={{...styles.cardValor, color: '#27ae60'}}>{formatarMoeda(resumo.faturas.pagas.valor)}</p>
                  <p style={styles.cardSub}>{resumo.faturas.pagas.quantidade} faturas</p>
                </div>
                <div style={{...styles.card, background: 'rgba(231, 76, 60, 0.2)'}}>
                  <h3>Pendentes</h3>
                  <p style={{...styles.cardValor, color: '#e74c3c'}}>{formatarMoeda(resumo.faturas.pendentes.valor)}</p>
                  <p style={styles.cardSub}>{resumo.faturas.pendentes.quantidade} faturas</p>
                </div>
                <div style={{...styles.card, background: 'rgba(155, 89, 182, 0.2)'}}>
                  <h3>Notas de Crédito</h3>
                  <p style={{...styles.cardValor, color: '#9b59b6'}}>{formatarMoeda(resumo.notasCredito.total)}</p>
                  <p style={styles.cardSub}>{resumo.notasCredito.quantidade} notas</p>
                </div>
              </div>

              <div style={styles.section}>
                <h3>Despesas por Categoria</h3>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th>Categoria</th>
                      <th>Quantidade</th>
                      <th>Total</th>
                      <th>%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resumo.despesasPorCategoria.map((cat, i) => (
                      <tr key={i}>
                        <td>{cat.categoria || 'Sem categoria'}</td>
                        <td>{cat.quantidade}</td>
                        <td style={styles.valor}>{formatarMoeda(cat.total)}</td>
                        <td>{((cat.total / resumo.faturas.total) * 100).toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={styles.section}>
                <h3>Top Fornecedores</h3>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Fornecedor</th>
                      <th>Faturas</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resumo.topFornecedores.map((forn, i) => (
                      <tr key={i}>
                        <td>{i + 1}</td>
                        <td>{forn.nome}</td>
                        <td>{forn.quantidade}</td>
                        <td style={styles.valor}>{formatarMoeda(forn.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'evolucao' && evolucaoAnual && (
            <div style={styles.evolucaoContainer}>
              <h3>Evolução Mensal - {ano}</h3>
              {renderGraficoBarras(evolucaoAnual.dados)}
              
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th>Mês</th>
                    <th>Quantidade</th>
                    <th>Total</th>
                    <th>Pago</th>
                    <th>Pendente</th>
                  </tr>
                </thead>
                <tbody>
                  {evolucaoAnual.dados.map((d, i) => (
                    <tr key={i}>
                      <td>{nomesMeses[d.mes - 1]}</td>
                      <td>{d.quantidade}</td>
                      <td style={styles.valor}>{formatarMoeda(d.total)}</td>
                      <td style={styles.valorPago}>{formatarMoeda(d.total_pago)}</td>
                      <td style={styles.valorPendente}>{formatarMoeda(d.total_pendente)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'pagamentos' && relatorioPagamentos && (
            <div style={styles.pagamentosContainer}>
              <h3>Pagamentos por Método - {nomesMeses[mes]}/{ano}</h3>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th>Método de Pagamento</th>
                    <th>Quantidade</th>
                    <th>Total</th>
                    <th>%</th>
                  </tr>
                </thead>
                <tbody>
                  {relatorioPagamentos.dados.map((p, i) => {
                    const total = relatorioPagamentos.dados.reduce((acc, d) => acc + d.total, 0);
                    return (
                      <tr key={i}>
                        <td>{p.metodo_pagamento}</td>
                        <td>{p.quantidade}</td>
                        <td style={styles.valor}>{formatarMoeda(p.total)}</td>
                        <td>{((p.total / total) * 100).toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'categorias' && resumo && (
            <div style={styles.categoriasContainer}>
              <h3>Distribuição por Categoria</h3>
              {renderGraficoPizza(resumo.despesasPorCategoria)}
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
  exportButton: {
    background: '#3498db',
    color: 'white',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    cursor: 'pointer',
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
  resumoContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  cardsRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '15px',
  },
  card: {
    background: 'rgba(255,255,255,0.1)',
    padding: '20px',
    borderRadius: '12px',
    textAlign: 'center',
  },
  cardValor: {
    fontSize: '28px',
    fontWeight: 700,
    color: 'white',
    margin: '10px 0',
  },
  cardSub: {
    color: '#aaa',
    fontSize: '14px',
  },
  section: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    marginTop: '15px',
  },
  valor: {
    textAlign: 'right',
    fontWeight: 600,
  },
  valorPago: {
    textAlign: 'right',
    color: '#27ae60',
  },
  valorPendente: {
    textAlign: 'right',
    color: '#e74c3c',
  },
  evolucaoContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  grafico: {
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    height: '250px',
    padding: '20px',
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '12px',
    gap: '10px',
  },
  barraContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    flex: 1,
  },
  barra: {
    width: '40px',
    background: 'linear-gradient(to top, #3498db, #5dade2)',
    borderRadius: '4px 4px 0 0',
    transition: 'height 0.3s',
    minHeight: '5px',
  },
  barraLabel: {
    marginTop: '8px',
    fontSize: '12px',
    color: '#aaa',
  },
  barraValor: {
    fontSize: '10px',
    color: '#888',
    marginTop: '4px',
  },
  pagamentosContainer: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  categoriasContainer: {
    background: 'rgba(255,255,255,0.05)',
    padding: '20px',
    borderRadius: '12px',
  },
  pizzaContainer: {
    display: 'flex',
    alignItems: 'center',
    gap: '40px',
    padding: '20px',
  },
  pizza: {
    width: '200px',
    height: '200px',
  },
  legenda: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  legendaItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    fontSize: '14px',
  },
  legendaCor: {
    width: '16px',
    height: '16px',
    borderRadius: '4px',
  },
};
