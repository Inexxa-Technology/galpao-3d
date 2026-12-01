
import express from 'express';
import cors from 'cors';

import unidadesRoutes from './routes/unidadesRoutes.js';
import prateleirasRoutes from './routes/prateleirasRoutes.js';
import { iniciarExtrator } from './jobs/extratorJob.js';
import armazensRoutes from './routes/armazensRoutes.js';

const app = express();
const PORT = 3001;

app.use(cors({
    origin: 'http://localhost:3000'
}));

app.use(express.json());

// Rotas da API
app.use('/api/unidades', unidadesRoutes);
app.use('/api/prateleiras', prateleirasRoutes);
app.use('/api/armazens' , armazensRoutes);
app.listen(PORT, () => {
    console.log(`API rodando em http://localhost:${PORT}`);
    iniciarExtrator();
});
