// Tipos principais da aplicação Meu Super Pro v3.0

// ==================== UTILIZADORES E PERMISSOES ====================

export interface Utilizador {
  id: string;
  nome: string;
  email?: string;
  is_admin: boolean;
  role: 'admin' | 'gestor' | 'funcionario' | 'auditor';
  webauthn_enabled: boolean;
  ativo: boolean;
  ultimo_acesso?: string;
  created_at: string;
}

export interface Permissao {
  id: string;
  utilizador_id: string;
  permissao: string;
  concedido_por?: string;
  created_at: string;
}

// ==================== FORNECEDORES ====================

export interface Fornecedor {
  id: string;
  nome: string;
  nif?: string;
  morada?: string;
  telefone?: string;
  email?: string;
  nib_iban?: string;
  categoria?: string;
  notas?: string;
  ativo: boolean;
  created_at: string;
  updated_at?: string;
  // Campos adicionais
  historicoDespesas?: HistoricoDespesaFornecedor[];
  anexos?: FornecedorAnexo[];
}

export interface FornecedorAnexo {
  id: string;
  fornecedor_id: string;
  nome_ficheiro: string;
  caminho: string;
  tipo?: string;
  tamanho?: number;
  descricao?: string;
  created_at: string;
}

export interface HistoricoDespesaFornecedor {
  ano: number;
  mes: number;
  quantidade: number;
  total: number;
}

export interface RankingFornecedor {
  id: string;
  nome: string;
  nif?: string;
  total_faturas: number;
  total_despesa: number;
  media_fatura: number;
}

// ==================== FATURAS ====================

export interface Fatura {
  id: string;
  numero_fatura: string;
  fornecedor_id: string;
  fornecedor_nome?: string;
  valor: number;
  iva: number;
  valor_total: number;
  data_emissao: string;
  data_vencimento?: string;
  pago: boolean;
  forma_pagamento?: string;
  data_pagamento?: string;
  funcionario_id?: string;
  funcionario_nome?: string;
  categoria?: string;
  centro_custo?: string;
  descricao?: string;
  assinatura_digital?: string;
  certificado_assinatura?: string;
  pdf_path?: string;
  ocr_processado: boolean;
  ocr_dados?: OCRDados;
  duplicada: boolean;
  fatura_original_id?: string;
  estado: 'pendente' | 'pago' | 'cancelado' | 'processando';
  created_at: string;
  updated_at?: string;
  // Campos adicionais
  anexos?: FaturaAnexo[];
  comentarios?: FaturaComentario[];
  historico?: FaturaHistorico[];
  notasCredito?: NotaCredito[];
}

export interface OCRDados {
  numeroFatura?: string;
  valor?: number;
  data?: string;
  fornecedor?: string;
  nif?: string;
  textoCompleto?: string;
}

export interface OCRResultado {
  sucesso: boolean;
  dados: OCRDados;
  confianca: {
    numeroFatura: number;
    valor: number;
    data: number;
    fornecedor: number;
  };
}

export interface FaturaAnexo {
  id: string;
  fatura_id: string;
  nome_ficheiro: string;
  caminho: string;
  tipo?: string;
  tamanho?: number;
  descricao?: string;
  created_at: string;
}

export interface FaturaComentario {
  id: string;
  fatura_id: string;
  utilizador_id?: string;
  utilizador_nome?: string;
  comentario: string;
  created_at: string;
}

export interface FaturaHistorico {
  id: string;
  fatura_id: string;
  utilizador_id?: string;
  utilizador_nome?: string;
  acao: string;
  campo?: string;
  valor_anterior?: string;
  valor_novo?: string;
  detalhes?: any;
  created_at: string;
}

export interface DetecaoDuplicado {
  existe: boolean;
  faturaId?: string;
  fatura?: Fatura;
}

// ==================== NOTAS DE CREDITO ====================

