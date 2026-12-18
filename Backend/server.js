import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';

import unidadesRoutes from './routes/unidadesRoutes.js';
import prateleirasRoutes from './routes/prateleirasRoutes.js';
import armazensRoutes from './routes/armazensRoutes.js';
import { iniciarExtrator } from './jobs/extratorJob.js';
import { getConnection } from './database/connection.js';
import { conferirSenha, gerarHash } from './auth/senhaIdentity.js';

const app = express();
const PORT = 3001;
const { ACCESS_TOKEN_KEY } = process.env;

app.use(cors({ origin: 'http://localhost:3000' }));
app.use(express.json());

function autenticar(req, res, next) {
    // TEMPORÁRIO (testes do menu): login desativado. Remover estas 2 linhas para reativar.
    req.usuario = { isAdmin: false };
    return next();

    const token = req.headers.authorization?.split(' ')[1];

    try {
        req.usuario = jwt.verify(token, ACCESS_TOKEN_KEY);
        next();
    } catch {
        res.status(401).json({ erro: 'Não autorizado' });
    }
}

// Só deixa passar quem logou com um usuário marcado como administrador (IsAdmin = 1).
function exigirAdmin(req, res, next) {
    if (!req.usuario?.isAdmin) {
        return res.status(403).json({ erro: 'Acesso restrito a administradores da Inexxa.' });
    }
    next();
}

app.post('/api/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
        return res.status(400).json({ erro: 'Informe e-mail e senha.' });
    }

    try {
        const pool = await getConnection();
        const { recordset } = await pool.request()
            .input('email', email)
            .query('SELECT Email, SenhaHash, IsAdmin FROM dbo.Usuarios WHERE Email = @email AND Ativo = 1');

        const usuario = recordset[0];
        if (!usuario || !conferirSenha(password, usuario.SenhaHash)) {
            return res.status(401).json({ erro: 'E-mail ou senha inválidos!' });
        }

        const token = jwt.sign(
            { email: usuario.Email, isAdmin: Boolean(usuario.IsAdmin) },
            ACCESS_TOKEN_KEY,
            { expiresIn: '8h' },
        );
        res.json({ token });
    } catch (error) {
        console.error('Erro no login:', error.message);
        res.status(500).json({ erro: 'Erro no servidor.' });
    }
});

app.get('/api/validacao', autenticar, (req, res) => {
    res.json({ email: req.usuario.email });
});

// A tela de administração usa isto para saber se mostra o formulário.
app.get('/api/admin/me', autenticar, (req, res) => {
    res.json({ isAdmin: Boolean(req.usuario.isAdmin), email: req.usuario.email });
});

// Cadastro de usuário: só um administrador (Inexxa) pode chamar esta rota.
app.post('/api/admin/usuarios', autenticar, exigirAdmin, async (req, res) => {
    const { nome, email, senha } = req.body ?? {};

    if (!email || !senha || senha.length < 8) {
        return res.status(400).json({ erro: 'Informe e-mail e uma senha com pelo menos 8 caracteres.' });
    }

    try {
        const pool = await getConnection();

        const existente = await pool.request()
            .input('email', email)
            .query('SELECT Id FROM dbo.Usuarios WHERE Email = @email');

        if (existente.recordset.length > 0) {
            return res.status(409).json({ erro: 'Já existe um usuário com esse e-mail.' });
        }

        await pool.request()
            .input('nome', nome || null)
            .input('email', email)
            .input('hash', gerarHash(senha))
            .query(`INSERT INTO dbo.Usuarios (Nome, Email, SenhaHash, Ativo, IsAdmin, CriadoEm)
                    VALUES (@nome, @email, @hash, 1, 0, SYSDATETIME())`);

        res.status(201).json({ mensagem: `Usuário ${email} criado.` });
    } catch (error) {
        console.error('Erro ao criar usuário:', error.message);
        res.status(500).json({ erro: 'Erro ao criar usuário.' });
    }
});

// Lista todos os usuários, para a tabela da tela de administração.
// Não devolve SenhaHash nunca.
app.get('/api/admin/usuarios', autenticar, exigirAdmin, async (req, res) => {
    try {
        const pool = await getConnection();
        const { recordset } = await pool.request()
            .query(`SELECT Id, Nome, Email, Ativo, IsAdmin, CriadoEm, UltimoLoginEm
                    FROM dbo.Usuarios
                    ORDER BY Nome, Email`);

        res.json({ usuarios: recordset });
    } catch (error) {
        console.error('Erro ao listar usuários:', error.message);
        res.status(500).json({ erro: 'Erro ao listar usuários.' });
    }
});

// Ativa/desativa o acesso de um usuário (não apaga a linha do banco).
// Um admin não pode desativar a si mesmo, para não se trancar para fora.
app.patch('/api/admin/usuarios/:id', autenticar, exigirAdmin, async (req, res) => {
    const { id } = req.params;
    const { ativo } = req.body ?? {};

    if (typeof ativo !== 'boolean') {
        return res.status(400).json({ erro: 'Informe o novo status (ativo).' });
    }

    try {
        const pool = await getConnection();

        const alvo = await pool.request()
            .input('id', id)
            .query('SELECT Email FROM dbo.Usuarios WHERE Id = @id');

        if (alvo.recordset.length === 0) {
            return res.status(404).json({ erro: 'Usuário não encontrado.' });
        }

        if (alvo.recordset[0].Email === req.usuario.email && !ativo) {
            return res.status(400).json({ erro: 'Você não pode desativar o próprio usuário.' });
        }

        await pool.request()
            .input('id', id)
            .input('ativo', ativo ? 1 : 0)
            .query('UPDATE dbo.Usuarios SET Ativo = @ativo WHERE Id = @id');

        res.json({ mensagem: ativo ? 'Usuário reativado.' : 'Usuário desativado.' });
    } catch (error) {
        console.error('Erro ao atualizar usuário:', error.message);
        res.status(500).json({ erro: 'Erro ao atualizar usuário.' });
    }
});

app.use('/api/unidades', autenticar, unidadesRoutes);
app.use('/api/prateleiras', autenticar, prateleirasRoutes);
app.use('/api/armazens', autenticar, armazensRoutes);

app.listen(PORT, () => {
    console.log(`API rodando em http://localhost:${PORT}`);
    iniciarExtrator();
});