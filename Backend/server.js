import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';

import unidadesRoutes from './routes/unidadesRoutes.js';
import prateleirasRoutes from './routes/prateleirasRoutes.js';
import armazensRoutes from './routes/armazensRoutes.js';
import { iniciarExtrator } from './jobs/extratorJob.js';
import { getConnection } from './database/connection.js';
import { conferirSenha } from './auth/senhaIdentity.js';

const app = express();
const PORT = 3001;
const { ACCESS_TOKEN_KEY } = process.env;

app.use(cors({ origin: 'http://localhost:3000' }));
app.use(express.json());

function autenticar(req, res, next) {
    const token = req.headers.authorization?.split(' ')[1];

    try {
        req.usuario = jwt.verify(token, ACCESS_TOKEN_KEY);
        next();
    } catch {
        res.status(401).json({ erro: 'Não autorizado' });
    }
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
            .query('SELECT Email, SenhaHash FROM dbo.Usuarios WHERE Email = @email AND Ativo = 1');

        const usuario = recordset[0];
        if (!usuario || !conferirSenha(password, usuario.SenhaHash)) {
            return res.status(401).json({ erro: 'E-mail ou senha inválidos!' });
        }

        const token = jwt.sign({ email: usuario.Email }, ACCESS_TOKEN_KEY, { expiresIn: '8h' });
        res.json({ token });
    } catch (error) {
        console.error('Erro no login:', error.message);
        res.status(500).json({ erro: 'Erro no servidor.' });
    }
});

app.get('/api/validacao', autenticar, (req, res) => {
    res.json({ email: req.usuario.email });
});

app.use('/api/unidades', autenticar, unidadesRoutes);
app.use('/api/prateleiras', autenticar, prateleirasRoutes);
app.use('/api/armazens', autenticar, armazensRoutes);

app.listen(PORT, () => {
    console.log(`API rodando em http://localhost:${PORT}`);
    iniciarExtrator();
});