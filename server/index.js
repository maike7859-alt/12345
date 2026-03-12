/**
 * Meu Super Pro - Backend Server v3.0
 * Express + PostgreSQL + WebAuthn + Certificados Digitais + OCR + IA
 * 
 * NOVAS FUNCIONALIDADES:
 * - Gestão completa de faturas (upload PDF, anexos, comentários, histórico)
 * - OCR para leitura automática de faturas
 * - Fornecedores avançado (ranking, importação Excel)
 * - Pagamentos com comprovativos
 * - Agenda Financeira com alertas
 * - Relatórios profissionais
 * - Sistema de permissões por roles
 * - Backup automático avançado
 * - Notificações e alertas
 * - IA para classificação e assistente
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const forge = require('node-forge');

// WebAuthn
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, '../dist')));

// ==================== CONFIGURACAO ====================
const CONFIG_DIR = path.join(__dirname, '../config');
const BACKUP_DIR_DEFAULT = path.join(__dirname, '../backups');
const CERTIFICADOS_DIR = path.join(__dirname, '../certificados');
const UPLOADS_DIR = path.join(__dirname, '../uploads');
const TEMP_DIR = path.join(__dirname, '../temp');

// Criar diretórios necessários
[CONFIG_DIR, CERTIFICADOS_DIR, UPLOADS_DIR, TEMP_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Subdiretórios de uploads
const UPLOADS_FATURAS = path.join(UPLOADS_DIR, 'faturas');
const UPLOADS_FORNECEDORES = path.join(UPLOADS_DIR, 'fornecedores');
const UPLOADS_PAGAMENTOS = path.join(UPLOADS_DIR, 'pagamentos');

[UPLOADS_FATURAS, UPLOADS_FORNECEDORES, UPLOADS_PAGAMENTOS].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// ==================== SISTEMA DE LICENCAS ====================
const LICENCAS_CONFIG = {
  teste: { nome: 'Teste', dias: 30, modulos: ['faturas', 'pagamentos'] },
  basico: { nome: 'Basico', dias: 90, modulos: ['faturas', 'pagamentos', 'notas-credito'] },
  intermedio: { nome: 'Intermedio', dias: 180, modulos: ['faturas', 'pagamentos', 'notas-credito', 'fornecedores', 'relatorios'] },
  pro: { nome: 'PRO', dias: 365, modulos: ['faturas', 'pagamentos', 'notas-credito', 'fornecedores', 'relatorios', 'banco-horas', 'agenda', 'ia'] },
};

const licencaPath = path.join(CONFIG_DIR, 'licenca.json');
let licencaAtual = null;

function carregarLicenca() {
  if (fs.existsSync(licencaPath)) {
    try {
      licencaAtual = JSON.parse(fs.readFileSync(licencaPath, 'utf8'));
      console.log('✅ Licenca carregada:', licencaAtual.tipo);
    } catch (e) {
      console.error('❌ Erro ao carregar licenca:', e.message);
      licencaAtual = null;
    }
  }
}

function guardarLicenca(licenca) {
  fs.writeFileSync(licencaPath, JSON.stringify(licenca, null, 2));
  licencaAtual = licenca;
}

function gerarCodigoLicenca() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const segmento = () => Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `MSP-${segmento()}-${segmento()}-${segmento()}`;
}

function criarLicenca(tipo) {
  const config = LICENCAS_CONFIG[tipo];
  if (!config) return null;
  
  const agora = new Date();
  const expiracao = new Date(agora.getTime() + config.dias * 24 * 60 * 60 * 1000);
  
  return {
    codigo: gerarCodigoLicenca(),
    tipo: tipo,
    nome: config.nome,
    dataAtivacao: agora.toISOString(),
    dataExpiracao: expiracao.toISOString(),
    ativa: true,
    diasValidade: config.dias,
    modulos: config.modulos,
  };
}

function validarLicenca(licenca) {
  if (!licenca || !licenca.ativa) return { valida: false, motivo: 'inativa' };
  
  const agora = new Date();
  const expiracao = new Date(licenca.dataExpiracao);
  
  if (agora > expiracao) {
    return { valida: false, motivo: 'expirada', dataExpiracao: licenca.dataExpiracao };
  }
  
  const diasRestantes = Math.ceil((expiracao.getTime() - agora.getTime()) / (1000 * 60 * 60 * 24));
  const diasAviso = 7;
  
  return {
    valida: true,
    diasRestantes,
    prestesAExpirar: diasRestantes <= diasAviso,
    tipo: licenca.tipo,
    nome: licenca.nome,
    modulos: licenca.modulos || LICENCAS_CONFIG[licenca.tipo]?.modulos || [],
  };
}

function moduloPermitido(modulo, licenca) {
  if (!licenca) return false;
  const modulos = licenca.modulos || LICENCAS_CONFIG[licenca.tipo]?.modulos || [];
  return modulos.includes(modulo);
}

function getLicencaStatus() {
  if (!licencaAtual) {
    return { temLicenca: false, valida: false, estado: 'sem_licenca' };
  }
  
  const validacao = validarLicenca(licencaAtual);
  
  return {
    temLicenca: true,
    valida: validacao.valida,
    estado: validacao.valida 
      ? (validacao.prestesAExpirar ? 'prestes_expirar' : 'ativa')
      : 'expirada',
    tipo: licencaAtual.tipo,
    nome: licencaAtual.nome,
    diasRestantes: validacao.diasRestantes || 0,
    dataExpiracao: licencaAtual.dataExpiracao,
    modulos: validacao.modulos,
  };
}

carregarLicenca();

// ==================== CONFIG APP ====================
const appConfigPath = path.join(CONFIG_DIR, 'app-config.json');
let appConfig = {
  backup_pasta: BACKUP_DIR_DEFAULT,
  primeira_execucao: true,
  backup_auto_diario: true,
  backup_auto_semanal: true,
  backup_auto_mensal: true,
  notificacoes_ativas: true,
};

if (fs.existsSync(appConfigPath)) {
  try {
    appConfig = { ...appConfig, ...JSON.parse(fs.readFileSync(appConfigPath, 'utf8')) };
  } catch (e) {}
}

function salvarAppConfig() {
  try {
    if (!fs.existsSync(CONFIG_DIR)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
    }
    fs.writeFileSync(appConfigPath, JSON.stringify(appConfig, null, 2));
  } catch (err) {
    console.error('❌ Erro ao guardar configuração:', err.message);
  }
}

// ==================== CONFIG DATABASE ====================
let dbConfig = {
  host: 'localhost',
  port: 5432,
  database: 'meusuperpro',
  user: 'postgres',
  password: 'postgres',
};

const configPath = path.join(CONFIG_DIR, 'database.json');
if (fs.existsSync(configPath)) {
  try {
    const customConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    dbConfig = { ...dbConfig, ...customConfig };
  } catch (e) {}
}

let pool = null;
let dbConnected = false;

function initPool() {
  if (pool) return pool;
  
  pool = new Pool({
    host: dbConfig.host,
    port: dbConfig.port,
    database: dbConfig.database,
    user: dbConfig.user,
    password: dbConfig.password,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

  pool.on('error', (err) => {
    console.error('❌ Erro no pool PostgreSQL:', err);
    dbConnected = false;
  });

  return pool;
}

async function testConnection() {
  try {
    const client = await initPool().connect();
    const result = await client.query('SELECT NOW()');
    client.release();
    dbConnected = true;
    return true;
  } catch (err) {
    dbConnected = false;
    return false;
  }
}

// ==================== SISTEMA DE PERMISSOES (RBAC) ====================
const PERMISSOES = {
  admin: ['*'],
  gestor: [
    'faturas.ver', 'faturas.criar', 'faturas.editar', 'faturas.eliminar',
    'fornecedores.ver', 'fornecedores.criar', 'fornecedores.editar',
    'pagamentos.ver', 'pagamentos.criar', 'pagamentos.editar',
    'relatorios.ver', 'relatorios.exportar',
    'notas-credito.ver', 'notas-credito.criar', 'notas-credito.utilizar',
    'agenda.ver',
  ],
  funcionario: [
    'faturas.ver', 'faturas.criar',
    'fornecedores.ver',
    'pagamentos.ver',
    'notas-credito.ver',
  ],
  auditor: [
    'faturas.ver', 'relatorios.ver', 'auditoria.ver',
  ],
};

function temPermissao(role, permissao) {
  if (!role || !PERMISSOES[role]) return false;
  if (role === 'admin') return true;
  return PERMISSOES[role].includes(permissao) || PERMISSOES[role].includes('*');
}

// ==================== BACKUP AVANCADO ====================
const BACKUP_DIR = appConfig.backup_pasta || BACKUP_DIR_DEFAULT;
if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

const backupStatusPath = path.join(CONFIG_DIR, 'backup-status.json');
let backupStatus = {
  ultimoBackup: null,
  ultimoBackupDiario: null,
  ultimoBackupSemanal: null,
  ultimoBackupMensal: null,
  proximoBackup: null,
  backupPendente: false,
  pastaBackup: BACKUP_DIR,
  historico: [],
};

if (fs.existsSync(backupStatusPath)) {
  try {
    backupStatus = { ...backupStatus, ...JSON.parse(fs.readFileSync(backupStatusPath, 'utf8')) };
  } catch (e) {}
}

function salvarBackupStatus() {
  try {
    if (!fs.existsSync(CONFIG_DIR)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
    }
    fs.writeFileSync(backupStatusPath, JSON.stringify(backupStatus, null, 2));
  } catch (err) {
    console.error('❌ Erro ao guardar status do backup:', err.message);
  }
}

function verificarBackupNecessario() {
  if (!backupStatus.ultimoBackup) return true;
  const ultimo = new Date(backupStatus.ultimoBackup);
  const agora = new Date();
  const diffDias = Math.floor((agora.getTime() - ultimo.getTime()) / (1000 * 60 * 60 * 24));
  return diffDias >= 3;
}

async function realizarBackup(tipo = 'manual') {
  if (!dbConnected) return { sucesso: false, erro: 'Base de dados nao conectada' };
  
  const pastaBackup = backupStatus.pastaBackup || BACKUP_DIR;
  if (!fs.existsSync(pastaBackup)) {
    fs.mkdirSync(pastaBackup, { recursive: true });
  }
  
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const nomeFicheiro = `backup-${tipo}-${timestamp}.json`;
    const caminho = path.join(pastaBackup, nomeFicheiro);
    
    const [
      utilizadores, fornecedores, faturas, notasCredito, funcionarios, 
      bancoHoras, notasCreditoUtilizacao, permissoes, faturaAnexos,
      faturaComentarios, faturaHistorico, pagamentos, agenda,
      notificacoes, fornecedorAnexos
    ] = await Promise.all([
      pool.query('SELECT * FROM utilizadores'),
      pool.query('SELECT * FROM fornecedores'),
      pool.query('SELECT * FROM faturas'),
      pool.query('SELECT * FROM notas_credito'),
      pool.query('SELECT * FROM funcionarios'),
      pool.query('SELECT * FROM banco_horas'),
      pool.query('SELECT * FROM notas_credito_utilizacao'),
      pool.query('SELECT * FROM permissoes_utilizadores'),
      pool.query('SELECT * FROM fatura_anexos'),
      pool.query('SELECT * FROM fatura_comentarios'),
      pool.query('SELECT * FROM fatura_historico'),
      pool.query('SELECT * FROM pagamentos'),
      pool.query('SELECT * FROM agenda_financeira'),
      pool.query('SELECT * FROM notificacoes'),
      pool.query('SELECT * FROM fornecedor_anexos'),
    ]);
    
    const backup = {
      versao: '3.0',
      data: new Date().toISOString(),
      tipo: tipo,
      dados: {
        utilizadores: utilizadores.rows,
        fornecedores: fornecedores.rows,
        faturas: faturas.rows,
        notasCredito: notasCredito.rows,
        funcionarios: funcionarios.rows,
        bancoHoras: bancoHoras.rows,
        notasCreditoUtilizacao: notasCreditoUtilizacao.rows,
        permissoes: permissoes.rows,
        faturaAnexos: faturaAnexos.rows,
        faturaComentarios: faturaComentarios.rows,
        faturaHistorico: faturaHistorico.rows,
        pagamentos: pagamentos.rows,
        agenda: agenda.rows,
        notificacoes: notificacoes.rows,
        fornecedorAnexos: fornecedorAnexos.rows,
      },
    };
    
    fs.writeFileSync(caminho, JSON.stringify(backup, null, 2));
    
    const agora = new Date().toISOString();
    backupStatus.ultimoBackup = agora;
    backupStatus.proximoBackup = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    backupStatus.backupPendente = false;
    
    // Atualizar histórico
    backupStatus.historico.unshift({
      data: agora,
      tipo: tipo,
      ficheiro: nomeFicheiro,
      tamanho: fs.statSync(caminho).size,
    });
    
    // Manter apenas os últimos 50 backups no histórico
    if (backupStatus.historico.length > 50) {
      backupStatus.historico = backupStatus.historico.slice(0, 50);
    }
    
    // Atualizar backups específicos
    if (tipo === 'diario') backupStatus.ultimoBackupDiario = agora;
    if (tipo === 'semanal') backupStatus.ultimoBackupSemanal = agora;
    if (tipo === 'mensal') backupStatus.ultimoBackupMensal = agora;
    
    salvarBackupStatus();
    
    console.log(`✅ Backup ${tipo} realizado:`, nomeFicheiro);
    return { sucesso: true, ficheiro: nomeFicheiro, caminho };
  } catch (err) {
    console.error(`❌ Erro no backup ${tipo}:`, err);
    return { sucesso: false, erro: err.message };
  }
}

// Backup automático agendado
function agendarBackups() {
  // Backup diário às 2h da manhã
  setInterval(async () => {
    const agora = new Date();
    if (agora.getHours() === 2 && appConfig.backup_auto_diario) {
      await realizarBackup('diario');
    }
  }, 60 * 60 * 1000);
  
  // Backup semanal (domingo às 3h)
  setInterval(async () => {
    const agora = new Date();
    if (agora.getDay() === 0 && agora.getHours() === 3 && appConfig.backup_auto_semanal) {
      await realizarBackup('semanal');
    }
  }, 60 * 60 * 1000);
  
  // Backup mensal (dia 1 às 4h)
  setInterval(async () => {
    const agora = new Date();
    if (agora.getDate() === 1 && agora.getHours() === 4 && appConfig.backup_auto_mensal) {
      await realizarBackup('mensal');
    }
  }, 60 * 60 * 1000);
  
  // Verificar backup pendente a cada hora
  setInterval(async () => {
    if (verificarBackupNecessario()) {
      backupStatus.backupPendente = true;
      salvarBackupStatus();
    }
  }, 60 * 60 * 1000);
}

// ==================== NOTIFICACOES ====================
async function criarNotificacao(utilizadorId, tipo, titulo, mensagem, dados = {}) {
  if (!dbConnected) return null;
  
  try {
    const result = await pool.query(
      `INSERT INTO notificacoes (utilizador_id, tipo, titulo, mensagem, dados, lida, created_at) 
       VALUES ($1, $2, $3, $4, $5, FALSE, NOW()) RETURNING *`,
      [utilizadorId, tipo, titulo, mensagem, JSON.stringify(dados)]
    );
    return result.rows[0];
  } catch (err) {
    console.error('Erro ao criar notificação:', err);
    return null;
  }
}

async function verificarFaturasVencidas() {
  if (!dbConnected) return;
  
  try {
    const result = await pool.query(
      `SELECT f.*, fn.nome as fornecedor_nome 
       FROM faturas f 
       JOIN fornecedores fn ON f.fornecedor_id = fn.id
       WHERE f.pago = FALSE 
       AND f.data_vencimento <= CURRENT_DATE 
       AND f.data_vencimento >= CURRENT_DATE - INTERVAL '7 days'`
    );
    
    for (const fatura of result.rows) {
      // Notificar admin
      const adminResult = await pool.query('SELECT id FROM utilizadores WHERE is_admin = TRUE LIMIT 1');
      if (adminResult.rows.length > 0) {
        await criarNotificacao(
          adminResult.rows[0].id,
          'fatura_vencida',
          'Fatura Vencida',
          `A fatura ${fatura.numero_fatura} de ${fatura.fornecedor_nome} venceu em ${fatura.data_vencimento}`,
          { fatura_id: fatura.id }
        );
      }
    }
  } catch (err) {
    console.error('Erro ao verificar faturas vencidas:', err);
  }
}

// Verificar faturas vencidas diariamente
setInterval(verificarFaturasVencidas, 24 * 60 * 60 * 1000);

// ==================== WEBAUTHN CONFIG ====================
const rpName = 'Meu Super Pro';
const rpID = 'localhost';
const origin = `http://localhost:${PORT}`;

const webauthnCredentials = new Map();
const webauthnChallenges = new Map();

// ==================== CERTIFICADOS DIGITAIS ====================
function gerarCertificadoTeste() {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 1);
  
  const attrs = [
    { name: 'commonName', value: 'Meu Super Pro' },
    { name: 'countryName', value: 'PT' },
    { name: 'stateOrProvinceName', value: 'Lisboa' },
    { name: 'localityName', value: 'Lisboa' },
    { name: 'organizationName', value: 'Meu Super Pro Lda' },
    { name: 'organizationalUnitName', value: 'Gestao de Faturas' },
  ];
  
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey);
  
  const certPem = forge.pki.certificateToPem(cert);
  const keyPem = forge.pki.privateKeyToPem(keys.privateKey);
  
  fs.writeFileSync(path.join(CERTIFICADOS_DIR, 'teste_cert.pem'), certPem);
  fs.writeFileSync(path.join(CERTIFICADOS_DIR, 'teste_key.pem'), keyPem);
  
  return { cert: certPem, key: keyPem };
}

function assinarFatura(dadosFatura, certificadoPath, chavePath) {
  try {
    const certPem = fs.readFileSync(certificadoPath, 'utf8');
    const keyPem = fs.readFileSync(chavePath, 'utf8');
    
    const cert = forge.pki.certificateFromPem(certPem);
    const privateKey = forge.pki.privateKeyFromPem(keyPem);
    
    const dadosString = JSON.stringify(dadosFatura);
    const md = forge.md.sha256.create();
    md.update(dadosString, 'utf8');
    
    const assinatura = privateKey.sign(md);
    const assinaturaBase64 = forge.util.encode64(assinatura);
    
    return {
      sucesso: true,
      assinatura: assinaturaBase64,
      certificado: certPem,
      dataAssinatura: new Date().toISOString(),
      algoritmo: 'SHA256withRSA',
    };
  } catch (err) {
    return { sucesso: false, erro: err.message };
  }
}

// ==================== INICIALIZACAO DAS TABELAS ====================
async function inicializarTabelas() {
  await pool.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
  
  // Tabela base de utilizadores
  await pool.query(`
    CREATE TABLE IF NOT EXISTS utilizadores (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      nome VARCHAR(100) NOT NULL,
      email VARCHAR(100) UNIQUE,
      password_hash VARCHAR(255),
      is_admin BOOLEAN DEFAULT FALSE,
      role VARCHAR(50) DEFAULT 'funcionario',
      webauthn_enabled BOOLEAN DEFAULT FALSE,
      webauthn_credential_id BYTEA,
      webauthn_public_key BYTEA,
      ativo BOOLEAN DEFAULT TRUE,
      ultimo_acesso TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS fornecedores (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      nome VARCHAR(200) NOT NULL,
      nif VARCHAR(20),
      morada TEXT,
      telefone VARCHAR(20),
      email VARCHAR(100),
      nib_iban VARCHAR(50),
      categoria VARCHAR(100),
      notas TEXT,
      ativo BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS faturas (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      numero_fatura VARCHAR(50) NOT NULL,
      fornecedor_id UUID REFERENCES fornecedores(id) ON DELETE CASCADE,
      valor DECIMAL(12,2) NOT NULL,
      iva DECIMAL(12,2) DEFAULT 0,
      valor_total DECIMAL(12,2) NOT NULL,
      data_emissao DATE DEFAULT CURRENT_DATE,
      data_vencimento DATE,
      pago BOOLEAN DEFAULT FALSE,
      forma_pagamento VARCHAR(50),
      data_pagamento DATE,
      funcionario_id UUID REFERENCES utilizadores(id),
      categoria VARCHAR(100),
      centro_custo VARCHAR(100),
      descricao TEXT,
      assinatura_digital TEXT,
      certificado_assinatura TEXT,
      pdf_path VARCHAR(500),
      ocr_processado BOOLEAN DEFAULT FALSE,
      ocr_dados JSONB,
      duplicada BOOLEAN DEFAULT FALSE,
      fatura_original_id UUID REFERENCES faturas(id),
      estado VARCHAR(50) DEFAULT 'pendente',
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS fatura_anexos (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      fatura_id UUID REFERENCES faturas(id) ON DELETE CASCADE,
      nome_ficheiro VARCHAR(255) NOT NULL,
      caminho VARCHAR(500) NOT NULL,
      tipo VARCHAR(100),
      tamanho INTEGER,
      descricao TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS fatura_comentarios (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      fatura_id UUID REFERENCES faturas(id) ON DELETE CASCADE,
      utilizador_id UUID REFERENCES utilizadores(id),
      comentario TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS fatura_historico (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      fatura_id UUID REFERENCES faturas(id) ON DELETE CASCADE,
      utilizador_id UUID REFERENCES utilizadores(id),
      acao VARCHAR(100) NOT NULL,
      campo VARCHAR(100),
      valor_anterior TEXT,
      valor_novo TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS notas_credito (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      numero_nota VARCHAR(50) NOT NULL,
      fornecedor_id UUID REFERENCES fornecedores(id) ON DELETE CASCADE,
      fatura_id UUID REFERENCES faturas(id) ON DELETE SET NULL,
      valor DECIMAL(12,2) NOT NULL,
      valor_utilizado DECIMAL(12,2) DEFAULT 0,
      data DATE DEFAULT CURRENT_DATE,
      utilizada BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS notas_credito_utilizacao (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      nota_credito_id UUID REFERENCES notas_credito(id) ON DELETE CASCADE,
      fatura_id UUID REFERENCES faturas(id) ON DELETE CASCADE,
      valor_utilizado DECIMAL(12,2) NOT NULL,
      data_utilizacao TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS funcionarios (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      nome VARCHAR(200) NOT NULL,
      email VARCHAR(100),
      telefone VARCHAR(20),
      cargo VARCHAR(100),
      departamento VARCHAR(100),
      salario DECIMAL(12,2),
      data_admissao DATE,
      ativo BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS banco_horas (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      funcionario_id UUID REFERENCES funcionarios(id) ON DELETE CASCADE,
      funcionario_nome VARCHAR(200) NOT NULL,
      data DATE DEFAULT CURRENT_DATE,
      tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('entrada', 'saida')),
      horas INTEGER NOT NULL CHECK (horas >= 0 AND horas <= 100),
      minutos INTEGER NOT NULL CHECK (minutos >= 0 AND minutos <= 59),
      total_minutos INTEGER NOT NULL,
      observacao TEXT,
      saldo_minutos INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS pagamentos (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      fatura_id UUID REFERENCES faturas(id) ON DELETE CASCADE,
      valor DECIMAL(12,2) NOT NULL,
      data_pagamento DATE DEFAULT CURRENT_DATE,
      metodo_pagamento VARCHAR(100) NOT NULL,
      referencia VARCHAR(255),
      comprovativo_path VARCHAR(500),
      observacao TEXT,
      funcionario_id UUID REFERENCES utilizadores(id),
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS metodos_pagamento (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      nome VARCHAR(100) NOT NULL,
      descricao TEXT,
      ativo BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS agenda_financeira (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      titulo VARCHAR(200) NOT NULL,
      tipo VARCHAR(50) NOT NULL,
      data DATE NOT NULL,
      valor DECIMAL(12,2),
      fatura_id UUID REFERENCES faturas(id) ON DELETE SET NULL,
      fornecedor_id UUID REFERENCES fornecedores(id) ON DELETE SET NULL,
      descricao TEXT,
      alerta_enviado BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS permissoes_utilizadores (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      utilizador_id UUID REFERENCES utilizadores(id) ON DELETE CASCADE,
      permissao VARCHAR(100) NOT NULL,
      concedido_por UUID REFERENCES utilizadores(id),
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS auditoria (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      utilizador_id UUID REFERENCES utilizadores(id),
      acao VARCHAR(100) NOT NULL,
      entidade VARCHAR(100),
      entidade_id UUID,
      detalhes JSONB,
      ip_address INET,
      user_agent TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS notificacoes (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      utilizador_id UUID REFERENCES utilizadores(id) ON DELETE CASCADE,
      tipo VARCHAR(50) NOT NULL,
      titulo VARCHAR(200) NOT NULL,
      mensagem TEXT NOT NULL,
      dados JSONB,
      lida BOOLEAN DEFAULT FALSE,
      data_leitura TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS fornecedor_anexos (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      fornecedor_id UUID REFERENCES fornecedores(id) ON DELETE CASCADE,
      nome_ficheiro VARCHAR(255) NOT NULL,
      caminho VARCHAR(500) NOT NULL,
      tipo VARCHAR(100),
      tamanho INTEGER,
      descricao TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS categorias_despesa (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      nome VARCHAR(100) NOT NULL,
      descricao TEXT,
      cor VARCHAR(20) DEFAULT '#3498db',
      ativo BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS ia_classificacoes (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      fatura_id UUID REFERENCES faturas(id) ON DELETE CASCADE,
      categoria_sugerida VARCHAR(100),
      confianca DECIMAL(5,2),
      processado BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT NOW()
    );

    -- Índices
    CREATE INDEX IF NOT EXISTS idx_faturas_fornecedor ON faturas(fornecedor_id);
    CREATE INDEX IF NOT EXISTS idx_faturas_numero ON faturas(numero_fatura);
    CREATE INDEX IF NOT EXISTS idx_faturas_data ON faturas(data_emissao);
    CREATE INDEX IF NOT EXISTS idx_faturas_vencimento ON faturas(data_vencimento);
    CREATE INDEX IF NOT EXISTS idx_faturas_estado ON faturas(estado);
    CREATE INDEX IF NOT EXISTS idx_fatura_anexos_fatura ON fatura_anexos(fatura_id);
    CREATE INDEX IF NOT EXISTS idx_fatura_comentarios_fatura ON fatura_comentarios(fatura_id);
    CREATE INDEX IF NOT EXISTS idx_fatura_historico_fatura ON fatura_historico(fatura_id);
    CREATE INDEX IF NOT EXISTS idx_notas_credito_fornecedor ON notas_credito(fornecedor_id);
    CREATE INDEX IF NOT EXISTS idx_notas_credito_numero ON notas_credito(numero_nota);
    CREATE INDEX IF NOT EXISTS idx_pagamentos_fatura ON pagamentos(fatura_id);
    CREATE INDEX IF NOT EXISTS idx_agenda_data ON agenda_financeira(data);
    CREATE INDEX IF NOT EXISTS idx_auditoria_utilizador ON auditoria(utilizador_id);
    CREATE INDEX IF NOT EXISTS idx_auditoria_data ON auditoria(created_at);
    CREATE INDEX IF NOT EXISTS idx_notificacoes_utilizador ON notificacoes(utilizador_id);
    CREATE INDEX IF NOT EXISTS idx_notificacoes_lida ON notificacoes(lida);
    CREATE INDEX IF NOT EXISTS idx_banco_horas_funcionario ON banco_horas(funcionario_id);
    CREATE INDEX IF NOT EXISTS idx_banco_horas_data ON banco_horas(data);
  `);
  
  // Inserir métodos de pagamento padrão
  await pool.query(`
    INSERT INTO metodos_pagamento (nome, descricao) VALUES
    ('Transferência Bancária', 'Pagamento por transferência bancária'),
    ('Dinheiro', 'Pagamento em dinheiro'),
    ('Cheque', 'Pagamento por cheque'),
    ('Cartão de Crédito', 'Pagamento com cartão de crédito'),
    ('Cartão de Débito', 'Pagamento com cartão de débito'),
    ('Débito Direto', 'Débito direto em conta'),
    ('Nota de Crédito', 'Pagamento com nota de crédito')
    ON CONFLICT DO NOTHING;
  `);
  
  // Inserir categorias de despesa padrão
  await pool.query(`
    INSERT INTO categorias_despesa (nome, descricao, cor) VALUES
    ('Fornecedores', 'Despesas com fornecedores', '#e74c3c'),
    ('Salários', 'Pagamento de salários', '#3498db'),
    ('Aluguer', 'Renda e alugueres', '#9b59b6'),
    ('Serviços', 'Serviços diversos', '#f39c12'),
    ('Material de Escritório', 'Material de escritório', '#1abc9c'),
    ('Equipamentos', 'Aquisição de equipamentos', '#34495e'),
    ('Marketing', 'Despesas de marketing', '#e67e22'),
    ('Transporte', 'Despesas de transporte', '#16a085'),
    ('Outros', 'Outras despesas', '#95a5a6')
    ON CONFLICT DO NOTHING;
  `);
}

// ==================== ROTAS API ====================

// Health check
app.get('/api/health', async (req, res) => {
  const dbStatus = await testConnection();
  res.json({
    status: dbStatus ? 'ok' : 'error',
    database: dbStatus ? 'connected' : 'disconnected',
    backup: backupStatus,
    primeiraExecucao: appConfig.primeira_execucao,
    licenca: getLicencaStatus(),
    timestamp: new Date().toISOString(),
  });
});

// ==================== CONFIGURACAO APP ====================

app.get('/api/config/app', (req, res) => {
  res.json({
    primeira_execucao: appConfig.primeira_execucao,
    backup_pasta: backupStatus.pastaBackup,
    backup_auto_diario: appConfig.backup_auto_diario,
    backup_auto_semanal: appConfig.backup_auto_semanal,
    backup_auto_mensal: appConfig.backup_auto_mensal,
    notificacoes_ativas: appConfig.notificacoes_ativas,
  });
});

app.post('/api/config/app', (req, res) => {
  const { backup_auto_diario, backup_auto_semanal, backup_auto_mensal, notificacoes_ativas } = req.body;
  
  if (backup_auto_diario !== undefined) appConfig.backup_auto_diario = backup_auto_diario;
  if (backup_auto_semanal !== undefined) appConfig.backup_auto_semanal = backup_auto_semanal;
  if (backup_auto_mensal !== undefined) appConfig.backup_auto_mensal = backup_auto_mensal;
  if (notificacoes_ativas !== undefined) appConfig.notificacoes_ativas = notificacoes_ativas;
  
  salvarAppConfig();
  res.json({ sucesso: true, config: appConfig });
});

app.get('/api/config/database', (req, res) => {
  res.json({
    host: dbConfig.host,
    port: dbConfig.port,
    database: dbConfig.database,
    user: dbConfig.user,
  });
});

app.post('/api/config/primeira-execucao', async (req, res) => {
  const { host, port, database, user, password, adminNome, adminPassword } = req.body;
  
  const testPool = new Pool({
    host, port: parseInt(port), database: 'postgres', user, password,
    connectionTimeoutMillis: 5000,
  });
  
  try {
    const client = await testPool.connect();
    
    const dbCheck = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
    if (dbCheck.rows.length === 0) {
      await client.query(`CREATE DATABASE "${database}"`);
    }
    await client.end();
    
    dbConfig = { host, port: parseInt(port), database, user, password };
    fs.writeFileSync(configPath, JSON.stringify(dbConfig, null, 2));
    
    if (pool) { await pool.end(); pool = null; }
    await testConnection();
    
    await inicializarTabelas();
    
    const adminHash = await bcrypt.hash(adminPassword, 10);
    await pool.query(
      `INSERT INTO utilizadores (id, nome, is_admin, role, password_hash) 
       VALUES ($1, $2, TRUE, 'admin', $3) 
       ON CONFLICT (id) DO UPDATE SET password_hash = $3`,
      ['00000000-0000-0000-0000-000000000000', adminNome, adminHash]
    );
    
    appConfig.primeira_execucao = false;
    salvarAppConfig();
    
    res.json({ sucesso: true, mensagem: 'Configuracao inicial concluida' });
  } catch (err) {
    await testPool.end();
    res.status(400).json({ erro: err.message });
  }
});

// ==================== BACKUP ENDPOINTS ====================

app.get('/api/backup/status', (req, res) => {
  res.json({
    ...backupStatus,
    necessario: verificarBackupNecessario(),
  });
});

app.post('/api/backup/pasta', (req, res) => {
  const { pasta } = req.body;
  if (!pasta) return res.status(400).json({ erro: 'Pasta e obrigatoria' });
  
  try {
    if (!fs.existsSync(pasta)) {
      fs.mkdirSync(pasta, { recursive: true });
    }
    
    backupStatus.pastaBackup = pasta;
    appConfig.backup_pasta = pasta;
    
    salvarBackupStatus();
    salvarAppConfig();
    
    res.json({ sucesso: true, pasta });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/backup/realizar', async (req, res) => {
  const { tipo = 'manual' } = req.body;
  const resultado = await realizarBackup(tipo);
  res.json(resultado);
});

app.get('/api/backup/listar', (req, res) => {
  try {
    const pasta = backupStatus.pastaBackup || BACKUP_DIR;
    if (!fs.existsSync(pasta)) return res.json([]);
    
    const ficheiros = fs.readdirSync(pasta)
      .filter(f => f.endsWith('.json'))
      .map(f => {
        const stats = fs.statSync(path.join(pasta, f));
        return {
          nome: f,
          data: stats.mtime,
          tamanho: stats.size,
        };
      })
      .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());
    
    res.json(ficheiros);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/backup/export', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  try {
    const [
      utilizadores, fornecedores, faturas, notasCredito, funcionarios, 
      bancoHoras, notasCreditoUtilizacao, permissoes, faturaAnexos,
      faturaComentarios, faturaHistorico, pagamentos, agenda,
      notificacoes, fornecedorAnexos, categorias
    ] = await Promise.all([
      pool.query('SELECT * FROM utilizadores'),
      pool.query('SELECT * FROM fornecedores'),
      pool.query('SELECT * FROM faturas'),
      pool.query('SELECT * FROM notas_credito'),
      pool.query('SELECT * FROM funcionarios'),
      pool.query('SELECT * FROM banco_horas'),
      pool.query('SELECT * FROM notas_credito_utilizacao'),
      pool.query('SELECT * FROM permissoes_utilizadores'),
      pool.query('SELECT * FROM fatura_anexos'),
      pool.query('SELECT * FROM fatura_comentarios'),
      pool.query('SELECT * FROM fatura_historico'),
      pool.query('SELECT * FROM pagamentos'),
      pool.query('SELECT * FROM agenda_financeira'),
      pool.query('SELECT * FROM notificacoes'),
      pool.query('SELECT * FROM fornecedor_anexos'),
      pool.query('SELECT * FROM categorias_despesa'),
    ]);
    
    const backup = {
      versao: '3.0',
      data: new Date().toISOString(),
      tipo: 'export',
      dados: {
        utilizadores: utilizadores.rows,
        fornecedores: fornecedores.rows,
        faturas: faturas.rows,
        notasCredito: notasCredito.rows,
        funcionarios: funcionarios.rows,
        bancoHoras: bancoHoras.rows,
        notasCreditoUtilizacao: notasCreditoUtilizacao.rows,
        permissoes: permissoes.rows,
        faturaAnexos: faturaAnexos.rows,
        faturaComentarios: faturaComentarios.rows,
        faturaHistorico: faturaHistorico.rows,
        pagamentos: pagamentos.rows,
        agenda: agenda.rows,
        notificacoes: notificacoes.rows,
        fornecedorAnexos: fornecedorAnexos.rows,
        categorias: categorias.rows,
      },
    };
    
    res.json(backup);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/backup/import', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { dados } = req.body;
  
  try {
    await pool.query('BEGIN');
    
    // Limpar tabelas
    await pool.query('DELETE FROM notas_credito_utilizacao');
    await pool.query('DELETE FROM notas_credito');
    await pool.query('DELETE FROM pagamentos');
    await pool.query('DELETE FROM fatura_comentarios');
    await pool.query('DELETE FROM fatura_historico');
    await pool.query('DELETE FROM fatura_anexos');
    await pool.query('DELETE FROM fornecedor_anexos');
    await pool.query('DELETE FROM banco_horas');
    await pool.query('DELETE FROM faturas');
    await pool.query('DELETE FROM fornecedores');
    await pool.query('DELETE FROM funcionarios');
    await pool.query('DELETE FROM agenda_financeira');
    await pool.query('DELETE FROM notificacoes');
    await pool.query('DELETE FROM permissoes_utilizadores');
    await pool.query('DELETE FROM auditoria');
    await pool.query('DELETE FROM utilizadores WHERE id != $1', ['00000000-0000-0000-0000-000000000000']);
    
    // Restaurar dados
    for (const u of dados.utilizadores || []) {
      if (u.id !== '00000000-0000-0000-0000-000000000000') {
        await pool.query(
          `INSERT INTO utilizadores (id, nome, email, password_hash, is_admin, role, ativo, created_at) 
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [u.id, u.nome, u.email, u.password_hash, u.is_admin, u.role || 'funcionario', u.ativo !== false, u.created_at]
        );
      }
    }
    
    for (const f of dados.fornecedores || []) {
      await pool.query(
        `INSERT INTO fornecedores (id, nome, nif, morada, telefone, email, nib_iban, categoria, ativo, created_at) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [f.id, f.nome, f.nif, f.morada, f.telefone, f.email, f.nib_iban, f.categoria, f.ativo !== false, f.created_at]
      );
    }
    
    for (const f of dados.faturas || []) {
      await pool.query(
        `INSERT INTO faturas (id, numero_fatura, fornecedor_id, valor, iva, valor_total, data_emissao, 
         data_vencimento, pago, forma_pagamento, data_pagamento, categoria, centro_custo, descricao, 
         estado, created_at) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [f.id, f.numero_fatura, f.fornecedor_id, f.valor, f.iva || 0, f.valor_total || f.valor, 
         f.data_emissao, f.data_vencimento, f.pago, f.forma_pagamento, f.data_pagamento, 
         f.categoria, f.centro_custo, f.descricao, f.estado || 'pendente', f.created_at]
      );
    }
    
    // Restaurar outras tabelas...
    if (dados.pagamentos) {
      for (const p of dados.pagamentos) {
        await pool.query(
          `INSERT INTO pagamentos (id, fatura_id, valor, data_pagamento, metodo_pagamento, referencia, observacao, created_at) 
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [p.id, p.fatura_id, p.valor, p.data_pagamento, p.metodo_pagamento, p.referencia, p.observacao, p.created_at]
        );
      }
    }
    
    await pool.query('COMMIT');
    
    res.json({ sucesso: true, mensagem: 'Backup restaurado com sucesso' });
  } catch (err) {
    await pool.query('ROLLBACK');
    res.status(500).json({ erro: err.message });
  }
});

// ==================== AUTENTICACAO ====================

app.post('/api/auth/login', async (req, res) => {
  const { nome, password } = req.body;
  
  if (!dbConnected) {
    return res.status(503).json({ erro: 'Base de dados nao conectada' });
  }
  
  try {
    const result = await pool.query('SELECT * FROM utilizadores WHERE nome = $1 AND ativo = TRUE', [nome]);
    
    if (result.rows.length === 0) {
      return res.status(401).json({ erro: 'Utilizador nao encontrado ou inativo' });
    }
    
    const user = result.rows[0];
    
    if (!user.password_hash) {
      return res.status(401).json({ erro: 'Este utilizador nao tem password definida.' });
    }
    
    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ erro: 'Password incorreta' });
    }
    
    const statusLicenca = getLicencaStatus();
    if (!statusLicenca.valida && !user.is_admin) {
      return res.status(403).json({ 
        erro: 'LICENCA_EXPIRADA',
        mensagem: 'Licenca expirada. Contacte o suporte.',
        suporte: { email: 'maike.lopes.7@gmail.com', telefone: '964689412' }
      });
    }
    
    // Atualizar último acesso
    await pool.query('UPDATE utilizadores SET ultimo_acesso = NOW() WHERE id = $1', [user.id]);
    
    // Registrar auditoria
    await pool.query(
      'INSERT INTO auditoria (utilizador_id, acao, detalhes) VALUES ($1, $2, $3)',
      [user.id, 'LOGIN', JSON.stringify({ metodo: 'password', licencaValida: statusLicenca.valida })]
    );
    
    res.json({
      sucesso: true,
      utilizador: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        isAdmin: user.is_admin,
        role: user.role,
        webauthnEnabled: user.webauthn_enabled,
      },
      licenca: statusLicenca,
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/auth/alterar-password', async (req, res) => {
  const { userId, passwordAtual, novaPassword } = req.body;
  
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  try {
    const result = await pool.query('SELECT password_hash FROM utilizadores WHERE id = $1', [userId]);
    if (result.rows.length === 0) return res.status(404).json({ erro: 'Utilizador nao encontrado' });
    
    const validPassword = await bcrypt.compare(passwordAtual, result.rows[0].password_hash);
    if (!validPassword) return res.status(401).json({ erro: 'Password atual incorreta' });
    
    const newHash = await bcrypt.hash(novaPassword, 10);
    await pool.query('UPDATE utilizadores SET password_hash = $1 WHERE id = $2', [newHash, userId]);
    
    await pool.query(
      'INSERT INTO auditoria (utilizador_id, acao, detalhes) VALUES ($1, $2, $3)',
      [userId, 'ALTERAR_PASSWORD', JSON.stringify({})]
    );
    
    res.json({ sucesso: true, mensagem: 'Password alterada com sucesso' });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== UTILIZADORES E PERMISSOES ====================

app.get('/api/utilizadores', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  try {
    const result = await pool.query(
      `SELECT id, nome, email, is_admin, role, webauthn_enabled, ativo, ultimo_acesso, created_at 
       FROM utilizadores ORDER BY nome`
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/utilizadores', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { nome, email, password, isAdmin, role } = req.body;
  
  try {
    const passwordHash = password ? await bcrypt.hash(password, 10) : null;
    
    const result = await pool.query(
      `INSERT INTO utilizadores (nome, email, password_hash, is_admin, role) 
       VALUES ($1, $2, $3, $4, $5) RETURNING id, nome, email, is_admin, role, ativo`,
      [nome, email, passwordHash, isAdmin || false, role || 'funcionario']
    );
    
    res.json({ sucesso: true, utilizador: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.put('/api/utilizadores/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { nome, email, role, ativo } = req.body;
  
  try {
    const result = await pool.query(
      `UPDATE utilizadores SET nome = $1, email = $2, role = $3, ativo = $4, updated_at = NOW() 
       WHERE id = $5 RETURNING *`,
      [nome, email, role, ativo, id]
    );
    
    res.json({ sucesso: true, utilizador: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.delete('/api/utilizadores/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  if (id === '00000000-0000-0000-0000-000000000000') {
    return res.status(400).json({ erro: 'Nao pode apagar o utilizador Admin principal' });
  }
  
  try {
    await pool.query('DELETE FROM auditoria WHERE utilizador_id = $1', [id]);
    await pool.query('DELETE FROM notificacoes WHERE utilizador_id = $1', [id]);
    await pool.query('DELETE FROM permissoes_utilizadores WHERE utilizador_id = $1', [id]);
    await pool.query('DELETE FROM utilizadores WHERE id = $1', [id]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== FORNECEDORES ====================

app.get('/api/fornecedores', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { search, ativo } = req.query;
  
  try {
    let query = 'SELECT * FROM fornecedores WHERE 1=1';
    const params = [];
    
    if (search) {
      query += ` AND (nome ILIKE $${params.length + 1} OR nif ILIKE $${params.length + 1})`;
      params.push(`%${search}%`);
    }
    
    if (ativo !== undefined) {
      query += ` AND ativo = $${params.length + 1}`;
      params.push(ativo === 'true');
    }
    
    query += ' ORDER BY nome';
    
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/fornecedores/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  
  try {
    const result = await pool.query('SELECT * FROM fornecedores WHERE id = $1', [id]);
    if (result.rows.length === 0) return res.status(404).json({ erro: 'Fornecedor nao encontrado' });
    
    // Buscar histórico de despesas
    const despesasResult = await pool.query(
      `SELECT EXTRACT(YEAR FROM data_emissao) as ano, EXTRACT(MONTH FROM data_emissao) as mes,
              COUNT(*) as quantidade, SUM(valor) as total
       FROM faturas WHERE fornecedor_id = $1 AND pago = TRUE
       GROUP BY EXTRACT(YEAR FROM data_emissao), EXTRACT(MONTH FROM data_emissao)
       ORDER BY ano DESC, mes DESC`,
      [id]
    );
    
    // Buscar anexos
    const anexosResult = await pool.query(
      'SELECT * FROM fornecedor_anexos WHERE fornecedor_id = $1 ORDER BY created_at DESC',
      [id]
    );
    
    res.json({
      ...result.rows[0],
      historicoDespesas: despesasResult.rows,
      anexos: anexosResult.rows,
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/fornecedores', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { nome, nif, morada, telefone, email, nib_iban, categoria, notas } = req.body;
  
  try {
    const result = await pool.query(
      `INSERT INTO fornecedores (nome, nif, morada, telefone, email, nib_iban, categoria, notas) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [nome, nif, morada, telefone, email, nib_iban, categoria, notas]
    );
    
    res.json({ sucesso: true, fornecedor: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.put('/api/fornecedores/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { nome, nif, morada, telefone, email, nib_iban, categoria, notas, ativo } = req.body;
  
  try {
    const result = await pool.query(
      `UPDATE fornecedores SET nome = $1, nif = $2, morada = $3, telefone = $4, email = $5, 
       nib_iban = $6, categoria = $7, notas = $8, ativo = $9, updated_at = NOW() 
       WHERE id = $10 RETURNING *`,
      [nome, nif, morada, telefone, email, nib_iban, categoria, notas, ativo, id]
    );
    
    res.json({ sucesso: true, fornecedor: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.delete('/api/fornecedores/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  
  try {
    await pool.query('DELETE FROM fornecedores WHERE id = $1', [id]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Ranking de fornecedores
app.get('/api/fornecedores/ranking/despesas', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { ano, mes, limite = 10 } = req.query;
  
  try {
    let query = `
      SELECT fn.id, fn.nome, fn.nif,
             COUNT(f.id) as total_faturas,
             SUM(f.valor) as total_despesa,
             AVG(f.valor) as media_fatura
      FROM fornecedores fn
      LEFT JOIN faturas f ON fn.id = f.fornecedor_id
      WHERE f.pago = TRUE
    `;
    const params = [];
    
    if (ano) {
      query += ` AND EXTRACT(YEAR FROM f.data_emissao) = $${params.length + 1}`;
      params.push(parseInt(ano));
    }
    
    if (mes) {
      query += ` AND EXTRACT(MONTH FROM f.data_emissao) = $${params.length + 1}`;
      params.push(parseInt(mes) + 1);
    }
    
    query += ` GROUP BY fn.id, fn.nome, fn.nif ORDER BY total_despesa DESC LIMIT $${params.length + 1}`;
    params.push(parseInt(limite));
    
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== FATURAS ====================

app.get('/api/faturas', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { fornecedorId, mes, ano, estado, categoria, search } = req.query;
  
  let query = `
    SELECT f.*, fn.nome as fornecedor_nome 
    FROM faturas f 
    JOIN fornecedores fn ON f.fornecedor_id = fn.id
    WHERE 1=1
  `;
  const params = [];
  let paramCount = 0;
  
  if (fornecedorId) {
    paramCount++;
    query += ` AND f.fornecedor_id = $${paramCount}`;
    params.push(fornecedorId);
  }
  
  if (mes !== undefined && ano) {
    paramCount++;
    query += ` AND EXTRACT(MONTH FROM f.data_emissao) = $${paramCount}`;
    params.push(parseInt(mes) + 1);
    
    paramCount++;
    query += ` AND EXTRACT(YEAR FROM f.data_emissao) = $${paramCount}`;
    params.push(parseInt(ano));
  }
  
  if (estado) {
    paramCount++;
    query += ` AND f.estado = $${paramCount}`;
    params.push(estado);
  }
  
  if (categoria) {
    paramCount++;
    query += ` AND f.categoria = $${paramCount}`;
    params.push(categoria);
  }
  
  if (search) {
    paramCount++;
    query += ` AND (f.numero_fatura ILIKE $${paramCount} OR fn.nome ILIKE $${paramCount})`;
    params.push(`%${search}%`);
  }
  
  query += ` ORDER BY f.data_emissao DESC`;
  
  try {
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/faturas/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  
  try {
    const result = await pool.query(
      `SELECT f.*, fn.nome as fornecedor_nome 
       FROM faturas f 
       JOIN fornecedores fn ON f.fornecedor_id = fn.id 
       WHERE f.id = $1`,
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ erro: 'Fatura nao encontrada' });
    }
    
    // Buscar anexos
    const anexosResult = await pool.query(
      'SELECT * FROM fatura_anexos WHERE fatura_id = $1 ORDER BY created_at DESC',
      [id]
    );
    
    // Buscar comentários
    const comentariosResult = await pool.query(
      `SELECT fc.*, u.nome as utilizador_nome 
       FROM fatura_comentarios fc 
       LEFT JOIN utilizadores u ON fc.utilizador_id = u.id 
       WHERE fc.fatura_id = $1 ORDER BY fc.created_at DESC`,
      [id]
    );
    
    // Buscar histórico
    const historicoResult = await pool.query(
      `SELECT fh.*, u.nome as utilizador_nome 
       FROM fatura_historico fh 
       LEFT JOIN utilizadores u ON fh.utilizador_id = u.id 
       WHERE fh.fatura_id = $1 ORDER BY fh.created_at DESC`,
      [id]
    );
    
    // Buscar notas de crédito associadas
    const notasCreditoResult = await pool.query(
      `SELECT nc.* FROM notas_credito nc 
       WHERE nc.fatura_id = $1 OR nc.id IN (
         SELECT nota_credito_id FROM notas_credito_utilizacao WHERE fatura_id = $1
       )`,
      [id]
    );
    
    res.json({
      ...result.rows[0],
      anexos: anexosResult.rows,
      comentarios: comentariosResult.rows,
      historico: historicoResult.rows,
      notasCredito: notasCreditoResult.rows,
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/faturas', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const {
    numeroFatura, fornecedorId, valor, iva, dataEmissao, dataVencimento,
    categoria, centroCusto, descricao, funcionarioId
  } = req.body;
  
  try {
    // Verificar duplicados
    const existe = await pool.query(
      'SELECT id FROM faturas WHERE fornecedor_id = $1 AND LOWER(numero_fatura) = LOWER($2)',
      [fornecedorId, numeroFatura]
    );
    
    if (existe.rows.length > 0) {
      return res.status(400).json({ 
        erro: 'FATURA_DUPLICADA',
        mensagem: `Ja existe uma fatura com o numero "${numeroFatura}" para este fornecedor.` 
      });
    }
    
    const valorTotal = parseFloat(valor) + parseFloat(iva || 0);
    
    const result = await pool.query(
      `INSERT INTO faturas 
       (numero_fatura, fornecedor_id, valor, iva, valor_total, data_emissao, data_vencimento, 
        categoria, centro_custo, descricao, funcionario_id, estado) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) 
       RETURNING *`,
      [
        numeroFatura, fornecedorId, valor, iva || 0, valorTotal,
        dataEmissao || new Date(), dataVencimento,
        categoria, centroCusto, descricao, funcionarioId, 'pendente'
      ]
    );
    
    // Registrar histórico
    await pool.query(
      `INSERT INTO fatura_historico (fatura_id, utilizador_id, acao, detalhes) 
       VALUES ($1, $2, $3, $4)`,
      [result.rows[0].id, funcionarioId, 'CRIAR', JSON.stringify({ mensagem: 'Fatura criada' })]
    );
    
    res.json({ sucesso: true, fatura: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.put('/api/faturas/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { numeroFatura, fornecedorId, valor, iva, dataEmissao, dataVencimento, 
          categoria, centroCusto, descricao, utilizadorId } = req.body;
  
  try {
    // Buscar valores anteriores para histórico
    const anterior = await pool.query('SELECT * FROM faturas WHERE id = $1', [id]);
    if (anterior.rows.length === 0) {
      return res.status(404).json({ erro: 'Fatura nao encontrada' });
    }
    
    const valorTotal = parseFloat(valor) + parseFloat(iva || 0);
    
    const result = await pool.query(
      `UPDATE faturas SET 
       numero_fatura = $1, fornecedor_id = $2, valor = $3, iva = $4, valor_total = $5,
       data_emissao = $6, data_vencimento = $7, categoria = $8, centro_custo = $9, 
       descricao = $10, updated_at = NOW() 
       WHERE id = $11 RETURNING *`,
      [numeroFatura, fornecedorId, valor, iva || 0, valorTotal, 
       dataEmissao, dataVencimento, categoria, centroCusto, descricao, id]
    );
    
    // Registrar histórico
    const camposAlterados = [];
    const antigo = anterior.rows[0];
    if (antigo.numero_fatura !== numeroFatura) camposAlterados.push('numero_fatura');
    if (parseFloat(antigo.valor) !== parseFloat(valor)) camposAlterados.push('valor');
    if (antigo.data_vencimento !== dataVencimento) camposAlterados.push('data_vencimento');
    
    if (camposAlterados.length > 0) {
      await pool.query(
        `INSERT INTO fatura_historico (fatura_id, utilizador_id, acao, detalhes) 
         VALUES ($1, $2, $3, $4)`,
        [id, utilizadorId, 'EDITAR', JSON.stringify({ campos: camposAlterados })]
      );
    }
    
    res.json({ sucesso: true, fatura: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.delete('/api/faturas/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  
  try {
    await pool.query('DELETE FROM notas_credito_utilizacao WHERE fatura_id = $1', [id]);
    await pool.query('DELETE FROM pagamentos WHERE fatura_id = $1', [id]);
    await pool.query('DELETE FROM fatura_comentarios WHERE fatura_id = $1', [id]);
    await pool.query('DELETE FROM fatura_historico WHERE fatura_id = $1', [id]);
    await pool.query('DELETE FROM fatura_anexos WHERE fatura_id = $1', [id]);
    await pool.query('DELETE FROM faturas WHERE id = $1', [id]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Verificar duplicados
app.get('/api/faturas/verificar/:fornecedorId/:numero', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { fornecedorId, numero } = req.params;
  
  try {
    const result = await pool.query(
      'SELECT id FROM faturas WHERE fornecedor_id = $1 AND LOWER(numero_fatura) = LOWER($2)',
      [fornecedorId, numero]
    );
    
    res.json({ existe: result.rows.length > 0, faturaId: result.rows[0]?.id });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Comentários na fatura
app.post('/api/faturas/:id/comentarios', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { utilizadorId, comentario } = req.body;
  
  try {
    const result = await pool.query(
      `INSERT INTO fatura_comentarios (fatura_id, utilizador_id, comentario) 
       VALUES ($1, $2, $3) RETURNING *`,
      [id, utilizadorId, comentario]
    );
    
    // Registrar histórico
    await pool.query(
      `INSERT INTO fatura_historico (fatura_id, utilizador_id, acao, detalhes) 
       VALUES ($1, $2, $3, $4)`,
      [id, utilizadorId, 'COMENTAR', JSON.stringify({ comentario: comentario.substring(0, 50) })]
    );
    
    res.json({ sucesso: true, comentario: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Upload de PDF da fatura
app.post('/api/faturas/:id/upload-pdf', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { pdfBase64, nomeFicheiro } = req.body;
  
  try {
    const faturaDir = path.join(UPLOADS_FATURAS, id);
    if (!fs.existsSync(faturaDir)) {
      fs.mkdirSync(faturaDir, { recursive: true });
    }
    
    const caminho = path.join(faturaDir, nomeFicheiro || 'fatura.pdf');
    const buffer = Buffer.from(pdfBase64, 'base64');
    fs.writeFileSync(caminho, buffer);
    
    // Atualizar fatura com caminho do PDF
    await pool.query(
      'UPDATE faturas SET pdf_path = $1, updated_at = NOW() WHERE id = $2',
      [caminho, id]
    );
    
    res.json({ sucesso: true, caminho });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Upload de anexo
app.post('/api/faturas/:id/anexos', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { ficheiroBase64, nomeFicheiro, tipo, descricao } = req.body;
  
  try {
    const faturaDir = path.join(UPLOADS_FATURAS, id, 'anexos');
    if (!fs.existsSync(faturaDir)) {
      fs.mkdirSync(faturaDir, { recursive: true });
    }
    
    const caminho = path.join(faturaDir, nomeFicheiro);
    const buffer = Buffer.from(ficheiroBase64, 'base64');
    fs.writeFileSync(caminho, buffer);
    
    const result = await pool.query(
      `INSERT INTO fatura_anexos (fatura_id, nome_ficheiro, caminho, tipo, tamanho, descricao) 
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [id, nomeFicheiro, caminho, tipo, buffer.length, descricao]
    );
    
    res.json({ sucesso: true, anexo: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// OCR - Simulação de leitura automática
app.post('/api/faturas/ocr', async (req, res) => {
  const { pdfBase64 } = req.body;
  
  // Simulação de OCR - em produção, usaria uma biblioteca como Tesseract.js
  // ou um serviço de OCR como Google Vision API
  
  // Extrair texto simulado do PDF
  const textoExtraido = simularOCR(pdfBase64);
  
  // Extrair dados usando regex
  const numeroFatura = extrairNumeroFatura(textoExtraido);
  const valor = extrairValor(textoExtraido);
  const data = extrairData(textoExtraido);
  const fornecedor = extrairFornecedor(textoExtraido);
  const nif = extrairNIF(textoExtraido);
  
  res.json({
    sucesso: true,
    dados: {
      numeroFatura,
      valor,
      data,
      fornecedor,
      nif,
      textoCompleto: textoExtraido.substring(0, 500),
    },
    confianca: {
      numeroFatura: numeroFatura ? 0.85 : 0,
      valor: valor ? 0.90 : 0,
      data: data ? 0.80 : 0,
      fornecedor: fornecedor ? 0.75 : 0,
    }
  });
});

function simularOCR(pdfBase64) {
  // Simulação - em produção, converter PDF para imagem e aplicar OCR
  return `
    FATURA/INVOICE Nº FT 2024/1234
    Data: 15/03/2024
    
    Fornecedor: ABC Materiais, Lda
    NIF: 123456789
    
    Total: 1.234,56 €
    IVA: 23%
  `;
}

function extrairNumeroFatura(texto) {
  const match = texto.match(/(?:FATURA|INVOICE|FT)\s*[Nº]?\s*[:.]?\s*([A-Z0-9\/\-]+)/i);
  return match ? match[1].trim() : null;
}

function extrairValor(texto) {
  const match = texto.match(/Total[:.]?\s*(\d+[.,]?\d*)\s*€/i);
  return match ? parseFloat(match[1].replace(',', '.')) : null;
}

function extrairData(texto) {
  const match = texto.match(/(\d{2})[\/\-.](\d{2})[\/\-.](\d{4})/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}

function extrairFornecedor(texto) {
  const match = texto.match(/Fornecedor[:.]?\s*(.+?)(?:\n|NIF)/i);
  return match ? match[1].trim() : null;
}

function extrairNIF(texto) {
  const match = texto.match(/NIF[:.]?\s*(\d{9})/i);
  return match ? match[1] : null;
}

// ==================== PAGAMENTOS ====================

app.get('/api/pagamentos', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { faturaId, mes, ano } = req.query;
  
  try {
    let query = `
      SELECT p.*, f.numero_fatura, fn.nome as fornecedor_nome
      FROM pagamentos p
      JOIN faturas f ON p.fatura_id = f.id
      JOIN fornecedores fn ON f.fornecedor_id = fn.id
      WHERE 1=1
    `;
    const params = [];
    
    if (faturaId) {
      query += ` AND p.fatura_id = $${params.length + 1}`;
      params.push(faturaId);
    }
    
    if (mes !== undefined && ano) {
      query += ` AND EXTRACT(MONTH FROM p.data_pagamento) = $${params.length + 1}`;
      params.push(parseInt(mes) + 1);
      query += ` AND EXTRACT(YEAR FROM p.data_pagamento) = $${params.length + 1}`;
      params.push(parseInt(ano));
    }
    
    query += ` ORDER BY p.data_pagamento DESC`;
    
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/pagamentos', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { faturaId, valor, metodoPagamento, referencia, observacao, funcionarioId, comprovativoBase64, nomeComprovativo } = req.body;
  
  try {
    let comprovativoPath = null;
    
    // Guardar comprovativo se fornecido
    if (comprovativoBase64 && nomeComprovativo) {
      const pagamentoDir = path.join(UPLOADS_PAGAMENTOS, faturaId);
      if (!fs.existsSync(pagamentoDir)) {
        fs.mkdirSync(pagamentoDir, { recursive: true });
      }
      comprovativoPath = path.join(pagamentoDir, nomeComprovativo);
      fs.writeFileSync(comprovativoPath, Buffer.from(comprovativoBase64, 'base64'));
    }
    
    const result = await pool.query(
      `INSERT INTO pagamentos (fatura_id, valor, metodo_pagamento, referencia, comprovativo_path, observacao, funcionario_id) 
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [faturaId, valor, metodoPagamento, referencia, comprovativoPath, observacao, funcionarioId]
    );
    
    // Atualizar estado da fatura
    await pool.query(
      `UPDATE faturas SET pago = TRUE, estado = 'pago', data_pagamento = CURRENT_DATE, 
       forma_pagamento = $1, updated_at = NOW() WHERE id = $2`,
      [metodoPagamento, faturaId]
    );
    
    res.json({ sucesso: true, pagamento: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/metodos-pagamento', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  try {
    const result = await pool.query('SELECT * FROM metodos_pagamento WHERE ativo = TRUE ORDER BY nome');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== AGENDA FINANCEIRA ====================

app.get('/api/agenda', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { mes, ano, fornecedorId } = req.query;
  
  try {
    let query = `
      SELECT a.*, f.numero_fatura, fn.nome as fornecedor_nome
      FROM agenda_financeira a
      LEFT JOIN faturas f ON a.fatura_id = f.id
      LEFT JOIN fornecedores fn ON a.fornecedor_id = fn.id
      WHERE 1=1
    `;
    const params = [];
    
    if (mes !== undefined && ano) {
      query += ` AND EXTRACT(MONTH FROM a.data) = $${params.length + 1}`;
      params.push(parseInt(mes) + 1);
      query += ` AND EXTRACT(YEAR FROM a.data) = $${params.length + 1}`;
      params.push(parseInt(ano));
    }
    
    if (fornecedorId) {
      query += ` AND a.fornecedor_id = $${params.length + 1}`;
      params.push(fornecedorId);
    }
    
    query += ` ORDER BY a.data`;
    
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/agenda', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { titulo, tipo, data, valor, faturaId, fornecedorId, descricao } = req.body;
  
  try {
    const result = await pool.query(
      `INSERT INTO agenda_financeira (titulo, tipo, data, valor, fatura_id, fornecedor_id, descricao) 
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [titulo, tipo, data, valor, faturaId, fornecedorId, descricao]
    );
    
    res.json({ sucesso: true, evento: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== NOTIFICACOES ====================

app.get('/api/notificacoes', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { utilizadorId, apenasNaoLidas } = req.query;
  
  try {
    let query = 'SELECT * FROM notificacoes WHERE utilizador_id = $1';
    const params = [utilizadorId];
    
    if (apenasNaoLidas === 'true') {
      query += ' AND lida = FALSE';
    }
    
    query += ' ORDER BY created_at DESC LIMIT 50';
    
    const result = await pool.query(query, params);
    
    // Contar não lidas
    const countResult = await pool.query(
      'SELECT COUNT(*) as total FROM notificacoes WHERE utilizador_id = $1 AND lida = FALSE',
      [utilizadorId]
    );
    
    res.json({
      notificacoes: result.rows,
      naoLidas: parseInt(countResult.rows[0].total),
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.put('/api/notificacoes/:id/lida', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  
  try {
    await pool.query(
      'UPDATE notificacoes SET lida = TRUE, data_leitura = NOW() WHERE id = $1',
      [id]
    );
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/notificacoes/marcar-todas-lidas', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { utilizadorId } = req.body;
  
  try {
    await pool.query(
      'UPDATE notificacoes SET lida = TRUE, data_leitura = NOW() WHERE utilizador_id = $1 AND lida = FALSE',
      [utilizadorId]
    );
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== RELATORIOS ====================

app.get('/api/relatorios/resumo', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { mes, ano } = req.query;
  
  try {
    const params = [parseInt(mes) + 1, parseInt(ano)];
    
    const [totalFaturas, faturasPagas, faturasPendentes, totalNotasCredito, 
           despesasPorCategoria, evolucaoMensal, topFornecedores] = await Promise.all([
      pool.query(
        `SELECT COALESCE(SUM(valor), 0) as total, COUNT(*) as count 
         FROM faturas WHERE EXTRACT(MONTH FROM data_emissao) = $1 AND EXTRACT(YEAR FROM data_emissao) = $2`,
        params
      ),
      pool.query(
        `SELECT COALESCE(SUM(valor), 0) as total, COUNT(*) as count 
         FROM faturas WHERE pago = TRUE AND EXTRACT(MONTH FROM data_emissao) = $1 AND EXTRACT(YEAR FROM data_emissao) = $2`,
        params
      ),
      pool.query(
        `SELECT COALESCE(SUM(valor), 0) as total, COUNT(*) as count 
         FROM faturas WHERE pago = FALSE AND EXTRACT(MONTH FROM data_emissao) = $1 AND EXTRACT(YEAR FROM data_emissao) = $2`,
        params
      ),
      pool.query(
        `SELECT COALESCE(SUM(valor), 0) as total, COUNT(*) as count 
         FROM notas_credito WHERE EXTRACT(MONTH FROM data) = $1 AND EXTRACT(YEAR FROM data) = $2`,
        params
      ),
      pool.query(
        `SELECT categoria, COUNT(*) as quantidade, SUM(valor) as total
         FROM faturas WHERE EXTRACT(MONTH FROM data_emissao) = $1 AND EXTRACT(YEAR FROM data_emissao) = $2
         GROUP BY categoria ORDER BY total DESC`,
        params
      ),
      pool.query(
        `SELECT EXTRACT(MONTH FROM data_emissao) as mes, SUM(valor) as total
         FROM faturas WHERE EXTRACT(YEAR FROM data_emissao) = $2
         GROUP BY EXTRACT(MONTH FROM data_emissao) ORDER BY mes`,
        params
      ),
      pool.query(
        `SELECT fn.nome, COUNT(*) as quantidade, SUM(f.valor) as total
         FROM faturas f JOIN fornecedores fn ON f.fornecedor_id = fn.id
         WHERE EXTRACT(MONTH FROM f.data_emissao) = $1 AND EXTRACT(YEAR FROM f.data_emissao) = $2
         GROUP BY fn.nome ORDER BY total DESC LIMIT 10`,
        params
      ),
    ]);
    
    res.json({
      periodo: { mes: parseInt(mes) + 1, ano: parseInt(ano) },
      faturas: {
        total: parseFloat(totalFaturas.rows[0].total),
        quantidade: parseInt(totalFaturas.rows[0].count),
        pagas: { valor: parseFloat(faturasPagas.rows[0].total), quantidade: parseInt(faturasPagas.rows[0].count) },
        pendentes: { valor: parseFloat(faturasPendentes.rows[0].total), quantidade: parseInt(faturasPendentes.rows[0].count) },
      },
      notasCredito: {
        total: parseFloat(totalNotasCredito.rows[0].total),
        quantidade: parseInt(totalNotasCredito.rows[0].count),
      },
      despesasPorCategoria: despesasPorCategoria.rows,
      evolucaoMensal: evolucaoMensal.rows,
      topFornecedores: topFornecedores.rows,
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/relatorios/evolucao-anual', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { ano } = req.query;
  
  try {
    const result = await pool.query(
      `SELECT EXTRACT(MONTH FROM data_emissao) as mes, 
              COUNT(*) as quantidade, 
              SUM(valor) as total,
              SUM(CASE WHEN pago THEN valor ELSE 0 END) as total_pago,
              SUM(CASE WHEN NOT pago THEN valor ELSE 0 END) as total_pendente
       FROM faturas WHERE EXTRACT(YEAR FROM data_emissao) = $1
       GROUP BY EXTRACT(MONTH FROM data_emissao) ORDER BY mes`,
      [parseInt(ano)]
    );
    
    res.json({ ano: parseInt(ano), dados: result.rows });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/relatorios/pagamentos', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { mes, ano } = req.query;
  
  try {
    const result = await pool.query(
      `SELECT p.metodo_pagamento, COUNT(*) as quantidade, SUM(p.valor) as total
       FROM pagamentos p
       WHERE EXTRACT(MONTH FROM p.data_pagamento) = $1 AND EXTRACT(YEAR FROM p.data_pagamento) = $2
       GROUP BY p.metodo_pagamento ORDER BY total DESC`,
      [parseInt(mes) + 1, parseInt(ano)]
    );
    
    res.json({ periodo: { mes: parseInt(mes) + 1, ano: parseInt(ano) }, dados: result.rows });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== IMPORTACAO/EXPORTACAO ====================

// Importar fornecedores de Excel (CSV)
app.post('/api/importar/fornecedores', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { dados } = req.body; // Array de objetos com nome, nif, morada, telefone, email, nib_iban
  
  try {
    await pool.query('BEGIN');
    
    const resultados = { sucesso: 0, erros: 0, detalhes: [] };
    
    for (const item of dados) {
      try {
        await pool.query(
          `INSERT INTO fornecedores (nome, nif, morada, telefone, email, nib_iban) 
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [item.nome, item.nif, item.morada, item.telefone, item.email, item.nib_iban]
        );
        resultados.sucesso++;
      } catch (err) {
        resultados.erros++;
        resultados.detalhes.push({ nome: item.nome, erro: err.message });
      }
    }
    
    await pool.query('COMMIT');
    res.json({ sucesso: true, resultados });
  } catch (err) {
    await pool.query('ROLLBACK');
    res.status(500).json({ erro: err.message });
  }
});

// Importar faturas de Excel (CSV)
app.post('/api/importar/faturas', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { dados } = req.body;
  
  try {
    await pool.query('BEGIN');
    
    const resultados = { sucesso: 0, erros: 0, detalhes: [] };
    
    for (const item of dados) {
      try {
        // Procurar ou criar fornecedor
        let fornecedorId = item.fornecedorId;
        if (!fornecedorId && item.fornecedorNome) {
          const fornResult = await pool.query(
            'SELECT id FROM fornecedores WHERE nome ILIKE $1 LIMIT 1',
            [item.fornecedorNome]
          );
          if (fornResult.rows.length > 0) {
            fornecedorId = fornResult.rows[0].id;
          } else {
            const novoForn = await pool.query(
              'INSERT INTO fornecedores (nome) VALUES ($1) RETURNING id',
              [item.fornecedorNome]
            );
            fornecedorId = novoForn.rows[0].id;
          }
        }
        
        const valorTotal = parseFloat(item.valor) + parseFloat(item.iva || 0);
        
        await pool.query(
          `INSERT INTO faturas (numero_fatura, fornecedor_id, valor, iva, valor_total, 
           data_emissao, data_vencimento, categoria, descricao) 
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            item.numeroFatura, fornecedorId, item.valor, item.iva || 0, valorTotal,
            item.dataEmissao, item.dataVencimento, item.categoria, item.descricao
          ]
        );
        resultados.sucesso++;
      } catch (err) {
        resultados.erros++;
        resultados.detalhes.push({ numeroFatura: item.numeroFatura, erro: err.message });
      }
    }
    
    await pool.query('COMMIT');
    res.json({ sucesso: true, resultados });
  } catch (err) {
    await pool.query('ROLLBACK');
    res.status(500).json({ erro: err.message });
  }
});

// ==================== IA - CLASSIFICACAO ====================

app.post('/api/ia/classificar-despesa', async (req, res) => {
  const { descricao, fornecedor, valor } = req.body;
  
  // Simulação de classificação automática baseada em regras
  // Em produção, usaria um modelo de ML treinado
  
  const categoria = classificarDespesa(descricao, fornecedor, valor);
  
  res.json({
    sucesso: true,
    categoria: categoria.nome,
    confianca: categoria.confianca,
    sugestoes: categoria.alternativas,
  });
});

function classificarDespesa(descricao, fornecedor, valor) {
  const texto = `${descricao || ''} ${fornecedor || ''}`.toLowerCase();
  
  const regras = [
    { palavras: ['salário', 'salario', 'vencimento', 'ordenado'], categoria: 'Salários', peso: 1.0 },
    { palavras: ['renda', 'aluguer', 'aluguel'], categoria: 'Aluguer', peso: 1.0 },
    { palavras: ['eletricidade', 'água', 'agua', 'gás', 'gas', 'telefone', 'internet'], categoria: 'Serviços', peso: 0.9 },
    { palavras: ['papel', 'toner', 'escritório', 'escritorio'], categoria: 'Material de Escritório', peso: 0.85 },
    { palavras: ['computador', 'impressora', 'monitor', 'teclado'], categoria: 'Equipamentos', peso: 0.85 },
    { palavras: ['publicidade', 'marketing', 'anúncio', 'anuncio'], categoria: 'Marketing', peso: 0.9 },
    { palavras: ['transporte', 'táxi', 'taxi', 'combustível', 'combustivel'], categoria: 'Transporte', peso: 0.8 },
  ];
  
  for (const regra of regras) {
    if (regra.palavras.some(p => texto.includes(p))) {
      return {
        nome: regra.categoria,
        confianca: regra.peso,
        alternativas: regras.filter(r => r !== regra).slice(0, 2).map(r => r.categoria),
      };
    }
  }
  
  return {
    nome: 'Outros',
    confianca: 0.5,
    alternativas: ['Fornecedores', 'Serviços'],
  };
}

// Assistente Financeiro
app.post('/api/ia/assistente', async (req, res) => {
  const { pergunta, contexto } = req.body;
  
  // Simulação de assistente IA
  // Em produção, integraria com OpenAI, Claude ou similar
  
  const resposta = gerarRespostaAssistente(pergunta, contexto);
  
  res.json({
    sucesso: true,
    resposta,
    sugestoes: gerarSugestoes(contexto),
  });
});

function gerarRespostaAssistente(pergunta, contexto) {
  const p = pergunta.toLowerCase();
  
  if (p.includes('fatura') && p.includes('vencer')) {
    return 'Posso ajudá-lo a identificar faturas próximas do vencimento. Aceda à Agenda Financeira para ver todos os pagamentos futuros.';
  }
  if (p.includes('despesa') || p.includes('gasto')) {
    return 'Para analisar as suas despesas, consulte o Dashboard Financeiro ou os Relatórios por Categoria.';
  }
  if (p.includes('fornecedor')) {
    return 'Pode consultar o ranking de fornecedores na secção de Fornecedores para ver os maiores gastos.';
  }
  if (p.includes('backup')) {
    return 'Os backups são realizados automaticamente. Pode verificar o estado em Configurações > Backup.';
  }
  
  return 'Posso ajudá-lo com questões sobre faturas, fornecedores, pagamentos e relatórios. O que precisa?';
}

function gerarSugestoes(contexto) {
  return [
    'Quais as faturas a vencer este mês?',
    'Qual o total de despesas do mês passado?',
    'Como exportar relatórios?',
    'Como adicionar um novo fornecedor?',
  ];
}

// ==================== LICENCAS ====================

app.get('/api/licenca/status', (req, res) => {
  res.json(getLicencaStatus());
});

app.post('/api/licenca/gerar', (req, res) => {
  const { tipo } = req.body;
  
  if (!LICENCAS_CONFIG[tipo]) {
    return res.status(400).json({ erro: 'Tipo de licenca invalido' });
  }
  
  const novaLicenca = criarLicenca(tipo);
  guardarLicenca(novaLicenca);
  
  res.json({
    sucesso: true,
    mensagem: `Licenca ${novaLicenca.nome} gerada com sucesso!`,
    licenca: {
      codigo: novaLicenca.codigo,
      tipo: novaLicenca.tipo,
      nome: novaLicenca.nome,
      dataExpiracao: novaLicenca.dataExpiracao,
    },
  });
});

// ==================== AUDITORIA ====================

app.get('/api/auditoria', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { utilizadorId, entidade, limite = 100 } = req.query;
  
  try {
    let query = `
      SELECT a.*, u.nome as utilizador_nome 
      FROM auditoria a 
      LEFT JOIN utilizadores u ON a.utilizador_id = u.id
      WHERE 1=1
    `;
    const params = [];
    
    if (utilizadorId) {
      query += ` AND a.utilizador_id = $${params.length + 1}`;
      params.push(utilizadorId);
    }
    
    if (entidade) {
      query += ` AND a.entidade = $${params.length + 1}`;
      params.push(entidade);
    }
    
    query += ` ORDER BY a.created_at DESC LIMIT $${params.length + 1}`;
    params.push(parseInt(limite));
    
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== INICIAR SERVIDOR ====================

async function iniciarServidor() {
  await testConnection();
  
  if (dbConnected) {
    await inicializarTabelas();
    console.log('✅ Base de dados inicializada');
    agendarBackups();
  } else {
    console.warn('⚠️ Base de dados nao conectada - algumas funcionalidades estarao indisponiveis');
  }
  
  app.listen(PORT, () => {
    console.log(`🚀 Servidor Meu Super Pro v3.0 rodando na porta ${PORT}`);
    console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
  });
}

iniciarServidor();