export interface NotaCredito {
  id: string;
  numero_nota: string;
  fornecedor_id: string;
  fornecedor_nome?: string;
  fatura_id?: string;
  valor: number;
  valor_utilizado?: number;
  data: string;
  utilizada: boolean;
  created_at: string;
  updated_at?: string;
}

export interface NotaCreditoUtilizacao {
  id: string;
  nota_credito_id: string;
  fatura_id: string;
  valor_utilizado: number;
  data_utilizacao: string;
}

// ==================== PAGAMENTOS ====================

export interface Pagamento {
  id: string;
  fatura_id: string;
  numero_fatura?: string;
  fornecedor_nome?: string;
  valor: number;
  data_pagamento: string;
  metodo_pagamento: string;
  referencia?: string;
  comprovativo_path?: string;
  observacao?: string;
  funcionario_id?: string;
  created_at: string;
}

export interface MetodoPagamento {
  id: string;
  nome: string;
  descricao?: string;
  ativo: boolean;
  created_at: string;
}

// ==================== AGENDA FINANCEIRA ====================

export interface AgendaEvento {
  id: string;
  titulo: string;
  tipo: 'vencimento' | 'pagamento' | 'lembrete' | 'outro';
  data: string;
  valor?: number;
  fatura_id?: string;
  numero_fatura?: string;
  fornecedor_id?: string;
  fornecedor_nome?: string;
  descricao?: string;
  alerta_enviado: boolean;
  created_at: string;
}

// ==================== FUNCIONARIOS E BANCO DE HORAS ====================

export interface Funcionario {
  id: string;
  nome: string;
  email?: string;
  telefone?: string;
  cargo?: string;
  departamento?: string;
  salario?: number;
  data_admissao?: string;
  ativo: boolean;
  created_at: string;
  updated_at?: string;
}

export interface BancoHoras {
  id: string;
  funcionario_id: string;
  funcionario_nome: string;
  data: string;
  tipo: 'entrada' | 'saida';
  horas: number;
  minutos: number;
  total_minutos: number;
  observacao?: string;
  saldo_minutos: number;
  created_at: string;
}

export interface SaldoBancoHoras {
  saldo_minutos: number;
  saldo_formatado: string;
}

// ==================== CATEGORIAS ====================

export interface CategoriaDespesa {
  id: string;
  nome: string;
  descricao?: string;
  cor: string;
  ativo: boolean;
  created_at: string;
}

// ==================== NOTIFICACOES ====================

export interface Notificacao {
  id: string;
  utilizador_id: string;
  tipo: 'fatura_vencida' | 'backup_pendente' | 'licenca_expirar' | 'banco_horas' | 'sistema';
  titulo: string;
  mensagem: string;
  dados?: any;
  lida: boolean;
  data_leitura?: string;
  created_at: string;
}

export interface NotificacoesResponse {
  notificacoes: Notificacao[];
  naoLidas: number;
}

// ==================== RELATORIOS ====================

export interface ResumoFinanceiro {
  periodo: { mes: number; ano: number };
  faturas: {
    total: number;
    quantidade: number;
    pagas: { valor: number; quantidade: number };
    pendentes: { valor: number; quantidade: number };
  };
  notasCredito: {
    total: number;
    quantidade: number;
  };
  despesasPorCategoria: DespesaCategoria[];
  evolucaoMensal: EvolucaoMensal[];
  topFornecedores: TopFornecedor[];
}

export interface DespesaCategoria {
  categoria: string;
  quantidade: number;
  total: number;
}

export interface EvolucaoMensal {
  mes: number;
  total: number;
}

export interface TopFornecedor {
  nome: string;
  quantidade: number;
  total: number;
}

export interface EvolucaoAnual {
  ano: number;
  dados: {
    mes: number;
    quantidade: number;
    total: number;
    total_pago: number;
    total_pendente: number;
  }[];
}

export interface RelatorioPagamentos {
  periodo: { mes: number; ano: number };
  dados: {
    metodo_pagamento: string;
    quantidade: number;
    total: number;
  }[];
}

