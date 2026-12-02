import express from 'express';
import { obterUnidades } from '../store/sceneStore.js';

const router = express.Router();

router.get('/', (req, res) => {
    const unidades = obterUnidades(req.query.armazem);

    res.json({
        total: unidades.length,
        unidades
    });
});

export default router; 

// faz a requisição das unidades vinda do front-end e retorna um json 