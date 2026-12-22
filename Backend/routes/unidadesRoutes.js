import express from 'express';
import { obterUnidades } from '../store/sceneStore.js';

const router = express.Router();

router.get('/', async (req, res) => {
    try {
        const unidades = await obterUnidades(req.query.armazem);

        res.json({
            total: unidades.length,
            unidades
        });
    } catch (erro) {
        console.error('Erro ao listar unidades:', erro);
        res.status(500).json({ erro: 'Não foi possível listar as unidades.' });
    }
});

export default router;