// ==================== BACKUP ====================

export interface BackupStatus {
  ultimoBackup: string | null;
  ultimoBackupDiario: string | null;
  ultimoBackupSemanal: string | null;
  ultimoBackupMensal: string | null;
  proximoBackup: string | null;
  backupPendente: boolean;
  pastaBackup?: string;
  historico: BackupHistoricoItem[];
}

export interface BackupHistoricoItem {
  data: string;
  tipo: 'manual' | 'diario' | 'semanal' | 'mensal' | 'export';
  ficheiro: string;
  tamanho: number;
}

// ==================== LICENCA ====================

export type TipoLicenca = 'teste' | 'basico' | 'intermedio' | 'pro';

export interface Licenca {
  codigo: string;
  tipo: TipoLicenca;
  dataAtivacao: string;
  dataExpiracao: string;
  ativa: boolean;
  diasValidade: number;
}

export interface LicencaInfo {
  tipo: TipoLicenca;
  nome: string;
  dias: number;
  modulosPermitidos: string[];
}

export interface LicencaStatus {
  temLicenca: boolean;
  valida: boolean;
  estado: 'ativa' | 'prestes_expirar' | 'expirada' | 'sem_licenca';
  tipo?: TipoLicenca;
  nome?: string;
  diasRestantes: number;
  dataExpiracao?: string;
  modulos: string[];
}

export const LICENCAS_CONFIG: Record<TipoLicenca, LicencaInfo> = {
  teste: {
    tipo: 'teste',
    nome: 'Teste (1 mês)',
    dias: 30,
    modulosPermitidos: ['faturas', 'pagamentos'],
  },
  basico: {
    tipo: 'basico',
    nome: 'Básico (3 meses)',
    dias: 90,
    modulosPermitidos: ['faturas', 'pagamentos', 'notas-credito'],
  },
  intermedio: {
    tipo: 'intermedio',
    nome: 'Intermédio (6 meses)',
    dias: 180,
    modulosPermitidos: ['faturas', 'pagamentos', 'notas-credito', 'fornecedores', 'relatorios'],
  },
  pro: {
    tipo: 'pro',
    nome: 'PRO (1 ano)',
    dias: 365,
    modulosPermitidos: ['faturas', 'pagamentos', 'notas-credito', 'fornecedores', 'relatorios', 'banco-horas', 'agenda', 'ia'],
  },
};

// ==================== AUDITORIA ====================

export interface AuditoriaLog {
  id: string;
  utilizador_id?: string;
  utilizador_nome?: string;
  acao: string;
  entidade?: string;
  entidade_id?: string;
  detalhes?: any;
  ip_address?: string;
  user_agent?: string;
  created_at: string;
}

// ==================== CERTIFICADOS ====================

export interface Certificado {
  nome: string;
  subject: string;
  issuer: string;
  validoDe: string;
  validoAte: string;
  arquivo: string;
}

// ==================== CONFIGURACAO ====================

export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface AppConfig {
  backup_pasta?: string;
  primeira_execucao: boolean;
  backup_auto_diario?: boolean;
  backup_auto_semanal?: boolean;
  backup_auto_mensal?: boolean;
  notificacoes_ativas?: boolean;
}

// ==================== IA ====================

export interface ClassificacaoIA {
  categoria: string;
  confianca: number;
  sugestoes: string[];
}

export interface RespostaAssistente {
  resposta: string;
  sugestoes: string[];
}

// ==================== APP STATE ====================

export interface AppState {
  utilizadorAtual: Utilizador | null;
  dbConnected: boolean;
  isLoading: boolean;
  error: string | null;
}

// ==================== IMPORTACAO ====================

export interface ResultadoImportacao {
  sucesso: boolean;
  resultados: {
    sucesso: number;
    erros: number;
    detalhes: { nome?: string; numeroFatura?: string; erro: string }[];
  };
}
