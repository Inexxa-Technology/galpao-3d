import express from 'express';
import { obterArmazens } from '../store/sceneStore.js';

const router = express.Router();

router.get('/', async (req, res) => {
    try {
        const armazens = await obterArmazens();

        res.json({
            total: armazens.length,
            armazens
        });
    } catch (erro) {
        console.error('Erro ao listar armazéns:', erro);
        res.status(500).json({ erro: 'Não foi possível listar os armazéns.' });
    }
});

export default router;