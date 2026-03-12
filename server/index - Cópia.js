/**
 * Meu Super Pro - Backend Server
 * Express + PostgreSQL + WebAuthn + Certificados Digitais
 * 
 * VERSAO CORRIGIDA - Inclui banco_horas e notas_credito_utilizacao no backup/export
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
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, '../dist')));

// ==================== CONFIGURACAO ====================
const CONFIG_DIR = path.join(__dirname, '../config');
const BACKUP_DIR_DEFAULT = path.join(__dirname, '../backups');
const CERTIFICADOS_DIR = path.join(__dirname, '../certificados');

if (!fs.existsSync(CONFIG_DIR)) fs.mkdirSync(CONFIG_DIR, { recursive: true });
if (!fs.existsSync(CERTIFICADOS_DIR)) fs.mkdirSync(CERTIFICADOS_DIR, { recursive: true });

// ==================== SISTEMA DE LICENCAS ====================
const LICENCAS_CONFIG = {
  teste: { nome: 'Teste', dias: 30, modulos: ['faturas', 'pagamentos'] },
  basico: { nome: 'Basico', dias: 90, modulos: ['faturas', 'pagamentos', 'notas-credito'] },
  intermedio: { nome: 'Intermedio', dias: 180, modulos: ['faturas', 'pagamentos', 'notas-credito', 'fornecedores'] },
  pro: { nome: 'PRO', dias: 365, modulos: ['faturas', 'pagamentos', 'notas-credito', 'fornecedores', 'relatorios', 'banco-horas'] },
};

const licencaPath = path.join(CONFIG_DIR, 'licenca.json');
let licencaAtual = null;

// Carregar licenca existente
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

// Guardar licenca
function guardarLicenca(licenca) {
  fs.writeFileSync(licencaPath, JSON.stringify(licenca, null, 2));
  licencaAtual = licenca;
}

// Gerar codigo de licenca aleatorio (formato: MSP-XXXXX-XXXXX-XXXXX)
function gerarCodigoLicenca() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const segmento = () => Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `MSP-${segmento()}-${segmento()}-${segmento()}`;
}

// Criar nova licenca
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

// Validar licenca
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

// Verificar se modulo e permitido
function moduloPermitido(modulo, licenca) {
  if (!licenca) return false;
  const modulos = licenca.modulos || LICENCAS_CONFIG[licenca.tipo]?.modulos || [];
  return modulos.includes(modulo);
}

// Obter estado da licenca para o frontend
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

// Carregar licenca ao iniciar
carregarLicenca();

// Configuracao da app
const appConfigPath = path.join(CONFIG_DIR, 'app-config.json');
let appConfig = {
  backup_pasta: BACKUP_DIR_DEFAULT,
  primeira_execucao: true,
};

if (fs.existsSync(appConfigPath)) {
  try {
    appConfig = { ...appConfig, ...JSON.parse(fs.readFileSync(appConfigPath, 'utf8')) };
  } catch (e) {}
}

function salvarAppConfig() {
  fs.writeFileSync(appConfigPath, JSON.stringify(appConfig, null, 2));
}

// Configuracao do PostgreSQL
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
    console.log('✅ Configuracao do PostgreSQL carregada');
  } catch (e) {
    console.warn('⚠️ Erro ao carregar configuracao:', e.message);
  }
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

// ==================== BACKUP ====================
const BACKUP_DIR = appConfig.backup_pasta || BACKUP_DIR_DEFAULT;
if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

let backupStatus = {
  ultimoBackup: null,
  proximoBackup: null,
  backupPendente: false,
  pastaBackup: BACKUP_DIR,
};

const backupStatusPath = path.join(CONFIG_DIR, 'backup-status.json');
if (fs.existsSync(backupStatusPath)) {
  try {
    backupStatus = { ...backupStatus, ...JSON.parse(fs.readFileSync(backupStatusPath, 'utf8')) };
  } catch (e) {}
}

function salvarBackupStatus() {
  fs.writeFileSync(backupStatusPath, JSON.stringify(backupStatus, null, 2));
}

function verificarBackupNecessario() {
  if (!backupStatus.ultimoBackup) return true;
  const ultimo = new Date(backupStatus.ultimoBackup);
  const agora = new Date();
  const diffDias = Math.floor((agora.getTime() - ultimo.getTime()) / (1000 * 60 * 60 * 24));
  return diffDias >= 3;
}

async function realizarBackupAutomatico() {
  if (!dbConnected) return { sucesso: false, erro: 'Base de dados nao conectada' };
  
  const pastaBackup = backupStatus.pastaBackup || BACKUP_DIR;
  if (!fs.existsSync(pastaBackup)) {
    fs.mkdirSync(pastaBackup, { recursive: true });
  }
  
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const nomeFicheiro = `backup-auto-${timestamp}.json`;
    const caminho = path.join(pastaBackup, nomeFicheiro);
    
    const [utilizadores, fornecedores, faturas, notasCredito, funcionarios, bancoHoras, notasCreditoUtilizacao] = await Promise.all([
      pool.query('SELECT * FROM utilizadores'),
      pool.query('SELECT * FROM fornecedores'),
      pool.query('SELECT * FROM faturas'),
      pool.query('SELECT * FROM notas_credito'),
      pool.query('SELECT * FROM funcionarios'),
      pool.query('SELECT * FROM banco_horas'),
      pool.query('SELECT * FROM notas_credito_utilizacao'),
    ]);
    
    const backup = {
      versao: '3.0',
      data: new Date().toISOString(),
      tipo: 'automatico',
      dados: {
        utilizadores: utilizadores.rows,
        fornecedores: fornecedores.rows,
        faturas: faturas.rows,
        notasCredito: notasCredito.rows,
        funcionarios: funcionarios.rows,
        bancoHoras: bancoHoras.rows,
        notasCreditoUtilizacao: notasCreditoUtilizacao.rows,
      },
    };
    
    fs.writeFileSync(caminho, JSON.stringify(backup, null, 2));
    
    backupStatus.ultimoBackup = new Date().toISOString();
    backupStatus.proximoBackup = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    backupStatus.backupPendente = false;
    salvarBackupStatus();
    
    console.log('✅ Backup automatico realizado:', nomeFicheiro);
    return { sucesso: true, ficheiro: nomeFicheiro };
  } catch (err) {
    console.error('❌ Erro no backup automatico:', err);
    return { sucesso: false, erro: err.message };
  }
}

// Verificar backup a cada hora
setInterval(async () => {
  if (verificarBackupNecessario()) {
    backupStatus.backupPendente = true;
    salvarBackupStatus();
  }
}, 60 * 60 * 1000);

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
  });
});

app.post('/api/config/primeira-execucao', async (req, res) => {
  const { host, port, database, user, password, adminNome, adminPassword } = req.body;
  
  // Testar conexao
  const testPool = new Pool({
    host, port: parseInt(port), database: 'postgres', user, password,
    connectionTimeoutMillis: 5000,
  });
  
  try {
    const client = await testPool.connect();
    
    // Criar base de dados se nao existir
    const dbCheck = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
    if (dbCheck.rows.length === 0) {
      await client.query(`CREATE DATABASE "${database}"`);
    }
    await client.end();
    
    // Guardar configuracao
    dbConfig = { host, port: parseInt(port), database, user, password };
    fs.writeFileSync(configPath, JSON.stringify(dbConfig, null, 2));
    
    // Reiniciar pool
    if (pool) { await pool.end(); pool = null; }
    await testConnection();
    
    // Criar tabelas
    await inicializarTabelas();
    
    // Criar admin
    const adminHash = await bcrypt.hash(adminPassword, 10);
    await pool.query(
      'INSERT INTO utilizadores (id, nome, is_admin, password_hash) VALUES ($1, $2, TRUE, $3) ON CONFLICT (id) DO UPDATE SET password_hash = $3',
      ['00000000-0000-0000-0000-000000000000', adminNome, adminHash]
    );
    
    // Marcar primeira execucao como concluida
    appConfig.primeira_execucao = false;
    salvarAppConfig();
    
    res.json({ sucesso: true, mensagem: 'Configuracao inicial concluida' });
  } catch (err) {
    await testPool.end();
    res.status(400).json({ erro: err.message });
  }
});

// ==================== CORRECAO CONSTRAINT BANCO DE HORAS ====================
// Funcao para corrigir a constraint de horas na tabela existente
async function corrigirConstraintBancoHoras() {
  try {
    // Verificar se a tabela existe
    const tabelaExiste = await pool.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_name = 'banco_horas'
      )
    `);
    
    if (!tabelaExiste.rows[0].exists) {
      console.log('ℹ️ Tabela banco_horas ainda nao existe, constraint sera criada na inicializacao');
      return;
    }
    
    // Verificar se a constraint antiga existe (horas <= 23)
    const constraintExiste = await pool.query(`
      SELECT conname, pg_get_constraintdef(oid) as def
      FROM pg_constraint 
      WHERE conrelid = 'banco_horas'::regclass 
      AND conname LIKE '%horas%'
    `);
    
    for (const row of constraintExiste.rows) {
      console.log(`🔍 Constraint encontrada: ${row.conname} = ${row.def}`);
      
      // Se a constraint tem limite de 23, remover e recriar com 100
      if (row.def.includes('23')) {
        console.log('⚠️ Constraint antiga (<= 23) detectada, a corrigir...');
        
        // Remover constraint antiga
        await pool.query(`ALTER TABLE banco_horas DROP CONSTRAINT IF EXISTS ${row.conname}`);
        
        // Adicionar nova constraint com limite de 100
        await pool.query(`ALTER TABLE banco_horas ADD CONSTRAINT banco_horas_horas_check CHECK (horas >= 0 AND horas <= 100)`);
        
        console.log('✅ Constraint corrigida! Agora permite ate 100 horas.');
      }
    }
    
    // Se nao existe nenhuma constraint de horas, adicionar
    if (constraintExiste.rows.length === 0) {
      console.log('⚠️ Nenhuma constraint de horas encontrada, a adicionar...');
      await pool.query(`ALTER TABLE banco_horas ADD CONSTRAINT banco_horas_horas_check CHECK (horas >= 0 AND horas <= 100)`);
      console.log('✅ Constraint adicionada! Permite ate 100 horas.');
    }
    
  } catch (err) {
    console.error('❌ Erro ao corrigir constraint:', err.message);
  }
}

async function inicializarTabelas() {
  await pool.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
  
  await pool.query(`
    CREATE TABLE IF NOT EXISTS utilizadores (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      nome VARCHAR(100) NOT NULL,
      email VARCHAR(100) UNIQUE,
      password_hash VARCHAR(255),
      is_admin BOOLEAN DEFAULT FALSE,
      webauthn_enabled BOOLEAN DEFAULT FALSE,
      webauthn_credential_id BYTEA,
      webauthn_public_key BYTEA,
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
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS faturas (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      numero_fatura VARCHAR(50) NOT NULL,
      fornecedor_id UUID REFERENCES fornecedores(id) ON DELETE CASCADE,
      valor DECIMAL(12,2) NOT NULL,
      data_emissao DATE DEFAULT CURRENT_DATE,
      data_vencimento DATE,
      pago BOOLEAN DEFAULT FALSE,
      forma_pagamento VARCHAR(50),
      data_pagamento DATE,
      funcionario_id UUID REFERENCES utilizadores(id),
      assinatura_digital TEXT,
      certificado_assinatura TEXT,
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
      created_at TIMESTAMP DEFAULT NOW()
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
      ativo BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW()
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

    CREATE INDEX IF NOT EXISTS idx_banco_horas_funcionario ON banco_horas(funcionario_id);
    CREATE INDEX IF NOT EXISTS idx_banco_horas_data ON banco_horas(data);

    CREATE TABLE IF NOT EXISTS auditoria (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      utilizador_id UUID REFERENCES utilizadores(id),
      acao VARCHAR(100) NOT NULL,
      detalhes JSONB,
      ip_address INET,
      user_agent TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_faturas_fornecedor ON faturas(fornecedor_id);
    CREATE INDEX IF NOT EXISTS idx_faturas_numero ON faturas(numero_fatura);
    CREATE INDEX IF NOT EXISTS idx_faturas_data ON faturas(data_emissao);
    CREATE INDEX IF NOT EXISTS idx_notas_credito_fornecedor ON notas_credito(fornecedor_id);
    CREATE INDEX IF NOT EXISTS idx_notas_credito_numero ON notas_credito(numero_nota);
    CREATE INDEX IF NOT EXISTS idx_auditoria_utilizador ON auditoria(utilizador_id);
    CREATE INDEX IF NOT EXISTS idx_auditoria_data ON auditoria(created_at);
  `);
}

app.post('/api/db/init', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  try {
    await inicializarTabelas();
    res.json({ sucesso: true, mensagem: 'Tabelas inicializadas' });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Endpoint para corrigir constraint do banco de horas (permitir ate 100 horas)
app.post('/api/db/corrigir-banco-horas', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  try {
    await corrigirConstraintBancoHoras();
    res.json({ sucesso: true, mensagem: 'Constraint do banco de horas corrigida! Agora pode registar ate 100 horas.' });
  } catch (err) {
    res.status(500).json({ erro: err.message });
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
  const resultado = await realizarBackupAutomatico();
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

// ==================== CORRECAO BACKUP EXPORT ====================
// ESTA E A SECCAO CORRIGIDA - Agora inclui banco_horas e notas_credito_utilizacao
app.get('/api/backup/export', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  try {
    const [utilizadores, fornecedores, faturas, notasCredito, funcionarios, bancoHoras, notasCreditoUtilizacao] = await Promise.all([
      pool.query('SELECT * FROM utilizadores'),
      pool.query('SELECT * FROM fornecedores'),
      pool.query('SELECT * FROM faturas'),
      pool.query('SELECT * FROM notas_credito'),
      pool.query('SELECT * FROM funcionarios'),
      pool.query('SELECT * FROM banco_horas'),
      pool.query('SELECT * FROM notas_credito_utilizacao'),
    ]);
    
    const backup = {
      versao: '3.0',
      data: new Date().toISOString(),
      tipo: 'manual',
      dados: {
        utilizadores: utilizadores.rows,
        fornecedores: fornecedores.rows,
        faturas: faturas.rows,
        notasCredito: notasCredito.rows,
        funcionarios: funcionarios.rows,
        bancoHoras: bancoHoras.rows,
        notasCreditoUtilizacao: notasCreditoUtilizacao.rows,
      },
    };
    
    res.json(backup);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});
// ==================== FIM DA CORRECAO ====================

app.post('/api/backup/import', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { dados } = req.body;
  
  try {
    await pool.query('BEGIN');
    
    await pool.query('DELETE FROM notas_credito_utilizacao');
    await pool.query('DELETE FROM notas_credito');
    await pool.query('DELETE FROM banco_horas');
    await pool.query('DELETE FROM faturas');
    await pool.query('DELETE FROM fornecedores');
    await pool.query('DELETE FROM funcionarios');
    await pool.query('DELETE FROM auditoria');
    await pool.query('DELETE FROM utilizadores WHERE id != $1', ['00000000-0000-0000-0000-000000000000']);
    
    for (const u of dados.utilizadores) {
      if (u.id !== '00000000-0000-0000-0000-000000000000') {
        await pool.query(
          'INSERT INTO utilizadores (id, nome, email, password_hash, is_admin, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
          [u.id, u.nome, u.email, u.password_hash, u.is_admin, u.created_at]
        );
      }
    }
    
    for (const f of dados.fornecedores) {
      await pool.query(
        'INSERT INTO fornecedores (id, nome, nif, morada, telefone, email, nib_iban, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [f.id, f.nome, f.nif, f.morada, f.telefone, f.email, f.nib_iban, f.created_at]
      );
    }
    
    for (const f of dados.faturas) {
      await pool.query(
        'INSERT INTO faturas (id, numero_fatura, fornecedor_id, valor, data_emissao, data_vencimento, pago, forma_pagamento, data_pagamento, funcionario_id, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',
        [f.id, f.numero_fatura, f.fornecedor_id, f.valor, f.data_emissao, f.data_vencimento, f.pago, f.forma_pagamento, f.data_pagamento, f.funcionario_id, f.created_at]
      );
    }
    
    for (const nc of dados.notasCredito) {
      await pool.query(
        'INSERT INTO notas_credito (id, numero_nota, fornecedor_id, fatura_id, valor, valor_utilizado, data, utilizada, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [nc.id, nc.numero_nota, nc.fornecedor_id, nc.fatura_id, nc.valor, nc.valor_utilizado || 0, nc.data, nc.utilizada, nc.created_at]
      );
    }
    
    if (dados.funcionarios) {
      for (const f of dados.funcionarios) {
        await pool.query(
          'INSERT INTO funcionarios (id, nome, email, telefone, cargo, ativo, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
          [f.id, f.nome, f.email, f.telefone, f.cargo, f.ativo !== false, f.created_at]
        );
      }
    }
    
    // Restaurar banco de horas
    if (dados.bancoHoras) {
      for (const bh of dados.bancoHoras) {
        await pool.query(
          'INSERT INTO banco_horas (id, funcionario_id, funcionario_nome, data, tipo, horas, minutos, total_minutos, observacao, saldo_minutos, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',
          [bh.id, bh.funcionario_id, bh.funcionario_nome, bh.data, bh.tipo, bh.horas, bh.minutos, bh.total_minutos, bh.observacao, bh.saldo_minutos, bh.created_at]
        );
      }
    }
    
    // Restaurar utilizacao de notas de credito
    if (dados.notasCreditoUtilizacao) {
      for (const ncu of dados.notasCreditoUtilizacao) {
        await pool.query(
          'INSERT INTO notas_credito_utilizacao (id, nota_credito_id, fatura_id, valor_utilizado, data_utilizacao, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
          [ncu.id, ncu.nota_credito_id, ncu.fatura_id, ncu.valor_utilizado, ncu.data_utilizacao, ncu.created_at]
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

// Importar backup HTML (de outro programa)
app.post('/api/backup/import-html', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { htmlContent } = req.body;
  
  try {
    const dadosExtraidos = {
      funcionarios: [],
      fornecedores: [],
      faturas: [],
      notasCredito: [],
    };
    
    const jsonMatch = htmlContent.match(/<script id="dadosBackup" type="application\/json">(.*?)<\/script>/s);
    if (jsonMatch) {
      const dados = JSON.parse(jsonMatch[1]);
      
      if (dados.funcionarios) {
        dadosExtraidos.funcionarios = dados.funcionarios.map(f => ({
          id: f.id || uuidv4(),
          nome: f.nome,
          email: f.email || '',
          telefone: f.telefone || '',
          cargo: f.cargo || '',
          ativo: true,
        }));
      }
      
      if (dados.fornecedores) {
        dadosExtraidos.fornecedores = dados.fornecedores.map(f => ({
          id: f.id || uuidv4(),
          nome: f.nome,
          nif: f.nif || '',
          morada: f.morada || '',
          telefone: f.telefone || '',
          email: f.email || '',
          nib_iban: f.nib_iban || '',
        }));
      }
      
      if (dados.faturas) {
        dadosExtraidos.faturas = dados.faturas.map(f => ({
          id: f.id || uuidv4(),
          numero_fatura: f.numeroFatura || f.numero_fatura,
          fornecedor_id: f.fornecedorId || f.fornecedor_id,
          fornecedor_nome: f.fornecedorNome || f.fornecedor_nome,
          valor: parseFloat(f.valor) || 0,
          data_emissao: f.data ? f.data.split('T')[0] : (f.data_emissao || new Date().toISOString().split('T')[0]),
          data_vencimento: f.dataVencimento ? f.dataVencimento.split('T')[0] : f.data_vencimento,
          pago: f.pago || false,
          forma_pagamento: f.formaPagamento || f.forma_pagamento || '',
        }));
      }
      
      if (dados.notasCredito) {
        dadosExtraidos.notasCredito = dados.notasCredito.map(nc => ({
          id: nc.id || uuidv4(),
          numero_nota: nc.numeroNota || nc.numero_nota,
          fornecedor_id: nc.fornecedorId || nc.fornecedor_id,
          fornecedor_nome: nc.fornecedorNome || nc.fornecedor_nome,
          valor: parseFloat(nc.valor) || 0,
          data: nc.data ? nc.data.split('T')[0] : new Date().toISOString().split('T')[0],
          utilizada: nc.utilizada || false,
        }));
      }
    }
    
    res.json({ 
      sucesso: true, 
      mensagem: 'Dados extraidos do HTML',
      dados: dadosExtraidos,
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/backup/import-html-confirmar', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { dados } = req.body;
  
  try {
    await pool.query('BEGIN');
    
    const resultados = {
      funcionarios: 0,
      fornecedores: 0,
      faturas: 0,
      notasCredito: 0,
    };
    
    if (dados.fornecedores && dados.fornecedores.length > 0) {
      for (const f of dados.fornecedores) {
        const result = await pool.query(
          `INSERT INTO fornecedores (id, nome, nif, morada, telefone, email, nib_iban) 
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO UPDATE SET 
           nome = EXCLUDED.nome, nif = EXCLUDED.nif, morada = EXCLUDED.morada, 
           telefone = EXCLUDED.telefone, email = EXCLUDED.email, nib_iban = EXCLUDED.nib_iban
           RETURNING id`,
          [f.id || uuidv4(), f.nome, f.nif, f.morada, f.telefone, f.email, f.nib_iban]
        );
        if (result.rows.length > 0) resultados.fornecedores++;
      }
    }
    
    if (dados.funcionarios && dados.funcionarios.length > 0) {
      for (const f of dados.funcionarios) {
        const result = await pool.query(
          `INSERT INTO funcionarios (id, nome, email, telefone, cargo, ativo) 
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO UPDATE SET 
           nome = EXCLUDED.nome, email = EXCLUDED.email, telefone = EXCLUDED.telefone, cargo = EXCLUDED.cargo
           RETURNING id`,
          [f.id || uuidv4(), f.nome, f.email, f.telefone, f.cargo, f.ativo !== false]
        );
        if (result.rows.length > 0) resultados.funcionarios++;
      }
    }
    
    if (dados.faturas && dados.faturas.length > 0) {
      for (const f of dados.faturas) {
        const fornResult = await pool.query('SELECT id FROM fornecedores WHERE nome = $1', [f.fornecedor_nome]);
        const fornecedorId = fornResult.rows.length > 0 ? fornResult.rows[0].id : null;
        
        if (fornecedorId) {
          const result = await pool.query(
            `INSERT INTO faturas (id, numero_fatura, fornecedor_id, valor, data_emissao, data_vencimento, pago) 
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT DO NOTHING
             RETURNING id`,
            [f.id || uuidv4(), f.numero_fatura, fornecedorId, f.valor, f.data_emissao || new Date(), f.data_vencimento, false]
          );
          if (result.rows.length > 0) resultados.faturas++;
        }
      }
    }
    
    if (dados.notasCredito && dados.notasCredito.length > 0) {
      for (const nc of dados.notasCredito) {
        const fornResult = await pool.query('SELECT id FROM fornecedores WHERE nome = $1', [nc.fornecedor_nome]);
        const fornecedorId = fornResult.rows.length > 0 ? fornResult.rows[0].id : null;
        
        if (fornecedorId) {
          const result = await pool.query(
            `INSERT INTO notas_credito (id, numero_nota, fornecedor_id, valor, data, utilizada) 
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT DO NOTHING
             RETURNING id`,
            [nc.id || uuidv4(), nc.numero_nota, fornecedorId, nc.valor, nc.data || new Date(), false]
          );
          if (result.rows.length > 0) resultados.notasCredito++;
        }
      }
    }
    
    await pool.query('COMMIT');
    
    res.json({ 
      sucesso: true, 
      mensagem: `Importacao concluida! Fornecedores: ${resultados.fornecedores}, Funcionarios: ${resultados.funcionarios}, Faturas: ${resultados.faturas}, Notas de Credito: ${resultados.notasCredito}`,
      resultados,
    });
  } catch (err) {
    await pool.query('ROLLBACK');
    res.status(500).json({ erro: err.message });
  }
});

// ==================== WEBAUTHN ENDPOINTS ====================

app.post('/api/webauthn/register/begin', async (req, res) => {
  const { userId, userName } = req.body;
  
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: Buffer.from(userId),
    userName,
    attestationType: 'none',
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
      authenticatorAttachment: 'platform',
    },
  });
  
  webauthnChallenges.set(userId, options.challenge);
  res.json(options);
});

app.post('/api/webauthn/register/finish', async (req, res) => {
  const { userId, response } = req.body;
  
  const expectedChallenge = webauthnChallenges.get(userId);
  if (!expectedChallenge) {
    return res.status(400).json({ erro: 'Challenge nao encontrado' });
  }
  
  try {
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    });
    
    if (verification.verified) {
      webauthnCredentials.set(userId, {
        credentialID: verification.registrationInfo?.credentialID,
        credentialPublicKey: verification.registrationInfo?.credentialPublicKey,
        counter: verification.registrationInfo?.counter,
      });
      webauthnChallenges.delete(userId);
      
      res.json({ sucesso: true, verified: true });
    } else {
      res.status(400).json({ erro: 'Verificacao falhou' });
    }
  } catch (err) {
    res.status(400).json({ erro: err.message });
  }
});

app.post('/api/webauthn/authenticate/begin', async (req, res) => {
  const { userId } = req.body;
  
  const credential = webauthnCredentials.get(userId);
  const allowCredentials = credential ? [{
    id: credential.credentialID,
    type: 'public-key',
  }] : [];
  
  const options = await generateAuthenticationOptions({
    rpID,
    allowCredentials,
    userVerification: 'preferred',
  });
  
  webauthnChallenges.set(userId, options.challenge);
  res.json(options);
});

app.post('/api/webauthn/authenticate/finish', async (req, res) => {
  const { userId, response } = req.body;
  
  const expectedChallenge = webauthnChallenges.get(userId);
  if (!expectedChallenge) {
    return res.status(400).json({ erro: 'Challenge nao encontrado' });
  }
  
  const credential = webauthnCredentials.get(userId);
  if (!credential) {
    return res.status(400).json({ erro: 'Credencial nao encontrada' });
  }
  
  try {
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      authenticator: credential,
    });
    
    if (verification.verified) {
      credential.counter = verification.authenticationInfo?.newCounter;
      webauthnChallenges.delete(userId);
      res.json({ sucesso: true, verified: true });
    } else {
      res.status(400).json({ erro: 'Verificacao falhou' });
    }
  } catch (err) {
    res.status(400).json({ erro: err.message });
  }
});

app.get('/api/webauthn/has-credential/:userId', (req, res) => {
  const { userId } = req.params;
  res.json({ hasCredential: webauthnCredentials.has(userId) });
});

// ==================== CERTIFICADOS ENDPOINTS ====================

app.get('/api/certificados', (req, res) => {
  try {
    const certificados = [];
    
    if (fs.existsSync(CERTIFICADOS_DIR)) {
      const files = fs.readdirSync(CERTIFICADOS_DIR);
      
      files.forEach(file => {
        if (file.endsWith('_cert.pem')) {
          const nome = file.replace('_cert.pem', '');
          const certPath = path.join(CERTIFICADOS_DIR, file);
          
          try {
            const certPem = fs.readFileSync(certPath, 'utf8');
            const cert = forge.pki.certificateFromPem(certPem);
            
            certificados.push({
              nome,
              subject: cert.subject.getField('CN')?.value || 'Desconhecido',
              issuer: cert.issuer.getField('CN')?.value || 'Desconhecido',
              validoDe: cert.validity.notBefore,
              validoAte: cert.validity.notAfter,
              arquivo: file,
            });
          } catch (e) {}
        }
      });
    }
    
    res.json(certificados);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/certificados/assinar', (req, res) => {
  const { dadosFatura, certificadoNome } = req.body;
  
  const certPath = path.join(CERTIFICADOS_DIR, `${certificadoNome}_cert.pem`);
  const keyPath = path.join(CERTIFICADOS_DIR, `${certificadoNome}_key.pem`);
  
  if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
    return res.status(404).json({ erro: 'Certificado nao encontrado' });
  }
  
  const resultado = assinarFatura(dadosFatura, certPath, keyPath);
  res.json(resultado);
});

app.post('/api/certificados/gerar-teste', (req, res) => {
  try {
    gerarCertificadoTeste();
    res.json({ sucesso: true, mensagem: 'Certificado de teste gerado' });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== UTILIZADORES ENDPOINTS ====================

app.post('/api/auth/login', async (req, res) => {
  const { nome, password } = req.body;
  
  if (!dbConnected) {
    return res.status(503).json({ erro: 'Base de dados nao conectada' });
  }
  
  try {
    const result = await pool.query('SELECT * FROM utilizadores WHERE nome = $1', [nome]);
    
    if (result.rows.length === 0) {
      return res.status(401).json({ erro: 'Utilizador nao encontrado' });
    }
    
    const user = result.rows[0];
    
    if (!user.password_hash) {
      return res.status(401).json({ erro: 'Este utilizador nao tem password definida. Contacte o administrador.' });
    }
    
    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ erro: 'Password incorreta' });
    }
    
    const statusLicenca = getLicencaStatus();
    if (!statusLicenca.valida && !user.is_admin) {
      return res.status(403).json({ 
        erro: 'LICENCA_EXPIRADA',
        mensagem: 'Licenca expirada. Contacte o suporte para mais informacoes.',
        suporte: {
          email: 'maike.lopes.7@gmail.com',
          telefone: '964689412'
        }
      });
    }
    
    await pool.query(
      'INSERT INTO auditoria (utilizador_id, acao, detalhes) VALUES ($1, $2, $3)',
      [user.id, 'LOGIN', JSON.stringify({ metodo: 'password', licencaValida: statusLicenca.valida })]
    );
    
    res.json({
      sucesso: true,
      utilizador: {
        id: user.id,
        nome: user.nome,
        isAdmin: user.is_admin,
        webauthnEnabled: user.webauthn_enabled,
      },
      licenca: statusLicenca,
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/auth/verificar-password', async (req, res) => {
  const { userId, password } = req.body;
  
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  try {
    const result = await pool.query('SELECT password_hash FROM utilizadores WHERE id = $1', [userId]);
    if (result.rows.length === 0) return res.status(404).json({ erro: 'Utilizador nao encontrado' });
    
    const validPassword = await bcrypt.compare(password, result.rows[0].password_hash);
    res.json({ valido: validPassword });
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

app.get('/api/utilizadores', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  try {
    const result = await pool.query('SELECT id, nome, email, is_admin, webauthn_enabled, created_at FROM utilizadores ORDER BY nome');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/utilizadores', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { nome, email, password, isAdmin } = req.body;
  
  try {
    const passwordHash = password ? await bcrypt.hash(password, 10) : null;
    
    const result = await pool.query(
      'INSERT INTO utilizadores (nome, email, password_hash, is_admin) VALUES ($1, $2, $3, $4) RETURNING id, nome, email, is_admin',
      [nome, email, passwordHash, isAdmin || false]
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
    await pool.query('DELETE FROM utilizadores WHERE id = $1', [id]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== FUNCIONARIOS ENDPOINTS ====================

app.get('/api/funcionarios', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  try {
    const result = await pool.query('SELECT * FROM funcionarios ORDER BY nome');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/funcionarios', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { nome, email, telefone, cargo } = req.body;
  
  try {
    const result = await pool.query(
      'INSERT INTO funcionarios (nome, email, telefone, cargo, ativo) VALUES ($1, $2, $3, $4, TRUE) RETURNING *',
      [nome, email, telefone, cargo]
    );
    
    res.json({ sucesso: true, funcionario: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.put('/api/funcionarios/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { nome, email, telefone, cargo, ativo } = req.body;
  
  try {
    const result = await pool.query(
      'UPDATE funcionarios SET nome = $1, email = $2, telefone = $3, cargo = $4, ativo = $5 WHERE id = $6 RETURNING *',
      [nome, email, telefone, cargo, ativo, id]
    );
    
    res.json({ sucesso: true, funcionario: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.delete('/api/funcionarios/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  
  try {
    await pool.query('DELETE FROM funcionarios WHERE id = $1', [id]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== BANCO DE HORAS ENDPOINTS ====================

app.get('/api/banco-horas', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { funcionarioId, mes, ano } = req.query;
  
  try {
    let query = 'SELECT * FROM banco_horas WHERE 1=1';
    const params = [];
    let paramCount = 0;
    
    if (funcionarioId) {
      paramCount++;
      query += ` AND funcionario_id = $${paramCount}`;
      params.push(funcionarioId);
    }
    
    if (mes !== undefined && ano) {
      paramCount++;
      query += ` AND EXTRACT(MONTH FROM data) = $${paramCount}`;
      params.push(parseInt(mes) + 1);
      
      paramCount++;
      query += ` AND EXTRACT(YEAR FROM data) = $${paramCount}`;
      params.push(parseInt(ano));
    }
    
    query += ' ORDER BY data DESC, created_at DESC';
    
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/banco-horas/saldo/:funcionarioId', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { funcionarioId } = req.params;
  
  try {
    const result = await pool.query(
      'SELECT COALESCE(SUM(total_minutos * CASE WHEN tipo = $1 THEN 1 ELSE -1 END), 0) as saldo_minutos FROM banco_horas WHERE funcionario_id = $2',
      ['entrada', funcionarioId]
    );
    
    const saldoMinutos = parseInt(result.rows[0].saldo_minutos) || 0;
    const horas = Math.floor(Math.abs(saldoMinutos) / 60);
    const minutos = Math.abs(saldoMinutos) % 60;
    const sinal = saldoMinutos < 0 ? '-' : '+';
    
    res.json({
      saldo_minutos: saldoMinutos,
      saldo_formatado: `${sinal}${horas}h ${minutos}m`,
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/banco-horas', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { funcionarioId, funcionarioNome, data, tipo, horas, minutos, observacao } = req.body;
  
  if (!funcionarioId || !tipo || horas === undefined || minutos === undefined) {
    return res.status(400).json({ erro: 'Campos obrigatorios em falta' });
  }
  
  if (!['entrada', 'saida'].includes(tipo)) {
    return res.status(400).json({ erro: 'Tipo deve ser "entrada" ou "saida"' });
  }
  
  const totalMinutos = (parseInt(horas) * 60) + parseInt(minutos);
  
  try {
    const saldoResult = await pool.query(
      'SELECT COALESCE(SUM(total_minutos * CASE WHEN tipo = $1 THEN 1 ELSE -1 END), 0) as saldo FROM banco_horas WHERE funcionario_id = $2',
      ['entrada', funcionarioId]
    );
    
    const saldoAtual = parseInt(saldoResult.rows[0].saldo) || 0;
    const novoSaldo = tipo === 'entrada' 
      ? saldoAtual + totalMinutos 
      : saldoAtual - totalMinutos;
    
    const result = await pool.query(
      `INSERT INTO banco_horas (funcionario_id, funcionario_nome, data, tipo, horas, minutos, total_minutos, observacao, saldo_minutos) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [funcionarioId, funcionarioNome, data || new Date(), tipo, horas, minutos, totalMinutos, observacao || '', novoSaldo]
    );
    
    res.json({ sucesso: true, registo: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.delete('/api/banco-horas/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  
  try {
    await pool.query('DELETE FROM banco_horas WHERE id = $1', [id]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/banco-horas/relatorio/funcionario/:funcionarioId', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { funcionarioId } = req.params;
  const { mes, ano } = req.query;
  
  try {
    const funcResult = await pool.query('SELECT nome FROM funcionarios WHERE id = $1', [funcionarioId]);
    const funcionarioNome = funcResult.rows[0]?.nome || 'Desconhecido';
    
    let query = `SELECT * FROM banco_horas 
                 WHERE funcionario_id = $1 
                 AND EXTRACT(MONTH FROM data) = $2 
                 AND EXTRACT(YEAR FROM data) = $3
                 ORDER BY data DESC, created_at DESC`;
    
    const result = await pool.query(query, [funcionarioId, parseInt(mes) + 1, parseInt(ano)]);
    
    const totalEntrada = result.rows
      .filter(r => r.tipo === 'entrada')
      .reduce((acc, r) => acc + parseInt(r.total_minutos), 0);
    
    const totalSaida = result.rows
      .filter(r => r.tipo === 'saida')
      .reduce((acc, r) => acc + parseInt(r.total_minutos), 0);
    
    const saldo = totalEntrada - totalSaida;
    
    res.json({
      funcionario: { id: funcionarioId, nome: funcionarioNome },
      periodo: { mes: parseInt(mes) + 1, ano: parseInt(ano) },
      registos: result.rows,
      resumo: {
        total_entrada_minutos: totalEntrada,
        total_saida_minutos: totalSaida,
        saldo_minutos: saldo,
        total_entrada_formatado: `${Math.floor(totalEntrada / 60)}h ${totalEntrada % 60}m`,
        total_saida_formatado: `${Math.floor(totalSaida / 60)}h ${totalSaida % 60}m`,
        saldo_formatado: `${saldo >= 0 ? '+' : '-'}${Math.floor(Math.abs(saldo) / 60)}h ${Math.abs(saldo) % 60}m`,
      },
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/banco-horas/relatorio/geral', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { mes, ano } = req.query;
  
  try {
    const funcionariosResult = await pool.query(
      `SELECT DISTINCT f.id, f.nome, f.cargo 
       FROM funcionarios f
       INNER JOIN banco_horas bh ON f.id = bh.funcionario_id
       WHERE EXTRACT(MONTH FROM bh.data) = $1 AND EXTRACT(YEAR FROM bh.data) = $2
       ORDER BY f.nome`,
      [parseInt(mes) + 1, parseInt(ano)]
    );
    
    const funcionarios = [];
    
    for (const func of funcionariosResult.rows) {
      const registosResult = await pool.query(
        `SELECT * FROM banco_horas 
         WHERE funcionario_id = $1 
         AND EXTRACT(MONTH FROM data) = $2 
         AND EXTRACT(YEAR FROM data) = $3
         ORDER BY data DESC`,
        [func.id, parseInt(mes) + 1, parseInt(ano)]
      );
      
      const totalEntrada = registosResult.rows
        .filter(r => r.tipo === 'entrada')
        .reduce((acc, r) => acc + parseInt(r.total_minutos), 0);
      
      const totalSaida = registosResult.rows
        .filter(r => r.tipo === 'saida')
        .reduce((acc, r) => acc + parseInt(r.total_minutos), 0);
      
      funcionarios.push({
        ...func,
        registos: registosResult.rows,
        total_entrada_minutos: totalEntrada,
        total_saida_minutos: totalSaida,
        saldo_minutos: totalEntrada - totalSaida,
      });
    }
    
    const totalEntradaGeral = funcionarios.reduce((acc, f) => acc + f.total_entrada_minutos, 0);
    const totalSaidaGeral = funcionarios.reduce((acc, f) => acc + f.total_saida_minutos, 0);
    
    res.json({
      periodo: { mes: parseInt(mes) + 1, ano: parseInt(ano) },
      funcionarios,
      resumo_geral: {
        total_funcionarios: funcionarios.length,
        total_entrada_minutos: totalEntradaGeral,
        total_saida_minutos: totalSaidaGeral,
        saldo_geral_minutos: totalEntradaGeral - totalSaidaGeral,
      },
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== FORNECEDORES ENDPOINTS ====================

app.get('/api/fornecedores', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  try {
    const result = await pool.query('SELECT * FROM fornecedores ORDER BY nome');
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
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/fornecedores', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { nome, nif, morada, telefone, email, nib_iban } = req.body;
  
  try {
    const result = await pool.query(
      'INSERT INTO fornecedores (nome, nif, morada, telefone, email, nib_iban) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
      [nome, nif, morada, telefone, email, nib_iban]
    );
    
    res.json({ sucesso: true, fornecedor: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/fornecedores/simplificado', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { nome } = req.body;
  
  if (!nome || !nome.trim()) {
    return res.status(400).json({ erro: 'Nome do fornecedor e obrigatorio' });
  }
  
  try {
    const result = await pool.query(
      'INSERT INTO fornecedores (nome, nif, morada, telefone, email, nib_iban) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
      [nome.trim(), null, null, null, null, null]
    );
    
    res.json({ sucesso: true, id: result.rows[0].id, fornecedor: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.put('/api/fornecedores/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { nome, nif, morada, telefone, email, nib_iban } = req.body;
  
  try {
    const result = await pool.query(
      'UPDATE fornecedores SET nome = $1, nif = $2, morada = $3, telefone = $4, email = $5, nib_iban = $6 WHERE id = $7 RETURNING *',
      [nome, nif, morada, telefone, email, nib_iban, id]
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

// ==================== FATURAS ENDPOINTS ====================

app.get('/api/faturas/verificar/:fornecedorId/:numero', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { fornecedorId, numero } = req.params;
  
  try {
    const result = await pool.query(
      'SELECT id FROM faturas WHERE fornecedor_id = $1 AND LOWER(numero_fatura) = LOWER($2)',
      [fornecedorId, numero]
    );
    
    res.json({ existe: result.rows.length > 0 });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/faturas', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { fornecedorId, mes, ano, estado } = req.query;
  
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
  
  if (estado === 'pagas') {
    query += ` AND f.pago = TRUE`;
  } else if (estado === 'pendentes') {
    query += ` AND f.pago = FALSE`;
  }
  
  query += ` ORDER BY f.data_emissao DESC`;
  
  try {
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/faturas', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const {
    numeroFatura,
    fornecedorId,
    valor,
    dataEmissao,
    dataVencimento,
    pago,
    formaPagamento,
    funcionarioId,
  } = req.body;
  
  try {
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
    
    const result = await pool.query(
      `INSERT INTO faturas 
       (numero_fatura, fornecedor_id, valor, data_emissao, data_vencimento, pago, forma_pagamento, data_pagamento, funcionario_id) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) 
       RETURNING *`,
      [
        numeroFatura,
        fornecedorId,
        valor,
        dataEmissao || new Date(),
        dataVencimento,
        pago || false,
        formaPagamento,
        pago ? new Date() : null,
        funcionarioId,
      ]
    );
    
    res.json({ sucesso: true, fatura: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/faturas/notas-credito-disponiveis/:fornecedorId', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { fornecedorId } = req.params;
  
  try {
    const result = await pool.query(
      `SELECT * FROM notas_credito 
       WHERE fornecedor_id = $1 AND utilizada = FALSE 
       ORDER BY data DESC`,
      [fornecedorId]
    );
    
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.put('/api/faturas/:id/pagar', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { formaPagamento, notasCreditoIds, valoresNotas } = req.body;
  
  console.log(`[PAGAR FATURA] Dados recebidos:`, {
    faturaId: id,
    formaPagamento,
    notasCreditoIds,
    valoresNotas
  });
  
  try {
    await pool.query('BEGIN');
    
    const faturaResult = await pool.query('SELECT valor, fornecedor_id FROM faturas WHERE id = $1', [id]);
    if (faturaResult.rows.length === 0) {
      await pool.query('ROLLBACK');
      return res.status(404).json({ erro: 'Fatura nao encontrada' });
    }
    
    const valorFatura = parseFloat(faturaResult.rows[0].valor);
    const fornecedorId = faturaResult.rows[0].fornecedor_id;
    
    const result = await pool.query(
      'UPDATE faturas SET pago = TRUE, forma_pagamento = $1, data_pagamento = CURRENT_DATE WHERE id = $2 RETURNING *',
      [formaPagamento, id]
    );
    
    let totalNotasUtilizadas = 0;
    let valorRestanteFatura = valorFatura;
    
    if (notasCreditoIds && notasCreditoIds.length > 0) {
      for (let i = 0; i < notasCreditoIds.length; i++) {
        const notaId = notasCreditoIds[i];
        const valorNota = valoresNotas && valoresNotas[i] ? parseFloat(valoresNotas[i]) : null;
        
        const notaResult = await pool.query('SELECT numero_nota, valor, valor_utilizado FROM notas_credito WHERE id = $1', [notaId]);
        if (notaResult.rows.length > 0) {
          const nota = notaResult.rows[0];
          const valorDisponivel = parseFloat(nota.valor) - parseFloat(nota.valor_utilizado || 0);
          
          let valorAUsar;
          if (valorNota !== null) {
            valorAUsar = valorNota;
          } else {
            valorAUsar = Math.min(valorDisponivel, valorRestanteFatura);
          }
          
          const novoValorUtilizado = parseFloat(nota.valor_utilizado || 0) + valorAUsar;
          valorRestanteFatura -= valorAUsar;
          
          console.log(`[NOTA CREDITO] Processando nota ${nota.numero_nota}:`, {
            notaId,
            valorNotaRecebido: valorNota,
            valorOriginal: nota.valor,
            valorUtilizadoAnterior: nota.valor_utilizado,
            valorDisponivel,
            valorAUsar,
            novoValorUtilizado,
            vaiCriarRestante: novoValorUtilizado < parseFloat(nota.valor)
          });
          
          await pool.query(
            'INSERT INTO notas_credito_utilizacao (nota_credito_id, fatura_id, valor_utilizado) VALUES ($1, $2, $3)',
            [notaId, id, valorAUsar]
          );
          
          totalNotasUtilizadas += valorAUsar;
          
          if (novoValorUtilizado < parseFloat(nota.valor)) {
            const valorRestante = parseFloat(nota.valor) - novoValorUtilizado;
            const numeroNotaOriginal = nota.numero_nota;
            
            console.log(`[NOTA CREDITO] Criando nota restante para ${numeroNotaOriginal}:`, {
              valorOriginal: nota.valor,
              novoValorUtilizado,
              valorRestante,
              fornecedorId
            });
            
            await pool.query(
              'UPDATE notas_credito SET valor = $1, valor_utilizado = $2 WHERE id = $3',
              [novoValorUtilizado, novoValorUtilizado, notaId]
            );
            
            const novaNotaResult = await pool.query(
              'INSERT INTO notas_credito (numero_nota, fornecedor_id, valor, valor_utilizado, data, utilizada) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
              [`${numeroNotaOriginal}-RESTANTE`, fornecedorId, valorRestante, 0, new Date(), false]
            );
            
            console.log(`[NOTA CREDITO] Nova nota criada:`, novaNotaResult.rows[0]);
          } else {
            await pool.query(
              'UPDATE notas_credito SET valor_utilizado = $1, utilizada = $2 WHERE id = $3',
              [novoValorUtilizado, novoValorUtilizado >= parseFloat(nota.valor), notaId]
            );
          }
        }
      }
    }
    
    await pool.query('COMMIT');
    
    res.json({
      sucesso: true,
      fatura: result.rows[0],
      totalNotasUtilizadas,
      valorRestanteFatura: Math.max(0, valorRestanteFatura)
    });
  } catch (err) {
    await pool.query('ROLLBACK');
    console.error('[PAGAR FATURA] Erro:', err);
    res.status(500).json({ erro: err.message });
  }
});

app.put('/api/faturas/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { numeroFatura, fornecedorId, valor, dataEmissao, dataVencimento, pago, formaPagamento } = req.body;
  
  try {
    const result = await pool.query(
      `UPDATE faturas SET 
       numero_fatura = $1, fornecedor_id = $2, valor = $3, data_emissao = $4, 
       data_vencimento = $5, pago = $6, forma_pagamento = $7 
       WHERE id = $8 RETURNING *`,
      [numeroFatura, fornecedorId, valor, dataEmissao, dataVencimento, pago, formaPagamento, id]
    );
    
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
    await pool.query('DELETE FROM faturas WHERE id = $1', [id]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== NOTAS DE CREDITO ENDPOINTS ====================

app.get('/api/notas-credito', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { fornecedorId, utilizada } = req.query;
  
  let query = `
    SELECT nc.*, fn.nome as fornecedor_nome 
    FROM notas_credito nc 
    JOIN fornecedores fn ON nc.fornecedor_id = fn.id
    WHERE 1=1
  `;
  const params = [];
  let paramCount = 0;
  
  if (fornecedorId) {
    paramCount++;
    query += ` AND nc.fornecedor_id = $${paramCount}`;
    params.push(fornecedorId);
  }
  
  if (utilizada !== undefined) {
    paramCount++;
    query += ` AND nc.utilizada = $${paramCount}`;
    params.push(utilizada === 'true');
  }
  
  query += ` ORDER BY nc.data DESC`;
  
  try {
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.post('/api/notas-credito', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { numeroNota, fornecedorId, valor, data } = req.body;
  
  try {
    const result = await pool.query(
      'INSERT INTO notas_credito (numero_nota, fornecedor_id, valor, data) VALUES ($1, $2, $3, $4) RETURNING *',
      [numeroNota, fornecedorId, valor, data || new Date()]
    );
    
    res.json({ sucesso: true, notaCredito: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.put('/api/notas-credito/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  const { numeroNota, fornecedorId, valor, data } = req.body;
  
  try {
    const result = await pool.query(
      'UPDATE notas_credito SET numero_nota = $1, fornecedor_id = $2, valor = $3, data = $4 WHERE id = $5 RETURNING *',
      [numeroNota, fornecedorId, valor, data, id]
    );
    
    res.json({ sucesso: true, notaCredito: result.rows[0] });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.delete('/api/notas-credito/:id', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { id } = req.params;
  
  try {
    await pool.query('DELETE FROM notas_credito_utilizacao WHERE nota_credito_id = $1', [id]);
    await pool.query('DELETE FROM notas_credito WHERE id = $1', [id]);
    res.json({ sucesso: true });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== RELATORIOS ENDPOINTS ====================

app.get('/api/relatorios/resumo', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { mes, ano } = req.query;
  
  try {
    const params = [parseInt(mes) + 1, parseInt(ano)];
    
    const totalFaturas = await pool.query(
      `SELECT COALESCE(SUM(valor), 0) as total, COUNT(*) as count 
       FROM faturas 
       WHERE EXTRACT(MONTH FROM data_emissao) = $1 AND EXTRACT(YEAR FROM data_emissao) = $2`,
      params
    );
    
    const faturasPagas = await pool.query(
      `SELECT COALESCE(SUM(valor), 0) as total, COUNT(*) as count 
       FROM faturas 
       WHERE pago = TRUE AND EXTRACT(MONTH FROM data_emissao) = $1 AND EXTRACT(YEAR FROM data_emissao) = $2`,
      params
    );
    
    const faturasPendentes = await pool.query(
      `SELECT COALESCE(SUM(valor), 0) as total, COUNT(*) as count 
       FROM faturas 
       WHERE pago = FALSE AND EXTRACT(MONTH FROM data_emissao) = $1 AND EXTRACT(YEAR FROM data_emissao) = $2`,
      params
    );
    
    const totalNotasCredito = await pool.query(
      `SELECT COALESCE(SUM(valor), 0) as total, COUNT(*) as count 
       FROM notas_credito 
       WHERE EXTRACT(MONTH FROM data) = $1 AND EXTRACT(YEAR FROM data) = $2`,
      params
    );
    
    const notasCreditoUtilizadas = await pool.query(
      `SELECT COALESCE(SUM(valor_utilizado), 0) as total 
       FROM notas_credito_utilizacao 
       WHERE EXTRACT(MONTH FROM data_utilizacao) = $1 AND EXTRACT(YEAR FROM data_utilizacao) = $2`,
      params
    );
    
    res.json({
      periodo: { mes: parseInt(mes) + 1, ano: parseInt(ano) },
      faturas: {
        total: parseFloat(totalFaturas.rows[0].total),
        quantidade: parseInt(totalFaturas.rows[0].count),
        pagas: {
          valor: parseFloat(faturasPagas.rows[0].total),
          quantidade: parseInt(faturasPagas.rows[0].count),
        },
        pendentes: {
          valor: parseFloat(faturasPendentes.rows[0].total),
          quantidade: parseInt(faturasPendentes.rows[0].count),
        },
      },
      notasCredito: {
        total: parseFloat(totalNotasCredito.rows[0].total),
        quantidade: parseInt(totalNotasCredito.rows[0].count),
        valorUtilizado: parseFloat(notasCreditoUtilizadas.rows[0].total),
      },
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

app.get('/api/relatorios/faturas-por-fornecedor', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  const { mes, ano } = req.query;
  
  try {
    const result = await pool.query(
      `SELECT fn.nome as fornecedor_nome, COUNT(*) as quantidade, SUM(f.valor) as total
       FROM faturas f
       JOIN fornecedores fn ON f.fornecedor_id = fn.id
       WHERE EXTRACT(MONTH FROM f.data_emissao) = $1 AND EXTRACT(YEAR FROM f.data_emissao) = $2
       GROUP BY fn.nome
       ORDER BY total DESC`,
      [parseInt(mes) + 1, parseInt(ano)]
    );
    
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==================== LICENCAS ENDPOINTS ====================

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

app.post('/api/licenca/ativar', (req, res) => {
  const { codigo } = req.body;
  
  if (!codigo || !codigo.trim()) {
    return res.status(400).json({ erro: 'Codigo de licenca obrigatorio' });
  }
  
  // Verificar se o codigo corresponde a uma licenca existente
  if (licencaAtual && licencaAtual.codigo === codigo.trim()) {
    licencaAtual.ativa = true;
    guardarLicenca(licencaAtual);
    
    return res.json({
      sucesso: true,
      mensagem: `Licenca ${licencaAtual.nome} ativada com sucesso!`,
      licenca: getLicencaStatus(),
    });
  }
  
  res.status(400).json({ erro: 'Codigo de licenca invalido' });
});

app.post('/api/licenca/verificar', (req, res) => {
  const { codigo } = req.body;
  
  if (!licencaAtual || licencaAtual.codigo !== codigo) {
    return res.json({ valida: false, mensagem: 'Codigo de licenca invalido' });
  }
  
  const validacao = validarLicenca(licencaAtual);
  
  res.json({
    valida: validacao.valida,
    tipo: licencaAtual.tipo,
    nome: licencaAtual.nome,
    diasRestantes: validacao.diasRestantes,
    dataExpiracao: licencaAtual.dataExpiracao,
  });
});

// ==================== AUDITORIA ENDPOINTS ====================

app.get('/api/auditoria', async (req, res) => {
  if (!dbConnected) return res.status(503).json({ erro: 'Base de dados nao conectada' });
  
  try {
    const result = await pool.query(
      `SELECT a.*, u.nome as utilizador_nome 
       FROM auditoria a 
       LEFT JOIN utilizadores u ON a.utilizador_id = u.id
       ORDER BY a.created_at DESC 
       LIMIT 100`
    );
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
    
    // Corrigir constraint do banco de horas (permitir ate 100 horas)
    await corrigirConstraintBancoHoras();
  } else {
    console.warn('⚠️ Base de dados nao conectada - algumas funcionalidades estarao indisponiveis');
  }
  
  app.listen(PORT, () => {
    console.log(`🚀 Servidor rodando na porta ${PORT}`);
    console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
  });
}

iniciarServidor();
