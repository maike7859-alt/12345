import React, { useState, useRef, useEffect } from 'react';

interface Mensagem {
  id: string;
  tipo: 'usuario' | 'ia';
  texto: string;
  sugestoes?: string[];
  timestamp: Date;
}

const API_BASE = 'http://localhost:3001/api';

export default function AssistenteIATab() {
  const [mensagens, setMensagens] = useState<Mensagem[]>([
    {
      id: '1',
      tipo: 'ia',
      texto: 'Olá! Sou o seu assistente financeiro inteligente. Posso ajudá-lo com:\n\n• Análise de despesas\n• Gestão de faturas\n• Informações sobre fornecedores\n• Dicas de economia\n• Relatórios financeiros\n\nComo posso ajudar?',
      sugestoes: [
        'Quais as faturas a vencer?',
        'Qual o total de despesas deste mês?',
        'Mostrar ranking de fornecedores',
        'Como exportar relatórios?',
      ],
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState('');
  const [carregando, setCarregando] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollToBottom();
  }, [mensagens]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const enviarMensagem = async (texto: string = input) => {
    if (!texto.trim()) return;

    const msgUsuario: Mensagem = {
      id: Date.now().toString(),
      tipo: 'usuario',
      texto: texto,
      timestamp: new Date(),
    };

    setMensagens(prev => [...prev, msgUsuario]);
    setInput('');
    setCarregando(true);

    try {
      const response = await fetch(`${API_BASE}/ia/assistente`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pergunta: texto }),
      });

      const data = await response.json();

      const msgIA: Mensagem = {
        id: (Date.now() + 1).toString(),
        tipo: 'ia',
        texto: data.resposta,
        sugestoes: data.sugestoes,
        timestamp: new Date(),
      };

      setMensagens(prev => [...prev, msgIA]);
    } catch (err) {
      const msgErro: Mensagem = {
        id: (Date.now() + 1).toString(),
        tipo: 'ia',
        texto: 'Desculpe, ocorreu um erro ao processar a sua pergunta. Por favor, tente novamente.',
        timestamp: new Date(),
      };
      setMensagens(prev => [...prev, msgErro]);
    } finally {
      setCarregando(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      enviarMensagem();
    }
  };

  const classificarDespesa = async (descricao: string) => {
    setCarregando(true);
    try {
      const response = await fetch(`${API_BASE}/ia/classificar-despesa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ descricao }),
      });

      const data = await response.json();

      const msgIA: Mensagem = {
        id: Date.now().toString(),
        tipo: 'ia',
        texto: `📊 Classificação da despesa "${descricao}":\n\nCategoria: **${data.categoria}**\nConfiança: ${(data.confianca * 100).toFixed(0)}%\n\nSugestões alternativas: ${data.sugestoes.join(', ')}`,
        timestamp: new Date(),
      };

      setMensagens(prev => [...prev, msgIA]);
    } catch (err) {
      console.error('Erro ao classificar:', err);
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>🤖 Assistente Financeiro IA</h2>
        <div style={styles.status}>
          <span style={styles.statusDot}>🟢</span>
          <span>Online</span>
        </div>
      </div>

      <div style={styles.chatContainer}>
        <div style={styles.messages}>
          {mensagens.map((msg) => (
            <div
              key={msg.id}
              style={{
                ...styles.message,
                ...(msg.tipo === 'usuario' ? styles.messageUsuario : styles.messageIA),
              }}
            >
              <div style={styles.messageHeader}>
                <span style={styles.messageAuthor}>
                  {msg.tipo === 'usuario' ? '👤 Você' : '🤖 Assistente'}
                </span>
                <span style={styles.messageTime}>
                  {msg.timestamp.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <div style={styles.messageText}>
                {msg.texto.split('\n').map((linha, i) => (
                  <p key={i} style={{ margin: '4px 0' }}>
                    {linha.includes('**') ? (
                      <span dangerouslySetInnerHTML={{
                        __html: linha.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                      }} />
                    ) : linha}
                  </p>
                ))}
              </div>
              {msg.sugestoes && msg.sugestoes.length > 0 && (
                <div style={styles.sugestoes}>
                  <p style={styles.sugestoesTitulo}>Sugestões:</p>
                  <div style={styles.sugestoesList}>
                    {msg.sugestoes.map((sugestao, idx) => (
                      <button
                        key={idx}
                        onClick={() => enviarMensagem(sugestao)}
                        style={styles.sugestaoButton}
                      >
                        {sugestao}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
          {carregando && (
            <div style={styles.typing}>
              <span style={styles.typingDot}>●</span>
              <span style={styles.typingDot}>●</span>
              <span style={styles.typingDot}>●</span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div style={styles.inputArea}>
          <div style={styles.quickActions}>
            <button 
              onClick={() => classificarDespesa('Material de escritório')} 
              style={styles.quickButton}
            >
              📊 Classificar despesa
            </button>
            <button 
              onClick={() => enviarMensagem('Análise de despesas')} 
              style={styles.quickButton}
            >
              📈 Análise
            </button>
            <button 
              onClick={() => enviarMensagem('Dicas de economia')} 
              style={styles.quickButton}
            >
              💡 Dicas
            </button>
          </div>
          <div style={styles.inputRow}>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="Digite a sua pergunta..."
              style={styles.input}
              disabled={carregando}
            />
            <button
              onClick={() => enviarMensagem()}
              disabled={carregando || !input.trim()}
              style={styles.sendButton}
            >
              ➤
            </button>
          </div>
        </div>
      </div>

      <div style={styles.infoPanel}>
        <h3 style={styles.infoTitle}>💡 Dicas de Utilização</h3>
        <ul style={styles.infoList}>
          <li>Pergunte sobre faturas a vencer</li>
          <li>Solicite análises de despesas</li>
          <li>Peça ajuda com relatórios</li>
          <li>Classifique despesas automaticamente</li>
          <li>Obtenha sugestões de economia</li>
        </ul>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    height: 'calc(100vh - 200px)',
    color: 'white',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '15px 20px',
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '8px 8px 0 0',
  },
  title: {
    margin: 0,
    fontSize: '18px',
  },
  status: {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    fontSize: '14px',
    color: '#27ae60',
  },
  statusDot: {
    fontSize: '10px',
  },
  chatContainer: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    background: 'rgba(255,255,255,0.02)',
    overflow: 'hidden',
  },
  messages: {
    flex: 1,
    overflowY: 'auto',
    padding: '20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '15px',
  },
  message: {
    maxWidth: '80%',
    padding: '12px 16px',
    borderRadius: '12px',
    wordBreak: 'break-word',
  },
  messageUsuario: {
    alignSelf: 'flex-end',
    background: '#3498db',
    borderBottomRightRadius: '4px',
  },
  messageIA: {
    alignSelf: 'flex-start',
    background: 'rgba(255,255,255,0.1)',
    borderBottomLeftRadius: '4px',
  },
  messageHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '8px',
    fontSize: '12px',
  },
  messageAuthor: {
    fontWeight: 600,
  },
  messageTime: {
    opacity: 0.7,
    fontSize: '11px',
  },
  messageText: {
    lineHeight: 1.5,
  },
  sugestoes: {
    marginTop: '12px',
    paddingTop: '12px',
    borderTop: '1px solid rgba(255,255,255,0.1)',
  },
  sugestoesTitulo: {
    margin: '0 0 8px 0',
    fontSize: '12px',
    opacity: 0.8,
  },
  sugestoesList: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
  },
  sugestaoButton: {
    background: 'rgba(255,255,255,0.1)',
    color: 'white',
    border: 'none',
    padding: '6px 12px',
    borderRadius: '16px',
    cursor: 'pointer',
    fontSize: '12px',
    transition: 'all 0.2s',
  },
  typing: {
    alignSelf: 'flex-start',
    padding: '12px 16px',
    display: 'flex',
    gap: '4px',
  },
  typingDot: {
    animation: 'bounce 1s infinite',
    fontSize: '14px',
    color: '#aaa',
  },
  inputArea: {
    padding: '15px 20px',
    background: 'rgba(255,255,255,0.05)',
    borderTop: '1px solid rgba(255,255,255,0.1)',
  },
  quickActions: {
    display: 'flex',
    gap: '10px',
    marginBottom: '10px',
    flexWrap: 'wrap',
  },
  quickButton: {
    background: 'rgba(255,255,255,0.1)',
    color: 'white',
    border: 'none',
    padding: '6px 12px',
    borderRadius: '16px',
    cursor: 'pointer',
    fontSize: '12px',
  },
  inputRow: {
    display: 'flex',
    gap: '10px',
  },
  input: {
    flex: 1,
    padding: '12px 16px',
    borderRadius: '24px',
    border: 'none',
    background: 'rgba(255,255,255,0.1)',
    color: 'white',
    fontSize: '14px',
    outline: 'none',
  },
  sendButton: {
    width: '44px',
    height: '44px',
    borderRadius: '50%',
    border: 'none',
    background: '#3498db',
    color: 'white',
    cursor: 'pointer',
    fontSize: '18px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoPanel: {
    padding: '15px 20px',
    background: 'rgba(255,255,255,0.03)',
    borderRadius: '0 0 8px 8px',
  },
  infoTitle: {
    margin: '0 0 10px 0',
    fontSize: '14px',
    color: '#aaa',
  },
  infoList: {
    margin: 0,
    paddingLeft: '20px',
    fontSize: '13px',
    color: '#888',
    lineHeight: 1.8,
  },
};
